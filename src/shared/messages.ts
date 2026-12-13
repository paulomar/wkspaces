import type { GroupColor } from '../domain/types';
import type { Settings } from '../storage/schema';

export type WorkspaceStatus = 'current' | 'open' | 'closed';

export interface WorkspaceView {
  id: string;
  name: string;
  color: string;
  /** Stored icon value (`domain/icons.ts`), null = the app icon. */
  icon: string | null;
  tabCount: number;
  status: WorkspaceStatus;
  /** Remote changes wait for confirmation (confirm-before-apply mode). */
  updateAvailable: boolean;
}

export interface LauncherView {
  status: 'ok' | 'future-version';
  workspaces: WorkspaceView[];
  currentWorkspaceId: string | null;
  settings: Settings;
  /** Syncable tabs a new workspace would adopt from this window (0 when it is bound). */
  importableTabCount: number;
  /** Syncing is paused until the user signs in to Google again. */
  signInNeeded: boolean;
}

/** Where a new workspace lives: adopt the current window (and its tabs) or a new window. */
export type CreatePlacement = 'adopt' | 'new-window';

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
  icon: string | null;
  /** False when the workspace is open: its window is the source of truth. */
  editable: boolean;
  tabs: EditorTab[];
}

export type SnapshotReason = 'manual' | 'sync' | 'import' | 'restore' | 'replace' | 'delete';

/** Backups kept per kind (oldest removed first). */
export const MAX_AUTO_SNAPSHOTS = 10;
export const MAX_MANUAL_SNAPSHOTS = 10;

export interface SnapshotInfo {
  id: string;
  createdAt: number;
  reason: SnapshotReason;
  workspaceCount: number;
}

export type FirstSyncMode = 'merge' | 'replace-local' | 'upload-local';

export interface SyncStatus {
  /** A client ID is available (from the build or settings). */
  clientIdAvailable: boolean;
  /** Client ID entered in settings (the build's own is not exposed). */
  clientId: string | null;
  connected: boolean;
  /** Signed in, waiting for the first-connect choice. */
  awaitingChoice: boolean;
  account: { email: string; name: string } | null;
  lastSyncAt: number | null;
  lastError: string | null;
  authRequired: boolean;
  liveApply: boolean;
  pending: string[];
  /** When a browser with an older version last wrote the sync document (shown for 24 h). */
  olderDeviceSeenAt: number | null;
}

export type CompanionState =
  | 'off'
  /** Turned on, but the browser permission is missing. */
  | 'permission'
  | 'connecting'
  | 'connected'
  /** The user turned the app off, or quit it, for all browsers. */
  | 'app-off'
  | 'app-quit'
  /** The app is not installed. */
  | 'not-found'
  /** The app is too old for this extension, or the other way around. */
  | 'update-app'
  | 'update-extension'
  /** The app ended several times in a row; the user can try again. */
  | 'failed';

export interface CompanionStatus {
  state: CompanionState;
  /** Version of the connected app. */
  version: string | null;
  /** What the browser or the app said when the connection failed. */
  reason: string | null;
}

/** Request/response contract of every command handled by the service worker. */
export interface CommandMap {
  'view.get': { req: { windowId: number }; res: LauncherView };
  'workspace.create': {
    req: { name: string; windowId: number; placement?: CreatePlacement };
    res: { id: string };
  };
  'workspace.rename': { req: { id: string; name: string }; res: null };
  'workspace.recolor': { req: { id: string; color: string }; res: null };
  /** Sets the icon (`domain/icons.ts` grammar); null or `app` = the app icon. */
  'workspace.setIcon': { req: { id: string; icon: string | null }; res: null };
  'workspace.delete': { req: { id: string }; res: null };
  /** Deletes several workspaces after taking an automatic backup. */
  'workspace.deleteMany': { req: { ids: string[] }; res: null };
  /** Moves a workspace right before `beforeId` in the manual order (null = to the end). */
  'workspace.move': { req: { id: string; beforeId: string | null }; res: null };
  'workspace.open': { req: { id: string; windowId: number; fromLauncherTab: boolean }; res: null };
  'launcher.dismiss': { req: { windowId: number }; res: null };
  'settings.update': { req: Partial<Settings>; res: Settings };
  /** State of the taskbar companion; looks for a missing app again (`retry`: also after failures). */
  'companion.check': { req: { retry?: boolean }; res: CompanionStatus };
  /**
   * Turns the companion on. After the first permission the extension restarts itself to use it, and
   * the settings page opens again in `windowId`.
   */
  'companion.enable': { req: { windowId: number }; res: { restarting: boolean } };
  'workspace.close': { req: { id: string }; res: null };
  'workspace.tabs.get': { req: { id: string }; res: WorkspaceTabsView };
  'workspace.tabs.remove': { req: { id: string; tabId: string }; res: null };
  'workspace.tabs.move': {
    req: { id: string; tabId: string; direction: 'up' | 'down' };
    res: null;
  };
  'tab.openHere': { req: { url: string; windowId: number }; res: null };
  'tab.moveToWorkspace': { req: { tabId: number; workspaceId: string }; res: null };
  'import.open': { req: { windowId: number }; res: null };
  'snapshot.list': {
    req: Record<string, never>;
    /** Backups, newest first, and the storage they use on this device. */
    res: { snapshots: SnapshotInfo[]; bytesInUse: number };
  };
  'snapshot.create': { req: Record<string, never>; res: SnapshotInfo };
  'snapshot.restore': { req: { id: string }; res: null };
  'data.export': { req: Record<string, never>; res: { fileName: string; json: string } };
  'data.import': {
    req: { json: string; mode: 'merge' | 'replace' };
    res: { changed: boolean; workspaceCount: number };
  };
  /** Shows a section of the settings page. */
  'settings.open': { req: { windowId: number; section: 'taskbar' | 'sync' }; res: null };
  'sync.status.get': { req: Record<string, never>; res: SyncStatus };
  'sync.config.set': {
    req: { clientId?: string | null; endpoint?: string | null; liveApply?: boolean };
    res: SyncStatus;
  };
  'sync.connect': { req: Record<string, never>; res: { needsChoice: boolean } };
  'sync.connect.complete': { req: { mode: FirstSyncMode }; res: null };
  'sync.now': { req: Record<string, never>; res: null };
  'sync.disconnect': { req: Record<string, never>; res: null };
  'sync.reauthorize': { req: Record<string, never>; res: null };
  'sync.applyPending': { req: { id: string }; res: null };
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
