import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * E2E fixtures: launch a real Chromium-based browser with the unpacked extension and expose
 * helpers that inspect and drive browser state through the extension's service worker.
 *
 * Browser selection: OW_BROWSER = chromium (default) | msedge | chrome | brave
 * Headless by default for every browser; set OW_HEADLESS=0 to show browser windows.
 */
const EXTENSION_PATH = path.resolve(process.env.OW_EXTENSION_PATH ?? '.output/chrome-mv3');
const BRAVE_DEFAULT = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';

export interface TabInfo {
  id: number;
  windowId: number;
  index: number;
  url: string;
  title: string;
  pinned: boolean;
  active: boolean;
  groupId: number;
}

export interface StoredWorkspace {
  id: string;
  name: string;
  color: string;
  icon?: string;
  tabs: { id: string; url: string; title: string; pinned: boolean; groupId: string | null }[];
  groups: { id: string; title: string; color: string; collapsed: boolean }[];
}

export interface GroupInfo {
  id: number;
  title: string;
  color: string;
  collapsed: boolean;
  tabIndexes: number[];
}

export class World {
  constructor(
    readonly context: BrowserContext,
    readonly sw: Worker,
    readonly extensionId: string,
    readonly baseURL: string,
    private readonly relaunch: () => Promise<World>,
  ) {}

  /** Closes the browser normally and starts it again on the same profile (session restore). */
  async restart(): Promise<World> {
    // Chromium persists the session with a delay (~2.5 s): let it catch up, like a real user would.
    await new Promise((resolve) => setTimeout(resolve, 4000));
    return this.relaunch();
  }

  url(name: string): string {
    return `${this.baseURL}/${name}`;
  }

  get launcherUrl(): string {
    return `chrome-extension://${this.extensionId}/launcher.html`;
  }

  async windowIds(): Promise<number[]> {
    return this.sw.evaluate(async () =>
      (await chrome.windows.getAll({ windowTypes: ['normal'] })).map((w) => w.id as number),
    );
  }

  async tabsOf(windowId: number): Promise<TabInfo[]> {
    return this.sw.evaluate(
      async (id) =>
        (await chrome.tabs.query({ windowId: id }))
          .sort((a, b) => a.index - b.index)
          .map((t) => ({
            id: t.id as number,
            windowId: t.windowId,
            index: t.index,
            url: t.url || t.pendingUrl || '',
            title: t.title ?? '',
            pinned: t.pinned,
            active: t.active,
            groupId: t.groupId,
          })),
      windowId,
    );
  }

  /** The favicon URL the browser reports for a tab. */
  async tabFavicon(tabId: number): Promise<string> {
    return this.sw.evaluate(async (id) => (await chrome.tabs.get(id)).favIconUrl ?? '', tabId);
  }

  async groupsOf(windowId: number): Promise<GroupInfo[]> {
    const tabs = await this.tabsOf(windowId);
    const groups = await this.sw.evaluate(
      (id) => chrome.tabGroups.query({ windowId: id }),
      windowId,
    );
    return groups.map((g) => ({
      id: g.id,
      title: g.title ?? '',
      color: g.color,
      collapsed: g.collapsed,
      tabIndexes: tabs.filter((t) => t.groupId === g.id).map((t) => t.index),
    }));
  }

  async pinTab(tabId: number): Promise<void> {
    await this.sw.evaluate((id) => chrome.tabs.update(id, { pinned: true }), tabId);
  }

  async groupTabs(
    tabIds: number[],
    title: string,
    color: `${chrome.tabGroups.Color}`,
  ): Promise<number> {
    return this.sw.evaluate(
      async ([ids, t, c]) => {
        const groupId = await chrome.tabs.group({ tabIds: ids as [number, ...number[]] });
        await chrome.tabGroups.update(groupId, { title: t, color: c as chrome.tabGroups.Color });
        return groupId;
      },
      [tabIds, title, color] as const,
    );
  }

