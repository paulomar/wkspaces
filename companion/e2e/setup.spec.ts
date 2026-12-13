/** The setup, the icon near the clock and the removal, as a user sees them. */
import { expect, test } from '../../e2e/support/fixtures';
import {
  expectInstalled,
  expectNothingInstalledOnDisk,
  expectNothingLeft,
  iconMenu,
  pause,
  picture,
  pidsOf,
  press,
  refuseIfInstalled,
  removeLeftovers,
  screenPicture,
  start,
} from './support';

const LANGUAGES = {
  en: {
    details: 'What changes',
    install: 'Install',
    settings: 'Extension settings',
    status: 'Show the status',
    remove: 'Remove',
    close: 'Close this icon',
  },
  pt: {
    details: 'O que muda',
    install: 'Instalar',
    settings: 'Configurações da extensão',
    status: 'Ver o status',
    remove: 'Remover',
    close: 'Fechar este ícone',
  },
};

test.beforeAll(refuseIfInstalled);
test.afterEach(removeLeftovers);

for (const language of ['en', 'pt'] as const) {
  const texts = LANGUAGES[language];
  test(`setup, icon and removal (${language})`, async ({ world }) => {
    await test.step('nothing changes before the user chooses to install', async () => {
      start('setup', language);
      picture(`setup-${language}-1-welcome`);
      press(texts.details);
      picture(`setup-${language}-2-details`);
      await expectNothingInstalled();
    });

    await test.step('the last page explains how to connect', async () => {
      press(texts.install);
      await expect.poll(() => pidsOf('icon').length).toBe(1);
      picture(`setup-${language}-3-next`);
      expectInstalled();
      screenPicture(`screen-${language}-idle`);
    });

    const settings = await world.openExtensionPage('options.html', await world.firstWindowId());
    await test.step('it notices the browser', async () => {
      await world.command(settings, 'workspace.create', {
        name: 'Alpha',
        windowId: await world.firstWindowId(),
      });
      await settings.getByTestId('taskbar-connect').click();
      await expect(settings.getByTestId('taskbar-state')).toHaveAttribute(
        'data-state',
        'connected',
      );
      await pause(1500);
      picture(`setup-${language}-4-connected`);
      screenPicture(`screen-${language}-connected`);
      press('Close');
    });

    await test.step('the icon opens the status and the settings of the extension', async () => {
      iconMenu(`icon-${language}-menu`, texts.status);
      picture(`icon-${language}-status`);
      press('Close');
      await settings.goto('about:blank');
      iconMenu(`icon-${language}-menu-again`, texts.settings);
      await expect
        .poll(() => world.context.pages().some((p) => p.url().endsWith('options.html#taskbar')))
        .toBe(true);
    });

    await test.step('closing the icon does not stop the names', async () => {
      iconMenu(`icon-${language}-menu-close`, texts.close);
      await expect.poll(() => pidsOf('icon')).toEqual([]);
      expect(pidsOf('browser')).toHaveLength(1);
    });

    await test.step('opened again, the setup offers to remove the app', async () => {
      start('setup', language);
      picture(`setup-${language}-5-installed`);
      press(texts.remove);
      await pause(800);
      picture(`setup-${language}-6-remove`);
      press(texts.remove);
      await expectNothingLeftButTheDialog();
      // Before the dialog is closed: an error would leave the folder.
      await expectNothingInstalledOnDisk();
      picture(`setup-${language}-7-removed`);
      press('Close');
      await expectNothingLeft();
    });
  });
}

async function expectNothingInstalled(): Promise<void> {
  expect(() => refuseIfInstalled()).not.toThrow();
  expect(pidsOf('icon')).toEqual([]);
}

async function expectNothingLeftButTheDialog(): Promise<void> {
  await expect.poll(() => [...pidsOf('icon'), ...pidsOf('browser')]).toEqual([]);
  expect(() => refuseIfInstalled()).not.toThrow();
}
