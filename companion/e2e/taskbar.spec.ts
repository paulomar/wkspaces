/**
 * The real companion with a real browser on Windows. Installs and uninstalls the app for the current
 * user, so it refuses to run where the app is already installed.
 *
 * Needs OW_COMPANION_SETUP (the installer) and OW_COMPANION_PROBE (companion/Probe).
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { expect, test, type WorldType as World } from '../../e2e/support/fixtures';
import { COMPANION_VERSION } from '../../src/shared/companion';
import {
  browserPid,
  expectNothingLeft,
  installQuietly,
  pause,
  pidsOf,
  refuseIfInstalled,
  removeLeftovers,
  required,
  uninstallQuietly,
} from './support';

const SEPARATOR = ' · ';
const NAMES = ['Alpha', 'Beta', 'Gamma'];
/** Window 3 has no workspace. */
const UNBOUND = NAMES.length;

interface Sample {
  t: number;
  hwnd: number;
  title: string;
  icon: number;
}

const named = (title: string) => title.includes(SEPARATOR);
const pageTitle = (title: string) =>
  named(title) ? title.slice(title.indexOf(SEPARATOR) + SEPARATOR.length) : title;

/** Records every title and icon change of the browser's windows. */
class Recorder {
  readonly samples: Sample[] = [];
  private readonly process: ChildProcess;
  private rest = '';

  constructor(browserPid: number) {
    this.process = spawn(required('OW_COMPANION_PROBE'), [String(browserPid)]);
    this.process.stdout?.on('data', (chunk: Buffer) => {
      const lines = (this.rest + chunk.toString('utf8')).split('\n');
      this.rest = lines.pop() ?? '';
      for (const line of lines) this.samples.push(JSON.parse(line) as Sample);
    });
  }

  /** Latest state of each window. */
  current(): Sample[] {
    return [...new Map(this.samples.map((s) => [s.hwnd, s])).values()];
  }
  namedCount(): number {
    return this.current().filter((s) => named(s.title)).length;
  }
  stop(): void {
    this.process.stdin?.end();
  }
}

async function openWindows(world: World): Promise<number[]> {
  const same = { left: 60, top: 60, width: 800, height: 600 };
  const places = [same, same, { ...same, left: 160, top: 100 }, { ...same, left: 220, top: 40 }];
  const ids: number[] = [];
  for (const [i, place] of places.entries()) {
    // The first two show the same page at the same position: the hardest case.
    const urls = [world.url(i < 2 ? 'same' : `w${i}-start`), world.url(`w${i}-other`)];
    ids.push(
      await world.sw.evaluate(
        async ([bounds, url]) => {
          const win = await chrome.windows.create({ ...bounds, url });
          await chrome.tabs.update(win!.tabs![0]!.id!, { active: true });
          return win!.id!;
        },
        [place, urls] as const,
      ),
    );
    await expect.poll(() => world.webUrlsOf(ids[i]!)).toHaveLength(2);
  }
  return ids;
}

