import type { BrowserPorts } from '../ports/browser';
import { systemClock, uuidGenerator, type Clock, type IdGenerator } from '../shared/env';
import { isCommandMessage, type CommandMessage, type CommandResponse } from '../shared/messages';
import { Repository } from '../storage/repository';
import { AUX_KEYS, KEYS } from '../storage/schema';
import { ContextMenuManager } from './context-menus';
import { openSettings } from './extension-pages';
import { ExtensionRestarter } from './extension-restarter';
import { LauncherTabManager } from './launcher-tabs';
import { createHandlers, dispatch } from './router';
import { SessionRestorer } from './session-restorer';
import { SnapshotStore } from './snapshot-store';
import { StateApplier } from './state-applier';
import { SyncController } from './sync-controller';
import { SyncEngine } from './sync-engine';
import { TaskbarCompanion, type CompanionTimings } from './taskbar-companion';
import { WindowBinder } from './window-binder';

export interface BackgroundOptions {
  clock?: Clock;
  ids?: IdGenerator;
  captureDelayMs?: number;
  heuristicDelayMs?: number;
  syncDebounceMs?: number;
  companion?: Partial<CompanionTimings>;
  restartDelayMs?: number;
  /** OAuth client ID baked into the build. */
  googleClientId?: string | null;
  /** Extension version (manifest), stamped on written sync documents. */
  version?: string;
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
  const snapshots = new SnapshotStore({ local: ports.local, clock, ids });
  const applier = new StateApplier({ repo, binder, snapshots });
  const sync = new SyncEngine({
    local: ports.local,
    repo,
    applier,
    clock,
    debounceMs: options.syncDebounceMs,
    version: options.version,
  });
  const syncController = new SyncController({
    ports,
    repo,
    engine: sync,
    clock,
    buildClientId: options.googleClientId ?? null,
  });
  const companion = new TaskbarCompanion({
    repo,
    ports,
    clock,
    version: options.version ?? '',
    onOpenSettings: () => safe(() => openSettings(ports, 'taskbar')),
    timings: options.companion,
  });
  const restarter = new ExtensionRestarter({ ports, delayMs: options.restartDelayMs });
  const handlers = createHandlers({
    repo,
    binder,
    launcher,
    clock,
    ports,
    snapshots,
    applier,
    sync: syncController,
    companion,
    restarter,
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
    restorer.onWindowCreated();
  });
  events.onWindowRemoved((windowId) => {
    safe(() => binder.onWindowRemoved(windowId));
  });
  events.onTabCreated((tab) => {
    binder.scheduleCapture(tab.windowId);
    if (launcher.isLauncherTab(tab)) {
      // A restored launcher tab may carry a workspace marker, and may duplicate ours.
      safe(async () => {
        await restorer.rebindByMarkers([tab.windowId]);
        await launcher.ensure(tab.windowId);
      });
    }
  });
  events.onTabUpdated((_id, change, tab) => {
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
  });
  events.onTabMoved((_id, info) => binder.scheduleCapture(info.windowId));
  events.onTabAttached((_id, info) => binder.scheduleCapture(info.newWindowId));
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
    if (keys.includes(AUX_KEYS.sync) || keys.includes(AUX_KEYS.syncConfig))
      safe(() => syncController.updateNotice());
    if (keys.includes(KEYS.device)) launcher.scheduleMarkerRefresh();
    if (keys.includes(KEYS.workspaces) || keys.includes(KEYS.device)) refreshCompanion();
  });
  // The companion needs the current titles, positions and focus of all windows.
  const refreshCompanion = (): void => companion.scheduleUpdate();
  events.onWindowCreated(refreshCompanion);
  events.onWindowRemoved(refreshCompanion);
  events.onWindowFocusChanged((windowId) => {
    safe(() => companion.onFocusChanged(windowId));
    refreshCompanion();
  });
  events.onWindowBoundsChanged(refreshCompanion);
  events.onTabActivated(refreshCompanion);
  events.onTabAttached(refreshCompanion);
  events.onTabRemoved(refreshCompanion);
  events.onTabUpdated((_id, change, tab) => {
    if (tab.active && (change.title !== undefined || change.status !== undefined)) {
      refreshCompanion();
    }
  });
  events.onStartup(() => {
    restorer.onStartup();
    safe(() => syncController.checkRemote());
  });
  events.onAlarm((name) => safe(() => syncController.onAlarm(name)));
  events.onContextMenuClicked((info, tab) => safe(() => menus.onClicked(info.menuItemId, tab)));

  const debounced = [binder, launcher, restorer, menus, sync, companion];

  return {
    repo,
    binder,
    launcher,
    restorer,
    menus,
    snapshots,
    applier,
    sync,
    syncController,
    companion,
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
      await restarter.restoreToken();
      await syncController.start();
      await syncController.updateNotice();
      await companion.update();
      await restarter.resume();
    },
  };
}

export type Background = ReturnType<typeof createBackground>;
