/** The setup, the icon near the clock and the removal, as a user sees them. */
import { expect, test } from '../../e2e/support/fixtures';
import {
  companions,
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
    off: 'Turn off',
    on: 'Turn on',
    quit: 'Quit',
  },
  pt: {
    details: 'O que muda',
    install: 'Instalar',
    settings: 'Configurações da extensão',
    status: 'Ver o status',
    remove: 'Remover',
    off: 'Desligar',
    on: 'Ligar',
    quit: 'Sair',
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

    const page = world.context.pages().find((p) => p.url().endsWith('options.html#taskbar'))!;
    const expectState = (state: string) =>
      expect(page.getByTestId('taskbar-state')).toHaveAttribute('data-state', state);
    await test.step('the icon turns the app off and on', async () => {
      await expectState('connected');
      iconMenu(`icon-${language}-menu-off`, texts.off);
      await expectState('app-off');
      screenPicture(`screen-${language}-off`);
      iconMenu(`icon-${language}-menu-while-off`, texts.status);
      picture(`icon-${language}-status-off`);
      press(texts.on);
      await expectState('connected');
      press('Close');
      expect([pidsOf('icon').length, pidsOf('browser').length]).toEqual([1, 1]);
    });

    await test.step('after quitting nothing runs until the user opens the app', async () => {
      iconMenu(`icon-${language}-menu-quit`, texts.quit);
      await expectState('app-quit');
      // The page looks for the app again and again: no copy may stay.
      await pause(4000);
      await expect.poll(() => companions()).toEqual([]);
      await expectState('app-quit');
      start('installed', language);
      await expectState('connected');
      expect(pidsOf('icon')).toHaveLength(1);
      press('Close');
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
