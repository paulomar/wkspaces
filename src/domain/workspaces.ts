import { defaultColorFor, normalizeColor } from './colors';
import { keyBetween } from './sort-key';
import { DomainError, type SavedTab, type Workspace, type WorkspaceMap } from './types';

export const MAX_NAME_LENGTH = 100;

/** Trims and validates a workspace name. Returns null when the result is empty. */
export function normalizeName(raw: string): string | null {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_NAME_LENGTH);
}

export function sortedWorkspaces(map: WorkspaceMap): Workspace[] {
  return Object.values(map).sort((a, b) =>
    a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : a.id < b.id ? -1 : 1,
  );
}

export function filterWorkspaces<T extends { name: string }>(
  list: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...list];
  return list.filter((ws) => ws.name.toLowerCase().includes(needle));
}

function requireWorkspace(map: WorkspaceMap, id: string): Workspace {
  const ws = map[id];
  if (!ws) throw new DomainError('not-found', `Workspace ${id} not found`);
  return ws;
}

export interface CreateWorkspaceInput {
  id: string;
  name: string;
  tabs: SavedTab[];
  now: number;
  color?: string;
}

export function createWorkspace(map: WorkspaceMap, input: CreateWorkspaceInput): WorkspaceMap {
  const name = normalizeName(input.name);
  if (!name) throw new DomainError('invalid-name', 'Workspace name must not be empty');
  const color =
    input.color === undefined
      ? defaultColorFor(Object.keys(map).length)
      : normalizeColor(input.color);
  if (!color) throw new DomainError('invalid-color');
  const last = sortedWorkspaces(map).at(-1);
  const workspace: Workspace = {
    id: input.id,
    name,
    color,
    sortKey: keyBetween(last?.sortKey ?? null, null),
    tabs: input.tabs.map((t) => ({ ...t })),
    createdAt: input.now,
    updatedAt: input.now,
  };
  return { ...map, [workspace.id]: workspace };
}

/** Renames a workspace. Blank names keep the previous name (returns the same map). */
export function renameWorkspace(
  map: WorkspaceMap,
  id: string,
  rawName: string,
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  const name = normalizeName(rawName);
  if (!name || name === ws.name) return map;
  return { ...map, [id]: { ...ws, name, updatedAt: now } };
}

export function recolorWorkspace(
  map: WorkspaceMap,
  id: string,
  rawColor: string,
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  const color = normalizeColor(rawColor);
  if (!color) throw new DomainError('invalid-color', `Invalid color ${rawColor}`);
  if (color === ws.color) return map;
  return { ...map, [id]: { ...ws, color, updatedAt: now } };
}

export function deleteWorkspace(map: WorkspaceMap, id: string): WorkspaceMap {
  if (!map[id]) return map;
  const next = { ...map };
  delete next[id];
  return next;
}

function sameTabs(a: readonly SavedTab[], b: readonly SavedTab[]): boolean {
  return (
    a.length === b.length &&
    a.every((t, i) => t.id === b[i]?.id && t.url === b[i]?.url && t.title === b[i]?.title)
  );
}

/** Replaces the saved tabs. Returns the same map when nothing changed (avoids needless writes). */
export function replaceTabs(
  map: WorkspaceMap,
  id: string,
  tabs: SavedTab[],
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  if (sameTabs(ws.tabs, tabs)) return map;
  return { ...map, [id]: { ...ws, tabs: tabs.map((t) => ({ ...t })), updatedAt: now } };
}

/**
 * Moves a workspace to sit right before `beforeId` (or to the end when null),
 * assigning a new sortKey between its new neighbors.
 */
export function moveWorkspace(
  map: WorkspaceMap,
  id: string,
  beforeId: string | null,
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  if (beforeId === id) throw new DomainError('invalid-order');
  const others = sortedWorkspaces(map).filter((w) => w.id !== id);
  const index = beforeId === null ? others.length : others.findIndex((w) => w.id === beforeId);
  if (index < 0) throw new DomainError('not-found', `Workspace ${beforeId} not found`);
  const prev = others[index - 1]?.sortKey ?? null;
  const next = others[index]?.sortKey ?? null;
  return { ...map, [id]: { ...ws, sortKey: keyBetween(prev, next), updatedAt: now } };
}
