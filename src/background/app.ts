import type { BrowserPorts } from '../ports/browser';
import { systemClock, uuidGenerator, type Clock, type IdGenerator } from '../shared/env';
import { isCommandMessage, type CommandMessage, type CommandResponse } from '../shared/messages';
import { Repository } from '../storage/repository';
import { LauncherTabManager } from './launcher-tabs';
import { createHandlers, dispatch } from './router';
import { WindowBinder } from './window-binder';

export interface BackgroundOptions {
  clock?: Clock;
  ids?: IdGenerator;
  captureDelayMs?: number;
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
  const handlers = createHandlers({ repo, binder, launcher, clock });

  // Event handlers run detached from the browser event; track them so tests can await quiescence.
  const inflight = new Set<Promise<unknown>>();
  const safe = (task: () => Promise<unknown>): void => {
    const promise = task().catch((error: unknown) => console.error('[OpenWorkspaces]', error));
    inflight.add(promise);
    void promise.finally(() => inflight.delete(promise));
  };

  const { events } = ports;
  events.onWindowCreated((win) => {
    if (win.type === 'normal') safe(() => launcher.ensure(win.id));
  });
  events.onWindowRemoved((windowId) => safe(() => binder.onWindowRemoved(windowId)));
  events.onTabCreated((tab) => {
    binder.scheduleCapture(tab.windowId);
    // A launcher tab added later (e.g. by session restore) may duplicate ours: re-check.
    if (launcher.isLauncherTab(tab)) safe(() => launcher.ensure(tab.windowId));
  });
  events.onTabUpdated((_id, change, tab) => {
    if (change.url?.startsWith(ports.launcherUrl)) safe(() => launcher.ensure(tab.windowId));
    if (change.url !== undefined || change.title !== undefined || change.status === 'complete') {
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

  return {
    repo,
    binder,
    launcher,
    handle: (message: CommandMessage): Promise<CommandResponse> => dispatch(handlers, message),
    isCommandMessage,
    /** Resolves once all event-driven work (handlers and debounced captures) has settled. */
    async idle(): Promise<void> {
      for (let round = 0; round < 100; round++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (inflight.size > 0) {
          await Promise.allSettled([...inflight]);
          continue;
        }
        if (binder.hasPendingWork()) {
          await binder.flush();
          continue;
        }
        return;
      }
      throw new Error('Background did not become idle');
    },
    /** Startup work: initialize storage, drop stale bindings, ensure launcher tabs. */
    async start(): Promise<void> {
      const status = await repo.init();
      if (status !== 'ok') return;
      await binder.purgeStaleBindings();
      await launcher.ensureAll();
    },
  };
}

export type Background = ReturnType<typeof createBackground>;
