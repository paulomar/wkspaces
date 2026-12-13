import { describe, expect, it, vi } from 'vitest';
import { createFakeDrive, type FakeDrive } from '../../e2e/support/fake-drive.mjs';
import {
  CHECK_PERIOD_MINUTES,
  FOCUS_CHECK_MS,
  RENEW_RETRY_MS,
  SYNC_ALARM,
  isLoopbackEndpoint,
} from '../../src/background/sync-controller';
import { FILE_NAME } from '../../src/sync/google/drive';
import { fakeDriveFetch } from '../support/fake-drive-fetch';
import { FakeBrowser } from '../support/fake-browser';
import { createHarness, manualClock } from '../support/harness';

type Harness = Awaited<ReturnType<typeof createHarness>>;
let devices = 0;

/** A device whose network is the fake Drive; sign-in answers with a token the Drive accepts. */
async function device(
  drive: FakeDrive,
  options: { clock?: ReturnType<typeof manualClock>; endpoint?: boolean } = {},
) {
  const browser = new FakeBrowser();
  browser.fetch = fakeDriveFetch(drive);
  browser.authHandler = (url, interactive) => {
    if (!interactive && drive.state.tokens.has('revoked'))
      throw new Error('User interaction required.');
    return `${browser.identity.redirectUrl}#access_token=test-token&expires_in=3600`;
  };
  const h = await createHarness({
    browser,
    idPrefix: `ctl${++devices}`,
    ...(options.clock ? { clock: options.clock } : {}),
  });
  await h.call(
    'sync.config.set',
    options.endpoint
      ? { endpoint: 'http://127.0.0.1:4555/drive-api' }
      : { clientId: 'cid.apps.googleusercontent.com' },
  );
  return h;
}

async function workspaceIn(h: Harness, name: string, urls: string[]) {
  const win = h.browser.createWindow(urls);
  await h.idle();
  const { id } = await h.call('workspace.create', { name, windowId: win.id });
  return { id, windowId: win.id };
}

const names = (h: Harness) =>
  Object.values(h.stored().workspaces)
    .map((w) => w.name)
    .sort();

