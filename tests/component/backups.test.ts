import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Backups from '../../src/ui/Backups.svelte';
import DataTransfer from '../../src/ui/DataTransfer.svelte';
import { createFakeUiApi } from '../support/fake-ui-api';

const lastCommand = (api: { calls: { name: string; payload: unknown }[] }) =>
  api.calls.filter((c) => c.name !== 'snapshot.list').at(-1);

describe('Backups', () => {
  it('explains where backups are kept, their size and the limits', async () => {
    render(Backups, { props: { api: createFakeUiApi() } });
    expect(screen.getByTestId('backup-location').textContent).toContain(
      'on this device only. They are not in Google Drive',
    );
    await waitFor(() => expect(screen.getByTestId('backup-usage').textContent).toContain('2.5 kB'));
    expect(screen.getByTestId('backup-usage').textContent).toContain(
      'keeps up to 10 automatic and 10 manual backups',
    );
  });

  it('shows the empty state, creates and restores backups with confirmation', async () => {
    const api = createFakeUiApi();
    const user = userEvent.setup();
    render(Backups, { props: { api } });
    expect(await screen.findByTestId('no-backups')).toBeTruthy();

    await user.click(screen.getByTestId('create-backup'));
    await waitFor(() => expect(screen.getAllByTestId('backup')).toHaveLength(1));
    expect(screen.getByTestId('backup').textContent).toContain('Manual · Workspaces: 2');

    await user.click(screen.getByTestId('restore-backup'));
    await user.click(screen.getByTestId('cancel-restore'));
    expect(lastCommand(api)?.name).toBe('snapshot.create');
    await user.click(screen.getByTestId('restore-backup'));
    await user.click(screen.getByTestId('confirm-restore'));
    expect(lastCommand(api)).toEqual({ name: 'snapshot.restore', payload: { id: 's1' } });
    await waitFor(() =>
      expect(screen.getByTestId('backup-status').textContent).toBe('Backup restored.'),
    );
    await waitFor(() => expect(screen.getAllByTestId('backup')).toHaveLength(2));
    expect(within(screen.getAllByTestId('backup')[0]!).getByText(/Before restore/)).toBeTruthy();
  });

  it('labels every reason and reports errors', async () => {
    const api = createFakeUiApi();
    for (const reason of ['sync', 'import', 'replace'] as const) {
      api.snapshots.push({ id: reason, createdAt: 1, reason, workspaceCount: 3 });
    }
    const user = userEvent.setup();
    render(Backups, { props: { api } });
    await waitFor(() => expect(screen.getAllByTestId('backup')).toHaveLength(3));
    const text = screen.getAllByTestId('backup').map((b) => b.textContent);
    expect(text.join(' ')).toMatch(/Before sync.*Before import.*Before replacing local data/);
    api.failures.set('snapshot.create', 'disk full');
    await user.click(screen.getByTestId('create-backup'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('disk full'));
  });
});

describe('DataTransfer', () => {
  const file = (content: string) =>
    new File([content], 'export.json', { type: 'application/json' });

  it('exports through the download function', async () => {
    const api = createFakeUiApi();
    const download = vi.fn();
    const user = userEvent.setup();
    render(DataTransfer, { props: { api, download } });
    await user.click(screen.getByTestId('export'));
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith(
        'openworkspaces-2026-12-06.json',
        '{"format":"openworkspaces-export"}',
      ),
    );
  });

  it('imports in merge mode immediately and reports the result', async () => {
    const api = createFakeUiApi();
    const user = userEvent.setup();
    render(DataTransfer, { props: { api } });
    await user.upload(screen.getByTestId('import-file'), file('{"a":1}'));
    await waitFor(() =>
      expect(screen.getByTestId('import-status').textContent).toBe(
        'Import complete. Workspaces: 2.',
      ),
    );
    expect(lastCommand(api)).toEqual({
      name: 'data.import',
      payload: { json: '{"a":1}', mode: 'merge' },
    });
    api.data.changed = false;
    await user.upload(screen.getByTestId('import-file'), file('{"b":2}'));
    await waitFor(() =>
      expect(screen.getByTestId('import-status').textContent).toContain('Nothing changed'),
    );
  });

  it('asks for confirmation before a replace import', async () => {
    const api = createFakeUiApi();
    const user = userEvent.setup();
    render(DataTransfer, { props: { api } });
    await user.click(screen.getByTestId('mode-replace'));
    await user.upload(screen.getByTestId('import-file'), file('{"r":1}'));
    expect(await screen.findByTestId('confirm-import')).toBeTruthy();
    expect(api.calls.some((c) => c.name === 'data.import')).toBe(false);
    await user.click(screen.getByTestId('cancel-import'));
    expect(screen.queryByTestId('confirm-import')).toBeNull();
    await user.upload(screen.getByTestId('import-file'), file('{"r":2}'));
    await user.click(await screen.findByTestId('confirm-import'));
    expect(lastCommand(api)).toEqual({
      name: 'data.import',
      payload: { json: '{"r":2}', mode: 'replace' },
    });
  });

  it('shows import errors', async () => {
    const api = createFakeUiApi();
    api.failures.set('data.import', 'The file is not an OpenWorkspaces export');
    const user = userEvent.setup();
    render(DataTransfer, { props: { api } });
    await user.upload(screen.getByTestId('import-file'), file('nope'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('not an OpenWorkspaces export'),
    );
    expect(screen.queryByTestId('import-status')).toBeNull();
  });
});
