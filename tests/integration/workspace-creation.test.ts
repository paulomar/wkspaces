import { describe, expect, it } from 'vitest';
import { EXTENSION_ORIGIN, NEW_TAB_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';

const IMPORT_URL = `${EXTENSION_ORIGIN}import.html`;

describe('workspace creation placement', () => {
  it('reports the importable tab count of an unbound window', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'edge://settings', 'https://b.test/']);
    await h.idle();
    expect((await h.call('view.get', { windowId: win.id })).importableTabCount).toBe(2);
  });

  it('reports 0 for an empty window and for a bound window', async () => {
    const h = await createHarness();
    const empty = h.browser.createWindow([NEW_TAB_URL]);
    const bound = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    expect((await h.call('view.get', { windowId: empty.id })).importableTabCount).toBe(0);
    await h.call('workspace.create', { name: 'A', windowId: bound.id });
    expect((await h.call('view.get', { windowId: bound.id })).importableTabCount).toBe(0);
  });

  it('adopts an empty window without tabs', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow([NEW_TAB_URL]);
    await h.idle();
    const { id } = await h.call('workspace.create', {
      name: 'Fresh',
      windowId: win.id,
      placement: 'adopt',
    });
    const { workspaces, device } = h.stored();
    expect(workspaces[id]?.tabs).toEqual([]);
    expect(device.bindings[String(win.id)]).toBe(id);
  });

  it('adopts a window with tabs, keeping their order', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', {
      name: 'Research',
      windowId: win.id,
      placement: 'adopt',
    });
    expect(h.stored().workspaces[id]?.tabs.map((t) => t.url)).toEqual([
      'https://a.test/',
      'https://b.test/',
    ]);
    expect(h.stored().device.bindings[String(win.id)]).toBe(id);
  });

  it('new-window leaves the current window untouched and unbound', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    const windowsBefore = h.browser.windowIds().length;
    const { id } = await h.call('workspace.create', {
      name: 'Research',
      windowId: win.id,
      placement: 'new-window',
    });
    await h.idle();
    const { workspaces, device } = h.stored();
    expect(workspaces[id]?.tabs).toEqual([]);
    expect(device.bindings[String(win.id)]).toBeUndefined();
    const bound = Object.entries(device.bindings).find(([, ws]) => ws === id)?.[0];
    expect(Number(bound)).not.toBe(win.id);
    expect(h.browser.windowIds().length).toBe(windowsBefore + 1);
    expect(h.browser.urlsOf(win.id)).toEqual(['https://a.test/', 'https://b.test/']);
  });
});

describe('import.open', () => {
  it('opens the guide once and focuses it afterwards', async () => {
    const h = await createHarness();
    const a = h.browser.createWindow(['https://a.test/']);
    const b = h.browser.createWindow(['https://b.test/']);
    await h.idle();
    await h.call('import.open', { windowId: a.id });
    expect(h.browser.tabsOf(a.id).find((t) => t.active)?.url).toBe(IMPORT_URL);
    h.browser.focusWindow(b.id);
    await h.call('import.open', { windowId: b.id });
    expect(h.browser.urlsOf(b.id, true)).not.toContain(IMPORT_URL);
    expect(h.browser.focusedWindow).toBe(a.id);
  });
});
