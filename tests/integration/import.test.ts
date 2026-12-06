import { describe, expect, it } from 'vitest';
import { MAX_SETTLE_MS, WATCH_MS } from '../../src/background/import-service';
import { EXTENSION_ORIGIN, LAUNCHER_URL } from '../support/fake-browser';
import { createHarness, manualClock } from '../support/harness';

const IMPORT_URL = `${EXTENSION_ORIGIN}import.html`;

async function withWindows() {
  const h = await createHarness();
  const page = h.browser.createWindow([IMPORT_URL]); // the importer's own window
  const gh = h.browser.createWindow([
    'https://github.com/a',
    'https://github.com/b',
    'https://example.org/',
  ]);
  const internal = h.browser.createWindow(['edge://settings']);
  const boundWin = h.browser.createWindow(['https://bound.test/']);
  await h.idle();
  const { id: boundId } = await h.call('workspace.create', {
    name: 'Bound',
    windowId: boundWin.id,
  });
  return { h, page, gh, internal, boundWin, boundId };
}

describe('import candidates', () => {
  it('lists unbound windows with preview, suggested name and importability', async () => {
    const { h, page, gh, internal } = await withWindows();
    const view = await h.call('import.view.get', { windowId: page.id });
    expect(view.watching).toBeNull();
    expect(view.candidates.map((c) => c.windowId)).toEqual([page.id, gh.id, internal.id]);
    const [own, github, edge] = view.candidates;
    expect(own).toMatchObject({
      isCurrentWindow: true,
      importable: false,
      tabCount: 0,
      suggestedName: 'Imported workspace',
    });
    expect(github).toMatchObject({
      tabCount: 3,
      importable: true,
      suggestedName: 'Github',
      similar: null,
      isCurrentWindow: false,
      watched: false,
      settled: true,
    });
    expect(github!.tabs.map((t) => t.url)).toEqual([
      'https://github.com/a',
      'https://github.com/b',
      'https://example.org/',
    ]);
    expect(edge).toMatchObject({ importable: false, suggestedName: 'Imported workspace 2' });
  });

  it('caps the preview at five tabs and keeps suggested names unique across candidates', async () => {
    const h = await createHarness();
    const urls = Array.from({ length: 7 }, (_, i) => `https://site.test/${i}`);
    const a = h.browser.createWindow(urls);
    const b = h.browser.createWindow(['https://site.test/x']);
    await h.idle();
    const view = await h.call('import.view.get', { windowId: a.id });
    const byId = new Map(view.candidates.map((c) => [c.windowId, c]));
    expect(byId.get(a.id)).toMatchObject({ tabCount: 7, suggestedName: 'Site' });
    expect(byId.get(a.id)!.tabs).toHaveLength(5);
    expect(byId.get(b.id)!.suggestedName).toBe('Site 2');
  });
});

