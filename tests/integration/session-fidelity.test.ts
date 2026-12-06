import { describe, expect, it } from 'vitest';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';

async function workspaceWithShape() {
  const h = await createHarness();
  const win = h.browser.createWindow([
    'https://p.test/',
    'https://a.test/',
    'https://b.test/',
    'https://c.test/',
  ]);
  await h.idle();
  const [p, a, b, c] = h.browser.tabsOf(win.id).filter((t) => !t.url?.startsWith(LAUNCHER_URL));
  await h.browser.tabs.update(p!.id, { pinned: true });
  const group = await h.browser.tabs.group([b!.id, c!.id], { windowId: win.id });
  await h.browser.tabGroups.update(group, { title: 'Docs', color: 'blue', collapsed: true });
  await h.idle();
  const { id } = await h.call('workspace.create', { name: 'Shaped', windowId: win.id });
  return { h, win, id, tabs: { p: p!, a: a!, b: b!, c: c! } };
}

describe('pinned tabs and groups', () => {
  it('captures pinned state and groups when creating a workspace', async () => {
    const { h, id } = await workspaceWithShape();
    const ws = h.stored().workspaces[id]!;
    expect(ws.tabs.map((t) => [t.url, t.pinned, t.groupId !== null])).toEqual([
      ['https://p.test/', true, false],
      ['https://a.test/', false, false],
      ['https://b.test/', false, true],
      ['https://c.test/', false, true],
    ]);
    expect(ws.groups).toEqual([
      { id: ws.tabs[2]!.groupId, title: 'Docs', color: 'blue', collapsed: true },
    ]);
  });

  it('captures later pin and group changes with stable group ids', async () => {
    const { h, win, id, tabs } = await workspaceWithShape();
    const groupId = h.stored().workspaces[id]!.groups[0]!.id;
    await h.browser.tabs.update(tabs.a.id, { pinned: true });
    const live = h.browser.groupsOf(win.id)[0]!;
    await h.browser.tabGroups.update(live.id, { title: 'Docs 2', collapsed: false });
    await h.idle();
    const ws = h.stored().workspaces[id]!;
    expect(ws.tabs.filter((t) => t.pinned).map((t) => t.url)).toEqual([
      'https://p.test/',
      'https://a.test/',
    ]);
    expect(ws.groups).toEqual([{ id: groupId, title: 'Docs 2', color: 'blue', collapsed: false }]);

    h.browser.ungroup(tabs.b.id);
    h.browser.ungroup(tabs.c.id);
    await h.idle();
    expect(h.stored().workspaces[id]!.groups).toEqual([]);
  });

  it('maps unknown browser group colors to grey', async () => {
    const { h, win, id } = await workspaceWithShape();
    await h.browser.tabGroups.update(h.browser.groupsOf(win.id)[0]!.id, { color: 'magenta' });
    await h.idle();
    expect(h.stored().workspaces[id]!.groups[0]!.color).toBe('grey');
  });

  it('restores pins and groups on open with the same saved ids', async () => {
    const { h, win, id } = await workspaceWithShape();
    const before = h.stored().workspaces[id]!;
    const other = h.browser.createWindow(['https://other.test/']);
    h.browser.closeWindow(win.id);
    await h.idle();
    await h.call('workspace.open', { id, windowId: other.id, fromLauncherTab: false });
    const reopened = Number(
      Object.keys(h.stored().device.bindings).find((w) => h.stored().device.bindings[w] === id),
    );
    const tabs = h.browser.tabsOf(reopened).filter((t) => !t.url?.startsWith(LAUNCHER_URL));
    expect(tabs.map((t) => [t.url, t.pinned, t.groupId >= 0])).toEqual([
      ['https://p.test/', true, false],
      ['https://a.test/', false, false],
      ['https://b.test/', false, true],
      ['https://c.test/', false, true],
    ]);
    expect(h.browser.groupsOf(reopened)).toMatchObject([
      { title: 'Docs', color: 'blue', collapsed: true },
    ]);
    await h.idle();
    const after = h.stored().workspaces[id]!;
    expect(after.tabs.map((t) => t.id)).toEqual(before.tabs.map((t) => t.id));
    expect(after.groups).toEqual(before.groups);
  });

  it('keeps going when a group cannot be restored', async () => {
    const { h, win, id } = await workspaceWithShape();
    const other = h.browser.createWindow(['https://other.test/']);
    h.browser.closeWindow(win.id);
    await h.idle();
    h.browser.tabs.group = () => Promise.reject(new Error('groups unsupported'));
    await h.call('workspace.open', { id, windowId: other.id, fromLauncherTab: false });
    expect(Object.values(h.stored().device.bindings)).toContain(id);
  });
});

describe('close & save', () => {
  it('captures and closes the window; the workspace keeps its tabs', async () => {
    const { h, win, id, tabs } = await workspaceWithShape();
    h.browser.createWindow(['https://keepalive.test/']);
    h.browser.navigate(tabs.a.id, 'https://a2.test/');
    await h.call('workspace.close', { id });
    expect(h.browser.hasWindow(win.id)).toBe(false);
    expect(h.stored().device.bindings[String(win.id)]).toBeUndefined();
    expect(h.stored().workspaces[id]!.tabs.map((t) => t.url)).toContain('https://a2.test/');
  });

  it('keeps the binding when the browser blocks the close (prompt cancelled)', async () => {
    const { h, win, id } = await workspaceWithShape();
    h.browser.blockWindowClose = true;
    await h.call('workspace.close', { id });
    expect(h.browser.hasWindow(win.id)).toBe(true);
    expect(h.stored().device.bindings[String(win.id)]).toBe(id);
  });

  it('is a no-op for a closed workspace', async () => {
    const { h, win, id } = await workspaceWithShape();
    h.browser.createWindow(['https://keepalive.test/']);
    h.browser.closeWindow(win.id);
    await h.idle();
    const windows = h.browser.windowIds().length;
    await h.call('workspace.close', { id });
    expect(h.browser.windowIds()).toHaveLength(windows);
  });

  it('never saves an empty list when capture races a closed window', async () => {
    const { h, win, id } = await workspaceWithShape();
    const before = h.stored().workspaces[id]!.tabs.length;
    h.browser.createWindow(['https://keepalive.test/']);
    // Window disappears but the unbind has not been processed yet.
    await h.app.binder.capture(win.id + 999);
    h.browser.closeWindow(win.id);
    await h.app.binder.capture(win.id);
    await h.idle();
    expect(h.stored().workspaces[id]!.tabs).toHaveLength(before);
  });
});
