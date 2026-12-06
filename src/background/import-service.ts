import { suggestName } from '../domain/import';
import { urlSimilarity } from '../domain/tabs';
import { DomainError } from '../domain/types';
import { isSyncableUrl } from '../domain/url';
import { sortedWorkspaces } from '../domain/workspaces';
import type { BrowserPorts, BrowserTab, BrowserWindow } from '../ports/browser';
import type { Clock } from '../shared/env';
import type { ImportCandidate, ImportView } from '../shared/messages';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { SESSION_KEYS } from '../storage/schema';
import { Debouncer } from './debouncer';
import { SIMILARITY_THRESHOLD } from './session-restorer';
import type { WindowBinder } from './window-binder';

/** A watched window is importable once its tabs have not changed for this long... */
export const SETTLE_MS = 1500;
/** ...or once it has been watched for this long. */
export const MAX_SETTLE_MS = 20_000;
export const WATCH_MS = 10 * 60_000;
export const IMPORT_PAGE = 'import.html';
const PREVIEW_TABS = 5;

interface WatchedWindow {
  firstSeen: number;
  lastActivity: number;
  settled: boolean;
}

export interface WatchState {
  ownerTabId: number;
  startedAt: number;
  until: number;
  windows: Record<string, WatchedWindow>;
}

export interface ImportServiceDeps {
  repo: Repository;
  ports: BrowserPorts;
  binder: WindowBinder;
  clock: Clock;
  /** Delay of the settle debounce (tests shorten it); the read-time threshold is SETTLE_MS. */
  settleMs?: number;
}

/** Lists open windows as import candidates, imports them, and runs the guided watch mode. */
export class ImportService {
  private readonly mutex = new Mutex();
  private readonly settle: Debouncer;

  constructor(private readonly deps: ImportServiceDeps) {
    this.settle = new Debouncer(deps.settleMs ?? SETTLE_MS);
  }

  get importUrl(): string {
    return `${this.deps.ports.extensionOrigin}${IMPORT_PAGE}`;
  }

  // ---- watch state (chrome.storage.session) ----

  private async readWatch(): Promise<WatchState | null> {
    const raw = await this.deps.ports.session.get([SESSION_KEYS.importWatch]);
    const watch = (raw[SESSION_KEYS.importWatch] as WatchState | null | undefined) ?? null;
    return watch && this.deps.clock.now() <= watch.until ? watch : null;
  }

  private writeWatch(watch: WatchState | null): Promise<void> {
    return this.deps.ports.session.set({ [SESSION_KEYS.importWatch]: watch });
  }

  private updateWatch(update: (watch: WatchState) => WatchState | null): Promise<void> {
    return this.mutex.run(async () => {
      const watch = await this.readWatch();
      if (watch) await this.writeWatch(update(watch));
    });
  }

  async startWatch(ownerTabId: number): Promise<void> {
    const now = this.deps.clock.now();
    await this.mutex.run(() =>
      this.writeWatch({ ownerTabId, startedAt: now, until: now + WATCH_MS, windows: {} }),
    );
  }

  async stopWatch(): Promise<void> {
    await this.mutex.run(() => this.writeWatch(null));
  }

  private isSettled(win: WatchedWindow, now: number): boolean {
    return (
      win.settled || now - win.lastActivity >= SETTLE_MS || now - win.firstSeen >= MAX_SETTLE_MS
    );
  }

  // ---- events ----

  async onWindowCreated(win: BrowserWindow): Promise<void> {
    if (win.type !== 'normal') return;
    const now = this.deps.clock.now();
    await this.updateWatch((watch) => ({
      ...watch,
      windows: {
        ...watch.windows,
        [String(win.id)]: { firstSeen: now, lastActivity: now, settled: false },
      },
    }));
    this.scheduleSettle(win.id);
  }

  /** Any tab change in a watched window postpones its "settled" state. */
  async onTabActivity(windowId: number): Promise<void> {
    let watched = false;
    await this.updateWatch((watch) => {
      const current = watch.windows[String(windowId)];
      if (!current) return watch;
      watched = true;
      const lastActivity = this.deps.clock.now();
      return {
        ...watch,
        windows: {
          ...watch.windows,
          [String(windowId)]: { ...current, lastActivity, settled: false },
        },
      };
    });
    if (watched) this.scheduleSettle(windowId);
  }

  async onTabRemoved(tabId: number, windowId: number): Promise<void> {
    const watch = await this.readWatch();
    if (!watch) return;
    if (watch.ownerTabId === tabId) await this.stopWatch();
    else await this.onTabActivity(windowId);
  }

  async onWindowRemoved(windowId: number): Promise<void> {
    await this.updateWatch((watch) => {
      if (!watch.windows[String(windowId)]) return watch;
      const windows = { ...watch.windows };
      delete windows[String(windowId)];
      return { ...watch, windows };
    });
  }

