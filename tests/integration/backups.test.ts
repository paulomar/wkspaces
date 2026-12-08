import { describe, expect, it } from 'vitest';
import {
  MAX_AUTO_SNAPSHOTS,
  MAX_MANUAL_SNAPSHOTS,
  SYNC_SNAPSHOT_INTERVAL_MS,
} from '../../src/background/snapshot-store';
import { EXPORT_FORMAT } from '../../src/domain/sync/portable';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness, manualClock } from '../support/harness';

async function withWorkspaces() {
  const h = await createHarness();
  const work = h.browser.createWindow(['https://1.test/', 'https://2.test/']);
  await h.idle();
  const { id: workId } = await h.call('workspace.create', { name: 'Work', windowId: work.id });
  const home = h.browser.createWindow(['https://home.test/']);
  await h.idle();
  const { id: homeId } = await h.call('workspace.create', { name: 'Home', windowId: home.id });
  return { h, work, workId, home, homeId };
}

const web = (h: Awaited<ReturnType<typeof createHarness>>, windowId: number) =>
  h.browser.urlsOf(windowId).filter((u) => !u.startsWith(LAUNCHER_URL));

describe('backups', () => {
  it('creates, lists and restores backups, updating open windows', async () => {
    const { h, work, workId, homeId } = await withWorkspaces();
    const backup = await h.call('snapshot.create', {});
    expect(backup).toMatchObject({ reason: 'manual', workspaceCount: 2 });

    await h.call('workspace.delete', { id: homeId });
    h.browser.createTab({ windowId: work.id, url: 'https://3.test/' });
    await h.idle();
    expect(web(h, work.id)).toEqual(['https://1.test/', 'https://2.test/', 'https://3.test/']);

    await h.call('snapshot.restore', { id: backup.id });
    expect(
      Object.values(h.stored().workspaces)
        .map((w) => w.name)
        .sort(),
    ).toEqual(['Home', 'Work']);
    expect(web(h, work.id)).toEqual(['https://1.test/', 'https://2.test/']);
    expect(h.stored().device.bindings[String(work.id)]).toBe(workId);
    expect((await h.call('snapshot.list', {})).snapshots.map((s) => s.reason)).toEqual([
      'restore',
      'manual',
    ]);
    await expect(h.call('snapshot.restore', { id: 'nope' })).rejects.toMatchObject({
      code: 'not-found',
    });
  });

  it('unbinds open workspaces missing from the restored backup but keeps their windows', async () => {
    const h = await createHarness();
    const backup = await h.call('snapshot.create', {});
    const win = h.browser.createWindow(['https://x.test/']);
    await h.idle();
    await h.call('workspace.create', { name: 'Later', windowId: win.id });
    await h.call('snapshot.restore', { id: backup.id });
    expect(h.stored().workspaces).toEqual({});
    expect(h.stored().device.bindings).toEqual({});
    expect(h.browser.hasWindow(win.id)).toBe(true);
  });

  it('keeps ten automatic and ten manual backups and rate-limits sync backups', async () => {
    const clock = manualClock();
    const h = await createHarness({ clock });
    const store = h.app.snapshots;
    for (let i = 0; i < 12; i++) {
      clock.advance(1);
      await store.add('manual', {});
      clock.advance(1);
      await store.add('import', {});
    }
    const list = await store.list();
    expect(list.filter((s) => s.reason === 'manual')).toHaveLength(MAX_MANUAL_SNAPSHOTS);
    expect(list.filter((s) => s.reason === 'import')).toHaveLength(MAX_AUTO_SNAPSHOTS);
    expect(list.map((s) => s.createdAt)).toEqual(
      [...list.map((s) => s.createdAt)].sort((a, b) => b - a),
    );

    expect(await store.add('sync', {})).not.toBeNull();
    clock.advance(SYNC_SNAPSHOT_INTERVAL_MS - 1);
    expect(await store.add('sync', {})).toBeNull();
    clock.advance(2);
    expect(await store.add('sync', {})).not.toBeNull();
  });

  it('reports the storage used by backups', async () => {
    const { h } = await withWorkspaces();
    expect((await h.call('snapshot.list', {})).bytesInUse).toBe(0);
    await h.call('snapshot.create', {});
    const { bytesInUse } = await h.call('snapshot.list', {});
    expect(bytesInUse).toBeGreaterThan(100);
  });

  it('does not back up when an apply changes nothing', async () => {
    const { h } = await withWorkspaces();
    const json = (await h.call('data.export', {})).json;
    expect(await h.call('data.import', { json, mode: 'replace' })).toEqual({
      changed: false,
      workspaceCount: 2,
    });
    expect((await h.call('snapshot.list', {})).snapshots).toEqual([]);
  });
});

describe('export and import', () => {
  it('exports every workspace as a dated JSON file', async () => {
    const { h } = await withWorkspaces();
    const { fileName, json } = await h.call('data.export', {});
    expect(fileName).toMatch(/^openworkspaces-\d{4}-\d{2}-\d{2}\.json$/);
    const file = JSON.parse(json) as {
      format: string;
      workspaces: { name: string; tabs: unknown[] }[];
    };
    expect(file.format).toBe(EXPORT_FORMAT);
    expect(file.workspaces.map((w) => [w.name, w.tabs.length])).toEqual([
      ['Work', 2],
      ['Home', 1],
    ]);
  });

  it('merge import adds missing workspaces and keeps local ones', async () => {
    const source = await withWorkspaces();
    const { json } = await source.h.call('data.export', {});
    const target = await createHarness({ idPrefix: 'other' });
    const win = target.browser.createWindow(['https://mine.test/']);
    await target.idle();
    await target.call('workspace.create', { name: 'Mine', windowId: win.id });
    expect(await target.call('data.import', { json, mode: 'merge' })).toEqual({
      changed: true,
      workspaceCount: 3,
    });
    expect(
      Object.values(target.stored().workspaces)
        .map((w) => w.name)
        .sort(),
    ).toEqual(['Home', 'Mine', 'Work']);
    expect((await target.call('snapshot.list', {})).snapshots[0]?.reason).toBe('import');
  });

  it('replace import makes local workspaces exactly the file and updates open windows', async () => {
    const { h, work, workId, homeId } = await withWorkspaces();
    const file = JSON.parse((await h.call('data.export', {})).json) as {
      workspaces: { id: string; tabs: { url: string }[] }[];
    };
    const edited = {
      ...file,
      workspaces: file.workspaces
        .filter((w) => w.id !== homeId)
        .map((w) => ({
          ...w,
          tabs: [...w.tabs, { id: 'new', url: 'https://added.test/', title: 'Added' }],
        })),
    };
    await h.call('data.import', { json: JSON.stringify(edited), mode: 'replace' });
    expect(Object.keys(h.stored().workspaces)).toEqual([workId]);
    expect(web(h, work.id)).toEqual(['https://1.test/', 'https://2.test/', 'https://added.test/']);
  });

  it('rejects invalid files without changes', async () => {
    const { h } = await withWorkspaces();
    const before = h.stored().workspaces;
    await expect(
      h.call('data.import', { json: '{"hello":1}', mode: 'replace' }),
    ).rejects.toMatchObject({
      code: 'invalid-file',
    });
    expect(h.stored().workspaces).toEqual(before);
  });
});
