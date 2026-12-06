import { describe, expect, it } from 'vitest';
import { MOVE_MENU_ID } from '../../src/background/context-menus';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';

async function threeWorkspaces() {
  const h = await createHarness();
  const ids: Record<string, string> = {};
  const windows: Record<string, number> = {};
  for (const name of ['Home', 'Work', 'Travel']) {
    const w = h.browser.createWindow([`https://${name.toLowerCase()}.test/`]);
    await h.idle();
    ids[name] = (await h.call('workspace.create', { name, windowId: w.id })).id;
    windows[name] = w.id;
  }
  return { h, ids, windows };
}

const visibleChildren = (h: Awaited<ReturnType<typeof createHarness>>) =>
  [...h.browser.menu.values()]
    .filter((i) => i.parentId === MOVE_MENU_ID && i.visible)
    .map((i) => i.title);

describe('move tab to workspace', () => {
  it('moves a live tab to an open workspace window', async () => {
    const { h, ids, windows } = await threeWorkspaces();
    const tab = h.browser.createTab({ windowId: windows.Work!, url: 'https://moved.test/' });
    await h.idle();
    await h.call('tab.moveToWorkspace', { tabId: tab.id, workspaceId: ids.Home! });
    expect(h.browser.urlsOf(windows.Home!).at(-1)).toBe('https://moved.test/');
    const ws = h.stored().workspaces;
    expect(ws[ids.Home!]!.tabs.map((t) => t.url)).toContain('https://moved.test/');
    expect(ws[ids.Work!]!.tabs.map((t) => t.url)).not.toContain('https://moved.test/');
  });

  it('appends to a closed workspace and closes the tab', async () => {
    const { h, ids, windows } = await threeWorkspaces();
    h.browser.closeWindow(windows.Travel!);
    await h.idle();
    const tab = h.browser.createTab({ windowId: windows.Work!, url: 'https://later.test/' });
    await h.idle();
    await h.call('tab.moveToWorkspace', { tabId: tab.id, workspaceId: ids.Travel! });
    expect(h.stored().workspaces[ids.Travel!]!.tabs.map((t) => t.url)).toEqual([
      'https://travel.test/',
      'https://later.test/',
    ]);
    expect(h.browser.urlsOf(windows.Work!)).not.toContain('https://later.test/');
  });

  it('refuses non-syncable pages and unknown workspaces', async () => {
    const { h, ids, windows } = await threeWorkspaces();
    const tab = h.browser.createTab({ windowId: windows.Work!, url: 'edge://settings' });
    await h.idle();
    await expect(
      h.call('tab.moveToWorkspace', { tabId: tab.id, workspaceId: ids.Home! }),
    ).rejects.toMatchObject({
      code: 'not-syncable',
    });
    expect(h.browser.urlsOf(windows.Work!)).toContain('edge://settings');
    const web = h.browser.tabsOf(windows.Work!).find((t) => t.url === 'https://work.test/')!;
    await expect(
      h.call('tab.moveToWorkspace', { tabId: web.id, workspaceId: 'ghost' }),
    ).rejects.toMatchObject({
      code: 'not-found',
    });
  });

  it('moving to the workspace of the same window is a no-op', async () => {
    const { h, ids, windows } = await threeWorkspaces();
    const web = h.browser.tabsOf(windows.Work!).find((t) => t.url === 'https://work.test/')!;
    await h.call('tab.moveToWorkspace', { tabId: web.id, workspaceId: ids.Work! });
    expect(h.browser.urlsOf(windows.Work!)).toEqual(['https://work.test/']);
  });
});

describe('context menu', () => {
  it('lists the other workspaces and follows focus, renames and deletion', async () => {
    const { h, ids, windows } = await threeWorkspaces();
    expect(h.browser.menu.get(MOVE_MENU_ID)?.title).toBe('Move tab to workspace');
    // Travel was created last, so its window is focused.
    expect(visibleChildren(h)).toEqual(['Home', 'Work']);
    h.browser.focusWindow(windows.Home!);
    await h.idle();
    expect(visibleChildren(h)).toEqual(['Work', 'Travel']);

    await h.call('workspace.rename', { id: ids.Work!, name: 'R&D' });
    expect(visibleChildren(h)).toEqual(['R&&D', 'Travel']);
    await h.call('workspace.delete', { id: ids.Travel! });
    expect(visibleChildren(h)).toEqual(['R&&D']);
  });

  it('hides the parent when there is no other workspace, and has no menu without workspaces', async () => {
    const h = await createHarness();
    expect(h.browser.menu.size).toBe(0);
    const w = h.browser.createWindow(['https://solo.test/']);
    await h.idle();
    await h.call('workspace.create', { name: 'Solo', windowId: w.id });
    expect(h.browser.menu.get(MOVE_MENU_ID)?.visible).toBe(false);
  });

  it('moves the clicked tab and ignores unrelated menu ids', async () => {
    const { h, ids, windows } = await threeWorkspaces();
    const tab = h.browser.createTab({ windowId: windows.Work!, url: 'https://ctx.test/' });
    await h.idle();
    h.browser.clickMenu('something-else', tab.id);
    h.browser.clickMenu(`${MOVE_MENU_ID}:${ids.Home!}`, tab.id);
    await h.idle();
    expect(h.browser.urlsOf(windows.Home!)).toContain('https://ctx.test/');
    expect(h.browser.tabsOf(windows.Home!).some((t) => t.url?.startsWith(LAUNCHER_URL))).toBe(true);
  });
});
