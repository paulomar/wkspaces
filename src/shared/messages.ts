import type { GroupColor } from '../domain/types';
import type { Settings } from '../storage/schema';

export type WorkspaceStatus = 'current' | 'open' | 'closed';

export interface WorkspaceView {
  id: string;
  name: string;
  color: string;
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

export interface ImportCandidate {
  windowId: number;
  /** Number of web (syncable) tabs. */
  tabCount: number;
  /** First web tabs, for the preview. */
  tabs: { title: string; url: string }[];
  importable: boolean;
  suggestedName: string;
  /** A closed workspace with the same pages (similarity >= 80%). */
  similar: { id: string; name: string } | null;
  isCurrentWindow: boolean;
  /** Opened while watching (guided capture). */
  watched: boolean;
  /** False while a watched window is still loading its tabs. */
  settled: boolean;
}

export interface ImportView {
  watching: { until: number } | null;
  candidates: ImportCandidate[];
}

export type SnapshotReason = 'manual' | 'sync' | 'import' | 'restore' | 'replace';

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
  'import.view.get': { req: { windowId: number }; res: ImportView };
  'import.window': {
    req: { windowId: number; name: string; color?: string; closeAfter: boolean };
    res: { id: string };
  };
  'import.update': {
    req: { windowId: number; workspaceId: string; closeAfter: boolean };
    res: null;
  };
  'import.watch.start': { req: { ownerTabId: number }; res: null };
  'import.watch.stop': { req: Record<string, never>; res: null };
  'import.open': { req: { windowId: number }; res: null };
  'snapshot.list': { req: Record<string, never>; res: SnapshotInfo[] };
  'snapshot.create': { req: Record<string, never>; res: SnapshotInfo };
  'snapshot.restore': { req: { id: string }; res: null };
  'data.export': { req: Record<string, never>; res: { fileName: string; json: string } };
  'data.import': {
    req: { json: string; mode: 'merge' | 'replace' };
    res: { changed: boolean; workspaceCount: number };
  };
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
