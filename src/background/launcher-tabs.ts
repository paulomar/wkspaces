import type { BrowserPorts, BrowserTab } from '../ports/browser';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { SESSION_KEYS } from '../storage/schema';
import { Debouncer } from './debouncer';
import { readMarker, withMarker } from './launcher-marker';

type LastActiveMap = Record<string, number>;

/**
 * Keeps exactly one pinned launcher tab at index 0 in every normal window (when enabled), keeps
 * its `#ws=` marker equal to the window's workspace, and returns the user to their previous tab
 * when the launcher is dismissed.
 */
export class LauncherTabManager {
  private readonly windowLocks = new Map<number, Mutex>();
  private readonly sessionMutex = new Mutex();
  private readonly markers = new Debouncer(50);

  constructor(private readonly deps: { repo: Repository; ports: BrowserPorts }) {}

  isLauncherTab(tab: BrowserTab): boolean {
    const { launcherUrl } = this.deps.ports;
    return Boolean(tab.url?.startsWith(launcherUrl) || tab.pendingUrl?.startsWith(launcherUrl));
  }

  launcherTabUrl(tab: BrowserTab): string {
    return tab.url || tab.pendingUrl || '';
  }

  private lock(windowId: number): Mutex {
    let mutex = this.windowLocks.get(windowId);
    if (!mutex) {
      mutex = new Mutex();
      this.windowLocks.set(windowId, mutex);
    }
    return mutex;
  }

  ensure(windowId: number): Promise<void> {
    return this.lock(windowId).run(() => this.ensureNow(windowId));
  }

  private async ensureNow(windowId: number): Promise<void> {
    if (windowId < 0) return;
    const state = await this.deps.repo.read();
    if (!state.device.settings.showLauncherTab) return;
    const { tabs, windows, launcherUrl } = this.deps.ports;
    let win;
    try {
      win = await windows.get(windowId, true);
    } catch {
      return;
    }
    if (win.type !== 'normal') return;
    const launchers = (win.tabs ?? []).filter((t) => this.isLauncherTab(t));
    if (launchers.length === 0) {
      const wsId = state.device.bindings[String(windowId)] ?? null;
      await tabs.create({
        windowId,
        url: withMarker(launcherUrl, wsId),
        index: 0,
        pinned: true,
        active: false,
      });
      return;
    }
    // Keep a tab carrying a marker (restored by the browser) over a fresh one, then the leftmost.
    const ordered = [...launchers].sort(
      (a, b) =>
        Number(readMarker(this.launcherTabUrl(b)) !== null) -
          Number(readMarker(this.launcherTabUrl(a)) !== null) || a.index - b.index,
    );
    const [primary, ...duplicates] = ordered as [BrowserTab, ...BrowserTab[]];
    if (duplicates.length > 0)
      await tabs.remove(duplicates.map((t) => t.id)).catch(() => undefined);
    if (!primary.pinned) await tabs.update(primary.id, { pinned: true });
    const current = await tabs.get(primary.id);
    if (current.index !== 0) await tabs.move(primary.id, 0);
  }

  async ensureAll(): Promise<void> {
    const windows = await this.deps.ports.windows.getAll(false);
    await Promise.all(windows.filter((w) => w.type === 'normal').map((w) => this.ensure(w.id)));
  }

  /** Closes every launcher tab without closing any window. */
  async removeAll(): Promise<void> {
    const { tabs, windows } = this.deps.ports;
    for (const win of await windows.getAll(true)) {
      await this.lock(win.id).run(async () => {
        const all = win.tabs ?? [];
        const launchers = all.filter((t) => this.isLauncherTab(t));
        if (launchers.length === 0) return;
        if (launchers.length === all.length) await tabs.create({ windowId: win.id, active: true });
        await tabs.remove(launchers.map((t) => t.id)).catch(() => undefined);
      });
    }
  }

  async setEnabled(enabled: boolean): Promise<void> {
    if (enabled) await this.ensureAll();
    else await this.removeAll();
  }

  /**
   * Writes the `#ws=` marker of bound windows' launcher tabs. Markers of unbound windows are left
   * untouched on purpose: a restored window's marker must survive until the SessionRestorer reads
   * it (unknown markers are cleared there).
   */
  async refreshMarkers(): Promise<void> {
    const { tabs, windows } = this.deps.ports;
    const state = await this.deps.repo.read();
    for (const win of await windows.getAll(true)) {
      const wsId = state.device.bindings[String(win.id)];
      if (!wsId) continue;
      for (const tab of (win.tabs ?? []).filter((t) => this.isLauncherTab(t))) {
        const url = this.launcherTabUrl(tab);
        if (readMarker(url) !== wsId)
          await tabs.update(tab.id, { url: withMarker(url, wsId) }).catch(() => undefined);
      }
    }
  }

  scheduleMarkerRefresh(): void {
    this.markers.schedule('all', () => this.refreshMarkers());
  }

  /** Removes the marker of one launcher tab (used for markers that can no longer be honored). */
  async clearMarker(tab: BrowserTab): Promise<void> {
    await this.deps.ports.tabs
      .update(tab.id, { url: withMarker(this.launcherTabUrl(tab), null) })
      .catch(() => undefined);
  }

  hasPendingWork(): boolean {
    return this.markers.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.markers.flush();
  }

  private async readLastActive(): Promise<LastActiveMap> {
    const raw = await this.deps.ports.session.get([SESSION_KEYS.lastActiveTab]);
    return (raw[SESSION_KEYS.lastActiveTab] as LastActiveMap | undefined) ?? {};
  }

  async onTabActivated(info: { tabId: number; windowId: number }): Promise<void> {
    let tab: BrowserTab;
    try {
      tab = await this.deps.ports.tabs.get(info.tabId);
    } catch {
      return;
    }
    if (this.isLauncherTab(tab)) return;
    await this.sessionMutex.run(async () => {
      const map = await this.readLastActive();
      map[String(info.windowId)] = info.tabId;
      await this.deps.ports.session.set({ [SESSION_KEYS.lastActiveTab]: map });
    });
  }

  async onTabRemoved(
    _tabId: number,
    info: { windowId: number; isWindowClosing: boolean },
  ): Promise<void> {
    if (!info.isWindowClosing) await this.ensure(info.windowId);
  }

  /** Activates the tab that was active before the launcher tab (or a sensible fallback). */
  async dismiss(windowId: number): Promise<void> {
    const { tabs } = this.deps.ports;
    const windowTabs = (await tabs.query({ windowId })).sort((a, b) => a.index - b.index);
    const candidates = windowTabs.filter((t) => !this.isLauncherTab(t));
    const lastId = (await this.readLastActive())[String(windowId)];
    const target = candidates.find((t) => t.id === lastId) ?? candidates[0];
    if (target) await tabs.update(target.id, { active: true });
    else await tabs.create({ windowId, active: true });
  }
}
