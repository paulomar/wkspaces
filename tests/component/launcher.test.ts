import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Launcher from '../../src/ui/Launcher.svelte';
import LauncherTab from '../../src/ui/LauncherTab.svelte';
import { createFakeUiApi, workspace } from '../support/fake-ui-api';

function setup(
  mode: 'tab' | 'popup' = 'popup',
  list = [
    workspace({ id: 'a', name: 'Home', status: 'current', tabCount: 1 }),
    workspace({ id: 'b', name: 'Work', status: 'open' }),
    workspace({ id: 'c', name: 'Homelab' }),
  ],
) {
  const api = createFakeUiApi(list);
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(Launcher, { props: { api, mode, onClose } });
  return { api, onClose, user };
}

const lastCommand = (api: { calls: { name: string; payload: unknown }[] }) =>
  api.calls.filter((c) => c.name !== 'view.get').at(-1);
const names = () => screen.queryAllByTestId('workspace-name').map((el) => el.textContent);

describe('Launcher', () => {
  it('lists workspaces with status pills and tab counts', async () => {
    setup();
    await waitFor(() => expect(names()).toEqual(['Home', 'Work', 'Homelab']));
    expect(screen.getByTestId('pill-current').textContent).toBe('Current');
    expect(screen.getByTestId('pill-open').textContent).toBe('Open');
    expect(screen.getByText('1 tab')).toBeTruthy();
  });

  it('tells that sync is paused and opens the sync settings', async () => {
    const { api, onClose, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    expect(screen.queryByTestId('sign-in-needed')).toBeNull();
    api.view.signInNeeded = true;
    api.notify();
    await waitFor(() => expect(screen.getByTestId('sign-in-needed')).toBeTruthy());
    await user.click(screen.getByTestId('open-sync'));
    expect(lastCommand(api)).toEqual({
      name: 'settings.open',
      payload: { windowId: 7, section: 'sync' },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('focuses the filter and filters case-insensitively', async () => {
    const { user } = setup();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('filter')));
    await user.type(screen.getByTestId('filter'), 'HOME');
    expect(names()).toEqual(['Home', 'Homelab']);
    await user.clear(screen.getByTestId('filter'));
    await user.type(screen.getByTestId('filter'), 'zzz');
    expect(screen.getByTestId('no-matches')).toBeTruthy();
  });

  it('filters ignoring accents', async () => {
    const { user } = setup('popup', [
      workspace({ id: 'm', name: 'Música' }),
      workspace({ id: 'w', name: 'Work' }),
    ]);
    await waitFor(() => expect(names()).toHaveLength(2));
    await user.type(screen.getByTestId('filter'), 'musica');
    expect(names()).toEqual(['Música']);
  });

  it('shows an empty state', async () => {
    setup('popup', []);
    await waitFor(() => expect(screen.getByTestId('empty')).toBeTruthy());
  });

  it('opens by click and closes the popup', async () => {
    const { api, user, onClose } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(screen.getAllByTestId('open-workspace')[1]!);
    expect(lastCommand(api)).toEqual({
      name: 'workspace.open',
      payload: { id: 'b', windowId: 7, fromLauncherTab: false },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('opens by keyboard: filter, ArrowDown, Enter', async () => {
    const { api, user } = setup('tab');
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.type(screen.getByTestId('filter'), 'home');
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}{Enter}');
    expect(lastCommand(api)).toEqual({
      name: 'workspace.open',
      payload: { id: 'c', windowId: 7, fromLauncherTab: true },
    });
  });

  it('Enter without selection opens the first match', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.type(screen.getByTestId('filter'), 'work{Enter}');
    expect(lastCommand(api)?.payload).toMatchObject({ id: 'b' });
  });

  it('creates a workspace and validates blank names', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(screen.getByTestId('new-workspace'));
    await user.type(screen.getByTestId('new-name'), '   {Enter}');
    expect(screen.getByRole('alert').textContent).toBe('Enter a workspace name.');
    expect(api.calls.some((c) => c.name === 'workspace.create')).toBe(false);
    await user.type(screen.getByTestId('new-name'), 'Research');
    await user.click(screen.getByTestId('create'));
    expect(lastCommand(api)).toEqual({
      name: 'workspace.create',
      payload: { name: '   Research', windowId: 7, placement: 'adopt' },
    });
    expect(screen.queryByTestId('import-question')).toBeNull();
    await waitFor(() => expect(names()).toContain('Research'));
    expect(screen.queryByTestId('new-name')).toBeNull();
  });

  describe('import question', () => {
    async function ask(count: number) {
      const ctx = setup();
      ctx.api.view.importableTabCount = count;
      await waitFor(() => expect(names()).toHaveLength(3));
      await ctx.user.click(screen.getByTestId('new-workspace'));
      await ctx.user.type(screen.getByTestId('new-name'), 'Research{Enter}');
      return ctx;
    }

    it('asks before importing the tabs of a non-empty window', async () => {
      const { api } = await ask(3);
      expect(screen.getByTestId('import-question').textContent).toContain(
        'Import 3 tabs from this window?',
      );
      expect(document.activeElement).toBe(screen.getByTestId('import-yes'));
      expect(api.calls.some((c) => c.name === 'workspace.create')).toBe(false);
    });

    it('uses the singular for one tab', async () => {
      await ask(1);
      expect(screen.getByTestId('import-question').textContent).toContain(
        'Import 1 tab from this window?',
      );
    });

    it('Import adopts the window', async () => {
      const { api, user } = await ask(2);
      await user.click(screen.getByTestId('import-yes'));
      expect(lastCommand(api)).toEqual({
        name: 'workspace.create',
        payload: { name: 'Research', windowId: 7, placement: 'adopt' },
      });
      await waitFor(() => expect(names()).toContain('Research'));
      expect(screen.queryByTestId('import-question')).toBeNull();
    });

    it('No creates the workspace in a new window', async () => {
      const { api, user } = await ask(2);
      await user.click(screen.getByTestId('import-no'));
      expect(lastCommand(api)).toEqual({
        name: 'workspace.create',
        payload: { name: 'Research', windowId: 7, placement: 'new-window' },
      });
    });

    it('Cancel and Escape go back to the form keeping the name', async () => {
      const { api, user } = await ask(2);
      await user.click(screen.getByTestId('import-cancel'));
      expect((screen.getByTestId('new-name') as HTMLInputElement).value).toBe('Research');
      await user.type(screen.getByTestId('new-name'), '{Enter}');
      expect(screen.getByTestId('import-question')).toBeTruthy();
      await user.keyboard('{Escape}');
      expect((screen.getByTestId('new-name') as HTMLInputElement).value).toBe('Research');
      expect(api.calls.some((c) => c.name === 'workspace.create')).toBe(false);
    });
  });

  it('renames inline: Enter commits, Escape cancels', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(screen.getAllByTestId('more')[0]!);
    await user.click(screen.getByTestId('menu-rename'));
    const input = screen.getByTestId('rename-input') as HTMLInputElement;
    expect(input.value).toBe('Home');
    await user.clear(input);
    await user.type(input, 'Deep Research{Enter}');
    expect(lastCommand(api)).toEqual({
      name: 'workspace.rename',
      payload: { id: 'a', name: 'Deep Research' },
    });
    await waitFor(() => expect(names()[0]).toBe('Deep Research'));

    await user.click(screen.getAllByTestId('more')[0]!);
    await user.click(screen.getByTestId('menu-rename'));
    await user.type(screen.getByTestId('rename-input'), 'zzz{Escape}');
    expect(api.calls.filter((c) => c.name === 'workspace.rename')).toHaveLength(1);
    expect(screen.queryByTestId('rename-input')).toBeNull();
  });

  it('recolors with presets and custom colors', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(screen.getAllByTestId('more')[1]!);
    await user.click(screen.getByTestId('menu-color'));
    expect(screen.getAllByTestId('swatch')).toHaveLength(12);
    await user.click(screen.getAllByTestId('swatch')[2]!);
    expect(lastCommand(api)).toEqual({
      name: 'workspace.recolor',
      payload: { id: 'b', color: '#881798' },
    });
    expect(screen.queryByTestId('menu')).toBeNull();

    await user.click(screen.getAllByTestId('more')[1]!);
    await user.click(screen.getByTestId('menu-color'));
    const custom = screen.getByTestId('custom-color') as HTMLInputElement;
    custom.value = '#123abc';
    custom.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() =>
      expect(lastCommand(api)).toEqual({
        name: 'workspace.recolor',
        payload: { id: 'b', color: '#123abc' },
      }),
    );
  });

  it('deletes only after confirmation', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(screen.getAllByTestId('more')[2]!);
    await user.click(screen.getByTestId('menu-delete'));
    expect(screen.getByText('Delete "Homelab"? Its window stays open.')).toBeTruthy();
    await user.click(screen.getByTestId('cancel-delete'));
    expect(api.calls.some((c) => c.name === 'workspace.delete')).toBe(false);
    await user.click(screen.getByTestId('menu-delete'));
    await user.click(screen.getByTestId('confirm-delete'));
    expect(lastCommand(api)).toEqual({ name: 'workspace.delete', payload: { id: 'c' } });
    await waitFor(() => expect(names()).toEqual(['Home', 'Work']));
  });

  it('closes the menu on outside click, toggle and Escape before dismissing', async () => {
    const { user, onClose } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(screen.getAllByTestId('more')[0]!);
    expect(screen.getByTestId('menu')).toBeTruthy();
    await user.click(screen.getAllByTestId('more')[0]!);
    expect(screen.queryByTestId('menu')).toBeNull();
    await user.click(screen.getAllByTestId('more')[0]!);
    await user.click(document.body);
    expect(screen.queryByTestId('menu')).toBeNull();
    await user.click(screen.getAllByTestId('more')[0]!);
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('menu')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('new-workspace'));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('new-name')).toBeNull();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders names as plain text (no markup injection)', async () => {
    setup('popup', [workspace({ id: 'x', name: '<img src=x onerror="window.__pwned=1">' })]);
    await waitFor(() => expect(names()).toEqual(['<img src=x onerror="window.__pwned=1">']));
    expect(document.querySelector('img:not([data-testid="workspace-icon"])')).toBeNull();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('shows the read-only banner for data from a newer version', async () => {
    const api = createFakeUiApi([workspace({ id: 'a', name: 'A' })]);
    api.view.status = 'future-version';
    render(Launcher, { props: { api, mode: 'popup', onClose: vi.fn() } });
    await waitFor(() => expect(screen.getByTestId('future-version')).toBeTruthy());
    expect(screen.queryByTestId('new-workspace')).toBeNull();
    expect(screen.queryByTestId('more')).toBeNull();
  });

  it('shows command errors', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    api.failures.set('workspace.open', 'nope');
    await user.click(screen.getAllByTestId('open-workspace')[0]!);
    expect(screen.getByTestId('error').textContent).toBe('Something went wrong: nope');
  });

  it('refreshes when storage changes', async () => {
    const { api } = setup();
    await waitFor(() => expect(names()).toHaveLength(3));
    api.view.workspaces = [workspace({ id: 'z', name: 'Zeta' })];
    api.notify();
    await waitFor(() => expect(names()).toEqual(['Zeta']));
  });
});

