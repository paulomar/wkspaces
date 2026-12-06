import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Launcher from '../../src/ui/Launcher.svelte';
import { createFakeUiApi, editorTab, workspace } from '../support/fake-ui-api';

const lastCommand = (api: { calls: { name: string; payload: unknown }[] }) =>
  api.calls.filter((c) => c.name !== 'view.get' && c.name !== 'workspace.tabs.get').at(-1);

function setup(status: 'closed' | 'open' | 'current' = 'closed') {
  const api = createFakeUiApi([workspace({ id: 'w', name: 'Work', status })]);
  api.tabs.set('w', [
    editorTab('p', { pinned: true, canMoveUp: false, canMoveDown: false }),
    editorTab('a', { groupTitle: 'Docs', groupColor: 'blue', canMoveUp: false }),
    editorTab('b', { groupTitle: 'Docs', groupColor: 'blue', canMoveDown: false }),
  ]);
  const user = userEvent.setup();
  render(Launcher, { props: { api, mode: 'popup', onClose: vi.fn() } });
  return { api, user };
}

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getAllByTestId('workspace-row')).toHaveLength(1));
  await user.click(screen.getByTestId('more'));
  await user.click(screen.getByTestId('menu-edit-tabs'));
  await waitFor(() => expect(screen.getAllByTestId('editor-tab')).toHaveLength(3));
}

describe('tab editor', () => {
  it('lists saved tabs with host, pinned and group info', async () => {
    const { user } = setup();
    await openEditor(user);
    expect(screen.getByTestId('editor-name').textContent).toBe('Work');
    const rows = screen.getAllByTestId('editor-tab');
    expect(rows[0]!.textContent).toContain('p.test');
    expect(rows[0]!.textContent).toContain('Pinned');
    expect(rows[1]!.textContent).toContain('Docs');
    expect(screen.queryByTestId('editor-readonly')).toBeNull();
  });

  it('removes, reorders and opens single tabs of a closed workspace', async () => {
    const { api, user } = setup();
    await openEditor(user);
    const rows = () => screen.getAllByTestId('editor-tab');
    expect((within(rows()[0]!).getByTestId('tab-up') as HTMLButtonElement).disabled).toBe(true);

    await user.click(within(rows()[2]!).getByTestId('tab-up'));
    expect(lastCommand(api)).toEqual({
      name: 'workspace.tabs.move',
      payload: { id: 'w', tabId: 'b', direction: 'up' },
    });
    await waitFor(() => expect(rows()[1]!.getAttribute('data-url')).toBe('https://b.test/path'));

    // The fake keeps each tab's flags: 'a' can still move down.
    await user.click(within(rows()[2]!).getByTestId('tab-down'));
    expect(lastCommand(api)).toEqual({
      name: 'workspace.tabs.move',
      payload: { id: 'w', tabId: 'a', direction: 'down' },
    });

    await user.click(within(rows()[0]!).getByTestId('tab-open-here'));
    expect(lastCommand(api)).toEqual({
      name: 'tab.openHere',
      payload: { url: 'https://p.test/path', windowId: 7 },
    });

    await user.click(within(rows()[0]!).getByTestId('tab-remove'));
    expect(lastCommand(api)).toEqual({
      name: 'workspace.tabs.remove',
      payload: { id: 'w', tabId: 'p' },
    });
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it('is read-only for open workspaces and offers Close workspace', async () => {
    const { api, user } = setup('open');
    await openEditor(user);
    expect(screen.getByTestId('editor-readonly')).toBeTruthy();
    expect(screen.queryByTestId('tab-remove')).toBeNull();
    await user.click(screen.getByTestId('editor-back'));
    await waitFor(() => expect(screen.getAllByTestId('workspace-row')).toHaveLength(1));
    await user.click(screen.getByTestId('more'));
    await user.click(screen.getByTestId('menu-close-workspace'));
    expect(lastCommand(api)).toEqual({ name: 'workspace.close', payload: { id: 'w' } });
  });

  it('does not offer Close workspace for closed workspaces; Escape leaves the editor', async () => {
    const { user } = setup('closed');
    await waitFor(() => expect(screen.getAllByTestId('workspace-row')).toHaveLength(1));
    await user.click(screen.getByTestId('more'));
    expect(screen.queryByTestId('menu-close-workspace')).toBeNull();
    await user.click(screen.getByTestId('menu-edit-tabs'));
    await waitFor(() => expect(screen.getByTestId('tab-editor')).toBeTruthy());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('tab-editor')).toBeNull());
  });

  it('shows empty state and errors', async () => {
    const api = createFakeUiApi([workspace({ id: 'w', name: 'Work' })]);
    const user = userEvent.setup();
    render(Launcher, { props: { api, mode: 'popup', onClose: vi.fn() } });
    await waitFor(() => expect(screen.getAllByTestId('workspace-row')).toHaveLength(1));
    await user.click(screen.getByTestId('more'));
    await user.click(screen.getByTestId('menu-edit-tabs'));
    await waitFor(() => expect(screen.getByTestId('editor-empty')).toBeTruthy());
    api.failures.set('workspace.tabs.get', 'boom');
    api.notify();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Something went wrong: boom'),
    );
  });
});
