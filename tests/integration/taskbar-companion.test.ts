import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYS } from '../../src/storage/schema';
import { EXTENSION_ORIGIN, FakeBrowser, LAUNCHER_URL } from '../support/fake-browser';
import { createHarness, manualClock } from '../support/harness';

type Options = Parameters<typeof createHarness>[0];

/** A browser with a window of workspace "Work" and one without workspace; the feature is on. */
async function connected(
  prepare: (browser: FakeBrowser) => void = () => undefined,
  options?: Options,
) {
  const browser = new FakeBrowser();
  const work = browser.createWindow(['https://mail.test/']).id;
  const other = browser.createWindow(['https://docs.test/']).id;
  const h = await createHarness({ browser, version: '1.6.0', ...options });
  const { id } = await h.call('workspace.create', { name: 'Work', windowId: work });
  prepare(browser);
  await h.call('settings.update', { taskbarCompanion: true });
  await h.idle();
  const status = () => h.call('companion.check', {});
  return { ...h, app: browser.companion, work, other, id, status };
}

describe('taskbar companion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is off by default and does not start the app', async () => {
    const browser = new FakeBrowser();
    browser.createWindow(['https://mail.test/']);
    const h = await createHarness({ browser });
    expect(await h.call('companion.check', {})).toEqual({
      state: 'off',
      version: null,
      reason: null,
    });
    expect(browser.companion.started).toHaveLength(0);
  });

  it('stays off for settings saved by an older version', async () => {
    const browser = new FakeBrowser();
    await createHarness({ browser });
    const device = browser.local.snapshot(KEYS.device) as { settings: object };
    await browser.local.set({
      [KEYS.device]: { ...device, settings: { showLauncherTab: true, workspaceSort: 'name' } },
    });
    const h = await createHarness({ browser });
    expect((await h.call('companion.check', {})).state).toBe('off');
  });

  it('says hello, then sends each icon once and all windows', async () => {
    const { app, work, other, status, browser, idle } = await connected();
    expect(await status()).toEqual({ state: 'connected', version: '1.0.0', reason: null });
    browser.focusWindow(work);
    await idle();
    const received = app.current?.received ?? [];
    expect(received[0]).toEqual({ type: 'hello', protocol: 1, extension: '1.6.0' });
    expect(received.filter((m) => m.type === 'icon')).toHaveLength(1);
    const windows = app.current?.windows();
    expect(windows?.get(work)).toMatchObject({
      title: 'Title of https://mail.test/',
      name: 'Work',
      focused: true,
      state: 'normal',
      bounds: { left: work * 10, top: 0, width: 800, height: 600 },
      iconKey: received.find((m) => m.type === 'icon')?.key,
    });
    expect(windows?.get(other)).toMatchObject({ name: null, iconKey: null });
  });

  it('follows titles, names, colors and deletion', async () => {
    const { app, work, id, browser, call, idle } = await connected();
    const window = () => app.current?.windows().get(work);
    const tab = browser.tabsOf(work).find((t) => t.active);
    browser.navigate(tab?.id ?? -1, 'https://news.test/', 'News');
    await idle();
    expect(window()?.title).toBe('News');

    const before = window()?.iconKey;
    await call('workspace.rename', { id, name: 'Office' });
    await call('workspace.recolor', { id, color: '#107C10' });
    expect(window()?.name).toBe('Office');
    expect(window()?.iconKey).not.toBe(before);

    await call('workspace.delete', { id });
    expect(window()?.name ?? null).toBeNull();
  });

  it('tells in which order the windows were used', async () => {
    const { app, browser, work, other, idle } = await connected();
    const recent = () => [work, other].map((id) => app.current?.windows().get(id)?.recent);
    expect(recent()).toEqual([undefined, undefined]);
    for (const id of [work, other, work]) {
      browser.focusWindow(id);
      await idle();
    }
    expect(recent()).toEqual([0, 1]);
  });

  it('shows that the user turned the app off, and on again', async () => {
    const { app, browser, work, status, idle } = await connected();
    app.current?.reply({ type: 'mode', mode: 'off' });
    expect((await status()).state).toBe('app-off');
    // The app keeps the current windows, to name them as soon as it is turned on.
    const tab = browser.tabsOf(work).find((t) => t.active);
    browser.navigate(tab?.id ?? -1, 'https://news.test/', 'News');
    await idle();
    expect(app.current?.windows().get(work)?.title).toBe('News');
    app.current?.reply({ type: 'mode', mode: 'on' });
    expect((await status()).state).toBe('connected');
    expect(app.started).toHaveLength(1);
  });

  it('respects that the user quit the app, until it is opened again', async () => {
    const clock = manualClock();
    const { app, browser, work, other, idle, call } = await connected(undefined, { clock });
    /** What an app that is closed does with every new connection. */
    const refuse = () => {
      app.current?.reply({ type: 'mode', mode: 'quit' });
      app.current?.kill();
    };
    refuse();
    app.answers = false;
    browser.focusWindow(work);
    await idle();
    expect(app.started).toHaveLength(1);
    clock.advance(10_000);
    browser.focusWindow(other);
    await idle();
    expect(app.started).toHaveLength(2);
    refuse();
    expect(await call('companion.check', {})).toEqual({
      state: 'app-quit',
      version: null,
      reason: null,
    });
    refuse();

    app.answers = true;
    clock.advance(10_000);
    browser.focusWindow(work);
    await idle();
    expect((await call('companion.check', {})).state).toBe('connected');
  });

  it('closes the app when the option is turned off', async () => {
    const { app, call, status } = await connected();
    await call('settings.update', { taskbarCompanion: false });
    expect(app.current).toBeUndefined();
    expect((await status()).state).toBe('off');
    expect(app.started).toHaveLength(1);
  });

  it('does not start without the browser permission', async () => {
    const { app, status } = await connected((b) => (b.companion.allowed = false));
    expect((await status()).state).toBe('permission');
    app.allowed = true;
    await status();
    expect(app.started).toHaveLength(0);
  });

  it('connects by itself after the app is installed, and notices its removal', async () => {
    const { app, status } = await connected((b) => (b.companion.installed = false));
    expect((await status()).state).toBe('not-found');
    app.installed = true;
    // The check keeps showing the old state until the app answers.
    await status();
    expect((await status()).state).toBe('connected');

    app.installed = false;
    app.current?.kill();
    await vi.waitFor(async () => expect((await status()).state).toBe('not-found'));
  });

  it('starts the app again after it ended and sends everything again', async () => {
    const { app, work, status, idle } = await connected();
    app.current?.kill();
    expect((await status()).state).toBe('connecting');
    await vi.waitFor(async () => expect((await status()).state).toBe('connected'));
    await idle();
    expect(app.started).toHaveLength(2);
    expect(app.current?.received.map((m) => m.type)).toEqual(['hello', 'icon', 'windows']);
    expect(app.current?.windows().get(work)?.name).toBe('Work');
  });

  it('gives up after repeated failures until the user tries again', async () => {
    const { app, status, call } = await connected(undefined, { clock: manualClock() });
    for (let i = 1; i <= 4; i++) {
      await vi.waitFor(async () => expect((await status()).state).toBe('connected'));
      expect(app.started).toHaveLength(i);
      app.current?.kill();
    }
    expect((await status()).state).toBe('failed');
    expect(await call('companion.check', { retry: true })).toMatchObject({ state: 'connecting' });
    expect((await status()).state).toBe('connected');
  });

  it('forgets old failures after a long connection', async () => {
    const clock = manualClock();
    const { app, status } = await connected(undefined, { clock });
    for (let i = 1; i <= 6; i++) {
      await vi.waitFor(async () => expect((await status()).state).toBe('connected'));
      clock.advance(60_000);
      app.current?.kill();
    }
    expect((await status()).state).toBe('connecting');
  });

  it('treats an app that never answers as a failure', async () => {
    const { app, status } = await connected((b) => (b.companion.answers = false), {
      companion: { helloMs: 5 },
    });
    await vi.waitFor(async () => expect((await status()).state).toBe('failed'));
    expect(app.started).toHaveLength(4);
    expect(app.current).toBeUndefined();
  });

  it.each([
    { protocols: [0], state: 'update-app' },
    { protocols: [2, 3], state: 'update-extension' },
  ])('labels nothing with an app that speaks $protocols', async ({ protocols, state }) => {
    const { app, status, browser, work, idle } = await connected(
      (b) => (b.companion.protocols = protocols),
    );
    browser.focusWindow(work);
    await idle();
    expect((await status()).state).toBe(state);
    expect(app.current?.received.map((m) => m.type)).toEqual(['hello']);
  });

  it('works with a later app that still supports this protocol, and ignores unknown messages', async () => {
    const { app, status } = await connected((b) => (b.companion.protocols = [1, 2]));
    app.current?.reply({ type: 'later' });
    app.current?.reply(null);
    expect((await status()).state).toBe('connected');
  });

  it('names windows without an icon when it cannot be drawn', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { app, work } = await connected((b) => (b.companion.iconFails = true));
    expect(app.current?.windows().get(work)).toMatchObject({ name: 'Work', iconKey: null });
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/\bWork\b/);
  });

  it('says why the app cannot be used', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { app, status } = await connected((b) => (b.companion.usable = false));
    await vi.waitFor(async () => expect((await status()).state).toBe('failed'));
    expect((await status()).reason).toMatch(/connectNative is not a function/);
    expect(warn).toHaveBeenCalled();
    expect(app.started).toHaveLength(0);
  });

  it("prefers the app's own error over the browser's", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { app, status } = await connected();
    app.current?.reply({ type: 'error', code: 'browser-not-found' });
    app.current?.kill();
    expect((await status()).reason).toBe('browser-not-found');
    await vi.waitFor(async () => expect((await status()).state).toBe('connected'));
    expect((await status()).reason).toBeNull();
  });

  it('opens or focuses the settings page when the app asks for it', async () => {
    const { app, browser, work, other, idle } = await connected();
    browser.focusWindow(work);
    app.current?.reply({ type: 'open-settings' });
    await idle();
    const settings = () => browser.allTabs().filter((t) => t.url?.includes('/options.html'));
    expect(settings()).toMatchObject([{ windowId: work, active: true }]);
    browser.focusWindow(other);
    app.current?.reply({ type: 'open-settings' });
    await idle();
    expect(settings()).toHaveLength(1);
    expect((await browser.windows.get(work)).focused).toBe(true);
  });

  describe('first permission', () => {
    const SETTINGS = `${EXTENSION_ORIGIN}options.html#taskbar`;

    /** The permission was just granted, so the running extension cannot use it yet. */
    async function enable(urls: string[]) {
      const browser = new FakeBrowser();
      const work = browser.createWindow(['https://mail.test/']).id;
      const here = browser.createWindow(urls).id;
      const h = await createHarness({ browser });
      await h.call('workspace.create', { name: 'Work', windowId: work });
      browser.companion.usable = false;
      const answer = await h.call('companion.enable', { windowId: here });
      return { ...h, work, here, answer };
    }

    it('restarts once, keeps all windows and shows the settings connected', async () => {
      const { browser, work, here, answer, stored } = await enable([SETTINGS]);
      expect(answer).toEqual({ restarting: true });
      await vi.waitFor(() => expect(browser.extensionRestarts).toBe(1));
      expect((await browser.windows.getAll()).map((w) => w.id)).toEqual([work, here]);

      const after = await createHarness({ browser });
      expect((await after.call('companion.check', {})).state).toBe('connected');
      expect(browser.companion.current?.windows().get(work)?.name).toBe('Work');
      expect(stored().device.bindings[String(work)]).toBeDefined();
      const tabs = browser.tabsOf(here).map((t) => [t.url, t.active]);
      expect(tabs).toEqual([
        [LAUNCHER_URL, false],
        [SETTINGS, true],
      ]);
      expect(browser.tabsOf(work).map((t) => t.url?.split('#')[0])).toEqual([
        LAUNCHER_URL,
        'https://mail.test/',
      ]);

      // Later starts of the service worker do not open the page again.
      await browser.tabs.remove(browser.tabsOf(here).find((t) => t.url === SETTINGS)!.id);
      await createHarness({ browser });
      expect(browser.allTabs().some((t) => t.url === SETTINGS)).toBe(false);
      expect(browser.extensionRestarts).toBe(1);
    });

    it('does not restart when the app can be used at once', async () => {
      const browser = new FakeBrowser();
      const windowId = browser.createWindow(['https://mail.test/']).id;
      const h = await createHarness({ browser });
      expect(await h.call('companion.enable', { windowId })).toEqual({ restarting: false });
      expect((await h.call('companion.check', {})).state).toBe('connected');
      expect(browser.extensionRestarts).toBe(0);
    });

    it('opens the settings in a new window when no window is left', async () => {
      const { browser, here } = await enable([SETTINGS, 'https://docs.test/']);
      await vi.waitFor(() => expect(browser.extensionRestarts).toBe(1));
      for (const win of await browser.windows.getAll()) await browser.windows.remove(win.id);
      await createHarness({ browser });
      const open = browser.allTabs().filter((t) => t.url === SETTINGS);
      expect(open).toHaveLength(1);
      expect(open[0]?.windowId).not.toBe(here);
    });
  });

  it('connects at browser start', async () => {
    const { browser } = await connected();
    const h = await createHarness({ browser });
    expect((await h.call('companion.check', {})).state).toBe('connected');
  });
});
