import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  automaticGlyph,
  ICON_CHARS,
  ICON_SYMBOLS,
  isValidIcon,
  joinIcon,
  normalizeIcon,
  resolveIcon,
  splitIcon,
  symbolGlyph,
} from '../../src/domain/icons';
import { DomainError, type WorkspaceMap } from '../../src/domain/types';
import { createWorkspace, renameWorkspace, setWorkspaceIcon } from '../../src/domain/workspaces';

describe('normalizeIcon', () => {
  it.each([
    ['badge', 'badge'],
    ['glyph', 'glyph'],
    ['badge:W', 'badge:W'],
    ['badge:7', 'badge:7'],
    ['glyph:Z', 'glyph:Z'],
    ['glyph:s:plane', 'glyph:s:plane'],
  ])('keeps valid value %s', (raw, expected) => {
    expect(normalizeIcon(raw)).toBe(expected);
  });

  it('keeps an explicit app icon', () => {
    expect(normalizeIcon('app')).toBe('app');
    expect(splitIcon('app')).toEqual({ style: 'app', glyph: null });
    expect(resolveIcon({ name: 'Work', icon: 'app' })).toEqual({ style: 'app' });
  });

  it.each([
    '',
    'badge:',
    'badge:w',
    'badge:WW',
    'badge:s:home',
    'glyph:s:unicorn',
    'glyph:é',
    'emoji:🙂',
    'Badge',
  ])('reads %s as the app icon', (raw) => {
    expect(normalizeIcon(raw)).toBeUndefined();
  });

  it('ignores non-strings', () => {
    expect(normalizeIcon(7)).toBeUndefined();
    expect(normalizeIcon(null)).toBeUndefined();
    expect(normalizeIcon({ style: 'badge' })).toBeUndefined();
  });

  it('accepts app as a valid user choice', () => {
    expect(isValidIcon('app')).toBe(true);
    expect(isValidIcon('badge:Q')).toBe(true);
    expect(isValidIcon('glyph:s:nope')).toBe(false);
  });
});

describe('splitIcon / joinIcon', () => {
  it('round-trips every style and glyph', () => {
    expect(splitIcon(undefined)).toEqual({ style: 'app', glyph: null });
    expect(splitIcon('bogus')).toEqual({ style: 'app', glyph: null });
    expect(splitIcon('badge')).toEqual({ style: 'badge', glyph: null });
    expect(splitIcon('glyph:s:home')).toEqual({ style: 'glyph', glyph: 's:home' });
    expect(joinIcon('app', 'A')).toBeUndefined();
    expect(joinIcon('badge', null)).toBe('badge');
    expect(joinIcon('glyph', symbolGlyph('star'))).toBe('glyph:s:star');
    expect(joinIcon('badge', symbolGlyph('star'))).toBeUndefined();
  });

  it('property: joinIcon(splitIcon(x)) is the canonical value', () => {
    const values = [
      'badge',
      'glyph',
      ...ICON_CHARS.flatMap((c) => [`badge:${c}`, `glyph:${c}`]),
      ...ICON_SYMBOLS.map((s) => `glyph:s:${s}`),
    ];
    fc.assert(
      fc.property(fc.constantFrom(...values), (value) => {
        const { style, glyph } = splitIcon(value);
        expect(joinIcon(style, glyph)).toBe(value);
      }),
    );
  });
});

describe('automaticGlyph', () => {
  it('uses the first letter or digit without accents', () => {
    expect(automaticGlyph('work')).toBe('W');
    expect(automaticGlyph('Música')).toBe('M');
    expect(automaticGlyph('2024 taxes')).toBe('2');
    expect(automaticGlyph('  ...éclair')).toBe('E');
    expect(automaticGlyph('★★')).toBeNull();
  });

  it('property: the result is always an icon char or null', () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        const glyph = automaticGlyph(name);
        expect(glyph === null || ICON_CHARS.includes(glyph)).toBe(true);
      }),
    );
  });
});

describe('resolveIcon', () => {
  it('resolves each style', () => {
    expect(resolveIcon({ name: 'Work' })).toEqual({ style: 'app' });
    expect(resolveIcon({ name: 'Work', icon: 'badge' })).toEqual({ style: 'badge', text: 'W' });
    expect(resolveIcon({ name: 'Work', icon: 'badge:B' })).toEqual({ style: 'badge', text: 'B' });
    expect(resolveIcon({ name: '★★', icon: 'badge' })).toEqual({ style: 'badge', text: null });
    expect(resolveIcon({ name: 'Work', icon: 'glyph' })).toEqual({ style: 'glyph', text: 'W' });
    expect(resolveIcon({ name: 'Work', icon: 'glyph:7' })).toEqual({ style: 'glyph', text: '7' });
    expect(resolveIcon({ name: 'Travel', icon: 'glyph:s:plane' })).toEqual({
      style: 'glyph',
      symbol: 'plane',
    });
    expect(resolveIcon({ name: '★★', icon: 'glyph' })).toEqual({
      style: 'glyph',
      symbol: 'generic',
    });
    expect(resolveIcon({ name: 'Work', icon: 'from-the-future' })).toEqual({ style: 'app' });
  });
});

describe('setWorkspaceIcon', () => {
  const seed = (): WorkspaceMap => createWorkspace({}, { id: 'w', name: 'Work', tabs: [], now: 1 });

  it('stores the canonical value and updates the timestamp', () => {
    const map = setWorkspaceIcon(seed(), 'w', 'badge:B', 5);
    expect(map.w?.icon).toBe('badge:B');
    expect(map.w?.updatedAt).toBe(5);
  });

  it('stores a reset as an explicit app icon so it syncs', () => {
    const withIcon = setWorkspaceIcon(seed(), 'w', 'glyph:s:home', 5);
    const cleared = setWorkspaceIcon(withIcon, 'w', null, 6);
    expect(cleared.w?.icon).toBe('app');
    expect(cleared.w?.updatedAt).toBe(6);
    expect(setWorkspaceIcon(withIcon, 'w', 'app', 6).w?.icon).toBe('app');
    expect(setWorkspaceIcon(cleared, 'w', null, 7)).toBe(cleared);
  });

  it('does not write when a workspace without icon is reset', () => {
    const map = seed();
    expect(setWorkspaceIcon(map, 'w', null, 9)).toBe(map);
    expect(setWorkspaceIcon(map, 'w', 'app', 9)).toBe(map);
  });

  it('returns the same map when nothing changes', () => {
    const map = seed();
    expect(setWorkspaceIcon(map, 'w', null, 9)).toBe(map);
    const withIcon = setWorkspaceIcon(map, 'w', 'badge', 5);
    expect(setWorkspaceIcon(withIcon, 'w', 'badge', 9)).toBe(withIcon);
  });

  it('rejects invalid icons and unknown workspaces', () => {
    expect(() => setWorkspaceIcon(seed(), 'w', 'glyph:s:nope', 2)).toThrow(DomainError);
    expect(() => setWorkspaceIcon(seed(), 'missing', 'badge', 2)).toThrow(DomainError);
  });

  it('automatic follows rename, a fixed glyph does not', () => {
    let map = setWorkspaceIcon(seed(), 'w', 'glyph', 2);
    map = renameWorkspace(map, 'w', 'Home', 3);
    expect(resolveIcon(map.w!)).toEqual({ style: 'glyph', text: 'H' });
    map = setWorkspaceIcon(map, 'w', 'glyph:7', 4);
    map = renameWorkspace(map, 'w', 'Office', 5);
    expect(resolveIcon(map.w!)).toEqual({ style: 'glyph', text: '7' });
  });
});
