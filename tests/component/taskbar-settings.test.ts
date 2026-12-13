import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { COMPANION_DOWNLOAD_URL } from '../../src/shared/companion';
import type { CompanionState } from '../../src/shared/messages';
import TaskbarSettings from '../../src/ui/TaskbarSettings.svelte';
import { createFakeUiApi } from '../support/fake-ui-api';

async function open(
  state: CompanionState = 'off',
  version: string | null = null,
  reason: string | null = null,
) {
  const api = createFakeUiApi();
  api.platform = vi.fn(async () => 'win');
  Object.assign(api.companion, { state, version, reason });
  const page = render(TaskbarSettings, { props: { api, pollMs: 30 } });
  await screen.findByTestId('taskbar');
  await waitFor(() => expect(api.calls.some((c) => c.name === 'companion.check')).toBe(true));
  await waitFor(() => {
    const connect = screen.queryByTestId('taskbar-connect') as HTMLButtonElement | null;
    expect(connect?.disabled ?? false).toBe(false);
  });
  return { api, page, user: userEvent.setup() };
}

const text = (id: string) => screen.getByTestId(id).textContent?.trim();
const payloads = (api: ReturnType<typeof createFakeUiApi>, name: string) =>
  api.calls.filter((c) => c.name === name).map((c) => c.payload);

describe('TaskbarSettings', () => {
  it.each(['mac', 'linux'])('is not shown on %s', async (os) => {
    const api = createFakeUiApi();
    api.platform = vi.fn(async () => os);
    render(TaskbarSettings, { props: { api } });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('taskbar')).toBeNull();
    expect(api.calls).toEqual([]);
  });

  it('explains the app and shows both steps before anything is turned on', async () => {
    const { api } = await open();
    expect(text('taskbar-badge')).toBe('Not set up');
    expect(screen.getByText(/needs OpenWorkspaces Companion, a small free app/)).toBeTruthy();
    expect(screen.getByTestId('taskbar-get').getAttribute('href')).toBe(COMPANION_DOWNLOAD_URL);
    expect(screen.getByText(/Run anyway/)).toBeTruthy();
    expect(screen.getByTestId('taskbar-connect')).toBeTruthy();
    expect(screen.queryByTestId('taskbar-off')).toBeNull();
    expect(screen.getByRole('status').textContent?.trim()).toBe('');
    expect(api.requestCompanionPermission).not.toHaveBeenCalled();
  });

  it('connects: asks for the permission, waits for the app and notices it', async () => {
    const { api, user } = await open();
    await user.click(screen.getByTestId('taskbar-connect'));
    expect(api.requestCompanionPermission).toHaveBeenCalledOnce();
    expect(payloads(api, 'companion.enable')).toEqual([{ windowId: 7 }]);
    await waitFor(() => expect(text('taskbar-state')).toMatch(/Waiting for the app/));
    expect(text('taskbar-badge')).toBe('App not installed');
    expect(screen.getByTestId('taskbar-get')).toBeTruthy();

    Object.assign(api.companion, { state: 'connected', version: '1.0.0' });
    await waitFor(() => expect(text('taskbar-state')).toBe('Connected (app version 1.0.0)'));
    expect(text('taskbar-badge')).toBe('Connected');
    expect(screen.queryByTestId('taskbar-get')).toBeNull();
    expect(screen.queryByTestId('taskbar-connect')).toBeNull();
  });

  it('stays off and explains why when the permission is refused', async () => {
    const { api, user } = await open();
    api.requestCompanionPermission = vi.fn(async () => false);
    await user.click(screen.getByTestId('taskbar-connect'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/Without the permission/),
    );
    expect(text('taskbar-badge')).toBe('Not set up');
    expect(payloads(api, 'companion.enable')).toEqual([]);
  });

  it.each(['connected', 'not-found', 'failed'] as const)('turns off while %s', async (state) => {
    const { api, user } = await open(state);
    await user.click(await screen.findByTestId('taskbar-off'));
    await waitFor(() => expect(text('taskbar-badge')).toBe('Not set up'));
    expect(payloads(api, 'settings.update')).toEqual([{ taskbarCompanion: false }]);
    expect(api.requestCompanionPermission).not.toHaveBeenCalled();
  });

  it('offers to connect again when the permission was lost', async () => {
    await open('permission');
    expect(text('taskbar-badge')).toBe('Not set up');
    expect(screen.getByTestId('taskbar-connect')).toBeTruthy();
  });

  it('says which side to update', async () => {
    const { api } = await open('update-app', '0.9.0');
    await waitFor(() => expect(text('taskbar-state')).toMatch(/app is too old/));
    expect(screen.getByTestId('taskbar-get')).toBeTruthy();
    api.companion.state = 'update-extension';
    await waitFor(() => expect(text('taskbar-state')).toMatch(/Update the extension/));
    expect(screen.queryByTestId('taskbar-get')).toBeNull();
  });

  it.each([
    ['app-off', 'Turned off in the app', /grey icon near the Windows clock/],
    ['app-quit', 'App closed', /from the Start menu/],
  ] as const)('shows %s as the choice of the user', async (state, badge, message) => {
    await open(state);
    expect(text('taskbar-badge')).toBe(badge);
    expect(text('taskbar-state')).toMatch(message);
    expect(screen.queryByTestId('taskbar-retry')).toBeNull();
    expect(screen.queryByTestId('taskbar-connect')).toBeNull();
  });

  it('shows the reason of a failure and offers to try again', async () => {
    const { api, user } = await open('failed', null, 'Native host has exited.');
    expect(text('taskbar-badge')).toBe('Needs attention');
    expect(text('taskbar-reason')).toBe('Details: Native host has exited.');
    await user.click(screen.getByTestId('taskbar-retry'));
    expect(payloads(api, 'companion.check')).toContainEqual({ retry: true });
  });

  it('shows errors and stays off', async () => {
    const { api, user } = await open();
    api.failures.set('companion.enable', 'disk full');
    await user.click(screen.getByTestId('taskbar-connect'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Something went wrong: disk full'),
    );
    expect(text('taskbar-badge')).toBe('Not set up');
  });

  it('stops checking when the page closes', async () => {
    const { api, page } = await open('connected', '1.0.0');
    page.unmount();
    const count = api.calls.length;
    await new Promise((r) => setTimeout(r, 80));
    expect(api.calls).toHaveLength(count);
  });
});
