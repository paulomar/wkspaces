import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createWorkspace, renameWorkspace } from '../../src/domain/workspaces';
import { migrate } from '../../src/storage/migrations';
import { Mutex } from '../../src/storage/mutex';
import { ReadOnlyError, Repository } from '../../src/storage/repository';
import { KEYS } from '../../src/storage/schema';
import { MemoryStorage } from '../support/memory-storage';

const ids = () => {
  let n = 0;
  return { next: () => `id-${++n}` };
};

describe('Mutex', () => {
  it('runs tasks in FIFO order without overlap', async () => {
    const mutex = new Mutex();
    const log: string[] = [];
    const task = (name: string, ms: number) =>
      mutex.run(async () => {
        log.push(`start ${name}`);
        await new Promise((r) => setTimeout(r, ms));
        log.push(`end ${name}`);
      });
    await Promise.all([task('a', 10), task('b', 0), task('c', 5)]);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('continues after a failing task', async () => {
    const mutex = new Mutex();
    await expect(mutex.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(mutex.run(() => 42)).resolves.toBe(42);
  });
});

describe('migrate', () => {
  it('applies steps in order', () => {
    const steps = {
      1: (d: Record<string, unknown>) => ({ ...d, a: 1 }),
      2: (d: Record<string, unknown>) => ({ ...d, b: 2 }),
    };
    expect(migrate({}, 1, 3, steps)).toEqual({ a: 1, b: 2 });
  });
  it('fails on a missing step', () => {
    expect(() => migrate({}, 1, 2, {})).toThrow(/Missing migration/);
  });
});

describe('Repository', () => {
  it('initializes fresh storage with schema v1 and a device id', async () => {
    const storage = new MemoryStorage();
    const repo = new Repository(storage, ids());
    await expect(repo.init()).resolves.toBe('ok');
    expect(storage.snapshot(KEYS.meta)).toEqual({ schemaVersion: 2, deviceId: 'id-1' });
    const state = await repo.read();
    expect(state.workspaces).toEqual({});
    expect(state.device).toEqual({
      bindings: {},
      settings: { showLauncherTab: true, workspaceSort: 'manual', taskbarCompanion: false },
    });
  });

  it('init is idempotent', async () => {
    const storage = new MemoryStorage();
    const repo = new Repository(storage, ids());
    await Promise.all([repo.init(), repo.init()]);
    expect(storage.writes).toBe(1);
  });

  it('persists across repository instances (service worker restart)', async () => {
    const storage = new MemoryStorage();
    const first = new Repository(storage, ids());
    await first.mutate((s) => ({
      ...s,
      workspaces: createWorkspace(s.workspaces, { id: 'w', name: 'Work', tabs: [], now: 1 }),
    }));
    const second = new Repository(storage, ids());
    expect((await second.read()).workspaces.w?.name).toBe('Work');
    expect((await second.read()).meta.deviceId).toBe('id-1');
  });

  it('migrates older schema versions', async () => {
    const storage = new MemoryStorage();
    await storage.set({ [KEYS.meta]: { schemaVersion: 1, deviceId: 'd' }, [KEYS.workspaces]: {} });
    const repo = new Repository(storage, ids(), 2, {
      1: (data) => ({ ...data, 'ow.extra': true }),
    });
    await expect(repo.init()).resolves.toBe('ok');
    expect(storage.snapshot(KEYS.meta)).toEqual({ schemaVersion: 2, deviceId: 'd' });
    expect(storage.snapshot('ow.extra')).toBe(true);
  });

  it('refuses to modify data written by a newer version', async () => {
    const storage = new MemoryStorage();
    await storage.set({
      [KEYS.meta]: { schemaVersion: 99, deviceId: 'd' },
      [KEYS.workspaces]: { x: 1 },
    });
    const writes = storage.writes;
    const repo = new Repository(storage, ids());
    await expect(repo.init()).resolves.toBe('future-version');
    expect(repo.readOnly).toBe(true);
    await expect(repo.mutate((s) => s)).rejects.toBeInstanceOf(ReadOnlyError);
    expect(storage.writes).toBe(writes);
    expect(storage.snapshot(KEYS.workspaces)).toEqual({ x: 1 });
  });

  it('fills defaults when device state is missing or partial', async () => {
    const storage = new MemoryStorage();
    await storage.set({ [KEYS.meta]: { schemaVersion: 2, deviceId: 'd' } });
    const repo = new Repository(storage, ids());
    expect((await repo.read()).device).toEqual({
      bindings: {},
      settings: { showLauncherTab: true, workspaceSort: 'manual', taskbarCompanion: false },
    });
    await storage.set({ [KEYS.device]: { settings: {} } });
    expect((await repo.read()).device).toEqual({
      bindings: {},
      settings: { showLauncherTab: true, workspaceSort: 'manual', taskbarCompanion: false },
    });
  });

  it('writes only the keys that changed and skips no-op mutations', async () => {
    const storage = new MemoryStorage();
    const repo = new Repository(storage, ids());
    await repo.init();
    const before = storage.writes;
    await repo.mutate((s) => s);
    expect(storage.writes).toBe(before);
    const result = await repo.mutate((s) => ({
      state: {
        ...s,
        device: { ...s.device, settings: { ...s.device.settings, showLauncherTab: false } },
      },
      result: 'done',
    }));
    expect(result).toBe('done');
    expect(storage.writes).toBe(before + 1);
  });

  it('never loses concurrent updates (property)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.string({ minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 20 }),
        async (names) => {
          const storage = new MemoryStorage();
          const repo = new Repository(storage, ids());
          await repo.mutate((s) => ({
            ...s,
            workspaces: Object.fromEntries(
              names.map((_, i) => [
                `w${i}`,
                {
                  id: `w${i}`,
                  name: 'x',
                  color: '#000000',
                  sortKey: 'i',
                  tabs: [],
                  groups: [],
                  createdAt: 0,
                  updatedAt: 0,
                },
              ]),
            ),
          }));
          await Promise.all(
            names.map((name, i) =>
              repo.mutate((s) => ({
                ...s,
                workspaces: renameWorkspace(s.workspaces, `w${i}`, `n-${name}`, i + 1),
              })),
            ),
          );
          const state = await repo.read();
          return names.every((name, i) => {
            const expected = `n-${name}`.replace(/\s+/g, ' ').trim();
            return state.workspaces[`w${i}`]?.name === expected;
          });
        },
      ),
      { numRuns: 30 },
    );
  });
});
