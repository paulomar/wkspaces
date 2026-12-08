import { matchTabs, normalizeSession } from '../domain/tabs';
import {
  DomainError,
  isGroupColor,
  type SavedGroup,
  type SavedTab,
  type WorkspaceSession,
} from '../domain/types';
import { isSyncableUrl } from '../domain/url';
import {
  createWorkspace,
  deleteWorkspace,
  editSession,
  normalizeName,
  replaceSession,
} from '../domain/workspaces';
import type { BrowserPorts, BrowserTab, BrowserTabGroup } from '../ports/browser';
import type { Clock, IdGenerator } from '../shared/env';
import type { CreatePlacement } from '../shared/messages';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { SESSION_KEYS, type AppState } from '../storage/schema';
import { Debouncer } from './debouncer';

/** live tab id -> saved tab id, live group id -> saved group id (session storage). */
interface IdMaps {
  tabs: Record<string, string>;
  groups: Record<string, string>;
}

export interface WindowBinderDeps {
  repo: Repository;
  ports: BrowserPorts;
  clock: Clock;
  ids: IdGenerator;
  captureDelayMs?: number;
}

export function withBinding(state: AppState, windowId: number, workspaceId: string): AppState {
  const bindings = Object.fromEntries(
    Object.entries(state.device.bindings).filter(
      ([winId, wsId]) => wsId !== workspaceId && winId !== String(windowId),
    ),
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
 * workspace's saved session (tabs, pins, groups) equal to its window.
 */
export class WindowBinder {
  private readonly captures: Debouncer;
  private readonly opening = new Set<string>();
  /** Serializes everything that reads/writes the id maps or reshapes bound windows. */
  private readonly tabMutex = new Mutex();
  /** Windows whose capture is suspended while an external change is applied to them. */
  private readonly paused = new Set<number>();

  constructor(private readonly deps: WindowBinderDeps) {
    this.captures = new Debouncer(deps.captureDelayMs ?? 300);
  }

  isLauncherTab(tab: BrowserTab): boolean {
    const url = tab.url || tab.pendingUrl || '';
    return url.startsWith(this.deps.ports.launcherUrl);
  }

  private async readMaps(): Promise<IdMaps> {
    const raw = await this.deps.ports.session.get([SESSION_KEYS.tabIdMap, SESSION_KEYS.groupIdMap]);
    return {
      tabs: (raw[SESSION_KEYS.tabIdMap] as Record<string, string> | undefined) ?? {},
      groups: (raw[SESSION_KEYS.groupIdMap] as Record<string, string> | undefined) ?? {},
    };
  }

  private async writeMaps(maps: IdMaps): Promise<void> {
    await this.deps.ports.session.set({
      [SESSION_KEYS.tabIdMap]: maps.tabs,
      [SESSION_KEYS.groupIdMap]: maps.groups,
    });
  }

  private webTabs(live: BrowserTab[]): BrowserTab[] {
    return [...live].sort((a, b) => a.index - b.index).filter((t) => !this.isLauncherTab(t));
  }

  /** Converts a window's live state to a saved session, reusing stable IDs. Mutates `maps`. */
  private collect(
    live: BrowserTab[],
    liveGroups: BrowserTabGroup[],
    previous: WorkspaceSession,
    maps: IdMaps,
  ): WorkspaceSession {
    const { extensionOrigin } = this.deps.ports;
    const previousById = new Map(previous.tabs.map((t) => [t.id, t]));
    const groupInfo = new Map(liveGroups.map((g) => [g.id, g]));
    const usedGroups = new Map<string, SavedGroup>();
    const groupIdFor = (liveGroupId: number): string | null => {
      const info = groupInfo.get(liveGroupId);
      if (liveGroupId < 0 || !info) return null;
      const id = (maps.groups[String(liveGroupId)] ??= this.deps.ids.next());
      usedGroups.set(id, {
        id,
        title: info.title,
        color: isGroupColor(info.color) ? info.color : 'grey',
        collapsed: info.collapsed,
      });
      return id;
    };

    const tabs: SavedTab[] = [];
    for (const tab of this.webTabs(live)) {
      const url = tab.url || tab.pendingUrl || '';
      const mapped = maps.tabs[String(tab.id)];
      if (isSyncableUrl(url, extensionOrigin)) {
        const id = mapped ?? this.deps.ids.next();
        maps.tabs[String(tab.id)] = id;
        tabs.push({
          id,
          url,
          title: tab.title || url,
          pinned: tab.pinned,
          groupId: groupIdFor(tab.groupId),
        });
      } else if ((url === '' || url === 'about:blank') && mapped && previousById.has(mapped)) {
        // Tab still loading (no URL yet): keep what we had instead of dropping it.
        const prev = previousById.get(mapped) as SavedTab;
        tabs.push({ ...prev, pinned: tab.pinned, groupId: groupIdFor(tab.groupId) });
      }
    }
    return normalizeSession({ tabs, groups: [...usedGroups.values()] });
  }

  async liveWindowIds(): Promise<Set<number>> {
    const windows = await this.deps.ports.windows.getAll(false);
    return new Set(windows.map((w) => w.id));
  }

  /** workspaceId -> live window id, for bindings whose window still exists. */
  async liveBindings(): Promise<Map<string, number>> {
    const [state, live] = await Promise.all([this.deps.repo.read(), this.liveWindowIds()]);
    const result = new Map<string, number>();
    for (const [winId, wsId] of Object.entries(state.device.bindings)) {
      if (live.has(Number(winId))) result.set(wsId, Number(winId));
    }
    return result;
  }

  async isOpen(workspaceId: string): Promise<boolean> {
    return (await this.liveBindings()).has(workspaceId);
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

  /**
   * Associates live tabs/groups of `windowId` with the saved session by URL (used after open and
   * after a browser restart, when the session id maps are empty).
   */
  private mapWindowToSession(
    live: BrowserTab[],
    session: WorkspaceSession,
    maps: IdMaps,
  ): Map<string, number> {
    const web = this.webTabs(live);
    const matched = matchTabs(
      session.tabs,
      web.map((t) => t.url || t.pendingUrl || ''),
    );
    const liveBySaved = new Map<string, number>();
    web.forEach((tab, i) => {
      const savedId = matched[i];
      if (savedId) {
        maps.tabs[String(tab.id)] = savedId;
        liveBySaved.set(savedId, tab.id);
      }
    });
    // Map live groups by majority of their matched members.
    const savedGroupOf = new Map(session.tabs.map((t) => [t.id, t.groupId]));
    const votes = new Map<number, Map<string, number>>();
    web.forEach((tab, i) => {
      const savedGroup = matched[i] ? savedGroupOf.get(matched[i] as string) : null;
      if (tab.groupId < 0 || !savedGroup) return;
      const counts = votes.get(tab.groupId) ?? new Map<string, number>();
      counts.set(savedGroup, (counts.get(savedGroup) ?? 0) + 1);
      votes.set(tab.groupId, counts);
    });
    const taken = new Set<string>();
    for (const [liveGroup, counts] of votes) {
      const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (best && !taken.has(best[0])) {
        taken.add(best[0]);
        maps.groups[String(liveGroup)] = best[0];
      }
    }
    return liveBySaved;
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

      let createdWindow = -1;
      await this.tabMutex.run(async () => {
        const win = await ports.windows.create({ urls: ws.tabs.map((t) => t.url), focused: true });
        createdWindow = win.id;
        await repo.mutate((s) =>
          s.workspaces[workspaceId] ? withBinding(s, win.id, workspaceId) : s,
        );
        const maps = await this.readMaps();
        const liveBySaved = this.mapWindowToSession(
          await ports.tabs.query({ windowId: win.id }),
          ws,
          maps,
        );
        await this.restoreShape(win.id, ws, liveBySaved, maps);
        await this.writeMaps(maps);
      });
      this.scheduleCapture(createdWindow);
    } finally {
      this.opening.delete(workspaceId);
    }
  }

  /** Re-applies pinned state and groups of a saved session to freshly created tabs. */
  private async restoreShape(
    windowId: number,
    session: WorkspaceSession,
    liveBySaved: Map<string, number>,
    maps: IdMaps,
  ): Promise<void> {
    const { tabs, tabGroups } = this.deps.ports;
    for (const saved of session.tabs) {
      const liveId = liveBySaved.get(saved.id);
      if (saved.pinned && liveId !== undefined)
        await tabs.update(liveId, { pinned: true }).catch(() => undefined);
    }
    for (const group of session.groups) {
      const members = session.tabs
        .filter((t) => t.groupId === group.id)
        .map((t) => liveBySaved.get(t.id))
        .filter((id): id is number => id !== undefined);
      if (members.length === 0) continue;
      try {
        const liveGroup = await tabs.group(members, { windowId });
        await tabGroups.update(liveGroup, {
          title: group.title,
          color: group.color,
          collapsed: group.collapsed,
        });
        maps.groups[String(liveGroup)] = group.id;
      } catch (error) {
        console.warn('[OpenWorkspaces] could not restore group', group.title, error);
      }
    }
  }

  /** Binds an existing (restored) window to a workspace, mapping its tabs to the saved ones. */
  async bindExisting(windowId: number, workspaceId: string): Promise<boolean> {
    const { ports, repo } = this.deps;
    let bound = false;
    await this.tabMutex.run(async () => {
      const state = await repo.read();
      const ws = state.workspaces[workspaceId];
      if (!ws) return;
      const live = await ports.tabs.query({ windowId });
      await repo.mutate((s) =>
        s.workspaces[workspaceId] ? withBinding(s, windowId, workspaceId) : s,
      );
      const maps = await this.readMaps();
      this.mapWindowToSession(live, ws, maps);
      await this.writeMaps(maps);
      bound = true;
    });
    if (bound) this.scheduleCapture(windowId);
    return bound;
  }

  /** Number of syncable tabs a workspace created in this unbound window would adopt (0 if bound). */
  async importableTabCount(windowId: number): Promise<number> {
    const { ports, repo } = this.deps;
    const state = await repo.read();
    if (state.device.bindings[String(windowId)]) return 0;
    const live = await ports.tabs.query({ windowId });
    return this.webTabs(live).filter((t) =>
      isSyncableUrl(t.url || t.pendingUrl || '', ports.extensionOrigin),
    ).length;
  }

  /**
   * Creates a workspace. `adopt` binds it to the window and captures its tabs; `new-window`
   * creates it empty in a new window. A window already bound always gets a new window, so the
   * existing binding is kept.
   */
  async createFromWindow(
    rawName: string,
    windowId: number,
    placement: CreatePlacement = 'adopt',
  ): Promise<string> {
    const { ports, repo, clock, ids } = this.deps;
    const name = normalizeName(rawName);
    if (!name) throw new DomainError('invalid-name', 'Workspace name must not be empty');
    const id = ids.next();
    const state = await repo.read();

    if (placement === 'new-window' || state.device.bindings[String(windowId)]) {
      const win = await ports.windows.create({ focused: true });
      await repo.mutate((s) =>
        withBinding(
          {
            ...s,
            workspaces: createWorkspace(s.workspaces, {
              id,
              name,
              tabs: [],
              now: clock.now(),
            }),
          },
          win.id,
          id,
        ),
      );
      return id;
    }

    await this.tabMutex.run(async () => {
      const maps = await this.readMaps();
      const session = this.collect(
        await ports.tabs.query({ windowId }),
        await ports.tabGroups.query(windowId),
        { tabs: [], groups: [] },
        maps,
      );
      await repo.mutate((s) =>
        withBinding(
          {
            ...s,
            workspaces: createWorkspace(s.workspaces, {
              id,
              name,
              ...session,
              now: clock.now(),
            }),
          },
          windowId,
          id,
        ),
      );
      await this.writeMaps(maps);
    });
    return id;
  }

  async delete(workspaceId: string): Promise<void> {
    await this.deleteMany([workspaceId]);
  }

  /** Deletes workspaces in one write; their windows stay open, unbound. Unknown ids are ignored. */
  async deleteMany(workspaceIds: readonly string[]): Promise<void> {
    const doomed = new Set(workspaceIds);
    await this.deps.repo.mutate((s) => {
      const bindings = Object.fromEntries(
        Object.entries(s.device.bindings).filter(([, id]) => !doomed.has(id)),
      );
      let workspaces = s.workspaces;
      for (const id of doomed) workspaces = deleteWorkspace(workspaces, id);
      return { ...s, workspaces, device: { ...s.device, bindings } };
    });
  }

  /**
   * Captures the workspace's window, then asks the browser to close it. The binding is removed
   * by the windows.onRemoved handler, so a close cancelled by a browser prompt keeps it bound.
   */
  async closeAndSave(workspaceId: string): Promise<void> {
    const windowId = (await this.liveBindings()).get(workspaceId);
    if (windowId === undefined) return;
    await this.capture(windowId);
    await this.deps.ports.windows.remove(windowId);
  }

  /** Moves a page's tab to another workspace (live move when open, saved append when closed). */
  async moveTabToWorkspace(tabId: number, workspaceId: string): Promise<void> {
    const { ports, repo, clock, ids } = this.deps;
    const tab = await ports.tabs.get(tabId);
    const url = tab.url || tab.pendingUrl || '';
    if (!isSyncableUrl(url, ports.extensionOrigin)) {
      throw new DomainError('not-syncable', `Cannot move ${url || 'this tab'} to a workspace`);
    }
    const state = await repo.read();
    if (!state.workspaces[workspaceId]) {
      throw new DomainError('not-found', `Workspace ${workspaceId} not found`);
    }
    const targetWindow = (await this.liveBindings()).get(workspaceId);
    if (targetWindow !== undefined) {
      if (targetWindow !== tab.windowId) await ports.tabs.moveToWindow(tabId, targetWindow, -1);
      return;
    }
    await repo.mutate((s) => ({
      ...s,
      workspaces: editSession(
        s.workspaces,
        workspaceId,
        (session) => ({
          ...session,
          tabs: [
            ...session.tabs,
            { id: ids.next(), url, title: tab.title || url, pinned: false, groupId: null },
          ],
        }),
        clock.now(),
      ),
    }));
    await ports.tabs.remove(tabId);
  }

  /** Debounced capture of a window's tabs into its bound workspace. */
  /** Suspends captures of the given windows (an external change is being applied). */
  pauseCapture(windowIds: number[]): void {
    for (const id of windowIds) this.paused.add(id);
  }

  /** Resumes captures and captures each window once. */
  resumeCapture(windowIds: number[]): void {
    for (const id of windowIds) {
      this.paused.delete(id);
      this.scheduleCapture(id);
    }
  }

  /**
   * Makes a bound window show `target`: pairs live tabs with target tabs (id map, then URL),
   * closes unpaired web tabs, opens missing ones, navigates changed URLs, then applies order,
   * pinned state and groups when the shape differs. Pages that are not saved in workspaces are
   * left alone. Best effort per browser operation.
   */
  async applySession(windowId: number, target: WorkspaceSession): Promise<void> {
    const { ports } = this.deps;
    const { tabs } = ports;
    await this.tabMutex.run(async () => {
      let live: BrowserTab[];
      try {
        await ports.windows.get(windowId);
        live = await tabs.query({ windowId });
      } catch {
        return;
      }
      const maps = await this.readMaps();
      const urlOf = (t: BrowserTab) => t.url || t.pendingUrl || '';
      const syncable = this.webTabs(live).filter((t) =>
        isSyncableUrl(urlOf(t), ports.extensionOrigin),
      );
      const targetIds = new Set(target.tabs.map((t) => t.id));

      const liveBySaved = new Map<string, number>();
      for (const tab of syncable) {
        const saved = maps.tabs[String(tab.id)];
        if (saved && targetIds.has(saved) && !liveBySaved.has(saved))
          liveBySaved.set(saved, tab.id);
      }
      const pairedIds = () => new Set(liveBySaved.values());
      const restLive = syncable.filter((t) => !pairedIds().has(t.id));
      const restTargets = target.tabs.filter((t) => !liveBySaved.has(t.id));
      matchTabs(restTargets, restLive.map(urlOf)).forEach((saved, i) => {
        if (saved) liveBySaved.set(saved, (restLive[i] as BrowserTab).id);
      });

      const paired = pairedIds();
      const toRemove = syncable.filter((t) => !paired.has(t.id)).map((t) => t.id);
      for (const t of target.tabs) {
        if (liveBySaved.has(t.id)) continue;
        try {
          const created = await tabs.create({ windowId, url: t.url, active: false });
          liveBySaved.set(t.id, created.id);
        } catch {
          // The tab will be missing; the next capture reflects the window.
        }
      }
      if (toRemove.length > 0) {
        // Never close the last tab (that would close the window).
        if (toRemove.length === live.length)
          await tabs.create({ windowId, active: true }).catch(() => undefined);
        await tabs.remove(toRemove).catch(() => undefined);
      }
      for (const id of toRemove) delete maps.tabs[String(id)];

      const urls = new Map(syncable.map((t) => [t.id, urlOf(t)]));
      for (const t of target.tabs) {
        const liveId = liveBySaved.get(t.id);
        if (liveId !== undefined) maps.tabs[String(liveId)] = t.id;
        if (liveId !== undefined && urls.has(liveId) && urls.get(liveId) !== t.url) {
          await tabs.update(liveId, { url: t.url }).catch(() => undefined);
        }
      }

      await this.applyShape(windowId, target, liveBySaved, maps);
      await this.writeMaps(maps);
    });
  }

  /** Applies order, pinned state and groups of `target` when the window differs from it. */
  private async applyShape(
    windowId: number,
    target: WorkspaceSession,
    liveBySaved: Map<string, number>,
    maps: IdMaps,
  ): Promise<void> {
    const { tabs, tabGroups } = this.deps.ports;
    let live: BrowserTab[];
    let groups: BrowserTabGroup[];
    try {
      [live, groups] = await Promise.all([tabs.query({ windowId }), tabGroups.query(windowId)]);
    } catch {
      return;
    }
    const byId = new Map(live.map((t) => [t.id, t]));
    const members = target.tabs
      .map((t) => ({ saved: t, live: byId.get(liveBySaved.get(t.id) ?? -1) }))
      .filter((m): m is { saved: SavedTab; live: BrowserTab } => m.live !== undefined);
    const liveOrder = [...members].sort((a, b) => a.live.index - b.live.index);
    const savedGroupOf = (tab: BrowserTab) =>
      tab.groupId >= 0 ? (maps.groups[String(tab.groupId)] ?? null) : null;
    const sameShape =
      liveOrder.every((m, i) => m === members[i]) &&
      members.every(
        (m) => m.live.pinned === m.saved.pinned && savedGroupOf(m.live) === m.saved.groupId,
      );

    if (!sameShape) {
      const grouped = members.filter((m) => m.live.groupId >= 0).map((m) => m.live.id);
      if (grouped.length > 0) await tabs.ungroup(grouped).catch(() => undefined);
      for (const m of members) {
        if (m.live.pinned !== m.saved.pinned) {
          await tabs.update(m.live.id, { pinned: m.saved.pinned }).catch(() => undefined);
        }
      }
      const launcherOffset = live.some((t) => this.isLauncherTab(t) && t.pinned) ? 1 : 0;
      for (const [i, m] of members.entries()) {
        await tabs.move(m.live.id, launcherOffset + i).catch(() => undefined);
      }
      for (const key of Object.keys(maps.groups)) {
        if (groups.some((g) => String(g.id) === key)) delete maps.groups[key];
      }
      for (const group of target.groups) {
        const ids = members
          .filter((m) => m.saved.groupId === group.id && !m.saved.pinned)
          .map((m) => m.live.id);
        if (ids.length === 0) continue;
        try {
          const liveGroup = await tabs.group(ids, { windowId });
          await tabGroups.update(liveGroup, {
            title: group.title,
            color: group.color,
            collapsed: group.collapsed,
          });
          maps.groups[String(liveGroup)] = group.id;
        } catch {
          // Groups unsupported or failed: tabs stay ungrouped.
        }
      }
      return;
    }
    for (const group of target.groups) {
      const liveGroup = groups.find((g) => maps.groups[String(g.id)] === group.id);
      if (
        liveGroup &&
        (liveGroup.title !== group.title ||
          liveGroup.color !== group.color ||
          liveGroup.collapsed !== group.collapsed)
      ) {
        await tabGroups
          .update(liveGroup.id, {
            title: group.title,
            color: group.color,
            collapsed: group.collapsed,
          })
          .catch(() => undefined);
      }
    }
  }

  scheduleCapture(windowId: number): void {
    if (windowId < 0 || this.paused.has(windowId)) return;
    this.captures.schedule(String(windowId), () => this.capture(windowId));
  }

  hasPendingWork(): boolean {
    return this.captures.hasPendingWork();
  }

  /** Runs all scheduled captures now and waits for every in-flight capture. */
  flush(): Promise<void> {
    return this.captures.flush();
  }

  async capture(windowId: number): Promise<void> {
    if (this.paused.has(windowId)) return;
    const { ports, repo, clock } = this.deps;
    await this.tabMutex.run(async () => {
      const state = await repo.read();
      const wsId = state.device.bindings[String(windowId)];
      const ws = wsId ? state.workspaces[wsId] : undefined;
      if (!wsId || !ws) return;
      let live: BrowserTab[];
      let groups: BrowserTabGroup[];
      try {
        // tabs.query on a closed window returns [] instead of failing: never save that.
        await ports.windows.get(windowId);
        [live, groups] = await Promise.all([
          ports.tabs.query({ windowId }),
          ports.tabGroups.query(windowId),
        ]);
      } catch {
        return;
      }
      const maps = await this.readMaps();
      const session = this.collect(live, groups, ws, maps);
      await repo.mutate((s) =>
        s.device.bindings[String(windowId)] === wsId && s.workspaces[wsId]
          ? { ...s, workspaces: replaceSession(s.workspaces, wsId, session, clock.now()) }
          : s,
      );
      await this.writeMaps(maps);
    });
  }

  // ---- browser event handlers ----

  async onWindowRemoved(windowId: number): Promise<void> {
    await this.deps.repo.mutate((s) => withoutWindow(s, windowId));
  }

  async onTabRemoved(
    tabId: number,
    info: { windowId: number; isWindowClosing: boolean },
  ): Promise<void> {
    if (info.isWindowClosing) return;
    await this.tabMutex.run(async () => {
      const maps = await this.readMaps();
      if (String(tabId) in maps.tabs) {
        delete maps.tabs[String(tabId)];
        await this.writeMaps(maps);
      }
    });
    this.scheduleCapture(info.windowId);
  }
}