  /** Sends a command to the background as the UI does (from an extension page). */
  async command(
    page: Page,
    name: string,
    payload: unknown,
  ): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: { code: string } }> {
    return page.evaluate(
      ([n, p]) => chrome.runtime.sendMessage({ channel: 'ow.command', name: n, payload: p }),
      [name, payload] as const,
    );
  }

  async webUrlsOf(windowId: number): Promise<string[]> {
    return (await this.tabsOf(windowId)).map((t) => t.url).filter((u) => u.startsWith('http'));
  }

  async workspaces(): Promise<Record<string, StoredWorkspace>> {
    return this.sw.evaluate(
      async () =>
        ((await chrome.storage.local.get('ow.workspaces'))['ow.workspaces'] ?? {}) as never,
    );
  }

  async bindings(): Promise<Record<string, string>> {
    return this.sw.evaluate(
      async () =>
        ((
          (await chrome.storage.local.get('ow.device'))['ow.device'] as
            { bindings?: object } | undefined
        )?.bindings ?? {}) as never,
    );
  }

  async workspaceByName(name: string): Promise<StoredWorkspace | undefined> {
    return Object.values(await this.workspaces()).find((w) => w.name === name);
  }

  async createWindow(urls: string[]): Promise<number> {
    return this.sw.evaluate(
      async (list) => (await chrome.windows.create({ url: list }))?.id as number,
      urls,
    );
  }

  async closeWindow(windowId: number): Promise<void> {
    await this.sw.evaluate((id) => chrome.windows.remove(id), windowId);
  }

  async createTab(windowId: number, url: string, active = true): Promise<number> {
    return this.sw.evaluate(
      async ([w, u, a]) =>
        (await chrome.tabs.create({ windowId: w, url: u, active: a })).id as number,
      [windowId, url, active] as const,
    );
  }

  async activateTab(tabId: number): Promise<void> {
    await this.sw.evaluate((id) => chrome.tabs.update(id, { active: true }), tabId);
  }

  async waitForLauncherTab(windowId: number): Promise<TabInfo> {
    let found: TabInfo | undefined;
    await expect
      .poll(async () => {
        found = (await this.tabsOf(windowId)).find((t) => t.url.startsWith(this.launcherUrl));
        return found ? `${found.index}:${found.pinned}` : 'none';
      })
      .toBe('0:true');
    return found as TabInfo;
  }

  /** Activates the launcher tab of a window and returns its Page. */
  async openLauncherTab(windowId: number): Promise<Page> {
    let page: Page | undefined;
    for (let attempt = 1; !page; attempt++) {
      const tab = await this.waitForLauncherTab(windowId);
      // Tag the tab with a query parameter (a real navigation, unlike a fragment change),
      // keeping the extension's `#ws=` marker.
      const fragment = tab.url.includes('#') ? tab.url.slice(tab.url.indexOf('#')) : '';
      await this.sw.evaluate(([id, url]) => chrome.tabs.update(id, { url, active: true }), [
        tab.id,
        `${this.launcherUrl}?e2e=${tab.id}${fragment}`,
      ] as const);
      try {
        await expect
          .poll(async () => Boolean((page = await this.pageOfTab(tab.id))), { timeout: 5_000 })
          .toBe(true);
      } catch (error) {
        if (attempt >= 3) throw error;
        // Headless Edge occasionally crashes the extension's renderer; Playwright does not
        // re-attach to a crashed tab, even after it navigates. Close the launcher tab: the
        // extension adds a fresh one (new renderer, new Page). The tab may also have been
        // replaced meanwhile; either way the next attempt finds the current launcher tab.
        await this.sw.evaluate((id) => chrome.tabs.remove(id).catch(() => {}), tab.id);
      }
    }
    const launcher = page;
    await launcher.bringToFront();
    await expect(launcher.getByTestId('launcher')).toBeVisible();
    return launcher;
  }

  /**
   * The Page showing the tagged launcher in tab `tabId`. Matches by URL first; under load (seen on
   * Edge) a Page can keep a stale URL (often "") after the navigation, so other candidate pages
   * are asked for their own location instead.
   */
  private async pageOfTab(tabId: number): Promise<Page | undefined> {
    const tagged = (url: string) =>
      url.startsWith(this.launcherUrl) && new URL(url).searchParams.get('e2e') === String(tabId);
    const pages = this.context.pages();
    const byUrl = pages.find((p) => tagged(p.url()));
    if (byUrl) return byUrl;
    for (const p of pages) {
      const url = p.url();
      if (url !== '' && !url.startsWith(this.launcherUrl)) continue;
      const href = await Promise.race([
        p.evaluate(() => location.href).catch(() => ''),
        new Promise<string>((resolve) => setTimeout(() => resolve(''), 500)),
      ]);
      if (tagged(href)) return p;
    }
    return undefined;
  }

  /**
   * Creates a workspace through the launcher UI (popup or launcher tab). When the window has
   * tabs the launcher asks whether to import them: `answer` picks the reply.
   */
  async createInLauncher(
    page: Page,
    name: string,
    answer: 'import' | 'new-window' = 'import',
  ): Promise<void> {
    await page.getByTestId('new-workspace').click();
    await page.getByTestId('new-name').fill(name);
    await page.getByTestId('new-name').press('Enter');
    // The form closes (created) or is replaced by the import question.
    await expect(page.getByTestId('new-name')).toBeHidden();
    const question = page.getByTestId('import-question');
    if (await question.isVisible()) {
      await page.getByTestId(answer === 'import' ? 'import-yes' : 'import-no').click();
      await expect(question).toBeHidden();
    }
  }

  /** Opens an extension page (popup/options) in a new tab of the given window. */
  async openExtensionPage(
    file: 'popup.html' | 'options.html' | 'import.html',
    windowId: number,
  ): Promise<Page> {
    const pagePromise = this.context.waitForEvent('page', (p) => p.url().includes(file));
    await this.createTab(windowId, `chrome-extension://${this.extensionId}/${file}`);
    const page = await pagePromise;
    await page.waitForLoadState('domcontentloaded');
    return page;
  }

  /** The first normal window (created by the browser at launch). */
  async firstWindowId(): Promise<number> {
    let ids: number[] = [];
    await expect
      .poll(async () => {
        ids = await this.windowIds();
        return ids.length;
      })
      .toBeGreaterThan(0);
    return ids[0] as number;
  }
}

