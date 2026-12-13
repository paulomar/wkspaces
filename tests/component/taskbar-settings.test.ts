import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { COMPANION_DOWNLOAD_URL } from '../../src/shared/companion';
import type { CompanionState } from '../../src/shared/messages';
import TaskbarSettings from '../../src/ui/TaskbarSettings.svelte';
import { createFakeUiApi } from '../support/fake-ui-api';

async function open(state: CompanionState = 'off', version: string | null = null) {
  const api = createFakeUiApi();
  api.platform = vi.fn(async () => 'win');
  Object.assign(api.companion, { state, version });
  const page = render(TaskbarSettings, { props: { api, pollMs: 30 } });
  const toggle = (await screen.findByTestId('toggle-taskbar')) as HTMLInputElement;
  await waitFor(() => expect(toggle.disabled).toBe(false));
  return { api, page, toggle, user: userEvent.setup() };
}

const updates = (api: ReturnType<typeof createFakeUiApi>) =>
  api.calls.filter((c) => c.name === 'settings.update').map((c) => c.payload);

describe('TaskbarSettings', () => {
  it.each(['mac', 'linux'])('is not shown on %s', async (os) => {
    const api = createFakeUiApi();
    api.platform = vi.fn(async () => os);
    render(TaskbarSettings, { props: { api } });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('advanced')).toBeNull();
    expect(api.calls).toEqual([]);
  });

  it('is off by default, without asking for the permission', async () => {
    const { api, toggle } = await open();
    expect(toggle.checked).toBe(false);
    expect(screen.queryByTestId('taskbar-state')).toBeNull();
    expect(api.requestCompanionPermission).not.toHaveBeenCalled();
  });

  it('asks for the permission, offers the download and connects by itself', async () => {
    const { api, toggle, user } = await open();
    await user.click(toggle);
    expect(api.requestCompanionPermission).toHaveBeenCalledOnce();
    expect(updates(api)).toEqual([{ taskbarCompanion: true }]);
    const link = await screen.findByTestId('taskbar-get');
    expect(link.getAttribute('href')).toBe(COMPANION_DOWNLOAD_URL);
    expect(screen.getByText(/Run anyway/)).toBeTruthy();
    expect(toggle.checked).toBe(true);

    Object.assign(api.companion, { state: 'connected', version: '1.0.0' });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Connected (app version 1.0.0)'),
    );
    expect(screen.queryByTestId('taskbar-get')).toBeNull();
  });

  it('stays off and explains why when the permission is refused', async () => {
    const { api, toggle, user } = await open();
    api.requestCompanionPermission = vi.fn(async () => false);
    await user.click(toggle);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/permission/));
    expect(toggle.checked).toBe(false);
    expect(updates(api)).toEqual([]);
  });

  it('turns off without asking for anything', async () => {
    const { api, toggle, user } = await open('connected', '1.0.0');
    await user.click(toggle);
    await waitFor(() => expect(toggle.checked).toBe(false));
    expect(updates(api)).toEqual([{ taskbarCompanion: false }]);
    expect(api.requestCompanionPermission).not.toHaveBeenCalled();
  });

  it('shows the option as off when the permission was lost', async () => {
    expect((await open('permission')).toggle.checked).toBe(false);
  });

  it('says which side to update', async () => {
    const { api } = await open('update-app', '0.9.0');
    expect(screen.getByRole('status').textContent).toMatch(/app is too old/);
    expect(screen.getByTestId('taskbar-get')).toBeTruthy();
    api.companion.state = 'update-extension';
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toMatch(/Update the extension/),
    );
    expect(screen.queryByTestId('taskbar-get')).toBeNull();
  });

  it('offers to try again after failures', async () => {
    const { api, user } = await open('failed');
    await user.click(screen.getByTestId('taskbar-retry'));
    expect(api.calls).toContainEqual({ name: 'companion.check', payload: { retry: true } });
  });

  it('shows errors and restores the option', async () => {
    const { api, toggle, user } = await open();
    api.failures.set('settings.update', 'disk full');
    await user.click(toggle);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Something went wrong: disk full'),
    );
    expect(toggle.checked).toBe(false);
  });

  it('stops checking when the page closes', async () => {
    const { api, page } = await open('connected', '1.0.0');
    page.unmount();
    const count = api.calls.length;
    await new Promise((r) => setTimeout(r, 80));
    expect(api.calls).toHaveLength(count);
  });
});
