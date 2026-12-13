import { describe, expect, it } from 'vitest';
import { menuTitle } from '../../src/background/context-menus';
import { readMarker, withMarker } from '../../src/background/launcher-marker';
import { isGroupColor } from '../../src/domain/types';
import { migrateV1ToV2 } from '../../src/storage/migrations';
import { Repository } from '../../src/storage/repository';
import { KEYS } from '../../src/storage/schema';
import { MemoryStorage } from '../support/memory-storage';

describe('migration v1 -> v2', () => {
  const v1 = {
    [KEYS.meta]: { schemaVersion: 1, deviceId: 'dev' },
    [KEYS.workspaces]: {
      w1: {
        id: 'w1',
        name: 'Work',
        color: '#0078D4',
        sortKey: 'i',
        tabs: [{ id: 't1', url: 'https://a.test/', title: 'A' }],
        createdAt: 1,
        updatedAt: 2,
      },
      w2: { id: 'w2', name: 'Empty', color: '#107C10', sortKey: 'r', createdAt: 1, updatedAt: 1 },
    },
    [KEYS.device]: { bindings: { '7': 'w1' }, settings: { showLauncherTab: false } },
  };

  it('adds pinned/groupId to tabs and groups to workspaces', () => {
    const out = migrateV1ToV2(v1) as Record<string, Record<string, Record<string, unknown>>>;
    expect(out[KEYS.workspaces]?.w1).toMatchObject({
      tabs: [{ id: 't1', url: 'https://a.test/', title: 'A', pinned: false, groupId: null }],
      groups: [],
      updatedAt: 2,
    });
    expect(out[KEYS.workspaces]?.w2).toMatchObject({ tabs: [], groups: [] });
    expect(migrateV1ToV2({})).toEqual({ [KEYS.workspaces]: {} });
  });

  it('upgrades stored v0.1.0 data on startup without losing anything', async () => {
    const storage = new MemoryStorage();
    await storage.set(structuredClone(v1));
    const repo = new Repository(storage, { next: () => 'x' });
    await expect(repo.init()).resolves.toBe('ok');
    const state = await repo.read();
    expect(state.meta).toEqual({ schemaVersion: 2, deviceId: 'dev' });
    expect(state.workspaces.w1?.tabs[0]).toEqual({
      id: 't1',
      url: 'https://a.test/',
      title: 'A',
      pinned: false,
      groupId: null,
    });
    expect(state.device).toEqual({
      bindings: { '7': 'w1' },
      settings: { showLauncherTab: false, workspaceSort: 'manual', taskbarCompanion: false },
    });
  });
});

describe('launcher markers', () => {
  const base = 'chrome-extension://id/launcher.html';
  it('reads and writes the ws parameter, preserving others', () => {
    expect(readMarker(base)).toBeNull();
    expect(readMarker(undefined)).toBeNull();
    expect(readMarker(`${base}#ws=abc`)).toBe('abc');
    expect(withMarker(base, 'abc')).toBe(`${base}#ws=abc`);
    expect(withMarker(`${base}#e2e=5`, 'abc')).toBe(`${base}#e2e=5&ws=abc`);
    expect(withMarker(`${base}#e2e=5&ws=abc`, null)).toBe(`${base}#e2e=5`);
    expect(withMarker(`${base}#ws=abc`, null)).toBe(base);
    expect(readMarker(`${base}#ws=`)).toBeNull();
  });
});

describe('misc', () => {
  it('escapes ampersands in menu titles', () => {
    expect(menuTitle('R&D & Ops')).toBe('R&&D && Ops');
  });
  it('validates group colors', () => {
    expect(isGroupColor('blue')).toBe(true);
    expect(isGroupColor('magenta')).toBe(false);
    expect(isGroupColor(3)).toBe(false);
  });
});