function launchOptions() {
  const browser = process.env.OW_BROWSER ?? 'chromium';
  const headless = process.env.OW_HEADLESS !== '0';
  const args = [
    `--disable-extensions-except=${EXTENSION_PATH}`,
    `--load-extension=${EXTENSION_PATH}`,
  ];
  switch (browser) {
    case 'chromium':
      return { channel: 'chromium', headless, args };
    case 'msedge':
      return { channel: browser, headless, args };
    case 'chrome':
      // Branded Chrome ignores --load-extension: `launch` loads the extension through CDP.
      return {
        channel: browser,
        headless,
        args: ['--enable-unsafe-extension-debugging'],
        ignoreDefaultArgs: ['--disable-extensions'],
      };
    case 'brave':
      return { executablePath: process.env.OW_BRAVE_PATH ?? BRAVE_DEFAULT, headless, args };
    default:
      throw new Error(`Unsupported OW_BROWSER: ${browser}`);
  }
}

/**
 * Browser-owned close confirmations (Brave: multiple tabs; Edge: pinned tabs - our launcher tab)
 * would block chrome.windows.remove in automation. Disable them in the fresh test profile.
 */
function seedProfile(userDataDir: string): void {
  mkdirSync(path.join(userDataDir, 'Default'), { recursive: true });
  writeFileSync(
    path.join(userDataDir, 'Default', 'Preferences'),
    JSON.stringify({
      brave: { enable_window_closing_confirm: false },
      browser: { edge_show_warn_before_closing_window_with_pinned_tabs_prompt: false },
    }),
  );
}

async function launch(userDataDir: string, locale: string | undefined, restoreSession: boolean) {
  const options = launchOptions();
  const args = [
    ...options.args,
    ...(locale ? [`--lang=${locale}`] : []),
    // Playwright passes about:blank on the command line, which suppresses session restore.
    ...(restoreSession ? ['--restore-last-session'] : []),
  ];
  const context = await chromium.launchPersistentContext(userDataDir, {
    ...options,
    args,
    timeout: 30_000,
    ...(locale ? { locale } : {}),
  });
  if (process.env.OW_BROWSER === 'chrome') {
    const session = await context.browser()!.newBrowserCDPSession();
    await session.send('Extensions.loadUnpacked', { path: EXTENSION_PATH });
  }
  try {
    const sw =
      context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) ??
      (await context.waitForEvent('serviceworker', { timeout: 30_000 }));
    return { context, sw, extensionId: new URL(sw.url()).host };
  } catch (error) {
    // Nobody else knows this browser; left open, it would also keep its profile locked.
    await context.close();
    throw error;
  }
}

/** Starts a browser on a fresh profile; `dispose` closes it and deletes the profile. */
async function startDevice(
  baseURL: string,
  locale: string | undefined,
): Promise<{ world: World; dispose: () => Promise<void> }> {
  const userDataDir = mkdtempSync(path.join(tmpdir(), 'ow-e2e-'));
  seedProfile(userDataDir);
  let current: BrowserContext | undefined;
  const start = async (): Promise<World> => {
    const restarting = Boolean(current);
    if (current) await current.close();
    const { context, sw, extensionId } = await launch(userDataDir, locale, restarting);
    current = context;
    return new World(context, sw, extensionId, baseURL, start);
  };
  const dispose = async () => {
    await current?.close();
    // The browser may release profile files shortly after exiting (Windows).
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  try {
    return { world: await start(), dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

export const test = base.extend<{ world: World; newDevice: () => Promise<World> }>({
  world: async ({ baseURL, locale }, use) => {
    const device = await startDevice(baseURL as string, locale);
    try {
      await use(device.world);
    } finally {
      await device.dispose();
    }
  },
  /** Another browser profile ("device") for multi-device scenarios. */
  newDevice: async ({ baseURL, locale }, use) => {
    const devices: { dispose: () => Promise<void> }[] = [];
    try {
      await use(async () => {
        const device = await startDevice(baseURL as string, locale);
        devices.push(device);
        return device.world;
      });
    } finally {
      for (const device of devices) await device.dispose();
    }
  },
});

export { expect };
export type { World as WorldType };
