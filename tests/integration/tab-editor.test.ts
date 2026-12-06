import { describe, expect, it } from 'vitest';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';

async function closedWorkspace() {
  const h = await createHarness();
  const win = h.browser.createWindow([
    'https://p.test/',
    'https://a.test/',
    'https://b.test/',
    'https://c.test/',
  ]);
  await h.idle();
  const [p, , b, c] = h.browser.tabsOf(win.id).filter((t) => !t.url?.startsWith(LAUNCHER_URL));
  await h.browser.tabs.update(p!.id, { pinned: true });
  const g = await h.browser.tabs.group([b!.id, c!.id], { windowId: win.id });
  await h.browser.tabGroups.update(g, { title: 'Docs', color: 'green' });
  await h.idle();
  const { id } = await h.call('workspace.create', { name: 'Work', windowId: win.id });
  const keep = h.browser.createWindow(['https://keepalive.test/']);
  await h.idle();
  return { h, win, id, keep };
}

describe('tab editor commands', () => {
  it('lists tabs with pin/group info and move permissions; open workspaces are read-only', async () => {
    const { h, win, id } = await closedWorkspace();
    let view = await h.call('workspace.tabs.get', { id });
    expect(view.editable).toBe(false);
    expect(view.tabs.every((t) => !t.canMoveUp && !t.canMoveDown)).toBe(true);
    await expect(
      h.call('workspace.tabs.remove', { id, tabId: view.tabs[0]!.id }),
    ).rejects.toMatchObject({
      code: 'workspace-open',
    });

    h.browser.closeWindow(win.id);
    await h.idle();
    view = await h.call('workspace.tabs.get', { id });
    expect(view.editable).toBe(true);
    expect(
      view.tabs.map((t) => [
        t.url,
        t.pinned,
        t.groupTitle,
        t.groupColor,
        t.canMoveUp,
        t.canMoveDown,
      ]),
    ).toEqual([
      ['https://p.test/', true, null, null, false, false],
      ['https://a.test/', false, null, null, false, false],
      ['https://b.test/', false, 'Docs', 'green', false, true],
      ['https://c.test/', false, 'Docs', 'green', true, false],
    ]);
  });

  it('removes and reorders tabs of a closed workspace', async () => {
    const { h, win, id } = await closedWorkspace();
    h.browser.closeWindow(win.id);
    await h.idle();
    const view = await h.call('workspace.tabs.get', { id });
    const [, a, b, c] = view.tabs;
    await h.call('workspace.tabs.move', { id, tabId: c!.id, direction: 'up' });
    expect(h.stored().workspaces[id]!.tabs.map((t) => t.url)).toEqual([
      'https://p.test/',
      'https://a.test/',
      'https://c.test/',
      'https://b.test/',
    ]);
    await h.call('workspace.tabs.remove', { id, tabId: a!.id });
    await h.call('workspace.tabs.remove', { id, tabId: b!.id });
    await h.call('workspace.tabs.remove', { id, tabId: c!.id });
    const ws = h.stored().workspaces[id]!;
    expect(ws.tabs.map((t) => t.url)).toEqual(['https://p.test/']);
    expect(ws.groups).toEqual([]);
  });

  it('opens a single saved tab in the current window without changing the workspace', async () => {
    const { h, win, id, keep } = await closedWorkspace();
    h.browser.closeWindow(win.id);
    await h.idle();
    const before = h.stored().workspaces[id];
    await h.call('tab.openHere', { url: 'https://a.test/', windowId: keep.id });
    expect(h.browser.tabsOf(keep.id).find((t) => t.active)?.url).toBe('https://a.test/');
    expect(h.stored().workspaces[id]).toEqual(before);
    await expect(
      h.call('tab.openHere', { url: 'javascript:alert(1)', windowId: keep.id }),
    ).rejects.toMatchObject({
      code: 'not-syncable',
    });
  });

  it('reports not-found for unknown workspaces', async () => {
    const h = await createHarness();
    await expect(h.call('workspace.tabs.get', { id: 'nope' })).rejects.toMatchObject({
      code: 'not-found',
    });
  });
});
