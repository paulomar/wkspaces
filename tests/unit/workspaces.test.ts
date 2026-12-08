import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PRESET_COLORS } from '../../src/domain/colors';
import { DomainError, type WorkspaceMap } from '../../src/domain/types';
import {
  createWorkspace,
  deleteWorkspace,
  filterWorkspaces,
  moveWorkspace,
  foldForSearch,
  normalizeName,
  orderedWorkspaces,
  recolorWorkspace,
  renameWorkspace,
  replaceSession,
  sortedWorkspaces,
} from '../../src/domain/workspaces';

const tab = (id: string, url = `https://${id}.test/`) => ({
  id,
  url,
  title: id,
  pinned: false,
  groupId: null,
});

function seed(): WorkspaceMap {
  let map: WorkspaceMap = {};
  map = createWorkspace(map, { id: 'a', name: 'Home', tabs: [tab('t1')], now: 1 });
  map = createWorkspace(map, { id: 'b', name: 'Work', tabs: [], now: 2 });
  map = createWorkspace(map, { id: 'c', name: 'Homelab', tabs: [], now: 3 });
  return map;
}

describe('normalizeName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeName('  Deep   Research ')).toBe('Deep Research');
  });
  it('rejects blank names', () => {
    expect(normalizeName('   ')).toBeNull();
  });
  it('limits length to 100', () => {
    expect(normalizeName('x'.repeat(150))).toHaveLength(100);
  });
});

