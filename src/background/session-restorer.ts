import { urlSimilarity } from '../domain/tabs';
import { isSyncableUrl } from '../domain/url';
import type { BrowserPorts, BrowserWindow } from '../ports/browser';
import type { Clock } from '../shared/env';
import type { Repository } from '../storage/repository';
import { Debouncer } from './debouncer';
import type { LauncherTabManager } from './launcher-tabs';
import { readMarker } from './launcher-marker';
import type { WindowBinder } from './window-binder';

export const SIMILARITY_THRESHOLD = 0.8;
/** How long after browser startup restored windows may still be matched by their tabs. */
export const STARTUP_WINDOW_MS = 60_000;

export interface SessionRestorerDeps {
  repo: Repository;
  ports: BrowserPorts;
  binder: WindowBinder;
  launcher: LauncherTabManager;
  clock: Clock;
  heuristicDelayMs?: number;
}

/** Re-associates windows restored by the browser with their workspaces. */
export class SessionRestorer {
  private startupUntil = 0;
  private readonly heuristic: Debouncer;

  constructor(private readonly deps: SessionRestorerDeps) {
    this.heuristic = new Debouncer(deps.heuristicDelayMs ?? 2000);
  }

  private async normalWindows(onlyIds?: number[]): Promise<BrowserWindow[]> {
    const all = await this.deps.ports.windows.getAll(true);
    return all.filter((w) => w.type === 'normal' && (!onlyIds || onlyIds.includes(w.id)));
  }

  /**
   * Binds windows whose launcher tab marker names an existing workspace that is not open in
   * another window. Markers that cannot be honored are cleared.
   */
  async rebindByMarkers(onlyWindowIds?: number[]): Promise<void> {
    const { repo, binder, launcher } = this.deps;
    for (const win of await this.normalWindows(onlyWindowIds)) {
      const launcherTab = (win.tabs ?? []).find(
        (t) => launcher.isLauncherTab(t) && readMarker(launcher.launcherTabUrl(t)),
      );
      if (!launcherTab) continue;
      const wsId = readMarker(launcher.launcherTabUrl(launcherTab)) as string;
      const state = await repo.read();
      if (state.device.bindings[String(win.id)] === wsId) continue;
      const openElsewhere = (await binder.liveBindings()).get(wsId);
      if (!state.workspaces[wsId] || (openElsewhere !== undefined && openElsewhere !== win.id)) {
        await launcher.clearMarker(launcherTab);
        continue;
      }
      await binder.bindExisting(win.id, wsId);
    }
  }

  /**
   * Binds unbound windows to unbound workspaces whose saved URLs match with similarity >= 0.8,
   * only when the best match is unique. Pairs are assigned greedily by descending score.
   */
  async rebindByTabs(): Promise<void> {
    const { repo, binder, ports } = this.deps;
    const state = await repo.read();
    const liveBindings = await binder.liveBindings();
    const boundWindows = new Set(liveBindings.values());
    const windows = (await this.normalWindows()).filter((w) => !boundWindows.has(w.id));
    const workspaces = Object.values(state.workspaces).filter(
      (ws) => !liveBindings.has(ws.id) && ws.tabs.length > 0,
    );

    const candidates: { windowId: number; wsId: string; score: number }[] = [];
    for (const win of windows) {
      const urls = (win.tabs ?? [])
        .map((t) => t.url || t.pendingUrl || '')
        .filter((u) => isSyncableUrl(u, ports.extensionOrigin));
      const scored = workspaces
        .map((ws) => ({
          wsId: ws.id,
          score: urlSimilarity(
            urls,
            ws.tabs.map((t) => t.url),
          ),
        }))
        .filter((c) => c.score >= SIMILARITY_THRESHOLD)
        .sort((a, b) => b.score - a.score);
      const [best, second] = scored;
      if (best && (!second || second.score < best.score))
        candidates.push({ windowId: win.id, ...best });
    }
    // A workspace claimed equally by two windows is ambiguous: skip it.
    const claims = new Map<string, number[]>();
    for (const c of candidates) claims.set(c.wsId, [...(claims.get(c.wsId) ?? []), c.score]);
    candidates.sort((a, b) => b.score - a.score);
    const used = new Set<string>();
    for (const c of candidates) {
      const scores = (claims.get(c.wsId) ?? []).filter((s) => s === c.score);
      if (used.has(c.wsId) || scores.length > 1) continue;
      used.add(c.wsId);
      await binder.bindExisting(c.windowId, c.wsId);
    }
  }

  // ---- events ----

  onStartup(): void {
    this.startupUntil = this.deps.clock.now() + STARTUP_WINDOW_MS;
    this.scheduleHeuristic();
  }

  onWindowCreated(): void {
    if (this.deps.clock.now() <= this.startupUntil) this.scheduleHeuristic();
  }

  private scheduleHeuristic(): void {
    this.heuristic.schedule('startup', async () => {
      await this.rebindByMarkers();
      await this.rebindByTabs();
    });
  }

  hasPendingWork(): boolean {
    return this.heuristic.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.heuristic.flush();
  }
}
