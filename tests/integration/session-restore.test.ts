import { describe, expect, it } from 'vitest';
import { createBackground } from '../../src/background/app';
import type { FakeBrowser, RestoredWindow } from '../support/fake-browser';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness, sequentialIds, steppingClock } from '../support/harness';

/** Restarts the "browser": new background instance on the same storage, windows restored. */
async function restart(browser: FakeBrowser, restored: RestoredWindow[]) {
  browser.restartBrowser(restored);
  const app = createBackground(browser, {
    ids: sequentialIds('r'),
    clock: steppingClock(10_000),
    captureDelayMs: 5,
    heuristicDelayMs: 5,
  });
  browser.emitStartup();
  const windows = browser.restoreSession();
  await app.start();
  await app.idle();
  return { app, windows };
}

const bindings = (b: FakeBrowser) =>
  (b.local.snapshot('ow.device') as { bindings: Record<string, string> }).bindings;
const workspaces = (b: FakeBrowser) =>
  b.local.snapshot('ow.workspaces') as Record<string, { tabs: { id: string; url: string }[] }>;

async function seed() {
  const h = await createHarness();
  const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
  await h.idle();
  const { id } = await h.call('workspace.create', { name: 'Work', windowId: win.id });
  return { h, win, id };
}

describe('session restore', () => {
  it('writes the workspace marker into the launcher tab of bound windows', async () => {
    const { h, win, id } = await seed();
    const launcher = h.browser.tabsOf(win.id).find((t) => t.url?.startsWith(LAUNCHER_URL));
    expect(launcher?.url).toBe(`${LAUNCHER_URL}#ws=${id}`);
  });

  it('rebinds a restored window by its marker and keeps tab ids', async () => {
    const { h, id } = await seed();
    const savedIds = workspaces(h.browser)[id]!.tabs.map((t) => t.id);
    const { windows } = await restart(h.browser, [
      {
        tabs: [
          { url: `${LAUNCHER_URL}#ws=${id}`, pinned: true },
          { url: 'https://a.test/' },
          { url: 'https://b.test/' },
        ],
      },
    ]);
    expect(bindings(h.browser)).toEqual({ [String(windows[0])]: id });
    h.browser.createTab({ windowId: windows[0]!, url: 'https://c.test/' });
    await new Promise((r) => setTimeout(r, 20));
    const tabs = workspaces(h.browser)[id]!.tabs;
    expect(tabs.slice(0, 2).map((t) => t.id)).toEqual(savedIds);
    expect(tabs.map((t) => t.url)).toEqual([
      'https://a.test/',
      'https://b.test/',
      'https://c.test/',
    ]);
  });

  it('keeps the restored (marked) launcher tab when a fresh one was added first', async () => {
    const { h, id } = await seed();
    const { windows } = await restart(h.browser, [
      {
        tabs: [
          { url: 'https://a.test/' },
          { url: 'https://b.test/' },
          { url: `${LAUNCHER_URL}#ws=${id}` },
        ],
      },
    ]);
    const launchers = h.browser.tabsOf(windows[0]!).filter((t) => t.url?.startsWith(LAUNCHER_URL));
    expect(launchers).toHaveLength(1);
    expect(launchers[0]).toMatchObject({ index: 0, pinned: true, url: `${LAUNCHER_URL}#ws=${id}` });
    expect(bindings(h.browser)[String(windows[0])]).toBe(id);
  });

  it('clears the marker of a deleted workspace and leaves the window unbound', async () => {
    const { h } = await seed();
    const { windows } = await restart(h.browser, [
      { tabs: [{ url: `${LAUNCHER_URL}#ws=ghost`, pinned: true }, { url: 'https://z.test/' }] },
    ]);
    expect(bindings(h.browser)).toEqual({});
    expect(h.browser.tabsOf(windows[0]!)[0]?.url).toBe(LAUNCHER_URL);
  });

  it('does not bind a second window carrying the marker of an open workspace', async () => {
    const { h, id } = await seed();
    const { windows } = await restart(h.browser, [
      { tabs: [{ url: `${LAUNCHER_URL}#ws=${id}`, pinned: true }, { url: 'https://a.test/' }] },
      { tabs: [{ url: `${LAUNCHER_URL}#ws=${id}`, pinned: true }, { url: 'https://b.test/' }] },
    ]);
    expect(Object.values(bindings(h.browser))).toEqual([id]);
    const second = h.browser.tabsOf(windows[1]!).find((t) => t.url?.startsWith(LAUNCHER_URL));
    expect(second?.url).toBe(LAUNCHER_URL);
  });

  it('rebinds by tab similarity on startup when there is no marker', async () => {
    const { h, id } = await seed();
    await h.call('settings.update', { showLauncherTab: false });
    const { windows } = await restart(h.browser, [
      { tabs: [{ url: 'https://a.test/' }, { url: 'https://b.test/' }] },
    ]);
    expect(bindings(h.browser)).toEqual({ [String(windows[0])]: id });
  });

  it('does not bind on weak or ambiguous matches', async () => {
    const h = await createHarness();
    await h.call('settings.update', { showLauncherTab: false });
    for (const name of ['One', 'Two']) {
      const w = h.browser.createWindow(['https://same.test/']);
      await h.idle();
      await h.call('workspace.create', { name, windowId: w.id });
    }
    const third = h.browser.createWindow(['https://x.test/', 'https://y.test/']);
    await h.idle();
    await h.call('workspace.create', { name: 'Three', windowId: third.id });
    await restart(h.browser, [
      { tabs: [{ url: 'https://same.test/' }] }, // ambiguous: One and Two
      { tabs: [{ url: 'https://x.test/' }, { url: 'https://q.test/' }] }, // 50% < 80%
    ]);
    expect(bindings(h.browser)).toEqual({});
  });

  it('does not run the similarity heuristic on ordinary service-worker starts', async () => {
    const { h, win, id } = await seed();
    await h.call('settings.update', { showLauncherTab: false });
    h.browser.createWindow(['https://keepalive.test/']);
    h.browser.closeWindow(win.id);
    await h.idle();
    h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    expect(Object.values(bindings(h.browser))).not.toContain(id);
  });

  it('restores groups when rebinding after restart', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    const [a, b] = h.browser.tabsOf(win.id).filter((t) => !t.url?.startsWith(LAUNCHER_URL));
    const g = await h.browser.tabs.group([a!.id, b!.id], { windowId: win.id });
    await h.browser.tabGroups.update(g, { title: 'G', color: 'red' });
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Grouped', windowId: win.id });
    const groupId = (
      h.browser.local.snapshot('ow.workspaces') as Record<string, { groups: { id: string }[] }>
    )[id]!.groups[0]!.id;
    await restart(h.browser, [
      {
        tabs: [
          { url: `${LAUNCHER_URL}#ws=${id}`, pinned: true },
          { url: 'https://a.test/', group: { key: 'x', title: 'G', color: 'red' } },
          { url: 'https://b.test/', group: { key: 'x', title: 'G', color: 'red' } },
        ],
      },
    ]);
    const after = (
      h.browser.local.snapshot('ow.workspaces') as Record<string, { groups: { id: string }[] }>
    )[id]!;
    expect(after.groups.map((x) => x.id)).toEqual([groupId]);
  });
});
