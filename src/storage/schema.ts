import type { WorkspaceMap, WorkspaceSort } from '../domain/types';

export const CURRENT_SCHEMA_VERSION = 2;

export const KEYS = {
  meta: 'ow.meta',
  workspaces: 'ow.workspaces',
  device: 'ow.device',
} as const;

/** Local keys outside the Repository state (owned by their services). */
export const AUX_KEYS = {
  snapshots: 'ow.snapshots',
  sync: 'ow.sync',
  syncConfig: 'ow.syncConfig',
  /** Settings page to open again after the extension restarted itself. */
  reopenSettings: 'ow.reopenSettings',
  /** Google token on its way through a restart that the extension made itself. */
  carriedToken: 'ow.carriedToken',
} as const;

export const SESSION_KEYS = {
  lastActiveTab: 'ow.lastActiveTab',
  tabIdMap: 'ow.tabIdMap',
  groupIdMap: 'ow.groupIdMap',
  syncToken: 'ow.syncToken',
  /** Window ids, the one used last first. */
  windowOrder: 'ow.windowOrder',
} as const;

export interface Meta {
  schemaVersion: number;
  /** Random identifier of this browser profile installation. */
  deviceId: string;
}

export interface Settings {
  showLauncherTab: boolean;
  /** Order of workspace lists on this device (the manual order itself is synced). */
  workspaceSort: WorkspaceSort;
  /** Names the browser windows in the Windows taskbar through the companion app. */
  taskbarCompanion: boolean;
}

/** Device-only state: never shared with other devices. */
export interface DeviceState {
  /** windowId (as string) -> workspaceId */
  bindings: Record<string, string>;
  settings: Settings;
}

export interface AppState {
  meta: Meta;
  workspaces: WorkspaceMap;
  device: DeviceState;
}

export const DEFAULT_SETTINGS: Settings = {
  showLauncherTab: true,
  workspaceSort: 'manual',
  taskbarCompanion: false,
};

export function emptyState(deviceId: string): AppState {
  return {
    meta: { schemaVersion: CURRENT_SCHEMA_VERSION, deviceId },
    workspaces: {},
    device: { bindings: {}, settings: { ...DEFAULT_SETTINGS } },
  };
}
