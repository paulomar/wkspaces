import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ptBR from '../../public/_locales/pt_BR/messages.json';
import Settings from '../../src/ui/Settings.svelte';
import { createFakeUiApi } from '../support/fake-ui-api';

describe('Settings', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('links to the privacy policy in a new tab', () => {
    render(Settings, { props: { api: createFakeUiApi() } });
    const link = screen.getByRole('link', { name: 'Privacy policy' });
    expect(link.getAttribute('href')).toBe('https://paulomar.github.io/wkspaces/privacy/');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('links to the Portuguese policy when the page is in Portuguese', () => {
    const getMessage = (key: keyof typeof ptBR) => ptBR[key].message;
    vi.stubGlobal('chrome', { i18n: { getMessage } });
    render(Settings, { props: { api: createFakeUiApi() } });
    const link = screen.getByRole('link', { name: 'Política de privacidade' });
    expect(link.getAttribute('href')).toBe('https://paulomar.github.io/wkspaces/pt-br/privacy/');
  });

  it('shows the installed version next to the title', async () => {
    render(Settings, { props: { api: createFakeUiApi() } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(
      /OpenWorkspaces settings\s+v1\.3\.0/,
    );
    expect(screen.getByTestId('settings-version').textContent).toBe('v1.3.0');
  });

  it('loads and toggles the launcher tab setting', async () => {
    const api = createFakeUiApi();
    const user = userEvent.setup();
    render(Settings, { props: { api } });
    const toggle = (await screen.findByTestId('toggle-launcher-tab')) as HTMLInputElement;
    await waitFor(() => expect(toggle.disabled).toBe(false));
    expect(toggle.checked).toBe(true);
    await user.click(toggle);
    expect(
      api.calls
        .filter(
          (c) =>
            c.name !== 'view.get' && c.name !== 'snapshot.list' && c.name !== 'sync.status.get',
        )
        .at(-1),
    ).toEqual({
      name: 'settings.update',
      payload: { showLauncherTab: false },
    });
    await waitFor(() => expect(toggle.checked).toBe(false));
  });

  it('reverts and shows an error when saving fails', async () => {
    const api = createFakeUiApi();
    api.failures.set('settings.update', 'disk full');
    const user = userEvent.setup();
    render(Settings, { props: { api } });
    const toggle = (await screen.findByTestId('toggle-launcher-tab')) as HTMLInputElement;
    await waitFor(() => expect(toggle.disabled).toBe(false));
    await user.click(toggle);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Something went wrong: disk full'),
    );
    expect(toggle.checked).toBe(true);
  });
});
