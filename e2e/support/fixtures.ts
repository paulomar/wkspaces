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
}

export interface StoredWorkspace {
  id: string;
  name: string;
  color: string;
  tabs: { id: string; url: string; title: string }[];
}

export class World {
  constructor(
    readonly context: BrowserContext,
    readonly sw: Worker,
    readonly extensionId: string,
    readonly baseURL: string,
  ) {}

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
          })),
      windowId,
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
    const tab = await this.waitForLauncherTab(windowId);
    const marker = `#tab-${tab.id}`;
    await this.sw.evaluate(([id, url]) => chrome.tabs.update(id, { url, active: true }), [
      tab.id,
      `${this.launcherUrl}${marker}`,
    ] as const);
    let page: Page | undefined;
    await expect
      .poll(() => {
        page = this.context.pages().find((p) => p.url().endsWith(marker));
        return Boolean(page);
      })
      .toBe(true);
    const launcher = page as Page;
    await launcher.bringToFront();
    await expect(launcher.getByTestId('launcher')).toBeVisible();
    return launcher;
  }

  /** Opens an extension page (popup/options) in a new tab of the given window. */
  async openExtensionPage(file: 'popup.html' | 'options.html', windowId: number): Promise<Page> {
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
    case 'chrome':
      return { channel: browser, headless, args };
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

export const test = base.extend<{ world: World }>({
  world: async ({ baseURL, locale }, use) => {
    const userDataDir = mkdtempSync(path.join(tmpdir(), 'ow-e2e-'));
    seedProfile(userDataDir);
    const context = await chromium.launchPersistentContext(userDataDir, {
      ...launchOptions(),
      ...(locale ? { locale, args: [...launchOptions().args, `--lang=${locale}`] } : {}),
    });
    try {
      const sw =
        context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) ??
        (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
      const extensionId = new URL(sw.url()).host;
      await use(new World(context, sw, extensionId, baseURL as string));
    } finally {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    }
  },
});

export { expect };
