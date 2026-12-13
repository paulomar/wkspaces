import { describe, expect, it, vi } from 'vitest';
import { sameWorkspaces } from '../../src/domain/sync/document';
import { LAUNCHER_URL } from '../support/fake-browser';
import { OLDER_WRITER_GONE_MS } from '../../src/background/sync-engine';
import { createHarness, manualClock } from '../support/harness';
import { MemoryProvider } from '../support/memory-provider';

type Harness = Awaited<ReturnType<typeof createHarness>>;

let devices = 0;
async function device(
  provider: MemoryProvider | null = null,
  clock?: ReturnType<typeof manualClock>,
): Promise<Harness> {
  const h = await createHarness({ idPrefix: `dev${++devices}`, ...(clock ? { clock } : {}) });
  if (provider) h.app.sync.setProvider(provider);
  return h;
}

async function workspaceIn(h: Harness, name: string, urls: string[]) {
  const win = h.browser.createWindow(urls);
  await h.idle();
  const { id } = await h.call('workspace.create', { name, windowId: win.id });
  return { id, windowId: win.id };
}

async function closeAll(h: Harness) {
  const keep = h.browser.createWindow(['https://keepalive.test/']);
  for (const id of h.browser.windowIds()) if (id !== keep.id) h.browser.closeWindow(id);
  await h.idle();
}

const webUrls = (h: Harness, windowId: number) =>
  h.browser.urlsOf(windowId).filter((u) => !u.startsWith(LAUNCHER_URL));

