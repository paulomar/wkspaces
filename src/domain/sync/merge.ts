import { normalizeSession } from '../tabs';
import type { SavedGroup, SavedTab } from '../types';
import type { SyncDoc, SyncWorkspace, Tombstones } from './document';

/**
 * Three-way merge of one value: a side equal to the base yields the other side; when both sides
 * changed, `preferLocal` decides (the side whose workspace was updated last).
 */
export function pick3<T>(base: T | undefined, local: T, remote: T, preferLocal: boolean): T {
  if (local === remote) return local;
  if (base !== undefined) {
    if (local === base) return remote;
    if (remote === base) return local;
  }
  return preferLocal ? local : remote;
}

function unionTombstones(a: Tombstones, b: Tombstones): Tombstones {
  const result: Tombstones = { ...a };
  for (const [id, at] of Object.entries(b)) result[id] = Math.max(result[id] ?? at, at);
  return result;
}

function tabChanged(tab: SavedTab, base: SavedTab): boolean {
  return (
    tab.url !== base.url ||
    tab.title !== base.title ||
    tab.pinned !== base.pinned ||
    tab.groupId !== base.groupId
  );
}

/** Whether the relative order of the ids shared with the base differs from the base order. */
function reordered(order: string[], baseOrder: string[]): boolean {
  const inBase = new Set(baseOrder);
  const shared = new Set(order.filter((id) => inBase.has(id)));
  const fromSide = order.filter((id) => shared.has(id));
  const fromBase = baseOrder.filter((id) => shared.has(id));
  return fromSide.some((id, i) => id !== fromBase[i]);
}

/**
 * Merged tab order: the primary order, plus ids only known to the secondary order inserted
 * right after their nearest preceding id that is already placed (at the start otherwise).
 */
export function mergeOrder(primary: string[], secondary: string[], keep: Set<string>): string[] {
  const result = primary.filter((id) => keep.has(id));
  const placed = new Set(result);
  secondary.forEach((id, index) => {
    if (!keep.has(id) || placed.has(id)) return;
    let at = 0;
    for (let j = index - 1; j >= 0; j--) {
      const anchor = result.indexOf(secondary[j] as string);
      if (anchor >= 0) {
        at = anchor + 1;
        break;
      }
    }
    result.splice(at, 0, id);
    placed.add(id);
  });
  return result;
}

function mergeGroups(
  base: SavedGroup[],
  local: SavedGroup[],
  remote: SavedGroup[],
  preferLocal: boolean,
): SavedGroup[] {
  const baseById = new Map(base.map((g) => [g.id, g]));
  const remoteById = new Map(remote.map((g) => [g.id, g]));
  const result: SavedGroup[] = [];
  for (const l of local) {
    const r = remoteById.get(l.id);
    const b = baseById.get(l.id);
    result.push(
      r
        ? {
            id: l.id,
            title: pick3(b?.title, l.title, r.title, preferLocal),
            color: pick3(b?.color, l.color, r.color, preferLocal),
            collapsed: pick3(b?.collapsed, l.collapsed, r.collapsed, preferLocal),
          }
        : l,
    );
  }
  const seen = new Set(local.map((g) => g.id));
  for (const r of remote) if (!seen.has(r.id)) result.push(r);
  return result;
}

/**
 * Merges workspace icons. An absent icon means "no information" (written by a version without
 * icons), so it never overrides the other side; an explicit `app` is a real reset. Raw values are
 * kept as they are, so icons from newer versions survive.
 */
export function mergeIcon(
  base: string | undefined,
  local: string | undefined,
  remote: string | undefined,
  preferLocal: boolean,
): string | undefined {
  if (local === undefined) return remote;
  if (remote === undefined) return local;
  return pick3(base, local, remote, preferLocal);
}