  private scheduleSettle(windowId: number): void {
    this.settle.schedule(String(windowId), () =>
      this.updateWatch((watch) => {
        const current = watch.windows[String(windowId)];
        if (!current || current.settled) return watch;
        return {
          ...watch,
          windows: { ...watch.windows, [String(windowId)]: { ...current, settled: true } },
        };
      }),
    );
  }

  hasPendingWork(): boolean {
    return this.settle.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.settle.flush();
  }

  // ---- candidates ----

  private webTabs(win: BrowserWindow): BrowserTab[] {
    return [...(win.tabs ?? [])]
      .sort((a, b) => a.index - b.index)
      .filter((t) => isSyncableUrl(t.url || t.pendingUrl || '', this.deps.ports.extensionOrigin));
  }

  async view(currentWindowId: number): Promise<ImportView> {
    const { repo, ports, binder, clock } = this.deps;
    const [state, windows, watch, live] = await Promise.all([
      repo.read(),
      ports.windows.getAll(true),
      this.readWatch(),
      binder.liveBindings(),
    ]);
    const boundWindows = new Set(live.values());
    const closed = sortedWorkspaces(state.workspaces).filter((ws) => !live.has(ws.id));
    const taken = Object.values(state.workspaces).map((ws) => ws.name);
    const now = clock.now();

    const candidates: ImportCandidate[] = [];
    for (const win of windows) {
      if (win.type !== 'normal' || boundWindows.has(win.id)) continue;
      const tabs = this.webTabs(win);
      const urls = tabs.map((t) => t.url || t.pendingUrl || '');
      const suggestedName = suggestName(urls, taken);
      taken.push(suggestedName);
      let similar: ImportCandidate['similar'] = null;
      let best = SIMILARITY_THRESHOLD;
      for (const ws of closed) {
        const score = urlSimilarity(
          urls,
          ws.tabs.map((t) => t.url),
        );
        if (urls.length > 0 && score >= best && (!similar || score > best)) {
          similar = { id: ws.id, name: ws.name };
          best = score;
        }
      }
      const watched = watch?.windows[String(win.id)];
      candidates.push({
        windowId: win.id,
        tabCount: tabs.length,
        tabs: tabs
          .slice(0, PREVIEW_TABS)
          .map((t) => ({ title: t.title || t.url || '', url: t.url || t.pendingUrl || '' })),
        importable: tabs.length > 0,
        suggestedName,
        similar,
        isCurrentWindow: win.id === currentWindowId,
        watched: Boolean(watched),
        settled: watched ? this.isSettled(watched, now) : true,
      });
    }
    return { watching: watch ? { until: watch.until } : null, candidates };
  }

  // ---- import ----

  private async requireAvailable(windowId: number): Promise<BrowserWindow> {
    let win: BrowserWindow;
    try {
      win = await this.deps.ports.windows.get(windowId, true);
    } catch {
      throw new DomainError('window-unavailable', `Window ${windowId} is no longer open`);
    }
    const bound = new Set((await this.deps.binder.liveBindings()).values());
    if (win.type !== 'normal' || bound.has(windowId)) {
      throw new DomainError(
        'window-unavailable',
        `Window ${windowId} already belongs to a workspace`,
      );
    }
    if (this.webTabs(win).length === 0) {
      throw new DomainError('not-syncable', `Window ${windowId} has no web pages to import`);
    }
    return win;
  }

  async importWindow(input: {
    windowId: number;
    name: string;
    color?: string;
    closeAfter: boolean;
  }): Promise<string> {
    await this.requireAvailable(input.windowId);
    const id = await this.deps.binder.createFromWindow(input.name, input.windowId, input.color);
    if (input.closeAfter) await this.deps.binder.closeAndSave(id);
    return id;
  }

  async updateFromWindow(input: {
    windowId: number;
    workspaceId: string;
    closeAfter: boolean;
  }): Promise<void> {
    const { repo, binder } = this.deps;
    if (!(await repo.read()).workspaces[input.workspaceId]) {
      throw new DomainError('not-found', `Workspace ${input.workspaceId} not found`);
    }
    if (await binder.isOpen(input.workspaceId)) {
      throw new DomainError('workspace-open', 'The workspace is open in another window');
    }
    await this.requireAvailable(input.windowId);
    await binder.bindExisting(input.windowId, input.workspaceId);
    await binder.capture(input.windowId);
    if (input.closeAfter) await binder.closeAndSave(input.workspaceId);
  }

  /** Focuses an open import page, or opens one in the given window. */
  async openPage(windowId: number): Promise<void> {
    const { tabs, windows } = this.deps.ports;
    const existing = (await windows.getAll(true))
      .flatMap((w) => w.tabs ?? [])
      .find((t) => (t.url || t.pendingUrl || '').startsWith(this.importUrl));
    if (existing) {
      await tabs.update(existing.id, { active: true });
      await windows.focus(existing.windowId);
      return;
    }
    await tabs.create({ windowId, url: this.importUrl, active: true });
  }
}
