import { DomainError, type SavedGroup, type SavedTab, type WorkspaceSession } from './types';

/**
 * Enforces browser invariants on a saved session:
 * - pinned tabs come first, and pinned tabs are never grouped;
 * - members of a group are contiguous (members are pulled to the first member's position);
 * - groups without members are dropped, and `groups` follows first-appearance order.
 * Stable: the relative order of tabs is otherwise preserved.
 */
export function normalizeSession(session: WorkspaceSession): WorkspaceSession {
  const knownGroups = new Map(session.groups.map((g) => [g.id, g]));
  const tabs = session.tabs.map((t) => ({
    ...t,
    groupId: t.pinned || !t.groupId || !knownGroups.has(t.groupId) ? null : t.groupId,
  }));
  const pinned = tabs.filter((t) => t.pinned);
  const ordered: SavedTab[] = [];
  const placed = new Set<string>();
  for (const tab of tabs.filter((t) => !t.pinned)) {
    if (tab.groupId === null) {
      ordered.push(tab);
    } else if (!placed.has(tab.groupId)) {
      placed.add(tab.groupId);
      ordered.push(...tabs.filter((t) => !t.pinned && t.groupId === tab.groupId));
    }
  }
  const groups: SavedGroup[] = [];
  for (const id of placed) groups.push({ ...(knownGroups.get(id) as SavedGroup) });
  return { tabs: [...pinned, ...ordered], groups };
}

export function sameSession(a: WorkspaceSession, b: WorkspaceSession): boolean {
  return (
    a.tabs.length === b.tabs.length &&
    a.groups.length === b.groups.length &&
    a.tabs.every((t, i) => {
      const o = b.tabs[i];
      return (
        o !== undefined &&
        t.id === o.id &&
        t.url === o.url &&
        t.title === o.title &&
        t.pinned === o.pinned &&
        t.groupId === o.groupId
      );
    }) &&
    a.groups.every((g, i) => {
      const o = b.groups[i];
      return (
        o !== undefined &&
        g.id === o.id &&
        g.title === o.title &&
        g.color === o.color &&
        g.collapsed === o.collapsed
      );
    })
  );
}

function requireTabIndex(session: WorkspaceSession, tabId: string): number {
  const index = session.tabs.findIndex((t) => t.id === tabId);
  if (index < 0) throw new DomainError('not-found', `Tab ${tabId} not found`);
  return index;
}

/** Removes a saved tab; a group left without members is removed too. */
export function removeSessionTab(session: WorkspaceSession, tabId: string): WorkspaceSession {
  requireTabIndex(session, tabId);
  return normalizeSession({ ...session, tabs: session.tabs.filter((t) => t.id !== tabId) });
}

/** A tab can swap with its neighbor only when both share pinned state and group. */
export function canMoveSessionTab(
  session: WorkspaceSession,
  tabId: string,
  direction: 'up' | 'down',
): boolean {
  const index = requireTabIndex(session, tabId);
  const tab = session.tabs[index] as SavedTab;
  const neighbor = session.tabs[direction === 'up' ? index - 1 : index + 1];
  return (
    neighbor !== undefined && neighbor.pinned === tab.pinned && neighbor.groupId === tab.groupId
  );
}

/** Swaps a saved tab with its neighbor. Returns the same session when the move is not allowed. */
export function moveSessionTab(
  session: WorkspaceSession,
  tabId: string,
  direction: 'up' | 'down',
): WorkspaceSession {
  if (!canMoveSessionTab(session, tabId, direction)) return session;
  const index = requireTabIndex(session, tabId);
  const other = direction === 'up' ? index - 1 : index + 1;
  const tabs = [...session.tabs];
  [tabs[index], tabs[other]] = [tabs[other] as SavedTab, tabs[index] as SavedTab];
  return { ...session, tabs };
}

/**
 * Pairs live tabs (by URL, in order) with saved tabs. Returns, for each live tab, the saved tab
 * id it corresponds to, or null. Prefers the next unused saved tab with the same URL after the
 * previous match (keeps order with duplicate URLs), then any unused saved tab with the same URL.
 * Each saved tab is used at most once.
 */
export function matchTabs(
  saved: readonly Pick<SavedTab, 'id' | 'url'>[],
  liveUrls: readonly string[],
): (string | null)[] {
  const used = new Set<number>();
  let cursor = 0;
  return liveUrls.map((url) => {
    let found = -1;
    for (let i = cursor; i < saved.length; i++) {
      if (!used.has(i) && saved[i]?.url === url) {
        found = i;
        break;
      }
    }
    if (found < 0) found = saved.findIndex((s, i) => !used.has(i) && s.url === url);
    if (found < 0) return null;
    used.add(found);
    cursor = found + 1;
    return (saved[found] as SavedTab).id;
  });
}

/**
 * Maps live group ids to saved group ids by majority vote of their mapped member tabs.
 * `members` lists, for each live group, the saved group ids of its (already matched) tabs.
 * Each saved group is assigned to at most one live group (largest vote wins).
 */
export function matchGroups(
  members: ReadonlyMap<number, readonly (string | null)[]>,
): Map<number, string> {
  const votes: { live: number; saved: string; count: number }[] = [];
  for (const [live, savedIds] of members) {
    const counts = new Map<string, number>();
    for (const id of savedIds) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [saved, count] of counts) votes.push({ live, saved, count });
  }
  votes.sort((a, b) => b.count - a.count || a.live - b.live || (a.saved < b.saved ? -1 : 1));
  const result = new Map<number, string>();
  const taken = new Set<string>();
  for (const vote of votes) {
    if (result.has(vote.live) || taken.has(vote.saved)) continue;
    result.set(vote.live, vote.saved);
    taken.add(vote.saved);
  }
  return result;
}

/** Multiset similarity of two URL lists: |A intersect B| / max(|A|, |B|). Empty lists -> 0. */
export function urlSimilarity(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const url of a) counts.set(url, (counts.get(url) ?? 0) + 1);
  let common = 0;
  for (const url of b) {
    const n = counts.get(url) ?? 0;
    if (n > 0) {
      common++;
      counts.set(url, n - 1);
    }
  }
  return common / Math.max(a.length, b.length);
}
