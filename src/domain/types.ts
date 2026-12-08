/** Tab group colors supported by every Chromium browser. */
export const GROUP_COLORS = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
] as const;

export type GroupColor = (typeof GROUP_COLORS)[number];

/** A tab saved inside a workspace. `id` is stable for the lifetime of the tab entry. */
export interface SavedTab {
  id: string;
  url: string;
  title: string;
  pinned: boolean;
  /** Saved group id, or null when the tab is not grouped. */
  groupId: string | null;
}

/** A saved tab group. Membership is defined by `SavedTab.groupId`. */
export interface SavedGroup {
  id: string;
  title: string;
  color: GroupColor;
  collapsed: boolean;
}

/** The tabs and groups of a workspace: what a window looks like. */
export interface WorkspaceSession {
  tabs: SavedTab[];
  groups: SavedGroup[];
}

/** Shared workspace content. Contains no device-specific data (e.g. window IDs). */
export interface Workspace extends WorkspaceSession {
  id: string;
  name: string;
  /** `#RRGGBB` */
  color: string;
  /**
   * Icon style and glyph (see `domain/icons.ts`): absent = the app icon in `color`,
   * `badge[:C]` = app icon with a letter/digit badge, `glyph[:C|:s:<symbol>]` = replacement icon.
   */
  icon?: string;
  /** Fractional-index key that defines list order. */
  sortKey: string;
  createdAt: number;
  updatedAt: number;
}

export type WorkspaceMap = Readonly<Record<string, Workspace>>;

/** How workspace lists are ordered on a device: the synced manual order or by name. */
export type WorkspaceSort = 'manual' | 'name-asc' | 'name-desc';
export const WORKSPACE_SORTS: readonly WorkspaceSort[] = ['manual', 'name-asc', 'name-desc'];

export type DomainErrorCode =
  | 'invalid-name'
  | 'invalid-color'
  | 'not-found'
  | 'invalid-order'
  | 'workspace-open'
  | 'not-syncable'
  | 'window-unavailable'
  | 'invalid-file'
  | 'invalid-input'
  | 'sync-failed';

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DomainError';
  }
}

export function isGroupColor(value: unknown): value is GroupColor {
  return typeof value === 'string' && (GROUP_COLORS as readonly string[]).includes(value);
}
