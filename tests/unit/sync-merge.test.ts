import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  TOMBSTONE_TTL_MS,
  emptyDoc,
  fromSyncDoc,
  sameDoc,
  sameWorkspaces,
  toSyncDoc,
  type SyncDoc,
} from '../../src/domain/sync/document';
import { mergeDocs, mergeIcon, mergeOrder, pick3 } from '../../src/domain/sync/merge';
import { normalizeSession, sameSession } from '../../src/domain/tabs';
import type { SavedTab, Workspace, WorkspaceMap } from '../../src/domain/types';

const tab = (id: string, extra: Partial<SavedTab> = {}): SavedTab => ({
  id,
  url: `https://${id}.test/`,
  title: id,
  pinned: false,
  groupId: null,
  ...extra,
});

const ws = (id: string, tabs: SavedTab[], extra: Partial<Workspace> = {}): Workspace => ({
  id,
  name: id.toUpperCase(),
  color: '#0078D4',
  sortKey: 'i',
  tabs,
  groups: [],
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

const map = (...list: Workspace[]): WorkspaceMap => Object.fromEntries(list.map((w) => [w.id, w]));
const NOW = 1_000_000;

/** Sync cycle on one device: local map + base -> doc. */
const doc = (m: WorkspaceMap, base: SyncDoc | null = null, now = NOW) => toSyncDoc(m, base, now);
const merged = (base: SyncDoc | null, local: WorkspaceMap, remote: WorkspaceMap) =>
  fromSyncDoc(mergeDocs(base, doc(local, base), doc(remote, base)));
const urls = (m: WorkspaceMap, id: string) => m[id]?.tabs.map((t) => t.id);

describe('sync document', () => {
  it('derives tombstones from the base and keeps their original time', () => {
    const base = doc(map(ws('a', [tab('1'), tab('2')]), ws('b', [])));
    const d1 = toSyncDoc(map(ws('a', [tab('1')])), base, NOW + 10);
    expect(d1.deleted).toEqual({ b: NOW + 10 });
    expect(d1.workspaces.a?.removedTabs).toEqual({ 2: NOW + 10 });
    const d2 = toSyncDoc(map(ws('a', [tab('1')])), d1, NOW + 20);
    expect(d2.deleted).toEqual({ b: NOW + 10 });
    expect(d2.workspaces.a?.removedTabs).toEqual({ 2: NOW + 10 });
  });

  it('drops tombstones of tabs that came back and expired tombstones', () => {
    const base = toSyncDoc(
      map(ws('a', [tab('1')])),
      doc(map(ws('a', [tab('1'), tab('2')]), ws('b', []))),
      NOW,
    );
    const back = toSyncDoc(map(ws('a', [tab('1'), tab('2')])), base, NOW + 1);
    expect(back.workspaces.a?.removedTabs).toEqual({});
    const later = toSyncDoc(map(ws('a', [tab('1')])), base, NOW + TOMBSTONE_TTL_MS + 1);
    expect(later.deleted).toEqual({});
    expect(later.workspaces.a?.removedTabs).toEqual({});
  });

  it('round-trips workspaces without device data', () => {
    const m = map(ws('a', [tab('1', { pinned: true }), tab('2')]));
    expect(fromSyncDoc(doc(m))).toEqual(m);
    expect(Object.keys(doc(m))).toEqual(['format', 'workspaces', 'deleted']);
    expect(fromSyncDoc({ ...doc(m), deleted: { a: 1 } })).toEqual({});
    expect(sameDoc(emptyDoc(), { deleted: {}, workspaces: {}, format: 1 })).toBe(true);
    expect(sameWorkspaces(m, structuredClone(m))).toBe(true);
  });
});

describe('pick3 and mergeOrder', () => {
  it('takes the changed side, the preferred side on conflicts', () => {
    expect(pick3('b', 'b', 'r', true)).toBe('r');
    expect(pick3('b', 'l', 'b', false)).toBe('l');
    expect(pick3('b', 'l', 'r', true)).toBe('l');
    expect(pick3('b', 'l', 'r', false)).toBe('r');
    expect(pick3(undefined, 'x', 'x', false)).toBe('x');
  });

  it('inserts secondary-only ids after their nearest placed predecessor', () => {
    expect(
      mergeOrder(['a', 'b', 'c'], ['a', 'x', 'b', 'y'], new Set(['a', 'b', 'c', 'x', 'y'])),
    ).toEqual(['a', 'x', 'b', 'y', 'c']);
    expect(mergeOrder(['b'], ['z', 'b'], new Set(['b', 'z']))).toEqual(['z', 'b']);
    expect(mergeOrder(['a', 'gone'], ['a'], new Set(['a']))).toEqual(['a']);
  });
});

describe('mergeDocs', () => {
  const baseMap = map(ws('a', [tab('1'), tab('2'), tab('3')]), ws('b', [tab('9')]));
  const base = doc(baseMap);

  it('combines independent edits (new tab on one side, rename on the other)', () => {
    const local = map(
      ws('a', [tab('1'), tab('2'), tab('3'), tab('x')], { updatedAt: 5 }),
      ws('b', [tab('9')]),
    );
    const remote = map(
      ws('a', [tab('1'), tab('2'), tab('3')], { name: 'Renamed', updatedAt: 6 }),
      ws('b', [tab('9')]),
    );
    const result = merged(base, local, remote);
    expect(result.a?.name).toBe('Renamed');
    expect(urls(result, 'a')).toEqual(['1', '2', '3', 'x']);
    expect(result.a?.updatedAt).toBe(6);
  });

  it('keeps both concurrent navigations and resolves same-field conflicts by recency', () => {
    const local = map(
      ws('a', [tab('1', { url: 'https://l1/' }), tab('2'), tab('3', { title: 'L' })], {
        updatedAt: 9,
      }),
    );
    const remote = map(
      ws('a', [tab('1'), tab('2', { url: 'https://r2/' }), tab('3', { title: 'R' })], {
        updatedAt: 7,
      }),
    );
    const result = merged(base, { ...local, b: baseMap.b! }, { ...remote, b: baseMap.b! });
    expect(result.a?.tabs.map((t) => [t.url, t.title])).toEqual([
      ['https://l1/', '1'],
      ['https://r2/', '2'],
      ['https://3.test/', 'L'],
    ]);
  });

  it('removes a tab removed on one side unless the other side edited it', () => {
    const local = map(ws('a', [tab('1'), tab('3')]), baseMap.b!);
    expect(urls(merged(base, local, baseMap), 'a')).toEqual(['1', '3']);
    const remoteEdited = map(
      ws('a', [tab('1'), tab('2', { url: 'https://new/' }), tab('3')]),
      baseMap.b!,
    );
    const result = mergeDocs(base, doc(local, base), doc(remoteEdited, base));
    expect(fromSyncDoc(result).a?.tabs.map((t) => t.url)).toEqual([
      'https://1.test/',
      'https://new/',
      'https://3.test/',
    ]);
    expect(result.workspaces.a?.removedTabs).toEqual({});
  });

  it('keeps deleted workspaces deleted even if the other side changed them', () => {
    const local = map(ws('a', baseMap.a!.tabs));
    const remote = map(ws('a', baseMap.a!.tabs), ws('b', [tab('9'), tab('10')], { updatedAt: 50 }));
    const result = mergeDocs(base, doc(local, base), doc(remote, base));
    expect(Object.keys(fromSyncDoc(result))).toEqual(['a']);
    expect(Object.keys(result.deleted)).toEqual(['b']);
  });

  it('follows the side that reordered and inserts the other side additions', () => {
    const local = map(ws('a', [tab('3'), tab('1'), tab('2')]), baseMap.b!);
    const remote = map(ws('a', [tab('1'), tab('y'), tab('2'), tab('3')]), baseMap.b!);
    expect(urls(merged(base, local, remote), 'a')).toEqual(['3', '1', 'y', '2']);
  });

  it('merges groups and keeps invariants', () => {
    const g = { id: 'g', title: 'G', color: 'blue' as const, collapsed: false };
    const withGroup = map(
      ws('a', [tab('1'), tab('2', { groupId: 'g' }), tab('3', { groupId: 'g' })], { groups: [g] }),
    );
    const b2 = doc(withGroup);
    const local = map(ws('a', withGroup.a!.tabs, { groups: [{ ...g, title: 'Local title' }] }));
    const remote = map(
      ws(
        'a',
        [tab('1', { pinned: true }), tab('2', { groupId: 'g' }), tab('3', { groupId: 'g' })],
        { groups: [{ ...g, color: 'red' }] },
      ),
    );
    const result = merged(b2, local, remote).a!;
    expect(result.groups).toEqual([
      { id: 'g', title: 'Local title', color: 'red', collapsed: false },
    ]);
    expect(result.tabs.map((t) => [t.id, t.pinned, t.groupId])).toEqual([
      ['1', true, null],
      ['2', false, 'g'],
      ['3', false, 'g'],
    ]);
    const ungrouped = map(ws('a', [tab('1'), tab('2'), tab('3')], { groups: [] }));
    expect(merged(b2, ungrouped, withGroup).a!.groups).toEqual([]);
  });

  it('without a base, unions content and honors tombstones', () => {
    const local = map(ws('a', [tab('1'), tab('2')], { updatedAt: 3 }), ws('l', []));
    const remoteDoc: SyncDoc = {
      ...doc(
        map(
          ws('a', [tab('1', { title: 'R' }), tab('3')], { updatedAt: 4, name: 'Remote' }),
          ws('r', []),
        ),
      ),
      deleted: { l: 2 },
    };
    remoteDoc.workspaces.a!.removedTabs = { 2: 2 };
    const result = fromSyncDoc(mergeDocs(null, doc(local), remoteDoc));
    expect(Object.keys(result).sort()).toEqual(['a', 'r']);
    expect(result.a?.name).toBe('Remote');
    expect(result.a?.tabs.map((t) => [t.id, t.title])).toEqual([
      ['1', 'R'],
      ['3', '3'],
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Properties

type Op =
  | { kind: 'add'; at: number; id: string }
  | { kind: 'remove'; at: number }
  | { kind: 'nav'; at: number; url: string }
  | { kind: 'move'; from: number; to: number }
  | { kind: 'pin'; at: number }
  | { kind: 'rename'; name: string };

const opArb = (prefix: string): fc.Arbitrary<Op> =>
  fc.oneof(
    fc.record({
      kind: fc.constant('add' as const),
      at: fc.nat(10),
      id: fc.uuid().map((u) => `${prefix}${u}`),
    }),
    fc.record({ kind: fc.constant('remove' as const), at: fc.nat(10) }),
    fc.record({
      kind: fc.constant('nav' as const),
      at: fc.nat(10),
      url: fc.constantFrom('https://n1/', 'https://n2/', 'https://n3/'),
    }),
    fc.record({ kind: fc.constant('move' as const), from: fc.nat(10), to: fc.nat(10) }),
    fc.record({ kind: fc.constant('pin' as const), at: fc.nat(10) }),
    fc.record({ kind: fc.constant('rename' as const), name: fc.constantFrom('X', 'Y', 'Z') }),
  );

function applyOps(w: Workspace, ops: Op[], time: number): Workspace {
  let tabs = [...w.tabs];
  let name = w.name;
  for (const op of ops) {
    const i = tabs.length ? ('at' in op ? op.at % tabs.length : 0) : -1;
    if (op.kind === 'add') tabs.splice(Math.min(op.at, tabs.length), 0, tab(op.id));
    else if (op.kind === 'rename') name = op.name;
    else if (i < 0) continue;
    else if (op.kind === 'remove') tabs.splice(i, 1);
    else if (op.kind === 'nav') tabs[i] = { ...tabs[i]!, url: op.url };
    else if (op.kind === 'pin') tabs[i] = { ...tabs[i]!, pinned: !tabs[i]!.pinned };
    else if (op.kind === 'move') {
      const [moved] = tabs.splice(op.from % tabs.length, 1);
      tabs.splice(op.to % (tabs.length + 1), 0, moved!);
    }
  }
  tabs = normalizeSession({ tabs, groups: [] }).tabs;
  return ops.length ? { ...w, tabs, name, updatedAt: time } : w;
}

const baseArb = fc.integer({ min: 0, max: 6 }).map((n) =>
  ws(
    'a',
    Array.from({ length: n }, (_, i) => tab(`t${i}`)),
  ),
);

describe('merge properties', () => {
  it('merging identical sides yields that side', () => {
    fc.assert(
      fc.property(baseArb, fc.array(opArb('l'), { maxLength: 8 }), (b, ops) => {
        const base = doc(map(b));
        const x = map(applyOps(b, ops, 10));
        const result = fromSyncDoc(mergeDocs(base, doc(x, base), doc(x, base)));
        return sameWorkspaces(result, x);
      }),
    );
  });

  it('a one-sided change is taken as is', () => {
    fc.assert(
      fc.property(
        baseArb,
        fc.array(opArb('l'), { maxLength: 8 }),
        fc.boolean(),
        (b, ops, localSide) => {
          const base = doc(map(b));
          const changed = map(applyOps(b, ops, 10));
          const result = localSide ? merged(base, changed, map(b)) : merged(base, map(b), changed);
          return sameWorkspaces(result, changed);
        },
      ),
    );
  });

  it('concurrent edits always yield valid sessions with unique tabs, keeping every edit-only addition', () => {
    fc.assert(
      fc.property(
        baseArb,
        fc.array(opArb('l'), { maxLength: 8 }),
        fc.array(opArb('r'), { maxLength: 8 }),
        (b, lo, ro) => {
          const base = doc(map(b));
          const l = applyOps(b, lo, 10);
          const r = applyOps(b, ro, 11);
          const result = merged(base, map(l), map(r)).a!;
          const ids = result.tabs.map((t) => t.id);
          const added = [...l.tabs, ...r.tabs]
            .filter((t) => !b.tabs.some((bt) => bt.id === t.id))
            .map((t) => t.id);
          return (
            new Set(ids).size === ids.length &&
            sameSession(result, normalizeSession(result)) &&
            added.every((id) => ids.includes(id))
          );
        },
      ),
    );
  });

  it('edits to different workspaces merge symmetrically', () => {
    fc.assert(
      fc.property(
        baseArb,
        fc.array(opArb('l'), { maxLength: 6 }),
        fc.array(opArb('r'), { maxLength: 6 }),
        (b, lo, ro) => {
          const other = { ...b, id: 'b' };
          const base = doc(map(b, other));
          const local = map(applyOps(b, lo, 10), other);
          const remote = map(b, applyOps(other, ro, 11));
          const one = merged(base, local, remote);
          const two = merged(base, remote, local);
          return (
            sameWorkspaces(one, two) &&
            sameWorkspaces({ a: one.a! }, { a: local.a! }) &&
            sameWorkspaces({ b: one.b! }, { b: remote.b! })
          );
        },
      ),
    );
  });
});

describe('workspace icon in sync', () => {
  const base = () => doc(map(ws('a', [], { updatedAt: 1 })));

  it('takes the icon changed on one side even when the other side is newer', () => {
    const local = map(ws('a', [], { icon: 'badge:B', updatedAt: 5 }));
    const remote = map(ws('a', [], { name: 'Renamed', updatedAt: 9 }));
    const result = merged(base(), local, remote);
    expect(result.a?.icon).toBe('badge:B');
    expect(result.a?.name).toBe('Renamed');
  });

  it('keeps an explicit reset to the app icon made on one side', () => {
    const withIcon = doc(map(ws('a', [], { icon: 'glyph:s:home', updatedAt: 1 })));
    const local = map(ws('a', [], { icon: 'app', updatedAt: 5 }));
    const remote = map(ws('a', [], { icon: 'glyph:s:home', name: 'X', updatedAt: 9 }));
    expect(merged(withIcon, local, remote).a?.icon).toBe('app');
  });

  it('an older device without icons never erases them', () => {
    // Field case: device A synced icons; an older device rewrote the document without them.
    const withIcons = map(
      ws('a', [], { icon: 'badge:B', updatedAt: 5 }),
      ws('b', [], { icon: 'glyph:s:home', updatedAt: 5 }),
    );
    const base = doc(withIcons);
    const older = structuredClone(base);
    for (const w of Object.values(older.workspaces)) delete w.icon;
    older.workspaces.b!.name = 'Renamed by older';
    older.workspaces.b!.updatedAt = 9;
    const result = fromSyncDoc(mergeDocs(base, doc(withIcons, base), older));
    expect(result.a?.icon).toBe('badge:B');
    expect(result.b?.icon).toBe('glyph:s:home');
    expect(result.b?.name).toBe('Renamed by older');
  });

  it('mergeIcon: an absent side never wins', () => {
    expect(mergeIcon('badge', undefined, 'glyph:7', true)).toBe('glyph:7');
    expect(mergeIcon('badge', 'badge', undefined, false)).toBe('badge');
    expect(mergeIcon(undefined, undefined, undefined, true)).toBeUndefined();
    expect(mergeIcon(undefined, 'badge:L', 'badge:R', true)).toBe('badge:L');
    expect(mergeIcon('badge:L', 'badge:L', 'app', true)).toBe('app');
    expect(mergeIcon('x', 'badge:L', 'badge:R', false)).toBe('badge:R');
  });

  it('uses the most recently updated side when both changed the icon', () => {
    const local = map(ws('a', [], { icon: 'badge:L', updatedAt: 5 }));
    const remote = map(ws('a', [], { icon: 'glyph:7', updatedAt: 9 }));
    expect(merged(base(), local, remote).a?.icon).toBe('glyph:7');
  });

  it('round-trips icons and keeps unknown values from newer versions', () => {
    const d = doc(map(ws('a', [], { icon: 'glyph:s:plane' })));
    expect(fromSyncDoc(d).a?.icon).toBe('glyph:s:plane');
    const future = { ...d, workspaces: { a: { ...d.workspaces.a!, icon: 'sticker:cat' } } };
    expect(fromSyncDoc(future).a?.icon).toBe('sticker:cat');
    const junk = { ...d, workspaces: { a: { ...d.workspaces.a!, icon: 'x'.repeat(65) } } };
    const read = fromSyncDoc(junk);
    expect(read.a && 'icon' in read.a).toBe(false);
    expect(read.a?.name).toBe('A');
  });
});
