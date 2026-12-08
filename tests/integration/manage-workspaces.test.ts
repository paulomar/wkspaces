import { describe, expect, it } from 'vitest';
import { MOVE_MENU_ID } from '../../src/background/context-menus';
import { createHarness } from '../support/harness';

async function setup(names = ['Alpha', 'beta', 'Gamma']) {
  const h = await createHarness();
  const ids: Record<string, string> = {};
  for (const name of names) {
    const win = h.browser.createWindow([`https://${name.toLowerCase()}.test/`]);
    await h.idle();
    ids[name] = (await h.call('workspace.create', { name, windowId: win.id })).id;
  }
  await h.idle();
  const order = async (windowId = -1) =>
    (await h.call('view.get', { windowId })).workspaces.map((w) => w.name);
  return { h, ids, order };
}

describe('workspace.move', () => {
  it('moves before another workspace and to the end', async () => {
    const { h, ids, order } = await setup();
    await h.call('workspace.move', { id: ids.Gamma!, beforeId: ids.Alpha! });
    expect(await order()).toEqual(['Gamma', 'Alpha', 'beta']);
    await h.call('workspace.move', { id: ids.Gamma!, beforeId: null });
    expect(await order()).toEqual(['Alpha', 'beta', 'Gamma']);
  });

  it('rejects unknown ids', async () => {
    const { h, ids } = await setup();
    await expect(h.call('workspace.move', { id: 'nope', beforeId: null })).rejects.toMatchObject({
      code: 'not-found',
    });
    await expect(
      h.call('workspace.move', { id: ids.Alpha!, beforeId: 'nope' }),
    ).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('sort setting', () => {
  it('orders the view and the context menu, and keeps the manual order', async () => {
    const { h, ids, order } = await setup(['beta', 'Project 10', 'Alpha', 'Project 2']);
    await h.call('settings.update', { workspaceSort: 'name-desc' });
    await h.idle();
    expect(await order()).toEqual(['Project 10', 'Project 2', 'beta', 'Alpha']);
    const menu = [...h.browser.menu.values()]
      .filter((m) => m.parentId === MOVE_MENU_ID)
      .map((m) => m.title);
    expect(menu).toEqual(['Project 10', 'Project 2', 'beta', 'Alpha']);

    await h.call('settings.update', { workspaceSort: 'name-asc' });
    const win = h.browser.createWindow(['https://g.test/']);
    await h.idle();
    await h.call('workspace.create', { name: 'Gamma', windowId: win.id });
    expect(await order()).toEqual(['Alpha', 'beta', 'Gamma', 'Project 2', 'Project 10']);

    await h.call('settings.update', { workspaceSort: 'manual' });
    expect(await order()).toEqual(['beta', 'Project 10', 'Alpha', 'Project 2', 'Gamma']);
    expect(h.stored().workspaces[ids.beta!]).toBeDefined();
  });

  it('rejects an unknown sort', async () => {
    const { h } = await setup();
    await expect(
      h.call('settings.update', { workspaceSort: 'size' as never }),
    ).rejects.toMatchObject({ code: 'invalid-input' });
  });
});

describe('workspace.deleteMany', () => {
  it('backs up, deletes, unbinds open windows, and the backup restores them', async () => {
    const { h, ids, order } = await setup();
    const alphaWindow = Number(
      Object.entries(h.stored().device.bindings).find(([, id]) => id === ids.Alpha)?.[0],
    );
    await h.call('workspace.deleteMany', { ids: [ids.Alpha!, ids.Gamma!, 'gone'] });
    await h.idle();
    expect(await order()).toEqual(['beta']);
    expect(Object.values(h.stored().device.bindings)).toEqual([ids.beta]);
    expect(h.browser.windowIds()).toContain(alphaWindow);

    const { snapshots: backups } = await h.call('snapshot.list', {});
    expect(backups[0]).toMatchObject({ reason: 'delete', workspaceCount: 3 });
    await h.call('snapshot.restore', { id: backups[0]!.id });
    await h.idle();
    expect(await order()).toEqual(['Alpha', 'beta', 'Gamma']);
  });

  it('does nothing (no backup) when no id exists', async () => {
    const { h } = await setup();
    await h.call('workspace.deleteMany', { ids: ['gone'] });
    expect((await h.call('snapshot.list', {})).snapshots).toEqual([]);
    expect(Object.keys(h.stored().workspaces)).toHaveLength(3);
  });
});
