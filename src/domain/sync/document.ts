import { normalizeSession } from '../tabs';
import type { Workspace, WorkspaceMap } from '../types';

/** Longer icon values in a document are dropped (raw values are kept for newer versions). */
const MAX_ICON_LENGTH = 64;

/** Tombstones older than this are dropped. */
export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type Tombstones = Record<string, number>;

export interface SyncWorkspace extends Workspace {
  /** Tabs removed since they were last synced: tab id -> removal time. */
  removedTabs: Tombstones;
}

/** Provider-independent shared document (format 1). Device data is never included. */
export interface SyncDoc {
  format: 1;
  workspaces: Record<string, SyncWorkspace>;
  /** Deleted workspaces: workspace id -> deletion time. */
  deleted: Tombstones;
  /**
   * Who wrote the document (set by v1.4.1+ when writing). Versions without it drop it, so a
   * document without a writer was written by an older version. Ignored by comparisons.
   */
  writer?: SyncWriter;
}

export interface SyncWriter {
  version: string;
  at: number;
}

export function emptyDoc(): SyncDoc {
  return { format: 1, workspaces: {}, deleted: {} };
}

function prune(tombstones: Tombstones, now: number): Tombstones {
  return Object.fromEntries(
    Object.entries(tombstones).filter(([, at]) => now - at <= TOMBSTONE_TTL_MS),
  );
}

/**
 * Builds the document for local workspaces. Workspaces and tabs present in `base` (the last
 * synced document) but missing locally become tombstones dated `now`; existing tombstones keep
 * their time; expired ones are dropped.
 */
export function toSyncDoc(workspaces: WorkspaceMap, base: SyncDoc | null, now: number): SyncDoc {
  const deleted: Tombstones = { ...(base?.deleted ?? {}) };
  for (const id of Object.keys(base?.workspaces ?? {})) {
    if (!workspaces[id] && deleted[id] === undefined) deleted[id] = now;
  }
  const result: Record<string, SyncWorkspace> = {};
  for (const ws of Object.values(workspaces)) {
    const baseWs = base?.workspaces[ws.id];
    const removedTabs: Tombstones = { ...(baseWs?.removedTabs ?? {}) };
    const present = new Set(ws.tabs.map((t) => t.id));
    for (const tab of baseWs?.tabs ?? []) {
      if (!present.has(tab.id) && removedTabs[tab.id] === undefined) removedTabs[tab.id] = now;
    }
    for (const id of present) delete removedTabs[id];
    result[ws.id] = { ...structuredClone(ws), removedTabs: prune(removedTabs, now) };
  }
  return { format: 1, workspaces: result, deleted: prune(deleted, now) };
}

/** Drops expired tombstones from a document. */
export function pruneDoc(doc: SyncDoc, now: number): SyncDoc {
  const workspaces: Record<string, SyncWorkspace> = {};
  for (const [id, ws] of Object.entries(doc.workspaces)) {
    workspaces[id] = { ...ws, removedTabs: prune(ws.removedTabs, now) };
  }
  return { format: 1, workspaces, deleted: prune(doc.deleted, now) };
}

/** Local workspaces described by a document (normalized; tombstones dropped). */
export function fromSyncDoc(doc: SyncDoc): WorkspaceMap {
  const map: Record<string, Workspace> = {};
  for (const ws of Object.values(doc.workspaces)) {
    if (doc.deleted[ws.id] !== undefined) continue;
    const { removedTabs: _removed, icon: rawIcon, ...rest } = ws;
    const icon =
      typeof rawIcon === 'string' && rawIcon.length <= MAX_ICON_LENGTH ? rawIcon : undefined;
    map[ws.id] = {
      ...rest,
      ...(icon === undefined ? {} : { icon }),
      ...normalizeSession({ tabs: rest.tabs, groups: rest.groups }),
    };
  }
  return map;
}

/** Content equality of two documents (key order independent). */
export function sameDoc(a: SyncDoc, b: SyncDoc): boolean {
  const { writer: _a, ...restA } = a;
  const { writer: _b, ...restB } = b;
  return canonical(restA) === canonical(restB);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
}

/** Content equality of two workspace maps (key order independent). */
export function sameWorkspaces(a: WorkspaceMap, b: WorkspaceMap): boolean {
  return canonical(a) === canonical(b);
}