describe('createWorkspace', () => {
  it('creates with tabs, timestamps, default color and ascending order', () => {
    const map = seed();
    expect(map.a).toMatchObject({
      name: 'Home',
      color: PRESET_COLORS[0],
      createdAt: 1,
      updatedAt: 1,
    });
    expect(map.b?.color).toBe(PRESET_COLORS[1]);
    expect(sortedWorkspaces(map).map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });

  it('copies tabs (no shared references)', () => {
    const tabs = [tab('t1')];
    const map = createWorkspace({}, { id: 'a', name: 'A', tabs, now: 1 });
    tabs[0]!.url = 'https://changed/';
    expect(map.a?.tabs[0]?.url).toBe('https://t1.test/');
  });

  it('rejects blank names and invalid colors', () => {
    expect(() => createWorkspace({}, { id: 'a', name: ' ', tabs: [], now: 1 })).toThrow(
      DomainError,
    );
    expect(() =>
      createWorkspace({}, { id: 'a', name: 'A', tabs: [], now: 1, color: 'blue' }),
    ).toThrow(DomainError);
  });

  it('accepts an explicit valid color', () => {
    expect(
      createWorkspace({}, { id: 'a', name: 'A', tabs: [], now: 1, color: '#abcdef' }).a?.color,
    ).toBe('#ABCDEF');
  });
});

describe('rename / recolor / delete', () => {
  it('renames with trimming and updates timestamp', () => {
    const map = renameWorkspace(seed(), 'a', '  Deep Research ', 10);
    expect(map.a).toMatchObject({ name: 'Deep Research', updatedAt: 10 });
  });

  it('keeps the previous name when blank or unchanged', () => {
    const map = seed();
    expect(renameWorkspace(map, 'a', '  ', 10)).toBe(map);
    expect(renameWorkspace(map, 'a', 'Home', 10)).toBe(map);
  });

  it('recolors with custom color', () => {
    expect(recolorWorkspace(seed(), 'a', '#123abc', 5).a).toMatchObject({
      color: '#123ABC',
      updatedAt: 5,
    });
  });

  it('returns the same map for an unchanged color and rejects invalid colors', () => {
    const map = seed();
    expect(recolorWorkspace(map, 'a', PRESET_COLORS[0], 5)).toBe(map);
    expect(() => recolorWorkspace(map, 'a', 'nope', 5)).toThrow(DomainError);
  });

  it('throws not-found for unknown workspaces', () => {
    expect(() => renameWorkspace(seed(), 'zz', 'X', 1)).toThrow(/not found/);
  });

  it('deletes and ignores unknown ids', () => {
    const map = seed();
    expect(Object.keys(deleteWorkspace(map, 'a'))).toEqual(['b', 'c']);
    expect(deleteWorkspace(map, 'zz')).toBe(map);
  });
});

describe('replaceSession', () => {
  it('replaces tabs and bumps updatedAt', () => {
    const map = replaceSession(seed(), 'a', { tabs: [tab('t2'), tab('t3')], groups: [] }, 9);
    expect(map.a?.tabs.map((t) => t.id)).toEqual(['t2', 't3']);
    expect(map.a?.updatedAt).toBe(9);
  });

  it('returns the same map when nothing changed', () => {
    const map = seed();
    expect(replaceSession(map, 'a', { tabs: [tab('t1')], groups: [] }, 9)).toBe(map);
  });

  it('detects a title-only change', () => {
    const map = seed();
    expect(
      replaceSession(map, 'a', { tabs: [{ ...tab('t1'), title: 'New' }], groups: [] }, 9),
    ).not.toBe(map);
  });
});

describe('ordering', () => {
  it('moves a workspace before another and to the end', () => {
    let map = moveWorkspace(seed(), 'c', 'a', 4);
    expect(sortedWorkspaces(map).map((w) => w.id)).toEqual(['c', 'a', 'b']);
    map = moveWorkspace(map, 'c', null, 5);
    expect(sortedWorkspaces(map).map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });

  it('rejects invalid moves', () => {
    expect(() => moveWorkspace(seed(), 'a', 'a', 1)).toThrow(DomainError);
    expect(() => moveWorkspace(seed(), 'a', 'zz', 1)).toThrow(/not found/);
  });

  it('breaks sortKey ties by id', () => {
    const map = seed();
    const tied = { ...map, c: { ...map.c!, sortKey: map.a!.sortKey } };
    expect(sortedWorkspaces(tied).map((w) => w.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('orderedWorkspaces', () => {
  function named(names: string[]): WorkspaceMap {
    let map: WorkspaceMap = {};
    names.forEach((name, i) => {
      map = createWorkspace(map, { id: `w${i}`, name, tabs: [], now: i });
    });
    return map;
  }
  const namesOf = (map: WorkspaceMap, sort: Parameters<typeof orderedWorkspaces>[1]) =>
    orderedWorkspaces(map, sort).map((w) => w.name);

  it('manual follows the stored order', () => {
    expect(namesOf(named(['b', 'a', 'c']), 'manual')).toEqual(['b', 'a', 'c']);
    expect(namesOf(named(['b', 'a']), undefined)).toEqual(['b', 'a']);
  });

  it('sorts by name ignoring case and accents, numbers by value', () => {
    const map = named(['beta', 'Project 10', 'Alpha', 'Project 2', 'Éclair', 'echo']);
    expect(namesOf(map, 'name-asc')).toEqual([
      'Alpha',
      'beta',
      'echo',
      'Éclair',
      'Project 2',
      'Project 10',
    ]);
    expect(namesOf(map, 'name-desc')).toEqual([
      'Project 10',
      'Project 2',
      'Éclair',
      'echo',
      'beta',
      'Alpha',
    ]);
  });

  it('breaks name ties by id', () => {
    const map = named(['Same', 'same']);
    expect(orderedWorkspaces(map, 'name-asc').map((w) => w.id)).toEqual(['w0', 'w1']);
    expect(orderedWorkspaces(map, 'name-desc').map((w) => w.id)).toEqual(['w0', 'w1']);
  });

  it('name modes return a sorted permutation (property)', () => {
    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    fc.assert(
      fc.property(
        fc.array(
          fc.string({ minLength: 1, maxLength: 8 }).filter((n) => n.trim() !== ''),
          { maxLength: 12 },
        ),
        (names) => {
          const map = named(names);
          const asc = orderedWorkspaces(map, 'name-asc');
          expect(asc.map((w) => w.id).sort()).toEqual(Object.keys(map).sort());
          for (let i = 1; i < asc.length; i++) {
            expect(collator.compare(asc[i - 1]!.name, asc[i]!.name)).toBeLessThanOrEqual(0);
          }
          expect(orderedWorkspaces(map, 'manual')).toEqual(sortedWorkspaces(map));
        },
      ),
    );
  });
});

describe('filterWorkspaces', () => {
  it('filters case-insensitively by substring', () => {
    const list = sortedWorkspaces(seed());
    expect(filterWorkspaces(list, 'HOME').map((w) => w.name)).toEqual(['Home', 'Homelab']);
    expect(filterWorkspaces(list, '  ')).toHaveLength(3);
  });

  it('ignores accents in both directions', () => {
    const list = [{ name: 'Música' }, { name: 'Musicals' }, { name: 'Work' }, { name: 'Ação' }];
    const names = (q: string) => filterWorkspaces(list, q).map((w) => w.name);
    expect(names('musica')).toEqual(['Música', 'Musicals']);
    expect(names('MÚSICA')).toEqual(['Música', 'Musicals']);
    expect(names('acao')).toEqual(['Ação']);
    expect(names('AÇÃ')).toEqual(['Ação']);
  });

  it('folding is idempotent and an accented name matches its plain form (property)', () => {
    const accented = fc.string({ maxLength: 10 }).map((s) => s.normalize('NFC'));
    fc.assert(
      fc.property(accented, (name) => {
        const folded = foldForSearch(name);
        expect(foldForSearch(folded)).toBe(folded);
        if (folded.trim()) {
          expect(filterWorkspaces([{ name }], folded)).toHaveLength(1);
        }
      }),
    );
    expect(foldForSearch('Crème Brûlée')).toBe('creme brulee');
  });
});
