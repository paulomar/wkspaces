/** A tab saved inside a workspace. `id` is stable for the lifetime of the tab entry. */
export interface SavedTab {
  id: string;
  url: string;
  title: string;
}

/** Shared workspace content. Contains no device-specific data (e.g. window IDs). */
export interface Workspace {
  id: string;
  name: string;
  /** `#RRGGBB` */
  color: string;
  /** Fractional-index key that defines list order. */
  sortKey: string;
  tabs: SavedTab[];
  createdAt: number;
  updatedAt: number;
}

export type WorkspaceMap = Readonly<Record<string, Workspace>>;

export class DomainError extends Error {
  constructor(
    public readonly code: 'invalid-name' | 'invalid-color' | 'not-found' | 'invalid-order',
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DomainError';
  }
}