describe('sync engine', () => {
  it('does nothing without a provider', async () => {
    const h = await device();
    expect(await h.app.sync.sync()).toEqual({ status: 'disconnected' });
    h.app.sync.requestSync();
    expect(h.app.sync.connected).toBe(false);
  });

  it('two devices converge on the union of their workspaces', async () => {
    const provider = new MemoryProvider();
    const a = await device();
    const b = await device();
    await workspaceIn(a, 'Alpha', ['https://a1.test/']);
    await workspaceIn(b, 'Beta', ['https://b1.test/', 'https://b2.test/']);
    a.app.sync.setProvider(provider);
    b.app.sync.setProvider(provider);
    expect(await a.app.sync.sync()).toMatchObject({ status: 'ok' });
    expect(await b.app.sync.sync()).toMatchObject({
      status: 'ok',
      changedLocal: true,
      pushed: true,
    });
    expect(await a.app.sync.sync()).toMatchObject({
      status: 'ok',
      changedLocal: true,
      pushed: false,
    });
    const names = (h: Harness) =>
      Object.values(h.stored().workspaces)
        .map((w) => w.name)
        .sort();
    expect(names(a)).toEqual(['Alpha', 'Beta']);
    expect(sameWorkspaces(a.stored().workspaces, b.stored().workspaces)).toBe(true);
    expect((await a.app.sync.readState()).revision).toBe(String(provider.revision));
  });

  it('pushes local changes after a debounce, and skips when nothing changed', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const { id } = await workspaceIn(a, 'Alpha', ['https://a1.test/']);
    await a.idle();
    await a.call('workspace.rename', { id, name: 'Renamed' });
    expect(provider.doc?.workspaces[id]?.name).toBe('Renamed');
    const reads = provider.reads;
    a.app.sync.requestSync();
    await a.idle();
    expect(provider.reads).toBe(reads);
  });

  it('propagates deletions and per-tab edits', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const alpha = await workspaceIn(a, 'Alpha', [
      'https://1.test/',
      'https://2.test/',
      'https://3.test/',
    ]);
    const gone = await workspaceIn(a, 'Gone', ['https://g.test/']);
    await a.idle();
    await b.app.sync.sync();
    await closeAll(a);
    await closeAll(b);
    // A removes tab 1 of Alpha and deletes Gone; B edits tab 3 of Alpha (closed: tab editor).
    const tabs = (await a.call('workspace.tabs.get', { id: alpha.id })).tabs;
    await a.call('workspace.tabs.remove', { id: alpha.id, tabId: tabs[0]!.id });
    await a.call('workspace.delete', { id: gone.id });
    await b.call('workspace.tabs.move', { id: alpha.id, tabId: tabs[2]!.id, direction: 'up' });
    await a.app.sync.sync();
    await b.app.sync.sync();
    await a.app.sync.sync();
    for (const h of [a, b]) {
      expect(Object.keys(h.stored().workspaces)).toEqual([alpha.id]);
      expect(h.stored().workspaces[alpha.id]!.tabs.map((t) => t.url)).toEqual([
        'https://3.test/',
        'https://2.test/',
      ]);
    }
  });

  it('retries when the remote document changes between read and write', async () => {
    const provider = new MemoryProvider();
    const a = await device();
    const b = await device();
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    await workspaceIn(b, 'Beta', ['https://b.test/']);
    a.app.sync.setProvider(provider);
    b.app.sync.setProvider(provider);
    provider.beforeWrite = async () => {
      provider.beforeWrite = null;
      await a.app.sync.sync(); // A writes between B's read and write
    };
    expect(await b.app.sync.sync()).toMatchObject({ status: 'ok', pushed: true });
    expect(provider.writes).toBe(2);
    await a.app.sync.sync();
    await b.app.sync.sync();
    expect(
      Object.values(provider.doc!.workspaces)
        .map((w) => w.name)
        .sort(),
    ).toEqual(['Alpha', 'Beta']);
    expect(sameWorkspaces(a.stored().workspaces, b.stored().workspaces)).toBe(true);
  });

  it('gives up after repeated conflicts and records provider errors', async () => {
    const provider = new MemoryProvider();
    const a = await device();
    await workspaceIn(a, 'Alpha', ['https://a.test/']);
    a.app.sync.setProvider(provider);
    provider.beforeWrite = () => {
      provider.revision++;
      provider.doc = provider.doc ?? { format: 1, workspaces: {}, deleted: {} };
    };
    const result = await a.app.sync.sync();
    expect(result).toEqual({ status: 'error', message: expect.stringContaining('keeps changing') });
    provider.beforeWrite = null;
    provider.failRead = new Error('network down');
    const before = a.stored().workspaces;
    expect(await a.app.sync.sync()).toEqual({ status: 'error', message: 'network down' });
    expect(a.stored().workspaces).toEqual(before);
    expect(await a.app.sync.readState()).toMatchObject({ lastError: 'network down' });
    expect(await a.app.sync.sync()).toMatchObject({ status: 'ok' });
    expect((await a.app.sync.readState()).lastError).toBeNull();
  });

  it('first connection modes: replace local (with backup) and upload local', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    await workspaceIn(a, 'Remote one', ['https://r.test/']);
    await a.idle();
    await a.app.sync.sync();

    const b = await device();
    await workspaceIn(b, 'Local only', ['https://l.test/']);
    b.app.sync.setProvider(provider);
    expect(await b.app.sync.sync({ mode: 'replace-local' })).toMatchObject({
      status: 'ok',
      changedLocal: true,
    });
    expect(Object.values(b.stored().workspaces).map((w) => w.name)).toEqual(['Remote one']);
    expect((await b.call('snapshot.list', {})).snapshots.map((s) => s.reason)).toEqual(['replace']);

    const c = await device();
    await workspaceIn(c, 'Mine', ['https://m.test/']);
    c.app.sync.setProvider(provider);
    await c.app.sync.reset();
    expect(await c.app.sync.sync({ mode: 'upload-local' })).toMatchObject({
      status: 'ok',
      pushed: true,
    });
    expect(Object.values(provider.doc!.workspaces).map((w) => w.name)).toEqual(['Mine']);
  });
});

