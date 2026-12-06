import { expect, test } from './support/fixtures';

test.describe('localization', () => {
  test.use({ locale: 'pt-BR' });

  test('shows the launcher in Portuguese when the browser language is pt-BR', async ({ world }) => {
    const windowId = await world.firstWindowId();
    const launcher = await world.openLauncherTab(windowId);
    await expect(launcher.getByRole('heading', { level: 1 })).toHaveText('Espaços de trabalho');
    await expect(launcher.getByTestId('filter')).toHaveAttribute(
      'placeholder',
      'Filtrar espaços de trabalho',
    );
  });
});
