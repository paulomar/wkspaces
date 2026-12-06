import type { GroupColor } from '../domain/types';
import type { Settings } from '../storage/schema';

export type WorkspaceStatus = 'current' | 'open' | 'closed';

export interface WorkspaceView {
  id: string;
  name: string;
  color: string;
  tabCount: number;
  status: WorkspaceStatus;
}

export interface LauncherView {
  status: 'ok' | 'future-version';
  workspaces: WorkspaceView[];
  currentWorkspaceId: string | null;
  settings: Settings;
}

export interface EditorTab {
  id: string;
  url: string;
  title: string;
  pinned: boolean;
  groupTitle: string | null;
  groupColor: GroupColor | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export interface WorkspaceTabsView {
  id: string;
  name: string;
  color: string;
  /** False when the workspace is open: its window is the source of truth. */
  editable: boolean;
  tabs: EditorTab[];
}

/** Request/response contract of every command handled by the service worker. */
export interface CommandMap {
  'view.get': { req: { windowId: number }; res: LauncherView };
  'workspace.create': { req: { name: string; windowId: number }; res: { id: string } };
  'workspace.rename': { req: { id: string; name: string }; res: null };
  'workspace.recolor': { req: { id: string; color: string }; res: null };
  'workspace.delete': { req: { id: string }; res: null };
  'workspace.open': { req: { id: string; windowId: number; fromLauncherTab: boolean }; res: null };
  'launcher.dismiss': { req: { windowId: number }; res: null };
  'settings.update': { req: Partial<Settings>; res: Settings };
  'workspace.close': { req: { id: string }; res: null };
  'workspace.tabs.get': { req: { id: string }; res: WorkspaceTabsView };
  'workspace.tabs.remove': { req: { id: string; tabId: string }; res: null };
  'workspace.tabs.move': {
    req: { id: string; tabId: string; direction: 'up' | 'down' };
    res: null;
  };
  'tab.openHere': { req: { url: string; windowId: number }; res: null };
  'tab.moveToWorkspace': { req: { tabId: number; workspaceId: string }; res: null };
}

export type CommandName = keyof CommandMap;

export const COMMAND_CHANNEL = 'ow.command';

export interface CommandMessage<K extends CommandName = CommandName> {
  channel: typeof COMMAND_CHANNEL;
  name: K;
  payload: CommandMap[K]['req'];
}

export interface CommandError {
  code: string;
  message: string;
}

export type CommandResponse<K extends CommandName = CommandName> =
  { ok: true; data: CommandMap[K]['res'] } | { ok: false; error: CommandError };

export function isCommandMessage(value: unknown): value is CommandMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { channel?: unknown }).channel === COMMAND_CHANNEL &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}