describe('live apply of remote changes', () => {
  it('updates the window of an open workspace and keeps it bound', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const work = await workspaceIn(a, 'Work', [
      'https://1.test/',
      'https://2.test/',
      'https://3.test/',
    ]);
    await a.idle();
    await b.app.sync.sync();
    const other = b.browser.createWindow(['https://other.test/']);
    await b.idle();
    await b.call('workspace.open', { id: work.id, windowId: other.id, fromLauncherTab: false });
    const bWindow = Number(
      Object.keys(b.stored().device.bindings).find(
        (w) => b.stored().device.bindings[w] === work.id,
      ),
    );
    b.browser.createTab({ windowId: bWindow, url: 'edge://settings' });
    await b.idle();

    // On A: navigate tab 1, close tab 2, add tab 4, pin tab 3.
    const [t1, t2, t3] = a.browser
      .tabsOf(work.windowId)
      .filter((t) => t.url?.startsWith('https://'));
    a.browser.navigate(t1!.id, 'https://1b.test/');
    a.browser.closeTab(t2!.id);
    a.browser.createTab({ windowId: work.windowId, url: 'https://4.test/' });
    await a.browser.tabs.update(t3!.id, { pinned: true });
    await a.idle();
    await a.app.sync.sync();
    const remoteTabs = a.stored().workspaces[work.id]!.tabs;

    await b.app.sync.sync();
    await b.idle();
    expect(webUrls(b, bWindow)).toEqual([
      'https://3.test/',
      'https://1b.test/',
      'https://4.test/',
      'edge://settings',
    ]);
    expect(b.browser.tabsOf(bWindow).find((t) => t.url === 'https://3.test/')?.pinned).toBe(true);
    expect(b.stored().device.bindings[String(bWindow)]).toBe(work.id);
    expect(b.stored().workspaces[work.id]!.tabs).toEqual(remoteTabs);
    const writes = provider.writes;
    b.app.sync.requestSync();
    await b.idle();
    expect(provider.writes).toBe(writes);
  });

  it('applies groups to an open window', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const work = await workspaceIn(a, 'Work', [
      'https://1.test/',
      'https://2.test/',
      'https://3.test/',
    ]);
    await a.idle();
    await b.app.sync.sync();
    const other = b.browser.createWindow(['https://other.test/']);
    await b.idle();
    await b.call('workspace.open', { id: work.id, windowId: other.id, fromLauncherTab: false });
    const bWindow = Number(Object.keys(b.stored().device.bindings)[0]);

    const [, t2, t3] = a.browser.tabsOf(work.windowId).filter((t) => t.url?.startsWith('https://'));
    const g = await a.browser.tabs.group([t2!.id, t3!.id], { windowId: work.windowId });
    await a.browser.tabGroups.update(g, { title: 'Docs', color: 'green' });
    await a.idle();
    await a.app.sync.sync();
    await b.app.sync.sync();
    await b.idle();
    expect(b.browser.groupsOf(bWindow)).toMatchObject([{ title: 'Docs', color: 'green' }]);
    expect(b.stored().workspaces[work.id]!.groups).toEqual(a.stored().workspaces[work.id]!.groups);

    // Title-only change: no reshape needed.
    await a.browser.tabGroups.update(g, { title: 'Docs 2' });
    await a.idle();
    await a.app.sync.sync();
    await b.app.sync.sync();
    await b.idle();
    expect(b.browser.groupsOf(bWindow)).toMatchObject([{ title: 'Docs 2' }]);
  });

  it('drops the binding when a remote deletion removes an open workspace', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const work = await workspaceIn(a, 'Work', ['https://1.test/']);
    await a.idle();
    await b.app.sync.sync();
    const other = b.browser.createWindow(['https://other.test/']);
    await b.idle();
    await b.call('workspace.open', { id: work.id, windowId: other.id, fromLauncherTab: false });
    const bWindow = Number(Object.keys(b.stored().device.bindings)[0]);
    await a.call('workspace.delete', { id: work.id });
    await a.app.sync.sync();
    await b.app.sync.sync();
    expect(b.stored().workspaces).toEqual({});
    expect(b.stored().device.bindings).toEqual({});
    expect(b.browser.hasWindow(bWindow)).toBe(true);
  });
});

