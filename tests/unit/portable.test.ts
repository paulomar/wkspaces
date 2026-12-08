import { describe, expect, it } from 'vitest';
import {
  EXPORT_FORMAT,
  exportFileName,
  exportWorkspaces,
  parseExport,
} from '../../src/domain/sync/portable';
import type { Workspace } from '../../src/domain/types';

const ORIGIN = 'chrome-extension://x/';
const ws: Workspace = {
  id: 'w1',
  name: 'Work',
  color: '#0078D4',
  sortKey: 'i',
  tabs: [
    { id: 't1', url: 'https://a.test/', title: 'A', pinned: true, groupId: null },
    { id: 't2', url: 'https://b.test/', title: 'B', pinned: false, groupId: 'g' },
  ],
  groups: [{ id: 'g', title: 'G', color: 'blue', collapsed: false }],
  createdAt: 1,
  updatedAt: 2,
};

describe('export', () => {
  it('writes a versioned file sorted by order, named by date', () => {
    const file = exportWorkspaces(
      { w1: ws, w0: { ...ws, id: 'w0', sortKey: 'a' } },
      Date.UTC(2026, 11, 6),
    );
    expect(file).toMatchObject({
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: '2026-12-06T00:00:00.000Z',
    });
    expect(file.workspaces.map((w) => w.id)).toEqual(['w0', 'w1']);
    expect(exportFileName(Date.UTC(2026, 11, 6, 15))).toBe('openworkspaces-2026-12-06.json');
  });

  it('round-trips through parse', () => {
    const json = JSON.stringify(exportWorkspaces({ w1: ws }, 5));
    expect(parseExport(json, ORIGIN, 9)).toEqual({ w1: ws });
  });
});

describe('parseExport', () => {
  const file = (workspaces: unknown[], extra: object = {}) =>
    JSON.stringify({ format: EXPORT_FORMAT, version: 1, exportedAt: 'x', workspaces, ...extra });

  it('rejects files that are not exports', () => {
    for (const json of ['nope', '[]', '{}', JSON.stringify({ format: 'other', workspaces: [] })]) {
      expect(() => parseExport(json, ORIGIN, 1)).toThrow(
        expect.objectContaining({ code: 'invalid-file' }),
      );
    }
    expect(() => parseExport(file([], { version: 2 }), ORIGIN, 1)).toThrow(/version 2/);
    expect(() => parseExport(file([{ id: 'x' }]), ORIGIN, 1)).toThrow(/no id or name/);
    expect(() => parseExport(file([3]), ORIGIN, 1)).toThrow(/invalid/);
  });

  it('sanitizes tabs, colors, groups and order', () => {
    const result = parseExport(
      file([
        {
          id: 'a',
          name: '  Alpha  ',
          color: 'purple',
          sortKey: '!!',
          tabs: [
            { url: 'https://ok.test/' },
            { id: 'bad', url: 'javascript:alert(1)' },
            { id: 'ext', url: `${ORIGIN}launcher.html` },
            { id: 'g1', url: 'https://g.test/', groupId: 'grp', pinned: 'yes' },
            'junk',
          ],
          groups: [{ id: 'grp', color: 'magenta' }, { title: 'no id' }, null],
        },
        { id: 'a', name: 'Duplicate' },
        { id: 'b', name: 'Beta', sortKey: 'zz' },
      ]),
      ORIGIN,
      42,
    );
    expect(Object.keys(result)).toEqual(['a', 'b']);
    const a = result.a!;
    expect(a).toMatchObject({ name: 'Alpha', color: '#0078D4', createdAt: 42, updatedAt: 42 });
    expect(a.tabs).toEqual([
      {
        id: 'a-tab-0',
        url: 'https://ok.test/',
        title: 'https://ok.test/',
        pinned: false,
        groupId: null,
      },
      { id: 'g1', url: 'https://g.test/', title: 'https://g.test/', pinned: false, groupId: 'grp' },
    ]);
    expect(a.groups).toEqual([{ id: 'grp', title: '', color: 'grey', collapsed: false }]);
    expect(a.sortKey < result.b!.sortKey).toBe(true);
  });
});

describe('workspace icon in export files', () => {
  it('keeps icons through export and import', () => {
    const file = exportWorkspaces({ w1: { ...ws, icon: 'glyph:7' } }, 1);
    const parsed = parseExport(JSON.stringify(file), ORIGIN, 5);
    expect(parsed.w1?.icon).toBe('glyph:7');
  });

  it('reads unknown or missing icons as the app icon', () => {
    const file = exportWorkspaces({ w1: ws, w2: { ...ws, id: 'w2', sortKey: 'j' } }, 1);
    const raw = JSON.parse(JSON.stringify(file)) as { workspaces: Record<string, unknown>[] };
    raw.workspaces[1]!.icon = 'glyph:s:unicorn';
    const parsed = parseExport(JSON.stringify(raw), ORIGIN, 5);
    expect(parsed.w1 && 'icon' in parsed.w1).toBe(false);
    expect(parsed.w2 && 'icon' in parsed.w2).toBe(false);
  });
});