/** Three-way merge of one workspace present on both sides. */
export function mergeWorkspace(
  base: SyncWorkspace | undefined,
  local: SyncWorkspace,
  remote: SyncWorkspace,
): SyncWorkspace {
  const preferLocal = local.updatedAt >= remote.updatedAt;
  const baseTabs = new Map((base?.tabs ?? []).map((t) => [t.id, t]));
  const localTabs = new Map(local.tabs.map((t) => [t.id, t]));
  const remoteTabs = new Map(remote.tabs.map((t) => [t.id, t]));

  // A tab only one side has: removed by the other side (kept if edited since the base), or new.
  const keepSingle = (tab: SavedTab, otherRemoved: Tombstones): boolean => {
    const b = baseTabs.get(tab.id);
    return b ? tabChanged(tab, b) : otherRemoved[tab.id] === undefined;
  };
  const keep = new Set<string>();
  for (const [id, tab] of localTabs) {
    if (remoteTabs.has(id) || keepSingle(tab, remote.removedTabs)) keep.add(id);
  }
  for (const [id, tab] of remoteTabs) {
    if (localTabs.has(id) || keepSingle(tab, local.removedTabs)) keep.add(id);
  }

  const mergedTabs = new Map<string, SavedTab>();
  for (const id of keep) {
    const l = localTabs.get(id);
    const r = remoteTabs.get(id);
    const b = baseTabs.get(id);
    mergedTabs.set(
      id,
      l && r
        ? {
            id,
            url: pick3(b?.url, l.url, r.url, preferLocal),
            title: pick3(b?.title, l.title, r.title, preferLocal),
            pinned: pick3(b?.pinned, l.pinned, r.pinned, preferLocal),
            groupId: pick3(b?.groupId, l.groupId, r.groupId, preferLocal),
          }
        : ((l ?? r) as SavedTab),
    );
  }

  const baseOrder = (base?.tabs ?? []).map((t) => t.id);
  const localOrder = local.tabs.map((t) => t.id);
  const remoteOrder = remote.tabs.map((t) => t.id);
  const localReordered = reordered(localOrder, baseOrder);
  const remoteReordered = reordered(remoteOrder, baseOrder);
  const localFirst = localReordered === remoteReordered ? preferLocal : localReordered;
  const order = localFirst
    ? mergeOrder(localOrder, remoteOrder, keep)
    : mergeOrder(remoteOrder, localOrder, keep);

  const removedTabs = unionTombstones(local.removedTabs, remote.removedTabs);
  for (const id of keep) delete removedTabs[id];

  const session = normalizeSession({
    tabs: order.map((id) => mergedTabs.get(id) as SavedTab),
    groups: mergeGroups(base?.groups ?? [], local.groups, remote.groups, preferLocal),
  });
  const icon = mergeIcon(base?.icon, local.icon, remote.icon, preferLocal);
  return {
    id: local.id,
    name: pick3(base?.name, local.name, remote.name, preferLocal),
    color: pick3(base?.color, local.color, remote.color, preferLocal),
    ...(icon === undefined ? {} : { icon }),
    sortKey: pick3(base?.sortKey, local.sortKey, remote.sortKey, preferLocal),
    ...session,
    createdAt: Math.min(local.createdAt, remote.createdAt),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    removedTabs,
  };
}

/**
 * Merges local and remote documents against the last synced base (null on first connection).
 * Deleted workspaces stay deleted; workspaces known to one side only are kept.
 */
export function mergeDocs(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc): SyncDoc {
  const deleted = unionTombstones(local.deleted, remote.deleted);
  const workspaces: Record<string, SyncWorkspace> = {};
  const ids = new Set([...Object.keys(local.workspaces), ...Object.keys(remote.workspaces)]);
  for (const id of ids) {
    if (deleted[id] !== undefined) continue;
    const l = local.workspaces[id];
    const r = remote.workspaces[id];
    workspaces[id] =
      l && r ? mergeWorkspace(base?.workspaces[id], l, r) : ((l ?? r) as SyncWorkspace);
  }
  return { format: 1, workspaces, deleted };
}
