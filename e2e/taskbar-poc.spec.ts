// POC measurement (never merged). Run: OW_HEADLESS=0 OW_BROWSER=brave npx playwright test taskbar-poc
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './support/fixtures';

const LOG = path.join(tmpdir(), 'ow-taskbar-poc.log');
const PROBE = path.resolve('poc/taskbar-helper/publish/probe/ow-taskbar-probe.exe');
const NAMES = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'];
const SEP = ' · ';
interface Sample {
  t: number;
  hwnd: number;
  title: string;
  icon: number;
  rect: number[];
}
const readLog = () => {
  try {
    return readFileSync(LOG, 'utf8');
  } catch {
    return '';
  }
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('taskbar helper measurement', async ({ world }) => {
  test.setTimeout(300_000);
  const logStart = readLog().length;
  // Tabs are looked up on every use: the browser may replace a tab (and its id).
  const webTab = async (i: number, n: number): Promise<number> => {
    const tabs = (await world.tabsOf(ids[i]!)).filter((t) => t.url.startsWith('http'));
    expect(tabs, `window ${i}`).toHaveLength(2);
    return tabs[n]!.id;
  };
  const nav = async (i: number, page: string) => {
    await world.sw.evaluate(([id, url]) => chrome.tabs.update(id, { url }), [
      await webTab(i, 0),
      world.url(page),
    ] as const);
  };
  const same = { left: 100, top: 80, width: 900, height: 700 };
  const places: chrome.windows.CreateData[] = [
    same,
    same, // same page and same position as the first window: the hardest case
    { left: 500, top: 150, width: 1000, height: 700 },
    { left: -1700, top: 100, width: 900, height: 700 },
    { state: 'maximized' },
    { left: 300, top: 200, width: 900, height: 700 },
  ];
  const ids: number[] = [];
  for (const [i, place] of places.entries()) {
    const page = i < 2 ? 'same' : `w${i}-0`;
    const urls = [world.url(page), world.url(`w${i}-other`)];
    const id = await world.sw.evaluate(
      async ([p, u]) => {
        const w = await chrome.windows.create({ ...p, url: u });
        const first = w!.tabs![0]!.id!;
        await chrome.tabs.update(first, { active: true });
        return w!.id!;
      },
      [place, urls] as const,
    );
    ids.push(id);
    await expect.poll(() => world.webUrlsOf(id)).toHaveLength(2);
  }
  const options = await world.openExtensionPage('options.html', await world.firstWindowId());
  for (const [i, name] of NAMES.entries())
    expect(
      await world.command(options, 'workspace.create', { name, windowId: ids[i] }),
    ).toMatchObject({ ok: true });

  await expect.poll(() => readLog().slice(logStart)).toMatch(/started by \w+ \((\d+)\)/);
  const pid = /started by \w+ \((\d+)\)/.exec(readLog().slice(logStart))![1]!;
  const samples: Sample[] = [];
  const probe = spawn(PROBE, [pid]);
  let buffer = '';
  probe.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop()!;
    for (const line of lines) samples.push(JSON.parse(line) as Sample);
  });

  // Unfocused windows with equal titles and positions: how many are named before any focus change?
  await pause(1500);
  const current = () => {
    const last = new Map<number, Sample>();
    for (const s of samples) last.set(s.hwnd, s);
    return [...last.values()];
  };
  const namedBeforeFocus = current().filter((s) => s.title.includes(SEP)).length;
  for (const id of ids) {
    await world.sw.evaluate((w) => chrome.windows.update(w, { focused: true }), id);
    await pause(700);
  }
  const namedAfterFocus = current().filter((s) => s.title.includes(SEP)).length;

  const measureFrom = Date.now();
  let changes = 0;
  for (let round = 1; round <= 16; round++) {
    for (let i = 0; i < 5; i++) {
      await nav(i, `w${i}-${round}`);
      await pause(150);
      await world.activateTab(await webTab(i, round % 2));
      await pause(150);
      changes += 2;
    }
    await nav(5, `w5-${round}`);
  }
  await pause(1000);
  const measureTo = Date.now();

  // Clean exit, start again, then kill.
  await world.sw.evaluate(() =>
    (globalThis as never as { taskbarPoc(on: boolean): void }).taskbarPoc(false),
  );
  await pause(1500);
  const afterOff = current();
  await world.sw.evaluate(() =>
    (globalThis as never as { taskbarPoc(on: boolean): void }).taskbarPoc(true),
  );
  await pause(2500);
  const afterOn = current().filter((s) => s.title.includes(SEP)).length;
  const helperPid = [...readLog().matchAll(/\[(\d+)\] started by/g)].at(-1)![1]!;
  execFileSync('taskkill', ['/PID', helperPid, '/F']);
  await pause(1000);
  const afterKill = current();
  // The next browser event starts a new helper, which must not repeat the names left behind.
  await nav(2, 'w2-after');
  await pause(2500);
  const afterRestart = current();
  probe.stdin.end();

  // Truth: every page title except "same" carries its window number, so it identifies the handle.
  const windowOf = new Map<number, number>();
  for (const s of samples) {
    const m = /Page w(\d)-/.exec(s.title);
    if (m) windowOf.set(s.hwnd, Number(m[1]));
  }
  const wrong = samples.filter((s) => {
    const at = s.title.indexOf(SEP);
    const i = windowOf.get(s.hwnd);
    return at >= 0 && (i === undefined || NAMES[i] !== s.title.slice(0, at));
  });
  const gaps: number[] = [];
  for (const [hwnd, i] of windowOf) {
    if (i === 5) continue;
    const own = samples.filter((s) => s.hwnd === hwnd && s.t <= measureTo);
    let bareSince: number | null = null;
    for (const [k, s] of own.entries()) {
      const bare = !s.title.includes(SEP);
      const raw = (x: string) => (x.includes(SEP) ? x.slice(x.indexOf(SEP) + SEP.length) : x);
      const changed = k > 0 && raw(own[k - 1]!.title) !== raw(s.title);
      if (s.t < measureFrom) continue;
      if (bare) bareSince ??= s.t;
      else if (bareSince !== null) {
        gaps.push(s.t - bareSince);
        bareSince = null;
      } else if (changed) gaps.push(0); // never seen without the name
    }
    if (bareSince !== null) gaps.push(Infinity);
  }
  gaps.sort((a, b) => a - b);
  const unbound = [...windowOf].find(([, i]) => i === 5)?.[0];
  const unboundIcon = afterOff.find((s) => s.hwnd === unbound)?.icon;
  const report = {
    browser: process.env.OW_BROWSER,
    windowsIdentified: windowOf.size,
    namedBeforeFocus,
    namedAfterFocus,
    changes,
    titleChangesMeasured: gaps.length,
    neverSeenWithoutName: gaps.filter((g) => g === 0).length,
    p50: gaps[Math.floor(gaps.length * 0.5)],
    p95: gaps[Math.floor(gaps.length * 0.95)],
    max: String(gaps.at(-1)),
    wrongNames: wrong.map((s) => s.title),
    unboundNamed: samples.some((s) => s.hwnd === unbound && s.title.includes(SEP)),
    iconsSet: new Set(samples.filter((s) => s.icon !== unboundIcon).map((s) => s.hwnd)).size,
    afterOff: {
      stillNamed: afterOff.filter((s) => s.title.includes(SEP)).length,
      iconsNotRestored: afterOff.filter((s) => s.icon !== unboundIcon).length,
    },
    namedAfterTurningOnAgain: afterOn,
    afterRestart: {
      named: afterRestart.filter((s) => s.title.includes(SEP)).length,
      repeated: afterRestart.filter((s) => s.title.split(SEP).length > 2).length,
    },
    afterKill: { stillNamed: afterKill.filter((s) => s.title.includes(SEP)).length },
  };
  mkdirSync('poc/taskbar-helper/results', { recursive: true });
  const base = `poc/taskbar-helper/results/${process.env.OW_BROWSER}`;
  writeFileSync(`${base}.json`, JSON.stringify(report, null, 2));
  writeFileSync(`${base}.samples.jsonl`, samples.map((s) => JSON.stringify(s)).join('\n'));
  writeFileSync(`${base}.log`, readLog().slice(logStart));
  console.error(JSON.stringify(report, null, 2));
});
