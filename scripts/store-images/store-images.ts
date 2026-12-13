import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test, type World } from '../../e2e/support/fixtures';

const OUT = path.resolve('docs/store/images');

const TEXTS = {
  en: {
    names: ['Work', 'Home', 'Travel', 'Studies', 'Music'],
    captions: [
      'One window for each workspace, saved automatically',
      'Your own order, colors and icons',
      'Synced through your own Google Drive, if you want',
    ],
    tile: 'One window per workspace',
  },
  'pt-BR': {
    names: ['Trabalho', 'Casa', 'Viagem', 'Estudos', 'Música'],
    captions: [
      'Uma janela para cada espaço de trabalho, salva automaticamente',
      'A sua ordem, as suas cores e os seus ícones',
      'Sincronização pelo seu próprio Google Drive, se você quiser',
    ],
    tile: 'Uma janela por espaço de trabalho',
  },
} as const;
const COLORS = ['#0078D4', '#107C10', '#CA5010', '#8764B8', '#E3008C'];
const ICONS = ['glyph', 'glyph:s:home', 'badge', 'badge', 'glyph:s:music'];
const TABS = [6, 4, 9, 5, 3];

async function seed(world: World, windowId: number, names: readonly string[]): Promise<void> {
  const workspaces = names.map((name, i) => ({
    id: `sample-${i}`,
    name,
    color: COLORS[i],
    icon: ICONS[i],
    sortKey: `a${i}`,
    createdAt: 1,
    updatedAt: 1,
    groups: [],
    tabs: Array.from({ length: TABS[i] as number }, (_, t) => ({
      id: `tab-${i}-${t}`,
      url: `https://example.com/${i}/${t}`,
      title: `Page ${t}`,
      pinned: false,
      groupId: null,
    })),
  }));
  await world.sw.evaluate(
    async ([list, id]) => {
      const { 'ow.device': device } = await chrome.storage.local.get('ow.device');
      await chrome.storage.local.set({
        'ow.workspaces': Object.fromEntries(list.map((w) => [w.id, w])),
        'ow.device': { ...(device as object), bindings: { [String(id)]: 'sample-0' } },
      });
    },
    [workspaces, windowId] as const,
  );
}

/** Places a capture of the extension on a 1280x800 canvas with a caption. */
async function compose(page: Page, capture: Buffer, caption: string, file: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<style>
      body { margin: 0; width: 1280px; height: 800px; display: flex; flex-direction: column;
        align-items: center; justify-content: center; gap: 36px; color: #fff;
        font-family: 'Segoe UI', system-ui, sans-serif; background: linear-gradient(135deg, #0078d4, #004578); }
      h1 { margin: 0; font-size: 38px; font-weight: 600; }
      img { max-height: 620px; max-width: 1100px; border-radius: 12px; box-shadow: 0 16px 48px #0006; }
    </style><h1></h1><img src="data:image/png;base64,${capture.toString('base64')}">`);
  await page.locator('h1').evaluate((el, text) => (el.textContent = text), caption);
  await page.locator('img').evaluate((img) => (img as HTMLImageElement).decode());
  await page.screenshot({ path: path.join(OUT, file) });
}

for (const [locale, text] of Object.entries(TEXTS)) {
  test.describe(locale, () => {
    test.use({ locale });

    test('screenshots and tile', async ({ world }) => {
      const windowId = await world.firstWindowId();
      await world.waitForLauncherTab(windowId);
      await seed(world, windowId, text.names);
      const popup = await world.openExtensionPage('popup.html', windowId);
      const canvas = await world.context.newPage();
      const size = { width: 340, height: 350 };
      await popup.setViewportSize(size);
      await popup.emulateMedia({ colorScheme: 'light' });
      // Twice the resolution, so the text stays sharp on the canvas.
      const cdp = await world.context.newCDPSession(popup);
      const zoom = (width: number, height: number) =>
        cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 2,
          mobile: false,
        });

      await zoom(size.width, size.height);
      await popup.reload();
      await expect(popup.getByTestId('workspace-name')).toHaveCount(text.names.length);
      await compose(canvas, await popup.screenshot(), text.captions[0], `${locale}-1-launcher.png`);

      await popup.getByTestId('manage-workspaces').click();
      await expect(popup.getByTestId('manage-row')).toHaveCount(text.names.length);
      await compose(canvas, await popup.screenshot(), text.captions[1], `${locale}-2-manage.png`);

      await popup.goto(`chrome-extension://${world.extensionId}/options.html`);
      await popup.setViewportSize({ width: 480, height: 470 });
      await zoom(480, 470);
      await expect(popup.getByTestId('sync')).toBeVisible();
      await compose(canvas, await popup.screenshot(), text.captions[2], `${locale}-3-settings.png`);

      const icon = readFileSync('public/icon/128.png').toString('base64');
      await canvas.setViewportSize({ width: 440, height: 280 });
      await canvas.setContent(`<style>
          body { margin: 0; width: 440px; height: 280px; display: flex; flex-direction: column;
            align-items: center; justify-content: center; gap: 10px; color: #242424; background: #f3f9fd;
            font-family: 'Segoe UI', system-ui, sans-serif; }
          b { font-size: 32px; } span { font-size: 18px; }
        </style><img width="88" src="data:image/png;base64,${icon}"><b>OpenWorkspaces</b><span>${text.tile}</span>`);
      await canvas.screenshot({ path: path.join(OUT, `${locale}-tile.png`) });
    });
  });
}
