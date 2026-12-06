import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  canMoveSessionTab,
  matchGroups,
  matchTabs,
  moveSessionTab,
  normalizeSession,
  removeSessionTab,
  sameSession,
  urlSimilarity,
} from '../../src/domain/tabs';
import type { SavedGroup, SavedTab, WorkspaceSession } from '../../src/domain/types';

const tab = (id: string, extra: Partial<SavedTab> = {}): SavedTab => ({
  id,
  url: `https://${id}.test/`,
  title: id,
  pinned: false,
  groupId: null,
  ...extra,
});
const group = (id: string, extra: Partial<SavedGroup> = {}): SavedGroup => ({
  id,
  title: id.toUpperCase(),
  color: 'blue',
  collapsed: false,
  ...extra,
});
const ids = (s: WorkspaceSession) => s.tabs.map((t) => t.id);

describe('normalizeSession', () => {
  it('puts pinned tabs first and ungroups them', () => {
    const s = normalizeSession({
      tabs: [tab('a'), tab('p', { pinned: true, groupId: 'g' }), tab('b', { groupId: 'g' })],
      groups: [group('g')],
    });
    expect(ids(s)).toEqual(['p', 'a', 'b']);
    expect(s.tabs[0]?.groupId).toBeNull();
  });

  it('makes group members contiguous at the first member position', () => {
    const s = normalizeSession({
      tabs: [tab('a', { groupId: 'g' }), tab('b'), tab('c', { groupId: 'g' })],
      groups: [group('g')],
    });
    expect(ids(s)).toEqual(['a', 'c', 'b']);
  });

  it('drops empty and unknown groups and orders groups by first appearance', () => {
    const s = normalizeSession({
      tabs: [
        tab('a', { groupId: 'g2' }),
        tab('b', { groupId: 'g1' }),
        tab('c', { groupId: 'ghost' }),
      ],
      groups: [group('g1'), group('g2'), group('empty')],
    });
    expect(s.groups.map((g) => g.id)).toEqual(['g2', 'g1']);
    expect(s.tabs[2]?.groupId).toBeNull();
  });

  it('is idempotent and preserves the tab multiset (property)', () => {
    const arb = fc
      .array(fc.record({ pinned: fc.boolean(), group: fc.constantFrom(null, 'g1', 'g2', 'g3') }), {
        maxLength: 20,
      })
      .map((specs) => ({
        tabs: specs.map((s, i) => tab(`t${i}`, { pinned: s.pinned, groupId: s.group })),
        groups: [group('g1'), group('g2'), group('g3')],
      }));
    fc.assert(
      fc.property(arb, (session) => {
        const once = normalizeSession(session);
        const twice = normalizeSession(once);
        const sortedIds = (s: WorkspaceSession) => [...ids(s)].sort();
        const pinnedPrefix = once.tabs.findIndex((t) => !t.pinned);
        const contiguous = once.groups.every((g) => {
          const idx = once.tabs.flatMap((t, i) => (t.groupId === g.id ? [i] : []));
          return idx.every((v, i) => i === 0 || v === (idx[i - 1] as number) + 1);
        });
        return (
          sameSession(once, twice) &&
          JSON.stringify(sortedIds(once)) === JSON.stringify(sortedIds(session)) &&
          (pinnedPrefix < 0 || once.tabs.slice(pinnedPrefix).every((t) => !t.pinned)) &&
          contiguous
        );
      }),
    );
  });
});

describe('sameSession', () => {
  const base = { tabs: [tab('a', { groupId: 'g' })], groups: [group('g')] };
  it('detects differences in tabs and groups', () => {
    expect(sameSession(base, structuredClone(base))).toBe(true);
    expect(sameSession(base, { ...base, tabs: [{ ...base.tabs[0]!, pinned: true }] })).toBe(false);
    expect(sameSession(base, { ...base, groups: [group('g', { collapsed: true })] })).toBe(false);
    expect(sameSession(base, { ...base, groups: [] })).toBe(false);
  });
});

