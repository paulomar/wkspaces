import { defaultColorFor, normalizeColor } from '../colors';
import { normalizeIcon } from '../icons';
import { isValidSortKey, keyBetween } from '../sort-key';
import { normalizeSession } from '../tabs';
import {
  DomainError,
  isGroupColor,
  type SavedGroup,
  type SavedTab,
  type Workspace,
  type WorkspaceMap,
} from '../types';
import { isSyncableUrl } from '../url';
import { normalizeName, sortedWorkspaces } from '../workspaces';

export const EXPORT_FORMAT = 'openworkspaces-export';
export const EXPORT_VERSION = 1;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  workspaces: Workspace[];
}

export function exportWorkspaces(workspaces: WorkspaceMap, now: number): ExportFile {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date(now).toISOString(),
    workspaces: sortedWorkspaces(workspaces).map((ws) => structuredClone(ws)),
  };
}

export function exportFileName(now: number): string {
  return `openworkspaces-${new Date(now).toISOString().slice(0, 10)}.json`;
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

function invalid(message: string): never {
  throw new DomainError('invalid-file', message);
}

function sanitizeTab(
  raw: unknown,
  wsId: string,
  index: number,
  extensionOrigin: string,
): SavedTab | null {
  if (!isObject(raw)) return null;
  const url = str(raw.url);
  if (!url || !isSyncableUrl(url, extensionOrigin)) return null;
  return {
    id: str(raw.id) ?? `${wsId}-tab-${index}`,
    url,
    title: typeof raw.title === 'string' ? raw.title : url,
    pinned: raw.pinned === true,
    groupId: str(raw.groupId),
  };
}

function sanitizeGroup(raw: unknown): SavedGroup | null {
  if (!isObject(raw)) return null;
  const id = str(raw.id);
  if (!id) return null;
  return {
    id,
    title: typeof raw.title === 'string' ? raw.title : '',
    color: isGroupColor(raw.color) ? raw.color : 'grey',
    collapsed: raw.collapsed === true,
  };
}

/**
 * Parses and sanitizes an export file. Throws `invalid-file` when the content is not an
 * OpenWorkspaces export; drops unsupported tabs and replaces invalid colors by defaults.
 */
export function parseExport(json: string, extensionOrigin: string, now: number): WorkspaceMap {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    invalid('The file is not valid JSON');
  }
  if (!isObject(data) || data.format !== EXPORT_FORMAT || !Array.isArray(data.workspaces)) {
    invalid('The file is not an OpenWorkspaces export');
  }
  if (data.version !== EXPORT_VERSION)
    invalid(`Unsupported export version ${String(data.version)}`);

  const result: Record<string, Workspace> = {};
  let lastKey: string | null = null;
  data.workspaces.forEach((raw, index) => {
    if (!isObject(raw)) invalid(`Workspace ${index + 1} is invalid`);
    const id = str(raw.id);
    const name = typeof raw.name === 'string' ? normalizeName(raw.name) : null;
    if (!id || !name) invalid(`Workspace ${index + 1} has no id or name`);
    if (result[id]) return;
    const tabs = (Array.isArray(raw.tabs) ? raw.tabs : [])
      .map((t, i) => sanitizeTab(t, id, i, extensionOrigin))
      .filter((t): t is SavedTab => t !== null);
    const groups = (Array.isArray(raw.groups) ? raw.groups : [])
      .map(sanitizeGroup)
      .filter((g): g is SavedGroup => g !== null);
    const sortKey =
      typeof raw.sortKey === 'string' && isValidSortKey(raw.sortKey)
        ? raw.sortKey
        : keyBetween(lastKey, null);
    lastKey = sortKey > (lastKey ?? '') ? sortKey : lastKey;
    const icon = normalizeIcon(raw.icon);
    result[id] = {
      id,
      name,
      color:
        (typeof raw.color === 'string' ? normalizeColor(raw.color) : null) ??
        defaultColorFor(index),
      ...(icon === undefined ? {} : { icon }),
      sortKey,
      ...normalizeSession({ tabs, groups }),
      createdAt: num(raw.createdAt, now),
      updatedAt: num(raw.updatedAt, now),
    };
  });
  return result;
}
