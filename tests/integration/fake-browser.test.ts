import { describe, expect, it } from 'vitest';
import { FakeBrowser, LAUNCHER_URL, NEW_TAB_URL } from '../support/fake-browser';

describe('FakeBrowser', () => {
  it('creates windows with tabs and keeps pinned tabs first', async () => {
    const b = new FakeBrowser();
    const win = b.createWindow(['https://a.test/', 'https://b.test/']);
    await b.tabs.create({
      windowId: win.id,
      url: LAUNCHER_URL,
      index: 5,
      pinned: true,
      active: false,
    });
    expect(b.urlsOf(win.id, true)).toEqual([LAUNCHER_URL, 'https://a.test/', 'https://b.test/']);
    const [, a] = b.tabsOf(win.id);
    await b.tabs.move(a!.id, 0);
    expect(b.tabsOf(win.id)[1]?.url).toBe('https://a.test/');
  });

  it('opens a new-tab page for windows without URLs and closes empty windows', async () => {
    const b = new FakeBrowser();
    const win = b.createWindow([]);
    expect(b.urlsOf(win.id)).toEqual([NEW_TAB_URL]);
    await b.tabs.remove(b.tabsOf(win.id)[0]!.id);
    expect(b.hasWindow(win.id)).toBe(false);
  });

  it('pins by moving to the pinned boundary and rejects unknown ids', async () => {
    const b = new FakeBrowser();
    const win = b.createWindow(['https://a.test/', 'https://b.test/']);
    const last = b.tabsOf(win.id)[1]!;
    await b.tabs.update(last.id, { pinned: true });
    expect(b.tabsOf(win.id)[0]?.id).toBe(last.id);
    await expect(b.tabs.get(9999)).rejects.toThrow(/No tab/);
    await expect(b.windows.get(9999)).rejects.toThrow(/No window/);
  });

  it('moves tabs across windows and tracks focus', async () => {
    const b = new FakeBrowser();
    const w1 = b.createWindow(['https://a.test/', 'https://b.test/']);
    const w2 = b.createWindow(['https://c.test/']);
    expect(b.focusedWindow).toBe(w2.id);
    b.moveTabToWindow(b.tabsOf(w1.id)[0]!.id, w2.id);
    expect(b.urlsOf(w2.id)).toEqual(['https://c.test/', 'https://a.test/']);
    await b.windows.focus(w1.id);
    expect((await b.windows.get(w1.id)).focused).toBe(true);
  });
});