describe('LauncherTab shell', () => {
  it('dismisses via the close button and backdrop click', async () => {
    const api = createFakeUiApi([workspace({ id: 'a', name: 'A' })]);
    const user = userEvent.setup();
    render(LauncherTab, { props: { api } });
    await waitFor(() => expect(names()).toEqual(['A']));
    await user.click(screen.getByTestId('close'));
    await user.click(screen.getByTestId('backdrop'));
    await user.click(screen.getByTestId('launcher')); // inside the card: no dismiss
    await waitFor(() =>
      expect(api.calls.filter((c) => c.name === 'launcher.dismiss')).toEqual([
        { name: 'launcher.dismiss', payload: { windowId: 7 } },
        { name: 'launcher.dismiss', payload: { windowId: 7 } },
      ]),
    );
  });

  it('shows the window workspace as the tab title and favicon, live', async () => {
    document.title = 'OpenWorkspaces';
    const api = createFakeUiApi([
      workspace({ id: 'a', name: 'Work', color: '#D83B01', status: 'current', icon: 'badge' }),
      workspace({ id: 'b', name: 'Home' }),
    ]);
    render(LauncherTab, { props: { api } });
    const favicon = () => document.querySelector('link[rel="icon"]')?.getAttribute('href') ?? '';
    await waitFor(() => expect(document.title).toBe('Work'));
    expect(decodeURIComponent(favicon())).toContain('#D83B01');
    expect(decodeURIComponent(favicon())).toContain('>W</text>');

    const ws = api.view.workspaces[0]!;
    ws.name = 'Office';
    ws.color = '#4F6BED';
    api.notify();
    await waitFor(() => expect(document.title).toBe('Office'));
    expect(decodeURIComponent(favicon())).toContain('#4F6BED');
    expect(decodeURIComponent(favicon())).toContain('>O</text>');

    api.view.currentWorkspaceId = null;
    api.notify();
    await waitFor(() => expect(document.title).toBe('OpenWorkspaces'));
    expect(decodeURIComponent(favicon())).toContain('#0078D4');
    expect(decodeURIComponent(favicon())).not.toContain('<text');
  });
});
