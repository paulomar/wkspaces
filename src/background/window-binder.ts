import { isSyncableUrl } from '../domain/url';
import type { SavedTab } from '../domain/types';
import { createWorkspace, deleteWorkspace, normalizeName, replaceTabs } from '../domain/workspaces';
import { DomainError } from '../domain/types';
import type { BrowserPorts, BrowserTab } from '../ports/browser';
import type { Clock, IdGenerator } from '../shared/env';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { SESSION_KEYS, type AppState } from '../storage/schema';

type TabIdMap = Record<string, string>;

export interface WindowBinderDeps {
  repo: Repository;
  ports: BrowserPorts;
  clock: Clock;
  ids: IdGenerator;
  captureDelayMs?: number;
}

function withBinding(state: AppState, windowId: number, workspaceId: string): AppState {
  const bindings = Object.fromEntries(
    Object.entries(state.device.bindings).filter(([, wsId]) => wsId !== workspaceId),
  );
  bindings[String(windowId)] = workspaceId;
  return { ...state, device: { ...state.device, bindings } };
}

function withoutWindow(state: AppState, windowId: number): AppState {
  const key = String(windowId);
  if (!(key in state.device.bindings)) return state;
  const bindings = { ...state.device.bindings };
  delete bindings[key];
  return { ...state, device: { ...state.device, bindings } };
}

/**
 * Maintains the 1:1 binding between workspaces and browser windows and keeps each bound
 * workspace's saved tabs equal to its window's syncable tabs.
 */
export class WindowBinder {
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly pending = new Set<Promise<void>>();
  private readonly opening = new Set<string>();
  private readonly tabMutex = new Mutex();
  private readonly delay: number;

  constructor(private readonly deps: WindowBinderDeps) {
    this.delay = deps.captureDelayMs ?? 300;
  }

  isLauncherTab(tab: BrowserTab): boolean {
    const url = tab.url || tab.pendingUrl || '';
    return url.startsWith(this.deps.ports.launcherUrl);
  }

  private async readTabIdMap(): Promise<TabIdMap> {
    const raw = await this.deps.ports.session.get([SESSION_KEYS.tabIdMap]);
    return (raw[SESSION_KEYS.tabIdMap] as TabIdMap | undefined) ?? {};
  }

  private async writeTabIdMap(map: TabIdMap): Promise<void> {
    await this.deps.ports.session.set({ [SESSION_KEYS.tabIdMap]: map });
  }

  /** Converts a window's live tabs to saved tabs, reusing stable IDs. Mutates `map`. */
  private collect(live: BrowserTab[], previous: readonly SavedTab[], map: TabIdMap): SavedTab[] {
    const { extensionOrigin } = this.deps.ports;
    const previousById = new Map(previous.map((t) => [t.id, t]));
    const saved: SavedTab[] = [];
    for (const tab of [...live].sort((a, b) => a.index - b.index)) {
      if (this.isLauncherTab(tab)) continue;
      const url = tab.url || tab.pendingUrl || '';
      const mapped = map[String(tab.id)];
      if (isSyncableUrl(url, extensionOrigin)) {
        const id = mapped ?? this.deps.ids.next();
        map[String(tab.id)] = id;
        saved.push({ id, url, title: tab.title || url });
      } else if ((url === '' || url === 'about:blank') && mapped && previousById.has(mapped)) {
        // Tab still loading (no URL yet): keep what we had instead of dropping it.
        saved.push({ ...(previousById.get(mapped) as SavedTab) });
      }
    }
    return saved;
  }

  async liveWindowIds(): Promise<Set<number>> {
    const windows = await this.deps.ports.windows.getAll(false);
    return new Set(windows.map((w) => w.id));
  }

  /** Removes bindings whose window no longer exists. */
  async purgeStaleBindings(): Promise<void> {
    const live = await this.liveWindowIds();
    await this.deps.repo.mutate((state) => {
      const entries = Object.entries(state.device.bindings);
      const kept = entries.filter(([winId]) => live.has(Number(winId)));
      if (kept.length === entries.length) return state;
      return { ...state, device: { ...state.device, bindings: Object.fromEntries(kept) } };
    });
  }

  /** Opens a workspace in a new window, or focuses its window when already open. */
  async open(workspaceId: string): Promise<void> {
    if (this.opening.has(workspaceId)) return;
    this.opening.add(workspaceId);
    try {
      const { ports, repo } = this.deps;
      const state = await repo.read();
      const ws = state.workspaces[workspaceId];
      if (!ws) throw new DomainError('not-found', `Workspace ${workspaceId} not found`);

      const boundWindow = Object.entries(state.device.bindings).find(
        ([, id]) => id === workspaceId,
      );
      if (boundWindow) {
        const windowId = Number(boundWindow[0]);
        try {
          await ports.windows.get(windowId);
          await ports.windows.focus(windowId);
          return;
        } catch {
          await repo.mutate((s) => withoutWindow(s, windowId));
        }
      }

      const win = await ports.windows.create({ urls: ws.tabs.map((t) => t.url), focused: true });
      await repo.mutate((s) =>
        s.workspaces[workspaceId] ? withBinding(s, win.id, workspaceId) : s,
      );
      await this.tabMutex.run(async () => {
        const live = (await ports.tabs.query({ windowId: win.id }))
          .filter((t) => !this.isLauncherTab(t))
          .sort((a, b) => a.index - b.index);
        const map = await this.readTabIdMap();
        live.forEach((tab, i) => {
          const saved = ws.tabs[i];
          if (saved) map[String(tab.id)] = saved.id;
        });
        await this.writeTabIdMap(map);
      });
      this.scheduleCapture(win.id);
    } finally {
      this.opening.delete(workspaceId);
    }
  }

