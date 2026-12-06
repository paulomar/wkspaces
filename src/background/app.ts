import type { BrowserPorts } from '../ports/browser';
import { systemClock, uuidGenerator, type Clock, type IdGenerator } from '../shared/env';
import { isCommandMessage, type CommandMessage, type CommandResponse } from '../shared/messages';
import { Repository } from '../storage/repository';
import { KEYS } from '../storage/schema';
import { ContextMenuManager } from './context-menus';
import { ImportService } from './import-service';
import { LauncherTabManager } from './launcher-tabs';
import { createHandlers, dispatch } from './router';
import { SessionRestorer } from './session-restorer';
import { SnapshotStore } from './snapshot-store';
import { StateApplier } from './state-applier';
import { SyncController } from './sync-controller';
import { SyncEngine } from './sync-engine';
import { WindowBinder } from './window-binder';

export interface BackgroundOptions {
  clock?: Clock;
  ids?: IdGenerator;
  captureDelayMs?: number;
  heuristicDelayMs?: number;
  importSettleMs?: number;
  syncDebounceMs?: number;
  /** OAuth client ID baked into the build. */
  googleClientId?: string | null;
}

/** Composition root of the service worker: builds services and wires browser events. */
export function createBackground(ports: BrowserPorts, options: BackgroundOptions = {}) {
  const clock = options.clock ?? systemClock;
  const ids = options.ids ?? uuidGenerator;
  const repo = new Repository(ports.local, ids);
  const binder = new WindowBinder({
    repo,
    ports,
    clock,
    ids,
    captureDelayMs: options.captureDelayMs,
  });
  const launcher = new LauncherTabManager({ repo, ports });
  const restorer = new SessionRestorer({
    repo,
    ports,
    binder,
    launcher,
    clock,
    heuristicDelayMs: options.heuristicDelayMs,
  });
  const menus = new ContextMenuManager({ repo, ports, binder });
  const importer = new ImportService({
    repo,
    ports,
    binder,
    clock,
    settleMs: options.importSettleMs,
  });
  const snapshots = new SnapshotStore({ local: ports.local, clock, ids });
  const applier = new StateApplier({ repo, binder, snapshots });
  const sync = new SyncEngine({
    local: ports.local,
    repo,
    applier,
    clock,
    debounceMs: options.syncDebounceMs,
  });
  const syncController = new SyncController({
    ports,
    repo,
    engine: sync,
    clock,
    buildClientId: options.googleClientId ?? null,
  });
  const handlers = createHandlers({
    repo,
    binder,
    launcher,
    clock,
    ports,
    importer,
    snapshots,
    applier,
    sync: syncController,
  });

  // Event handlers run detached from the browser event; track them so tests can await quiescence.
  const inflight = new Set<Promise<unknown>>();
  const safe = (task: () => Promise<unknown>): void => {
    const promise = task().catch((error: unknown) => console.error('[OpenWorkspaces]', error));
    inflight.add(promise);
    void promise.finally(() => inflight.delete(promise));
  };

  const { events } = ports;
  events.onWindowCreated((win) => {
    if (win.type !== 'normal') return;
    safe(() => launcher.ensure(win.id));
    safe(() => importer.onWindowCreated(win));
    restorer.onWindowCreated();
  });
  events.onWindowRemoved((windowId) => {
    safe(() => binder.onWindowRemoved(windowId));
    safe(() => importer.onWindowRemoved(windowId));
  });
  events.onTabCreated((tab) => {
    binder.scheduleCapture(tab.windowId);
    safe(() => importer.onTabActivity(tab.windowId));
    if (launcher.isLauncherTab(tab)) {
      // A restored launcher tab may carry a workspace marker, and may duplicate ours.
      safe(async () => {
        await restorer.rebindByMarkers([tab.windowId]);
        await launcher.ensure(tab.windowId);
      });
    }
  });
  events.onTabUpdated((_id, change, tab) => {
    if (change.url !== undefined || change.status !== undefined) {
      safe(() => importer.onTabActivity(tab.windowId));
    }
    if (change.url?.startsWith(ports.launcherUrl)) {
      safe(async () => {
        await restorer.rebindByMarkers([tab.windowId]);
        await launcher.ensure(tab.windowId);
      });
    }
    if (
      change.url !== undefined ||
      change.title !== undefined ||
      change.status === 'complete' ||
      change.pinned !== undefined ||
      change.groupId !== undefined
    ) {
      binder.scheduleCapture(tab.windowId);
    }
  });
  events.onTabRemoved((tabId, info) => {
    safe(() => binder.onTabRemoved(tabId, info));
    safe(() => launcher.onTabRemoved(tabId, info));
    if (!info.isWindowClosing) safe(() => importer.onTabRemoved(tabId, info.windowId));
    else safe(() => importer.onTabRemoved(tabId, -1));
  });
  events.onTabMoved((_id, info) => binder.scheduleCapture(info.windowId));
  events.onTabAttached((_id, info) => {
    binder.scheduleCapture(info.newWindowId);
    safe(() => importer.onTabActivity(info.newWindowId));
  });
  events.onTabDetached((_id, info) => binder.scheduleCapture(info.oldWindowId));
  events.onTabActivated((info) => safe(() => launcher.onTabActivated(info)));
  events.onTabGroupChanged((group) => binder.scheduleCapture(group.windowId));
  events.onWindowFocusChanged((windowId) => {
    safe(() => menus.onFocusChanged(windowId));
    safe(() => syncController.onFocusChanged(windowId));
  });
  events.onLocalStorageChanged((keys) => {
    if (keys.includes(KEYS.workspaces) || keys.includes(KEYS.device)) menus.scheduleRebuild();
    // Device changes (e.g. a window closed) may release a pending update.
    if (keys.includes(KEYS.workspaces) || keys.includes(KEYS.device)) sync.requestSync();
    if (keys.includes(KEYS.device)) launcher.scheduleMarkerRefresh();
  });
  events.onStartup(() => {
    restorer.onStartup();
    safe(() => syncController.checkRemote());
  });
  events.onAlarm((name) => safe(() => syncController.onAlarm(name)));
  events.onContextMenuClicked((info, tab) => safe(() => menus.onClicked(info.menuItemId, tab)));

  const debounced = [binder, launcher, restorer, menus, importer, sync];

  return {
    repo,
    binder,
    launcher,
    restorer,
    menus,
    importer,
    snapshots,
    applier,
    sync,
    syncController,
    handle: (message: CommandMessage): Promise<CommandResponse> => dispatch(handlers, message),
    isCommandMessage,
    /**
     * Resolves once all event-driven work has settled: in-flight handlers and, unless
     * `flushDebounced` is false, debounced tasks (run immediately).
     */
    async idle(flushDebounced = true): Promise<void> {
      for (let round = 0; round < 200; round++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (inflight.size > 0) {
          await Promise.allSettled([...inflight]);
          continue;
        }
        const busy = flushDebounced ? debounced.filter((d) => d.hasPendingWork()) : [];
        if (busy.length > 0) {
          await Promise.all(busy.map((d) => d.flush()));
          continue;
        }
        return;
      }
      throw new Error('Background did not become idle');
    },
    /** Startup work (every service-worker start): idempotent. */
    async start(): Promise<void> {
      const status = await repo.init();
      if (status !== 'ok') return;
      await binder.purgeStaleBindings();
      await restorer.rebindByMarkers();
      await launcher.ensureAll();
      await launcher.refreshMarkers();
      await menus.initFocus();
      await menus.rebuild();
      await syncController.start();
    },
  };
}

export type Background = ReturnType<typeof createBackground>;
