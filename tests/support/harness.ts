import { createBackground } from '../../src/background/app';
import type { CompanionTimings } from '../../src/background/taskbar-companion';
import type { Clock } from '../../src/shared/env';
import { COMMAND_CHANNEL, type CommandMap, type CommandName } from '../../src/shared/messages';
import { KEYS, type AppState } from '../../src/storage/schema';
import { FakeBrowser } from './fake-browser';

export function sequentialIds(prefix = 'id') {
  let n = 0;
  return { next: () => `${prefix}-${++n}` };
}

/** A clock tests move explicitly. */
export function manualClock(start = 1000) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance: (ms: number) => void (clock.time += ms),
  };
  return clock;
}

export function steppingClock(start = 1000) {
  let now = start;
  return { now: () => (now += 1) };
}

/** Background service worker running against a simulated browser. */
export async function createHarness(
  options: {
    start?: boolean;
    browser?: FakeBrowser;
    clock?: Clock;
    idPrefix?: string;
    version?: string;
    companion?: Partial<CompanionTimings>;
  } = {},
) {
  const browser = options.browser ?? new FakeBrowser();
  const app = createBackground(browser, {
    ids: sequentialIds(options.idPrefix),
    clock: options.clock ?? steppingClock(),
    captureDelayMs: 5,
    heuristicDelayMs: 5,
    syncDebounceMs: 5,
    version: options.version,
    restartDelayMs: 0,
    companion: { debounceMs: 5, retryMs: [5, 5, 5], ...options.companion },
  });
  if (options.start ?? true) {
    await app.start();
    await app.idle();
  }

  async function call<K extends CommandName>(
    name: K,
    payload: CommandMap[K]['req'],
  ): Promise<CommandMap[K]['res']> {
    const response = await app.handle({ channel: COMMAND_CHANNEL, name, payload } as never);
    await app.idle();
    if (!response.ok)
      throw Object.assign(new Error(response.error.message), { code: response.error.code });
    return response.data as CommandMap[K]['res'];
  }

  function stored(): Pick<AppState, 'workspaces' | 'device'> {
    return {
      workspaces: browser.local.snapshot(KEYS.workspaces) as AppState['workspaces'],
      device: browser.local.snapshot(KEYS.device) as AppState['device'],
    };
  }

  return { browser, app, call, stored, idle: () => app.idle() };
}
