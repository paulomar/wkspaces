import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Launcher from '../../src/ui/Launcher.svelte';
import SyncSettings from '../../src/ui/SyncSettings.svelte';
import { createFakeUiApi, workspace } from '../support/fake-ui-api';

const commands = (api: ReturnType<typeof createFakeUiApi>) =>
  api.calls.filter((c) => c.name !== 'sync.status.get' && c.name !== 'view.get');

describe('SyncSettings', () => {
  it('asks for a client ID, then connects', async () => {
    const api = createFakeUiApi();
    const user = userEvent.setup();
    render(SyncSettings, { props: { api } });
    expect(await screen.findByTestId('sync-needs-client-id')).toBeTruthy();
    expect((screen.getByTestId('sync-connect') as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByTestId('sync-client-id'), 'abc.apps.googleusercontent.com');
    await user.click(screen.getByTestId('sync-client-id-save'));
    await waitFor(() =>
      expect((screen.getByTestId('sync-connect') as HTMLButtonElement).disabled).toBe(false),
    );
    expect(screen.queryByTestId('sync-needs-client-id')).toBeNull();

    await user.click(screen.getByTestId('sync-connect'));
    expect((await screen.findByTestId('sync-account')).textContent).toBe(
      'Connected as me@example.com',
    );
    expect(screen.getByTestId('sync-last').textContent).toMatch(/Last sync:/);
    expect(commands(api).map((c) => c.name)).toEqual(['sync.config.set', 'sync.connect']);
  });

  it('shows the first-connect wizard and applies the chosen mode', async () => {
    const api = createFakeUiApi();
    Object.assign(api.sync, { clientIdAvailable: true, needsChoice: true });
    const user = userEvent.setup();
    render(SyncSettings, { props: { api } });
    await user.click(await screen.findByTestId('sync-connect'));
    expect(await screen.findByTestId('sync-wizard')).toBeTruthy();
    await user.click(screen.getByTestId('sync-choice-replace-local'));
    expect(commands(api).at(-1)).toEqual({
      name: 'sync.connect.complete',
      payload: { mode: 'replace-local' },
    });
    expect(await screen.findByTestId('sync-account')).toBeTruthy();
  });

  it('cancels the wizard by disconnecting', async () => {
    const api = createFakeUiApi();
    Object.assign(api.sync, { clientIdAvailable: true, awaitingChoice: true });
    const user = userEvent.setup();
    render(SyncSettings, { props: { api } });
    await user.click(await screen.findByTestId('sync-cancel'));
    expect(commands(api).at(-1)?.name).toBe('sync.disconnect');
    expect(await screen.findByTestId('sync-connect')).toBeTruthy();
  });

  it('when connected: sync now, toggle live apply, errors, sign in again, disconnect', async () => {
    const api = createFakeUiApi();
    Object.assign(api.sync, {
      clientIdAvailable: true,
      connected: true,
      account: { email: 'me@example.com', name: 'Me' },
      lastError: 'Network down',
    });
    const user = userEvent.setup();
    render(SyncSettings, { props: { api } });
    expect((await screen.findByTestId('sync-last')).textContent).toBe('Not synced yet');
    expect(screen.getByTestId('sync-error').textContent).toBe('Sync problem: Network down');
    await user.click(screen.getByTestId('sync-now'));
    await waitFor(() => expect(screen.queryByTestId('sync-error')).toBeNull());

    await user.click(screen.getByTestId('sync-live-apply'));
    expect(commands(api).at(-1)).toEqual({
      name: 'sync.config.set',
      payload: { liveApply: false },
    });
    await waitFor(() =>
      expect((screen.getByTestId('sync-live-apply') as HTMLInputElement).checked).toBe(false),
    );

    api.sync.authRequired = true;
    api.notify();
    await user.click(await screen.findByTestId('sync-reauthorize'));
    expect(commands(api).at(-1)?.name).toBe('sync.reauthorize');

    api.failures.set('sync.disconnect', 'offline');
    await user.click(screen.getByTestId('sync-disconnect'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('offline'));
    api.failures.delete('sync.disconnect');
    await user.click(screen.getByTestId('sync-disconnect'));
    expect(await screen.findByTestId('sync-connect')).toBeTruthy();
  });

  it('warns when a browser with an older version is syncing', async () => {
    const api = createFakeUiApi();
    Object.assign(api.sync, {
      clientIdAvailable: true,
      connected: true,
      account: { email: 'me@example.com' },
      olderDeviceSeenAt: Date.UTC(2026, 11, 8, 12),
    });
    render(SyncSettings, { props: { api } });
    const warning = await screen.findByTestId('sync-older-device');
    expect(warning.textContent).toMatch(/old version of OpenWorkspaces/);
    expect(warning.textContent).toMatch(/do not remove it.*running in the background/);
  });

  it('shows no older-device warning normally', async () => {
    const api = createFakeUiApi();
    Object.assign(api.sync, { clientIdAvailable: true, connected: true, account: null });
    render(SyncSettings, { props: { api } });
    await screen.findByTestId('sync-account');
    expect(screen.queryByTestId('sync-older-device')).toBeNull();
  });

  it('reports status errors', async () => {
    const api = createFakeUiApi();
    api.failures.set('sync.status.get', 'broken');
    render(SyncSettings, { props: { api } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('broken'));
  });
});

describe('Launcher update indicator', () => {
  it('applies a pending update from the row', async () => {
    const api = createFakeUiApi([
      workspace({ id: 'w1', name: 'Work', status: 'open', updateAvailable: true }),
      workspace({ id: 'w2', name: 'Home' }),
    ]);
    const user = userEvent.setup();
    render(Launcher, { props: { api, mode: 'popup', onClose: vi.fn() } });
    const buttons = await screen.findAllByTestId('apply-update');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.getAttribute('title')).toBe('Update available');
    await user.click(buttons[0]!);
    expect(commands(api).at(-1)).toEqual({ name: 'sync.applyPending', payload: { id: 'w1' } });
    await waitFor(() => expect(screen.queryByTestId('apply-update')).toBeNull());
  });
});
