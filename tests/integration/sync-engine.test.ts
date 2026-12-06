import { describe, expect, it } from 'vitest';
import { sameWorkspaces } from '../../src/domain/sync/document';
import { LAUNCHER_URL } from '../support/fake-browser';
import { createHarness } from '../support/harness';
import { MemoryProvider } from '../support/memory-provider';

type Harness = Awaited<ReturnType<typeof createHarness>>;

let devices = 0;
async function device(provider: MemoryProvider | null = null): Promise<Harness> {
  const h = await createHarness({ idPrefix: `dev${++devices}` });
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
    expect((await b.call('snapshot.list', {})).map((s) => s.reason)).toEqual(['replace']);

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