  /**
   * Creates a workspace from a window. If the window is already bound, the new workspace gets
   * a new empty window instead, so the existing binding is kept.
   */
  async createFromWindow(rawName: string, windowId: number): Promise<string> {
    const { ports, repo, clock, ids } = this.deps;
    const name = normalizeName(rawName);
    if (!name) throw new DomainError('invalid-name', 'Workspace name must not be empty');
    const id = ids.next();
    const state = await repo.read();

    if (state.device.bindings[String(windowId)]) {
      const win = await ports.windows.create({ focused: true });
      await repo.mutate((s) =>
        withBinding(
          {
            ...s,
            workspaces: createWorkspace(s.workspaces, { id, name, tabs: [], now: clock.now() }),
          },
          win.id,
          id,
        ),
      );
      return id;
    }

    await this.tabMutex.run(async () => {
      const map = await this.readTabIdMap();
      const tabs = this.collect(await ports.tabs.query({ windowId }), [], map);
      await repo.mutate((s) =>
        withBinding(
          { ...s, workspaces: createWorkspace(s.workspaces, { id, name, tabs, now: clock.now() }) },
          windowId,
          id,
        ),
      );
      await this.writeTabIdMap(map);
    });
    return id;
  }

  async delete(workspaceId: string): Promise<void> {
    await this.deps.repo.mutate((s) => {
      const bindings = Object.fromEntries(
        Object.entries(s.device.bindings).filter(([, id]) => id !== workspaceId),
      );
      return {
        ...s,
        workspaces: deleteWorkspace(s.workspaces, workspaceId),
        device: { ...s.device, bindings },
      };
    });
  }

  /** Debounced capture of a window's tabs into its bound workspace. */
  scheduleCapture(windowId: number): void {
    if (windowId < 0) return;
    const existing = this.timers.get(windowId);
    if (existing) clearTimeout(existing);
    this.timers.set(
      windowId,
      setTimeout(() => {
        this.timers.delete(windowId);
        this.track(this.capture(windowId));
      }, this.delay),
    );
  }

  private track(promise: Promise<void>): void {
    const tracked = promise.catch((error: unknown) => {
      console.error('[OpenWorkspaces] capture failed', error);
    });
    this.pending.add(tracked);
    void tracked.finally(() => this.pending.delete(tracked));
  }

  hasPendingWork(): boolean {
    return this.timers.size > 0 || this.pending.size > 0;
  }

  /** Runs all scheduled captures now and waits for every in-flight capture (used by tests). */
  async flush(): Promise<void> {
    for (const [windowId, timer] of [...this.timers]) {
      clearTimeout(timer);
      this.timers.delete(windowId);
      this.track(this.capture(windowId));
    }
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  async capture(windowId: number): Promise<void> {
    const { ports, repo, clock } = this.deps;
    await this.tabMutex.run(async () => {
      const state = await repo.read();
      const wsId = state.device.bindings[String(windowId)];
      const ws = wsId ? state.workspaces[wsId] : undefined;
      if (!wsId || !ws) return;
      let live: BrowserTab[];
      try {
        live = await ports.tabs.query({ windowId });
      } catch {
        return;
      }
      const map = await this.readTabIdMap();
      const tabs = this.collect(live, ws.tabs, map);
      await repo.mutate((s) =>
        s.device.bindings[String(windowId)] === wsId && s.workspaces[wsId]
          ? { ...s, workspaces: replaceTabs(s.workspaces, wsId, tabs, clock.now()) }
          : s,
      );
      await this.writeTabIdMap(map);
    });
  }

  // ---- browser event handlers ----

  async onWindowRemoved(windowId: number): Promise<void> {
    const timer = this.timers.get(windowId);
    if (timer) clearTimeout(timer);
    this.timers.delete(windowId);
    await this.deps.repo.mutate((s) => withoutWindow(s, windowId));
  }

  async onTabRemoved(
    tabId: number,
    info: { windowId: number; isWindowClosing: boolean },
  ): Promise<void> {
    if (info.isWindowClosing) return;
    await this.tabMutex.run(async () => {
      const map = await this.readTabIdMap();
      if (String(tabId) in map) {
        delete map[String(tabId)];
        await this.writeTabIdMap(map);
      }
    });
    this.scheduleCapture(info.windowId);
  }
}