describe('importing', () => {
  it('creates a bound workspace with tabs, pins, groups and color', async () => {
    const { h, gh } = await withWindows();
    const [first, second, third] = h.browser
      .tabsOf(gh.id)
      .filter((t) => !t.url?.startsWith(LAUNCHER_URL));
    await h.browser.tabs.update(first!.id, { pinned: true });
    const g = await h.browser.tabs.group([second!.id, third!.id], { windowId: gh.id });
    await h.browser.tabGroups.update(g, { title: 'G', color: 'cyan' });
    await h.idle();
    const { id } = await h.call('import.window', {
      windowId: gh.id,
      name: '  Code ',
      color: '#107C10',
      closeAfter: false,
    });
    const ws = h.stored().workspaces[id]!;
    expect(ws).toMatchObject({ name: 'Code', color: '#107C10' });
    expect(ws.tabs.map((t) => [t.url, t.pinned, t.groupId !== null])).toEqual([
      ['https://github.com/a', true, false],
      ['https://github.com/b', false, true],
      ['https://example.org/', false, true],
    ]);
    expect(ws.groups).toMatchObject([{ title: 'G', color: 'cyan' }]);
    expect(h.stored().device.bindings[String(gh.id)]).toBe(id);
    const view = await h.call('import.view.get', { windowId: gh.id });
    expect(view.candidates.map((c) => c.windowId)).not.toContain(gh.id);
  });

  it('closes the window after import when asked', async () => {
    const { h, gh } = await withWindows();
    const { id } = await h.call('import.window', {
      windowId: gh.id,
      name: 'Gone',
      closeAfter: true,
    });
    expect(h.browser.hasWindow(gh.id)).toBe(false);
    expect(h.stored().workspaces[id]!.tabs).toHaveLength(3);
    expect(Object.values(h.stored().device.bindings)).not.toContain(id);
  });

  it('rejects stale, bound, empty and badly named candidates without creating anything', async () => {
    const { h, gh, internal, boundWin } = await withWindows();
    const count = () => Object.keys(h.stored().workspaces).length;
    const before = count();
    await expect(
      h.call('import.window', { windowId: 9999, name: 'X', closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'window-unavailable',
    });
    await expect(
      h.call('import.window', { windowId: boundWin.id, name: 'X', closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'window-unavailable',
    });
    await expect(
      h.call('import.window', { windowId: internal.id, name: 'X', closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'not-syncable',
    });
    await expect(
      h.call('import.window', { windowId: gh.id, name: '   ', closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'invalid-name',
    });
    await expect(
      h.call('import.window', { windowId: gh.id, name: 'X', color: 'nope', closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'invalid-color',
    });
    expect(count()).toBe(before);
  });
});

describe('update a similar workspace', () => {
  async function reimport() {
    const h = await createHarness();
    const original = h.browser.createWindow([
      'https://a.test/',
      'https://b.test/',
      'https://c.test/',
      'https://d.test/',
      'https://e.test/',
    ]);
    await h.idle();
    const { id } = await h.call('workspace.create', { name: 'Work', windowId: original.id });
    h.browser.closeWindow(original.id);
    const copy = h.browser.createWindow([
      'https://a.test/',
      'https://b.test/',
      'https://c.test/',
      'https://d.test/',
      'https://f.test/',
    ]);
    await h.idle();
    return { h, id, copy };
  }

  it('suggests a closed workspace with the same pages', async () => {
    const { h, id, copy } = await reimport();
    const view = await h.call('import.view.get', { windowId: copy.id });
    expect(view.candidates.find((c) => c.windowId === copy.id)?.similar).toEqual({
      id,
      name: 'Work',
    });
  });

  it('binds the window and replaces the saved tabs', async () => {
    const { h, id, copy } = await reimport();
    const ids = Object.keys(h.stored().workspaces);
    await h.call('import.update', { windowId: copy.id, workspaceId: id, closeAfter: false });
    expect(Object.keys(h.stored().workspaces)).toEqual(ids);
    expect(h.stored().device.bindings[String(copy.id)]).toBe(id);
    expect(
      h
        .stored()
        .workspaces[id]!.tabs.map((t) => t.url)
        .at(-1),
    ).toBe('https://f.test/');
  });

  it('can close after updating, and refuses open or unknown workspaces', async () => {
    const { h, id, copy } = await reimport();
    await expect(
      h.call('import.update', { windowId: copy.id, workspaceId: 'ghost', closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'not-found',
    });
    const other = h.browser.createWindow(['https://zzz.test/']);
    await h.idle();
    await h.call('import.update', { windowId: copy.id, workspaceId: id, closeAfter: true });
    expect(h.browser.hasWindow(copy.id)).toBe(false);
    expect(
      h
        .stored()
        .workspaces[id]!.tabs.map((t) => t.url)
        .at(-1),
    ).toBe('https://f.test/');
    await h.call('workspace.open', { id, windowId: other.id, fromLauncherTab: false });
    await expect(
      h.call('import.update', { windowId: other.id, workspaceId: id, closeAfter: false }),
    ).rejects.toMatchObject({
      code: 'workspace-open',
    });
  });
});

describe('guided capture (watch mode)', () => {
  async function watching() {
    const clock = manualClock();
    const h = await createHarness({ clock, importSettleMs: 60_000 });
    const page = h.browser.createWindow([IMPORT_URL]);
    const before = h.browser.createWindow(['https://before.test/']);
    await h.idle();
    const owner = h.browser.tabsOf(page.id).find((t) => t.url === IMPORT_URL)!;
    await h.call('import.watch.start', { ownerTabId: owner.id });
    const view = () => h.app.importer.view(page.id);
    return { h, clock, page, before, owner, view };
  }

  it('shows only windows opened after the start, loading until their tabs settle', async () => {
    const { h, clock, before, view } = await watching();
    expect((await view()).watching).toEqual({ until: clock.time + WATCH_MS });
    const edge = h.browser.createWindow(['https://one.test/', 'https://two.test/']);
    await h.app.idle(false);
    const candidates = (await view()).candidates;
    expect(candidates.find((c) => c.windowId === before.id)).toMatchObject({
      watched: false,
      settled: true,
    });
    expect(candidates.find((c) => c.windowId === edge.id)).toMatchObject({
      watched: true,
      settled: false,
      tabCount: 2,
    });

    clock.advance(1000);
    h.browser.createTab({ windowId: edge.id, url: 'https://three.test/' });
    await h.app.idle(false);
    clock.advance(1000);
    expect((await view()).candidates.find((c) => c.windowId === edge.id)?.settled).toBe(false);
    clock.advance(600);
    expect((await view()).candidates.find((c) => c.windowId === edge.id)?.settled).toBe(true);
  });

  it('settles through the debounce, and after 20 s even with constant activity', async () => {
    const { h, clock, view } = await watching();
    const busy = h.browser.createWindow(['https://busy.test/']);
    await h.app.idle(false);
    for (let i = 0; i < 25; i++) {
      clock.advance(1000);
      h.browser.navigate(h.browser.tabsOf(busy.id).at(-1)!.id, `https://busy.test/${i}`);
      await h.app.idle(false);
      const settled = (await view()).candidates.find((c) => c.windowId === busy.id)?.settled;
      expect(settled).toBe((i + 1) * 1000 >= MAX_SETTLE_MS);
    }
    const quiet = h.browser.createWindow(['https://quiet.test/']);
    await h.idle(); // flushes the settle debounce
    expect((await view()).candidates.find((c) => c.windowId === quiet.id)?.settled).toBe(true);
  });

  it('stops when asked, when the importer tab closes, or when it expires', async () => {
    const first = await watching();
    await first.h.call('import.watch.stop', {});
    expect((await first.view()).watching).toBeNull();

    const second = await watching();
    second.h.browser.closeTab(second.owner.id);
    await second.h.idle();
    expect((await second.view()).watching).toBeNull();

    const third = await watching();
    third.clock.advance(WATCH_MS + 1);
    expect((await third.view()).watching).toBeNull();
    const late = third.h.browser.createWindow(['https://late.test/']);
    await third.h.app.idle(false);
    expect((await third.view()).candidates.find((c) => c.windowId === late.id)?.watched).toBe(
      false,
    );
  });

  it('forgets watched windows that close and ignores activity elsewhere', async () => {
    const { h, before, view } = await watching();
    const edge = h.browser.createWindow(['https://one.test/']);
    await h.app.idle(false);
    h.browser.createTab({ windowId: before.id, url: 'https://other.test/' });
    await h.app.idle(false);
    expect((await view()).candidates.find((c) => c.windowId === before.id)?.watched).toBe(false);
    h.browser.closeWindow(edge.id);
    await h.app.idle(false);
    const raw = h.browser.session.snapshot('ow.importWatch') as {
      windows: Record<string, unknown>;
    };
    expect(raw.windows).toEqual({});
  });
});

describe('import.open', () => {
  it('opens the importer once and focuses it afterwards', async () => {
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
