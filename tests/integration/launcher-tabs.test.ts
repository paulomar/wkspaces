import { describe, expect, it } from 'vitest';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';

const launcherTabs = <T extends { url?: string }>(tabs: T[]) =>
  tabs.filter((t) => t.url === LAUNCHER_URL);

describe('launcher tab manager', () => {
  it('adds exactly one pinned launcher tab at index 0 to new normal windows', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const tabs = h.browser.tabsOf(win.id);
    expect(launcherTabs(tabs)).toHaveLength(1);
    expect(tabs[0]).toMatchObject({ url: LAUNCHER_URL, pinned: true, index: 0, active: false });
  });

  it('does not touch popup windows', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/'], 'popup');
    await h.idle();
    expect(launcherTabs(h.browser.tabsOf(win.id))).toHaveLength(0);
  });

  it('removes duplicates and repairs position/pinning', async () => {
    const h = await createHarness({ start: false });
    const win = h.browser.createWindow(['https://a.test/']);
    h.browser.createTab({ windowId: win.id, url: LAUNCHER_URL, active: false });
    h.browser.createTab({ windowId: win.id, url: LAUNCHER_URL, active: false });
    await h.app.start();
    await h.idle();
    const tabs = h.browser.tabsOf(win.id);
    expect(launcherTabs(tabs)).toHaveLength(1);
    expect(tabs[0]).toMatchObject({ url: LAUNCHER_URL, pinned: true });
  });

  it('moves a pinned launcher tab back to index 0', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const other = h.browser.tabsOf(win.id)[1]!;
    await h.browser.tabs.update(other.id, { pinned: true });
    await h.browser.tabs.move(other.id, 0);
    await h.app.launcher.ensure(win.id);
    expect(h.browser.tabsOf(win.id)[0]?.url).toBe(LAUNCHER_URL);
  });

  it('re-adds the launcher tab when the user closes it', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    h.browser.closeTab(launcherTabs(h.browser.tabsOf(win.id))[0]!.id);
    await h.idle();
    expect(launcherTabs(h.browser.tabsOf(win.id))).toHaveLength(1);
  });

  it('can be disabled and re-enabled from settings without closing windows', async () => {
    const h = await createHarness();
    const w1 = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    // A window whose only tab is the launcher tab must survive disabling.
    const w2 = h.browser.createWindow([]);
    await h.idle();
    h.browser.closeTab(h.browser.tabsOf(w2.id).find((t) => t.url !== LAUNCHER_URL)!.id);
    await h.idle();

    const settings = await h.call('settings.update', { showLauncherTab: false });
    expect(settings.showLauncherTab).toBe(false);
    expect(launcherTabs(h.browser.tabsOf(w1.id))).toHaveLength(0);
    expect(h.browser.hasWindow(w2.id)).toBe(true);
    expect(launcherTabs(h.browser.tabsOf(w2.id))).toHaveLength(0);

    const w3 = h.browser.createWindow(['https://b.test/']);
    await h.idle();
    expect(launcherTabs(h.browser.tabsOf(w3.id))).toHaveLength(0);

    await h.call('settings.update', { showLauncherTab: true });
    for (const id of [w1.id, w2.id, w3.id])
      expect(launcherTabs(h.browser.tabsOf(id))).toHaveLength(1);
  });

  it('dismiss returns to the previously active tab', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/', 'https://b.test/']);
    await h.idle();
    const b = h.browser.tabsOf(win.id).find((t) => t.url === 'https://b.test/')!;
    h.browser.activate(b.id);
    h.browser.activate(h.browser.tabsOf(win.id)[0]!.id); // the launcher tab
    await h.idle();
    await h.call('launcher.dismiss', { windowId: win.id });
    expect(h.browser.tabsOf(win.id).find((t) => t.active)?.id).toBe(b.id);
  });

  it('dismiss falls back to another tab, or creates one', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const a = h.browser.tabsOf(win.id).find((t) => t.url === 'https://a.test/')!;
    await h.browser.session.set({ 'ow.lastActiveTab': { [win.id]: 12345 } });
    await h.call('launcher.dismiss', { windowId: win.id });
    expect(h.browser.tabsOf(win.id).find((t) => t.active)?.id).toBe(a.id);

    h.browser.closeTab(a.id);
    await h.idle();
    await h.call('launcher.dismiss', { windowId: win.id });
    const active = h.browser.tabsOf(win.id).find((t) => t.active);
    expect(active?.url).not.toBe(LAUNCHER_URL);
  });

  it('selecting a workspace from the launcher tab dismisses it first', async () => {
    const h = await createHarness();
    const w1 = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'W', windowId: w1.id });
    const w2 = h.browser.createWindow(['https://b.test/']);
    await h.idle();
    h.browser.activate(h.browser.tabsOf(w2.id)[0]!.id);
    await h.call('workspace.open', { id, windowId: w2.id, fromLauncherTab: true });
    expect(h.browser.tabsOf(w2.id).find((t) => t.active)?.url).toBe('https://b.test/');
  });
});

describe('launcher tab manager - late duplicates', () => {
  it('removes a launcher tab added after the window was created (session restore)', async () => {
    const h = await createHarness();
    const win = h.browser.createWindow(['https://a.test/']);
    await h.idle();
    h.browser.createTab({ windowId: win.id, url: LAUNCHER_URL, active: false });
    await h.idle();
    expect(launcherTabs(h.browser.tabsOf(win.id))).toHaveLength(1);
    const tab = h.browser.tabsOf(win.id).find((t) => t.url !== LAUNCHER_URL)!;
    h.browser.navigate(tab.id, LAUNCHER_URL);
    await h.idle();
    expect(launcherTabs(h.browser.tabsOf(win.id))).toHaveLength(1);
  });
});
