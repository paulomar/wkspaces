import { describe, expect, it } from 'vitest';
import { PRESET_COLORS } from '../../src/domain/colors';
import { COMMAND_CHANNEL } from '../../src/shared/messages';
import { KEYS } from '../../src/storage/schema';
import { FakeBrowser } from '../support/fake-browser';
import { createHarness } from '../support/harness';

describe('command router', () => {
  it('renames, recolors and deletes a workspace (window stays open)', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Research', windowId: win.id });
    expect(h.stored().workspaces[id]?.color).toBe(PRESET_COLORS[0]);

    await h.call('workspace.rename', { id, name: '  Deep Research ' });
    await h.call('workspace.rename', { id, name: '   ' });
    expect(h.stored().workspaces[id]?.name).toBe('Deep Research');

    await h.call('workspace.recolor', { id, color: '#123abc' });
    expect(h.stored().workspaces[id]?.color).toBe('#123ABC');
    await expect(h.call('workspace.recolor', { id, color: 'red' })).rejects.toMatchObject({
      code: 'invalid-color',
    });

    await h.call('workspace.delete', { id });
    expect(h.stored().workspaces).toEqual({});
    expect(h.stored().device.bindings).toEqual({});
    expect(h.browser.hasWindow(win.id)).toBe(true);
  });

  it('sets, clears and validates the workspace icon', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Work', windowId: win.id });
    let view = await h.call('view.get', { windowId: win.id });
    expect(view.workspaces[0]?.icon).toBeNull();

    await h.call('workspace.setIcon', { id, icon: 'badge:B' });
    expect(h.stored().workspaces[id]?.icon).toBe('badge:B');
    view = await h.call('view.get', { windowId: win.id });
    expect(view.workspaces[0]?.icon).toBe('badge:B');

    await expect(h.call('workspace.setIcon', { id, icon: 'glyph:s:nope' })).rejects.toMatchObject({
      code: 'invalid-input',
    });
    expect(h.stored().workspaces[id]?.icon).toBe('badge:B');
    await expect(
      h.call('workspace.setIcon', { id: 'missing', icon: 'badge' }),
    ).rejects.toMatchObject({ code: 'not-found' });

    await h.call('workspace.setIcon', { id, icon: 'app' });
    expect(h.stored().workspaces[id]?.icon).toBeUndefined();
    await h.call('workspace.setIcon', { id, icon: 'glyph:s:plane' });
    await h.call('workspace.setIcon', { id, icon: null });
    view = await h.call('view.get', { windowId: win.id });
    expect(view.workspaces[0]?.icon).toBeNull();
  });

  it('lists workspaces in order with status for the requesting window', async () => {
    const h = await createHarness();
    const w1 = h.browser.createWindow(['https://a.test/']);
    const w2 = h.browser.createWindow(['https://b.test/']);
    const w3 = h.browser.createWindow(['https://c.test/']);
    await h.idle();
    await h.call('workspace.create', { name: 'Work', windowId: w1.id });
    await h.call('workspace.create', { name: 'Home', windowId: w2.id });
    await h.call('workspace.create', { name: 'Closed', windowId: w3.id });
    h.browser.closeWindow(w3.id);
    await h.idle();
    const view = await h.call('view.get', { windowId: w1.id });
    expect(view.status).toBe('ok');
    expect(view.currentWorkspaceId).not.toBeNull();
    expect(view.workspaces.map((w) => [w.name, w.status])).toEqual([
      ['Work', 'current'],
      ['Home', 'open'],
      ['Closed', 'closed'],
    ]);
  });

  it('reports unknown commands and not-found errors', async () => {
    const h = await createHarness();
    const unknown = await h.app.handle({
      channel: COMMAND_CHANNEL,
      name: 'nope',
      payload: {},
    } as never);
    expect(unknown).toMatchObject({ ok: false, error: { code: 'unknown-command' } });
    await expect(h.call('workspace.rename', { id: 'missing', name: 'x' })).rejects.toMatchObject({
      code: 'not-found',
    });
    await expect(
      h.call('workspace.open', { id: 'missing', windowId: 1, fromLauncherTab: false }),
    ).rejects.toMatchObject({
      code: 'not-found',
    });
  });

  it('recognizes command messages', async () => {
    const h = await createHarness();
    expect(h.app.isCommandMessage({ channel: COMMAND_CHANNEL, name: 'view.get' })).toBe(true);
    expect(h.app.isCommandMessage({ channel: 'other', name: 'x' })).toBe(false);
    expect(h.app.isCommandMessage(null)).toBe(false);
  });

  it('enters read-only mode for data from a newer version', async () => {
    const browser = new FakeBrowser();
    await browser.local.set({ [KEYS.meta]: { schemaVersion: 99, deviceId: 'd' } });
    const h = await createHarness({ browser });
    const win = browser.createWindow(['https://a.test/']);
    await h.idle();
    const view = await h.call('view.get', { windowId: win.id });
    expect(view.status).toBe('future-version');
    await expect(h.call('workspace.create', { name: 'X', windowId: win.id })).rejects.toMatchObject(
      {
        code: 'read-only',
      },
    );
  });

  it('reports internal errors with their message', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    h.browser.tabs.query = () => Promise.reject(new Error('kaboom'));
    await expect(h.call('workspace.create', { name: 'X', windowId: win.id })).rejects.toMatchObject(
      {
        code: 'internal',
        message: 'kaboom',
      },
    );
  });
});
