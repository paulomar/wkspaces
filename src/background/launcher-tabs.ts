import type { BrowserPorts, BrowserTab } from '../ports/browser';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { SESSION_KEYS } from '../storage/schema';

type LastActiveMap = Record<string, number>;

/**
 * Keeps exactly one pinned launcher tab at index 0 in every normal window (when enabled) and
 * returns the user to their previous tab when the launcher is dismissed.
 */
export class LauncherTabManager {
  private readonly windowLocks = new Map<number, Mutex>();
  private readonly sessionMutex = new Mutex();

  constructor(private readonly deps: { repo: Repository; ports: BrowserPorts }) {}

  isLauncherTab(tab: BrowserTab): boolean {
    const { launcherUrl } = this.deps.ports;
    return Boolean(tab.url?.startsWith(launcherUrl) || tab.pendingUrl?.startsWith(launcherUrl));
  }

  private async enabled(): Promise<boolean> {
    const state = await this.deps.repo.read();
    return state.device.settings.showLauncherTab;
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
    if (windowId < 0 || !(await this.enabled())) return;
    const { tabs, windows, launcherUrl } = this.deps.ports;
    let win;
    try {
      win = await windows.get(windowId, true);
    } catch {
      return;
    }
    if (win.type !== 'normal') return;
    const launchers = (win.tabs ?? [])
      .filter((t) => this.isLauncherTab(t))
      .sort((a, b) => a.index - b.index);
    if (launchers.length === 0) {
      await tabs.create({ windowId, url: launcherUrl, index: 0, pinned: true, active: false });
      return;
    }
    const [primary, ...duplicates] = launchers as [BrowserTab, ...BrowserTab[]];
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