describe('deferred apply of remote changes', () => {
  async function openOn(h: Harness, id: string): Promise<number> {
    const other = h.browser.createWindow(['https://other.test/']);
    await h.idle();
    await h.call('workspace.open', { id, windowId: other.id, fromLauncherTab: false });
    return Number(
      Object.keys(h.stored().device.bindings).find((w) => h.stored().device.bindings[w] === id),
    );
  }

  it('keeps open windows unchanged until the update is applied', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const work = await workspaceIn(a, 'Work', ['https://1.test/', 'https://2.test/']);
    const notes = await workspaceIn(a, 'Notes', ['https://n.test/']);
    await a.idle();
    await b.app.sync.sync();
    const bWork = await openOn(b, work.id);
    b.app.sync.setDeferOpen(true);

    a.browser.createTab({ windowId: work.windowId, url: 'https://3.test/' });
    a.browser.createTab({ windowId: notes.windowId, url: 'https://n2.test/' });
    await a.idle();
    await a.call('workspace.rename', { id: work.id, name: 'Work 2' });
    await a.app.sync.sync();
    const remote = structuredClone(provider.doc);

    expect(await b.app.sync.sync()).toMatchObject({ status: 'ok', pushed: false });
    await b.idle();
    expect(webUrls(b, bWork)).toEqual(['https://1.test/', 'https://2.test/']);
    expect(b.stored().workspaces[work.id]!.name).toBe('Work 2');
    expect(b.stored().workspaces[notes.id]!.tabs.map((t) => t.url)).toEqual([
      'https://n.test/',
      'https://n2.test/',
    ]);
    expect((await b.app.sync.readState()).pending).toEqual([work.id]);
    expect(provider.doc).toEqual(remote);

    // Later syncs neither revert the remote change nor write.
    const writes = provider.writes;
    await b.app.sync.sync();
    expect(provider.writes).toBe(writes);
    expect(provider.doc).toEqual(remote);

    await b.app.sync.applyPending(work.id);
    await b.idle();
    expect(webUrls(b, bWork)).toEqual(['https://1.test/', 'https://2.test/', 'https://3.test/']);
    expect((await b.app.sync.readState()).pending).toEqual([]);
    expect(provider.writes).toBe(writes);
  });

  it('merges local edits made while an update is pending', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const work = await workspaceIn(a, 'Work', ['https://1.test/']);
    await a.idle();
    await b.app.sync.sync();
    const bWork = await openOn(b, work.id);
    b.app.sync.setDeferOpen(true);

    a.browser.createTab({ windowId: work.windowId, url: 'https://from-a.test/' });
    await a.idle();
    await a.app.sync.sync();
    await b.app.sync.sync();
    b.browser.createTab({ windowId: bWork, url: 'https://from-b.test/' });
    await b.idle();
    await b.app.sync.sync();
    const urls = provider.doc!.workspaces[work.id]!.tabs.map((t) => t.url).sort();
    expect(urls).toEqual(['https://1.test/', 'https://from-a.test/', 'https://from-b.test/']);
    expect((await b.app.sync.readState()).pending).toEqual([work.id]);

    // Closing the window applies the pending update on the next sync.
    b.browser.closeWindow(bWork);
    await b.idle();
    await b.app.sync.sync();
    expect(
      b
        .stored()
        .workspaces[work.id]!.tabs.map((t) => t.url)
        .sort(),
    ).toEqual(urls);
    expect((await b.app.sync.readState()).pending).toEqual([]);
  });
});