test.describe('taskbar companion', () => {
  test.beforeAll(refuseIfInstalled);
  test.afterAll(removeLeftovers);

  test('installs, names windows, recovers and uninstalls', async ({ world }) => {
    const ids = await openWindows(world);
    const first = await world.firstWindowId();
    const settings = await world.openExtensionPage('options.html', first);
    const state = (page: Page) => page.getByTestId('taskbar-state');
    for (const [i, name] of NAMES.entries()) {
      const created = await world.command(settings, 'workspace.create', { name, windowId: ids[i] });
      expect(created).toMatchObject({ ok: true });
    }
    const recorder = new Recorder(await browserPid(world));
    const webTab = async (i: number, n: number): Promise<number> => {
      const tabs = (await world.tabsOf(ids[i]!)).filter((t) => t.url.startsWith('http'));
      return tabs[n]!.id;
    };
    const navigate = async (i: number, page: string) =>
      world.sw.evaluate(([id, url]) => void chrome.tabs.update(id, { url }), [
        await webTab(i, 0),
        world.url(page),
      ] as const);

    await test.step('the page connects by itself after the installation', async () => {
      await settings.getByTestId('taskbar-connect').click();
      await expect(state(settings)).toHaveAttribute('data-state', 'not-found');
      await expect(settings.getByTestId('taskbar-get')).toBeVisible();
      installQuietly();
      await expect(state(settings)).toHaveAttribute('data-state', 'connected');
      await expect(state(settings)).toContainText(COMPANION_VERSION);
    });

    await test.step('equal windows get their names after they had the focus', async () => {
      await pause(1500);
      const same = recorder.current().filter((s) => /Page same/.test(s.title));
      expect(same).toHaveLength(2);
      expect(same.filter((s) => named(s.title))).toEqual([]);
      for (const id of ids) {
        await world.sw.evaluate((w) => void chrome.windows.update(w, { focused: true }), id);
        await pause(1000);
      }
      await expect.poll(() => recorder.namedCount()).toBe(NAMES.length);
    });

    const from = Date.now();
    await test.step('names stay while pages and tabs change', async () => {
      for (let round = 1; round <= 26; round++) {
        for (let i = 0; i < NAMES.length; i++) {
          await navigate(i, `w${i}-${round}`);
          await pause(150);
          await world.activateTab(await webTab(i, round % 2));
          await pause(150);
        }
        await navigate(UNBOUND, `w${UNBOUND}-${round}`);
      }
      await pause(1000);
    });
    const to = Date.now();

    /** Every page title except "same" carries its window number, which identifies the window. */
    const windowOf = new Map<number, number>();
    for (const s of recorder.samples) {
      const match = /Page w(\d)-/.exec(s.title);
      if (match) windowOf.set(s.hwnd, Number(match[1]));
    }
    expect([...windowOf.values()].sort()).toEqual([0, 1, 2, 3]);
    const unbound = [...windowOf].find(([, i]) => i === UNBOUND)![0];
    const plainIcon = () => recorder.current().find((s) => s.hwnd === unbound)!.icon;

    await test.step('titles have the name within 100 ms in 95% of the changes', async () => {
      const gaps = namingDelays(recorder.samples, windowOf, from, to);
      const p95 = gaps[Math.floor(gaps.length * 0.95)]!;
      console.error(`title changes: ${gaps.length}, p95: ${p95} ms, worst: ${gaps.at(-1)} ms`);
      expect(gaps.length).toBeGreaterThanOrEqual(100);
      expect(p95).toBeLessThanOrEqual(100);
    });

    await test.step('windows of workspaces have their own icon', () => {
      const icons = recorder
        .current()
        .filter((s) => named(s.title))
        .map((s) => s.icon);
      expect(icons).not.toContain(plainIcon());
      expect(icons).not.toContain(0);
    });

    await test.step('turning it off restores every window and ends the app', async () => {
      await settings.getByTestId('taskbar-off').click();
      await expect.poll(() => recorder.namedCount()).toBe(0);
      await expect.poll(() => new Set(recorder.current().map((s) => s.icon)).size).toBe(1);
      await expect.poll(() => pidsOf('browser')).toEqual([]);
      await settings.getByTestId('taskbar-connect').click();
      await expect.poll(() => recorder.namedCount()).toBe(NAMES.length);
    });

    await test.step('a killed app starts again without repeating names', async () => {
      const [pid] = pidsOf('browser');
      execFileSync('taskkill', ['/PID', String(pid), '/F']);
      await expect.poll(() => pidsOf('browser')).not.toContain(pid);
      await expect.poll(() => pidsOf('browser').length).toBe(1);
      await navigate(0, 'w0-after');
      await expect
        .poll(() => recorder.current().some((s) => s.title.startsWith('Alpha · Page w0-after')))
        .toBe(true);
      await pause(1000);
      expect(recorder.namedCount()).toBe(NAMES.length);
    });

    await test.step('equal windows get their names back without a click, by order of use', async () => {
      for (const i of [1, 0, 2]) {
        if (i < 2) await navigate(i, 'same');
        await world.activateTab(await webTab(i, 0));
        await world.sw.evaluate((w) => void chrome.windows.update(w, { focused: true }), ids[i]!);
        await pause(700);
      }
      // Long enough that the extension does not add this end of the app to the earlier one.
      await pause(10_000);
      const [pid] = pidsOf('browser');
      execFileSync('taskkill', ['/PID', String(pid), '/F']);
      await expect.poll(() => pidsOf('browser')).not.toContain(pid);
      await expect.poll(() => pidsOf('browser').length).toBe(1);
      await expect
        .poll(() => recorder.current().map((s) => s.title.replace(/(Page same).*$/, '$1')))
        .toEqual(expect.arrayContaining(['Alpha · Page same', 'Beta · Page same']));
      await navigate(0, 'w0-later');
      await navigate(1, 'w1-later');
      await expect
        .poll(() => recorder.current().filter((s) => /Page w[01]-later/.test(s.title)).length)
        .toBe(2);
      await pause(1500);
      expect(recorder.namedCount()).toBe(NAMES.length);
    });

    await test.step('updating the app keeps the connection working', async () => {
      installQuietly();
      await expect(state(settings)).toHaveAttribute('data-state', 'connected');
      await expect.poll(() => recorder.namedCount()).toBe(NAMES.length);
    });

    await test.step('uninstalling restores the titles and offers the download again', async () => {
      uninstallQuietly();
      await expect.poll(() => recorder.namedCount()).toBe(0);
      await expect(state(settings)).toHaveAttribute('data-state', 'not-found');
      await expectNothingLeft();
    });

    recorder.stop();
    const wrong = recorder.samples.filter(
      (s) =>
        named(s.title) &&
        (NAMES[windowOf.get(s.hwnd) ?? -1] !== s.title.slice(0, s.title.indexOf(SEPARATOR)) ||
          named(pageTitle(s.title))),
    );
    expect(wrong).toEqual([]);
  });
});

/** For each title change of a named window: how long it was seen without the name (sorted). */
function namingDelays(
  samples: Sample[],
  windowOf: Map<number, number>,
  from: number,
  to: number,
): number[] {
  const delays: number[] = [];
  for (const [hwnd, i] of windowOf) {
    if (i === UNBOUND) continue;
    const own = samples.filter((s) => s.hwnd === hwnd && s.t <= to);
    let bareSince: number | null = null;
    for (const [k, s] of own.entries()) {
      if (s.t < from) continue;
      if (!named(s.title)) bareSince ??= s.t;
      else if (bareSince !== null) {
        delays.push(s.t - bareSince);
        bareSince = null;
      } else if (k > 0 && pageTitle(own[k - 1]!.title) !== pageTitle(s.title)) delays.push(0);
    }
    if (bareSince !== null) delays.push(Infinity);
  }
  return delays.sort((a, b) => a - b);
}
