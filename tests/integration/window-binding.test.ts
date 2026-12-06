import { describe, expect, it } from 'vitest';
import { LAUNCHER_URL, NEW_TAB_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';

describe('window binding', () => {
  it('creates a workspace from the current window capturing its syncable tabs', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'edge://settings', 'https://b.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Research', windowId: win.id });
    const { workspaces, device } = h.stored();
    expect(workspaces[id]?.tabs.map((t) => t.url)).toEqual(['https://a.test/', 'https://b.test/']);
    expect(device.bindings[String(win.id)]).toBe(id);
    const view = await h.call('view.get', { windowId: win.id });
    expect(view.workspaces[0]).toMatchObject({ name: 'Research', status: 'current', tabCount: 2 });
  });

  it('creates the workspace in a new empty window when the current window is already bound', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id: a } = await h.call('workspace.create', { name: 'A', windowId: win.id });
    const { id: b } = await h.call('workspace.create', { name: 'B', windowId: win.id });
    const { workspaces, device } = h.stored();
    expect(device.bindings[String(win.id)]).toBe(a);
    const bWindow = Object.entries(device.bindings).find(([, ws]) => ws === b)?.[0];
    expect(bWindow).toBeDefined();
    expect(Number(bWindow)).not.toBe(win.id);
    expect(workspaces[b]?.tabs).toEqual([]);
  });

  it('rejects a blank name without creating anything', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await expect(
      h.call('workspace.create', { name: '  ', windowId: win.id }),
    ).rejects.toMatchObject({
      code: 'invalid-name',
    });
    expect(h.stored().workspaces).toEqual({});
  });

  it('opens a closed workspace in a new window with tabs in order', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/', 'https://c.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Work', windowId: win.id });
    h.browser.closeWindow(win.id);
    await h.idle();
    expect(h.stored().device.bindings).toEqual({});

    const origin = h.browser.createWindow([]);
    await h.idle();
    await h.call('workspace.open', { id, windowId: origin.id, fromLauncherTab: false });
    const newWindowId = Number(Object.keys(h.stored().device.bindings)[0]);
    expect(newWindowId).not.toBe(origin.id);
    expect(h.browser.urlsOf(newWindowId)).toEqual([
      'https://a.test/',
      'https://b.test/',
      'https://c.test/',
    ]);
    expect(h.browser.focusedWindow).toBe(newWindowId);
    // Tab IDs are stable across close/reopen
    const before = h.stored().workspaces[id]!.tabs.map((t) => t.id);
    h.browser.navigate(
      h.browser.tabsOf(newWindowId).find((t) => t.url === 'https://b.test/')!.id,
      'https://b2.test/',
    );
    await h.idle();
    const after = h.stored().workspaces[id]!.tabs;
    expect(after.map((t) => t.id)).toEqual(before);
    expect(after[1]?.url).toBe('https://b2.test/');
  });

  it('opens an empty workspace with the default new-tab page', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow([NEW_TAB_URL]);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Empty', windowId: win.id });
    expect(h.stored().workspaces[id]?.tabs).toEqual([]);
    h.browser.closeWindow(win.id);
    await h.idle();
    const other = h.browser.createWindow(['https://x.test/']);
    await h.call('workspace.open', { id, windowId: other.id, fromLauncherTab: false });
    const bound = Number(Object.keys(h.stored().device.bindings)[0]);
    expect(h.browser.urlsOf(bound)).toEqual([NEW_TAB_URL]);
  });

  it('focuses an already open workspace instead of creating a window', async () => {
    const h = await createHarness();
    const w1 = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Work', windowId: w1.id });
    const w2 = h.browser.createWindow(['https://b.test/']);
    await h.idle();
    const windowsBefore = h.browser.windowIds().length;
    await h.call('workspace.open', { id, windowId: w2.id, fromLauncherTab: false });
    expect(h.browser.windowIds()).toHaveLength(windowsBefore);
    expect(h.browser.focusedWindow).toBe(w1.id);
    const view = await h.call('view.get', { windowId: w2.id });
    expect(view.workspaces[0]?.status).toBe('open');
  });

  it('creates exactly one window on a double open', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: win.id });
    h.browser.closeWindow(win.id);
    await h.idle();
    const origin = h.browser.createWindow([]);
    await h.idle();
    const before = h.browser.windowIds().length;
    await Promise.all([
      h.call('workspace.open', { id, windowId: origin.id, fromLauncherTab: false }),
      h.call('workspace.open', { id, windowId: origin.id, fromLauncherTab: false }),
    ]);
    expect(h.browser.windowIds()).toHaveLength(before + 1);
  });

  it('reopens in a new window when the bound window disappeared without an event', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: win.id });
    // Simulate a lost windows.onRemoved event (service worker asleep): binding remains stale.
    await h.browser.local.set({
      'ow.device': { ...h.stored().device, bindings: { '999': id } },
    });
    const origin = h.browser.createWindow([]);
    await h.idle();
    await h.call('workspace.open', { id, windowId: origin.id, fromLauncherTab: false });
    const bindings = h.stored().device.bindings;
    expect(Object.values(bindings)).toEqual([id]);
    expect(bindings['999']).toBeUndefined();
  });

  it('captures new tabs, moves, title changes, attach/detach and removals', async () => {
    const h = await createHarness();
    const w1 = h.browser.createWindow(['https://a.test/']);
    const w2 = h.browser.createWindow(['https://other.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: w1.id });
    const urls = () => h.stored().workspaces[id]!.tabs.map((t) => t.url);

    const created = h.browser.createTab({ windowId: w1.id, url: 'https://b.test/' });
    await h.idle();
    expect(urls()).toEqual(['https://a.test/', 'https://b.test/']);

    await h.browser.tabs.move(created.id, 1); // index 1 = after launcher tab
    await h.idle();
    expect(urls()).toEqual(['https://b.test/', 'https://a.test/']);

    h.browser.navigate(created.id, 'https://b.test/', 'Renamed title');
    await h.idle();
    expect(h.stored().workspaces[id]!.tabs[0]?.title).toBe('Renamed title');

    const foreign = h.browser.tabsOf(w2.id).find((t) => t.url === 'https://other.test/')!;
    h.browser.moveTabToWindow(foreign.id, w1.id);
    await h.idle();
    expect(urls()).toContain('https://other.test/');

    h.browser.moveTabToWindow(foreign.id, w2.id);
    await h.idle();
    expect(urls()).not.toContain('https://other.test/');

    h.browser.closeTab(created.id);
    await h.idle();
    expect(urls()).toEqual(['https://a.test/']);
  });

  it('saves an empty list when every web tab is closed but the window stays open', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: win.id });
    for (const tab of h.browser.tabsOf(win.id).filter((t) => t.url?.startsWith('https'))) {
      h.browser.closeTab(tab.id);
    }
    await h.idle();
    expect(h.browser.hasWindow(win.id)).toBe(true); // launcher tab keeps it open
    expect(h.stored().workspaces[id]?.tabs).toEqual([]);
  });

  it('excludes the launcher tab and internal pages from capture', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: win.id });
    h.browser.createTab({ windowId: win.id, url: 'edge://settings' });
    await h.idle();
    expect(h.browser.urlsOf(win.id, true)).toContain(`${LAUNCHER_URL}#ws=${id}`);
    expect(h.stored().workspaces[id]?.tabs.map((t) => t.url)).toEqual(['https://a.test/']);
  });

  it('keeps a loading tab that temporarily has no URL', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: win.id });
    const tab = h.browser.tabsOf(win.id).find((t) => t.url === 'https://a.test/')!;
    h.browser.navigate(tab.id, '');
    await h.idle();
    expect(h.stored().workspaces[id]?.tabs.map((t) => t.url)).toEqual(['https://a.test/']);
  });

  it('keeps the saved tabs and unbinds when the window closes', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Work', windowId: win.id });
    h.browser.closeWindow(win.id);
    await h.idle();
    expect(h.stored().device.bindings).toEqual({});
    expect(h.stored().workspaces[id]?.tabs.map((t) => t.url)).toEqual([
      'https://a.test/',
      'https://b.test/',
    ]);
    const other = h.browser.createWindow([]);
    const view = await h.call('view.get', { windowId: other.id });
    expect(view.workspaces[0]?.status).toBe('closed');
  });

  it('purges stale bindings on start', async () => {
    const h = await createHarness({ start: false });
    await h.app.repo.init();
    await h.browser.local.set({
      'ow.device': { bindings: { '424242': 'ghost' }, settings: { showLauncherTab: true } },
    });
    await h.app.start();
    expect(h.stored().device.bindings).toEqual({});
  });
});
