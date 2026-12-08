import { defaultColorFor, normalizeColor } from './colors';
import { isValidIcon, normalizeIcon } from './icons';
import { keyBetween } from './sort-key';
import { normalizeSession, sameSession } from './tabs';
import {
  DomainError,
  type SavedGroup,
  type SavedTab,
  type Workspace,
  type WorkspaceMap,
  type WorkspaceSort,
  type WorkspaceSession,
} from './types';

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

const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * Workspaces in display order: the manual (synced) order, or by name ignoring case and accents
 * with numbers compared by value. Ties fall back to the id so the order is deterministic.
 */
export function orderedWorkspaces(map: WorkspaceMap, sort: WorkspaceSort = 'manual'): Workspace[] {
  if (sort === 'manual') return sortedWorkspaces(map);
  const direction = sort === 'name-asc' ? 1 : -1;
  return Object.values(map).sort(
    (a, b) =>
      direction * nameCollator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** Lower-cases and strips accents (diacritics) so "MÚSICA", "música" and "musica" compare equal. */
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function filterWorkspaces<T extends { name: string }>(
  list: readonly T[],
  query: string,
): T[] {
  const needle = foldForSearch(query.trim());
  if (!needle) return [...list];
  return list.filter((ws) => foldForSearch(ws.name).includes(needle));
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
  groups?: SavedGroup[];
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
    ...normalizeSession({ tabs: input.tabs, groups: input.groups ?? [] }),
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

/**
 * Sets the icon (`null` or `app` = the app icon). Invalid values throw `invalid-input`. A reset is
 * stored as an explicit `app` so it syncs (an absent icon means "no information" to the merge);
 * a workspace that never had an icon stays without one. Returns the same map when nothing changes.
 */
export function setWorkspaceIcon(
  map: WorkspaceMap,
  id: string,
  rawIcon: string | null,
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  if (rawIcon !== null && !isValidIcon(rawIcon))
    throw new DomainError('invalid-input', `Invalid icon ${rawIcon}`);
  const icon = (rawIcon === null ? 'app' : normalizeIcon(rawIcon)) as string;
  if (icon === ws.icon || (icon === 'app' && ws.icon === undefined)) return map;
  return { ...map, [id]: { ...ws, icon, updatedAt: now } };
}

export function deleteWorkspace(map: WorkspaceMap, id: string): WorkspaceMap {
  if (!map[id]) return map;
  const next = { ...map };
  delete next[id];
  return next;
}

/**
 * Replaces the saved tabs and groups (normalized). Returns the same map when nothing changed,
 * so that no storage write happens.
 */
export function replaceSession(
  map: WorkspaceMap,
  id: string,
  session: WorkspaceSession,
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  const next = normalizeSession(session);
  if (sameSession(ws, next)) return map;
  return { ...map, [id]: { ...ws, ...next, updatedAt: now } };
}

/** Applies a session edit (pure function of the current session) to a workspace. */
export function editSession(
  map: WorkspaceMap,
  id: string,
  edit: (session: WorkspaceSession) => WorkspaceSession,
  now: number,
): WorkspaceMap {
  const ws = requireWorkspace(map, id);
  return replaceSession(map, id, edit({ tabs: ws.tabs, groups: ws.groups }), now);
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