describe('editing a session', () => {
  const session = normalizeSession({
    tabs: [
      tab('p', { pinned: true }),
      tab('a'),
      tab('b', { groupId: 'g' }),
      tab('c', { groupId: 'g' }),
      tab('d'),
    ],
    groups: [group('g')],
  });

  it('removes tabs and drops groups left empty', () => {
    expect(ids(removeSessionTab(session, 'a'))).toEqual(['p', 'b', 'c', 'd']);
    const without = removeSessionTab(removeSessionTab(session, 'b'), 'c');
    expect(without.groups).toEqual([]);
    expect(() => removeSessionTab(session, 'zz')).toThrow(/not found/);
  });

  it('moves only between neighbors with the same pinned state and group', () => {
    expect(canMoveSessionTab(session, 'a', 'up')).toBe(false); // neighbor pinned
    expect(canMoveSessionTab(session, 'a', 'down')).toBe(false); // neighbor grouped
    expect(canMoveSessionTab(session, 'c', 'up')).toBe(true);
    expect(canMoveSessionTab(session, 'd', 'down')).toBe(false); // last
    expect(ids(moveSessionTab(session, 'c', 'up'))).toEqual(['p', 'a', 'c', 'b', 'd']);
    expect(moveSessionTab(session, 'a', 'up')).toBe(session);
  });
});

describe('matchTabs', () => {
  const saved = [tab('a'), tab('b'), { ...tab('a2'), url: 'https://a.test/' }];

  it('matches by URL in order and handles duplicates', () => {
    expect(matchTabs(saved, ['https://a.test/', 'https://b.test/', 'https://a.test/'])).toEqual([
      'a',
      'b',
      'a2',
    ]);
  });

  it('falls back to earlier unused tabs and returns null for unknown URLs', () => {
    // After matching b, the next same-URL saved tab (a2) is preferred: order is preserved.
    expect(matchTabs(saved, ['https://b.test/', 'https://a.test/', 'https://x.test/'])).toEqual([
      'b',
      'a2',
      null,
    ]);
    expect(matchTabs([tab('a'), tab('b')], ['https://b.test/', 'https://a.test/'])).toEqual([
      'b',
      'a',
    ]);
  });

  it('never uses a saved tab twice and only pairs equal URLs (property)', () => {
    const urlArb = fc.constantFrom('https://a/', 'https://b/', 'https://c/', 'https://d/');
    fc.assert(
      fc.property(
        fc.array(urlArb, { maxLength: 12 }),
        fc.array(urlArb, { maxLength: 12 }),
        (savedUrls, live) => {
          const savedTabs = savedUrls.map((url, i) => ({ id: `s${i}`, url }));
          const result = matchTabs(savedTabs, live);
          const used = result.filter((r): r is string => r !== null);
          const sameUrl = result.every(
            (r, i) => r === null || savedTabs.find((s) => s.id === r)?.url === live[i],
          );
          const counts = (list: string[]) =>
            list.reduce((m, u) => m.set(u, (m.get(u) ?? 0) + 1), new Map<string, number>());
          const expectedMatches = [...counts(live)].reduce(
            (sum, [url, n]) => sum + Math.min(n, counts(savedUrls).get(url) ?? 0),
            0,
          );
          return new Set(used).size === used.length && sameUrl && used.length === expectedMatches;
        },
      ),
    );
  });
});

describe('matchGroups', () => {
  it('maps by majority and assigns each saved group once', () => {
    const result = matchGroups(
      new Map([
        [1, ['g1', 'g1', 'g2']],
        [2, ['g1']],
        [3, ['g2', null]],
        [4, [null]],
      ]),
    );
    expect(result).toEqual(
      new Map([
        [1, 'g1'],
        [3, 'g2'],
      ]),
    );
  });
});

describe('urlSimilarity', () => {
  it('computes multiset overlap over the larger list', () => {
    expect(urlSimilarity(['a', 'b'], ['a', 'b'])).toBe(1);
    expect(urlSimilarity(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd'])).toBe(0.8);
    expect(urlSimilarity(['a', 'a'], ['a'])).toBe(0.5);
    expect(urlSimilarity([], ['a'])).toBe(0);
  });
});
