import { sortedWorkspaces } from '../domain/workspaces';
import type { LauncherView, WorkspaceStatus } from '../shared/messages';
import type { AppState } from '../storage/schema';

/** Builds the launcher view model for the window the launcher was opened from. */
export function buildView(
  state: AppState,
  windowId: number,
  liveWindowIds: ReadonlySet<number>,
  status: LauncherView['status'] = 'ok',
  pending: ReadonlySet<string> = new Set(),
): LauncherView {
  const openWindowByWs = new Map<string, number>();
  for (const [winId, wsId] of Object.entries(state.device.bindings)) {
    if (liveWindowIds.has(Number(winId))) openWindowByWs.set(wsId, Number(winId));
  }
  const currentWorkspaceId = liveWindowIds.has(windowId)
    ? (state.device.bindings[String(windowId)] ?? null)
    : null;
  return {
    status,
    currentWorkspaceId,
    settings: state.device.settings,
    workspaces: sortedWorkspaces(state.workspaces).map((ws) => {
      const openIn = openWindowByWs.get(ws.id);
      const wsStatus: WorkspaceStatus =
        openIn === undefined ? 'closed' : openIn === windowId ? 'current' : 'open';
      return {
        id: ws.id,
        name: ws.name,
        color: ws.color,
        tabCount: ws.tabs.length,
        status: wsStatus,
        updateAvailable: pending.has(ws.id) && openIn !== undefined,
      };
    }),
  };
}