describe('older devices', () => {
  /** What a device with a version before icons writes: the document without icons or stamp. */
  function olderDeviceRewrites(provider: MemoryProvider) {
    const doc = structuredClone(provider.doc!);
    delete doc.writer;
    for (const ws of Object.values(doc.workspaces)) delete ws.icon;
    provider.doc = doc;
    provider.revision++;
  }

  it('stamps written documents with the writer version', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    await workspaceIn(a, 'Alpha', ['https://a1.test/']);
    await a.app.sync.sync();
    expect(provider.doc?.writer).toMatchObject({ version: 'unknown' });
    expect(typeof provider.doc?.writer?.at).toBe('number');
    // The stamp alone never causes another write.
    const writes = provider.writes;
    await a.app.sync.sync();
    expect(provider.writes).toBe(writes);
  });

  it('keeps icons an older device dropped, rewrites them and records the warning', async () => {
    const provider = new MemoryProvider();
    const clock = manualClock();
    const a = await device(provider, clock);
    const { id } = await workspaceIn(a, 'Work', ['https://w.test/']);
    await a.call('workspace.setIcon', { id, icon: 'badge:B' });
    await a.app.sync.sync();
    expect((await a.app.sync.readState()).olderWriterSeenAt).toBeNull();

    olderDeviceRewrites(provider);
    expect(await a.app.sync.sync()).toMatchObject({ status: 'ok', pushed: true });
    expect(a.stored().workspaces[id]?.icon).toBe('badge:B');
    expect(provider.doc?.workspaces[id]?.icon).toBe('badge:B');
    const seen = (await a.app.sync.readState()).olderWriterSeenAt;
    expect(seen).not.toBeNull();

    // Its own write and, for some minutes, a current device's write keep the warning.
    await a.app.sync.sync();
    expect((await a.app.sync.readState()).olderWriterSeenAt).toBe(seen);
    const b = await device(provider, clock);
    await b.app.sync.sync();
    await workspaceIn(b, 'Other', ['https://o.test/']);
    await b.app.sync.sync();
    await a.app.sync.sync();
    expect((await a.app.sync.readState()).olderWriterSeenAt).toBe(seen);
    clock.advance(OLDER_WRITER_GONE_MS);
    await workspaceIn(b, 'Third', ['https://t.test/']);
    await b.app.sync.sync();
    await a.app.sync.sync();
    expect((await a.app.sync.readState()).olderWriterSeenAt).toBeNull();
  });

  it('gives a new device the icons that an older device removed', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const work = await workspaceIn(a, 'Work', ['https://w.test/']);
    const home = await workspaceIn(a, 'Home', ['https://h.test/']);
    await a.call('workspace.setIcon', { id: work.id, icon: 'badge:B' });
    await a.app.sync.sync();
    expect(provider.icons).toEqual({ [work.id]: 'badge:B' });

    olderDeviceRewrites(provider);
    const b = await device(provider);
    expect(await b.app.sync.sync()).toMatchObject({ status: 'ok', pushed: true });
    expect(b.stored().workspaces[work.id]?.icon).toBe('badge:B');
    expect(b.stored().workspaces[home.id]?.icon).toBeUndefined();
    expect(provider.doc?.workspaces[work.id]?.icon).toBe('badge:B');
    // Nothing changed in the copy, so nobody writes it again.
    await a.app.sync.sync();
    expect(provider.iconWrites).toBe(1);

    await a.call('workspace.delete', { id: work.id });
    await a.call('workspace.setIcon', { id: home.id, icon: 'glyph:H' });
    await a.app.sync.sync();
    expect(provider.icons).toEqual({ [home.id]: 'glyph:H' });
  });

  it('prefers a known icon over an outdated copy', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const provider = new MemoryProvider();
    const a = await device(provider);
    const { id } = await workspaceIn(a, 'Work', ['https://w.test/']);
    await a.call('workspace.setIcon', { id, icon: 'badge:B' });
    await a.app.sync.sync();
    const outdated = provider.icons;
    provider.icons = null;
    await a.call('workspace.setIcon', { id, icon: 'badge:C' });
    // The copy fails, the sync does not.
    expect(await a.app.sync.sync()).toMatchObject({ status: 'ok' });
    provider.icons = outdated;
    olderDeviceRewrites(provider);
    await a.app.sync.sync();
    expect(a.stored().workspaces[id]?.icon).toBe('badge:C');
    expect(provider.icons).toEqual({ [id]: 'badge:C' });
    vi.restoreAllMocks();
  });

  it('syncs without the icon copy when it cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const provider = new MemoryProvider();
    const a = await device(provider);
    await workspaceIn(a, 'Work', ['https://w.test/']);
    await a.app.sync.sync();
    provider.icons = null;
    const b = await device(provider);
    expect(await b.app.sync.sync()).toMatchObject({ status: 'ok', changedLocal: true });
    expect(warn).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('a reset to the app icon on one device reaches the other', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    const b = await device(provider);
    const { id } = await workspaceIn(a, 'Work', ['https://w.test/']);
    await a.call('workspace.setIcon', { id, icon: 'glyph:7' });
    await a.app.sync.sync();
    await b.app.sync.sync();
    expect(b.stored().workspaces[id]?.icon).toBe('glyph:7');
    await a.call('workspace.setIcon', { id, icon: null });
    await a.app.sync.sync();
    await b.app.sync.sync();
    expect(b.stored().workspaces[id]?.icon).toBe('app');
  });

  it('does not warn about its own unstamped write after an upgrade', async () => {
    const provider = new MemoryProvider();
    const a = await device(provider);
    await workspaceIn(a, 'Alpha', ['https://a1.test/']);
    await a.app.sync.sync();
    delete provider.doc!.writer; // as if written by this device before the upgrade
    await a.app.sync.sync();
    expect((await a.app.sync.readState()).olderWriterSeenAt).toBeNull();
  });
});