describe('sync controller', () => {
  it('requires a client id before connecting and validates test endpoints', async () => {
    const h = await createHarness();
    expect(await h.call('sync.status.get', {})).toMatchObject({
      clientIdAvailable: false,
      connected: false,
      liveApply: true,
    });
    await expect(h.call('sync.connect', {})).rejects.toMatchObject({ code: 'auth-required' });
    await expect(
      h.call('sync.config.set', { endpoint: 'https://evil.test/' }),
    ).rejects.toMatchObject({ code: 'invalid-input' });
    expect(isLoopbackEndpoint('http://localhost:1/x')).toBe(true);
    expect(isLoopbackEndpoint('not a url')).toBe(false);
    expect((await h.call('sync.config.set', { clientId: '  ' })).clientIdAvailable).toBe(false);
    await expect(h.call('sync.connect.complete', { mode: 'merge' })).rejects.toMatchObject({
      code: 'invalid-input',
    });
  });

  it('connects a first device, then a new browser receives everything without questions', async () => {
    const drive = createFakeDrive();
    const a = await device(drive);
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    expect(await a.call('sync.connect', {})).toEqual({ needsChoice: false });
    expect(a.browser.authRequests[0]).toMatchObject({ interactive: true });
    expect(a.browser.alarmsSet.get(SYNC_ALARM)).toBe(CHECK_PERIOD_MINUTES);
    const status = await a.call('sync.status.get', {});
    expect(status).toMatchObject({
      connected: true,
      account: { email: 'tester@example.com' },
      lastError: null,
      authRequired: false,
    });
    expect(status.lastSyncAt).not.toBeNull();
    expect(
      Object.keys((drive.content(FILE_NAME) as { workspaces: object }).workspaces),
    ).toHaveLength(1);

    const b = await device(drive);
    expect(await b.call('sync.connect', {})).toEqual({ needsChoice: false });
    expect(names(b)).toEqual(['Alpha']);
  });

  it('asks how to combine when both sides have workspaces, honouring each choice', async () => {
    const drive = createFakeDrive();
    const a = await device(drive, { endpoint: true });
    await workspaceIn(a, 'Remote', ['https://r.test/']);
    await a.call('sync.connect', {});
    expect(a.browser.authRequests).toEqual([]); // loopback endpoint: no Google sign-in

    for (const [mode, expected] of [
      ['merge', ['Local', 'Remote']],
      ['replace-local', ['Remote']],
      ['upload-local', ['Local']],
    ] as const) {
      const b = await device(drive, { endpoint: true });
      await workspaceIn(b, 'Local', ['https://l.test/']);
      expect(await b.call('sync.connect', {})).toEqual({ needsChoice: true });
      expect(await b.call('sync.status.get', {})).toMatchObject({
        connected: false,
        awaitingChoice: true,
      });
      // No automatic sync while the choice is pending.
      await workspaceIn(b, 'Extra', ['https://x.test/']);
      expect(names(b)).toEqual(['Extra', 'Local']);
      await b.call('sync.connect.complete', { mode });
      expect(names(b)).toEqual(
        mode === 'replace-local' ? ['Remote'] : [...expected, 'Extra'].sort(),
      );
      await b.call('sync.disconnect', {});
      // Reset the Drive to only "Remote" for the next round.
      await a.call('sync.disconnect', {});
      drive.state.files.clear();
      await a.call('sync.connect', {});
    }
  });

  it('checks the remote cheaply on alarms and focus, syncing only on change', async () => {
    const drive = createFakeDrive();
    const clock = manualClock(10_000);
    const a = await device(drive, { endpoint: true });
    const b = await device(drive, { endpoint: true, clock });
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await a.call('sync.connect', {});
    await b.call('sync.connect', {});
    const w1 = b.browser.createWindow(['https://b1.test/']).id;
    const w2 = b.browser.createWindow(['https://b2.test/']).id;
    await b.idle();

    const before = drive.state.requests.length;
    b.browser.fireAlarm(SYNC_ALARM);
    b.browser.fireAlarm('other');
    await b.idle();
    const check = drive.state.requests.slice(before);
    expect(check).toHaveLength(1);
    expect(check[0]).toMatch(/^GET \/drive\/v3\/files\/f\d+\?fields=id,version,trashed$/);

    await a.call('workspace.rename', {
      id: Object.keys(a.stored().workspaces)[0]!,
      name: 'Renamed',
    });
    await a.idle();
    clock.advance(FOCUS_CHECK_MS); // window creation above already triggered a focus check
    b.browser.focusWindow(w1);
    await b.idle();
    expect(names(b)).toEqual(['Renamed']);

    // Focus checks are throttled.
    const n = drive.state.requests.length;
    b.browser.focusWindow(w2);
    await b.idle();
    expect(drive.state.requests.length).toBe(n);
    clock.advance(FOCUS_CHECK_MS);
    b.browser.focusWindow(w1);
    await b.idle();
    expect(drive.state.requests.length).toBe(n + 1);

    // Startup check, and failures are recorded.
    drive.state.tokens.clear();
    b.browser.emitStartup();
    await b.idle();
    expect((await b.call('sync.status.get', {})).lastError).toMatch(/sign in/i);
  });

  it('pauses on expired sessions until the user signs in again', async () => {
    const drive = createFakeDrive();
    const a = await device(drive);
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await a.call('sync.connect', {});
    drive.state.tokens.delete('test-token');
    drive.state.tokens.add('revoked');
    await expect(a.call('sync.now', {})).rejects.toMatchObject({ code: 'sync-failed' });
    expect(await a.call('sync.status.get', {})).toMatchObject({ authRequired: true });
    const n = drive.state.requests.length;
    a.browser.fireAlarm(SYNC_ALARM);
    await a.idle();
    expect(drive.state.requests.length).toBe(n);

    drive.state.tokens.add('test-token');
    drive.state.tokens.delete('revoked');
    await a.call('sync.reauthorize', {});
    expect(await a.call('sync.status.get', {})).toMatchObject({
      authRequired: false,
      lastError: null,
    });
  });

  it('renews the connected account, tries again by itself and shows that sync is paused', async () => {
    const drive = createFakeDrive();
    const clock = manualClock(1_000_000);
    const a = await device(drive, { clock });
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await a.call('sync.connect', {});
    const { browser } = a;
    expect(browser.authRequests[0]?.url).not.toContain('login_hint');
    const needed = async () => (await a.call('view.get', { windowId: 1 })).signInNeeded;
    expect([browser.notice, await needed()]).toEqual([null, false]);

    const working = browser.authHandler;
    browser.authHandler = () => `${browser.identity.redirectUrl}#error=interaction_required`;
    clock.advance(60 * 60 * 1000);
    browser.fireAlarm(SYNC_ALARM);
    await a.idle();
    const renewal = browser.authRequests.at(-1)!;
    expect(renewal.interactive).toBe(false);
    expect(new URL(renewal.url).searchParams.get('login_hint')).toBe('tester@example.com');
    expect([browser.notice, await needed()]).toEqual([
      'Sync is paused: sign in to Google again.',
      true,
    ]);

    browser.authHandler = working;
    const asked = browser.authRequests.length;
    browser.fireAlarm(SYNC_ALARM);
    await a.idle();
    expect(browser.authRequests).toHaveLength(asked);
    clock.advance(RENEW_RETRY_MS);
    browser.fireAlarm(SYNC_ALARM);
    await a.idle();
    expect([browser.notice, await needed()]).toEqual([null, false]);
    expect(await a.call('sync.status.get', {})).toMatchObject({ lastError: null });
  });

  it('keeps the sign-in when the extension restarts itself', async () => {
    const drive = createFakeDrive();
    const a = await device(drive);
    const { windowId } = await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await a.call('sync.connect', {});
    const asked = a.browser.authRequests.length;
    a.browser.companion.usable = false;
    await a.call('companion.enable', { windowId });
    await vi.waitFor(() => expect(a.browser.extensionRestarts).toBe(1));

    const after = await createHarness({ browser: a.browser, idPrefix: 'after' });
    await after.call('sync.now', {});
    expect(a.browser.authRequests).toHaveLength(asked);
    expect(a.browser.local.snapshot('ow.carriedToken')).toBeUndefined();
  });

  it('opens the sync section of the settings', async () => {
    const { browser, call } = await device(createFakeDrive());
    const windowId = browser.createWindow(['https://a.test/']).id;
    await call('settings.open', { windowId, section: 'taskbar' });
    await call('settings.open', { windowId, section: 'sync' });
    expect(browser.urlsOf(windowId).filter((u) => u.includes('options.html'))).toEqual([
      expect.stringMatching(/options\.html#sync$/),
    ]);
  });

  it('disconnects without touching local workspaces and restores connections on start', async () => {
    const drive = createFakeDrive();
    const a = await device(drive, { endpoint: true });
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await a.call('sync.connect', {});

    const restarted = await createHarness({ browser: a.browser, idPrefix: 'restart' });
    expect(restarted.app.sync.connected).toBe(true);

    await a.call('sync.disconnect', {});
    expect(await a.call('sync.status.get', {})).toMatchObject({
      connected: false,
      account: null,
      clientIdAvailable: true,
    });
    expect(a.browser.alarmsSet.has(SYNC_ALARM)).toBe(false);
    expect(names(a)).toEqual(['Alpha']);
    expect(a.app.sync.connected).toBe(false);
  });

  it('confirm-before-apply mode marks open workspaces and applies on demand', async () => {
    const drive = createFakeDrive();
    const a = await device(drive, { endpoint: true });
    const b = await device(drive, { endpoint: true });
    const work = await workspaceIn(a, 'Work', ['https://1.test/']);
    await a.call('sync.connect', {});
    await b.call('sync.connect', {});
    await b.call('sync.config.set', { liveApply: false });
    const other = b.browser.createWindow(['https://other.test/']);
    await b.idle();
    await b.call('workspace.open', { id: work.id, windowId: other.id, fromLauncherTab: false });
    const bWindow = Number(
      Object.keys(b.stored().device.bindings).find(
        (w) => b.stored().device.bindings[w] === work.id,
      ),
    );

    a.browser.createTab({ windowId: work.windowId, url: 'https://2.test/' });
    await a.idle();
    await b.call('sync.now', {});
    const view = await b.call('view.get', { windowId: bWindow });
    expect(view.workspaces.find((w) => w.id === work.id)?.updateAvailable).toBe(true);
    expect((await b.call('sync.status.get', {})).pending).toEqual([work.id]);

    await b.call('sync.applyPending', { id: work.id });
    expect(b.browser.urlsOf(bWindow).filter((u) => u.startsWith('https://'))).toEqual([
      'https://1.test/',
      'https://2.test/',
    ]);
    expect((await b.call('view.get', { windowId: bWindow })).workspaces[0]?.updateAvailable).toBe(
      false,
    );

    // Switching back to live apply applies anything that was waiting.
    a.browser.createTab({ windowId: work.windowId, url: 'https://3.test/' });
    await a.idle();
    await b.call('sync.now', {});
    expect((await b.call('sync.status.get', {})).pending).toEqual([work.id]);
    await b.call('sync.config.set', { liveApply: true });
    expect((await b.call('sync.status.get', {})).pending).toEqual([]);
    expect(b.browser.urlsOf(bWindow).filter((u) => u.startsWith('https://'))).toHaveLength(3);
  });

  it('warns for 24 hours after an older device wrote the document', async () => {
    const drive = createFakeDrive();
    const clock = manualClock(1_000_000);
    const a = await device(drive, { clock });
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await a.call('sync.connect', {});
    expect((await a.call('sync.status.get', {})).olderDeviceSeenAt).toBeNull();

    const file = [...drive.state.files.values()].find((f) => f.name === FILE_NAME)!;
    const doc = JSON.parse(file.content) as { writer?: unknown };
    delete doc.writer;
    file.content = JSON.stringify(doc);
    file.version++;
    clock.advance(1000);
    await a.call('sync.now', {});
    const seen = (await a.call('sync.status.get', {})).olderDeviceSeenAt;
    expect(seen).toBe(clock.now());
    clock.advance(24 * 60 * 60 * 1000);
    expect((await a.call('sync.status.get', {})).olderDeviceSeenAt).toBeNull();
  });
});
