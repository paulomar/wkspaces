import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Launcher from '../../src/ui/Launcher.svelte';
import { createFakeUiApi, workspace } from '../support/fake-ui-api';

function setup() {
  const api = createFakeUiApi([
    workspace({ id: 'a', name: 'Alpha', status: 'current' }),
    workspace({ id: 'b', name: 'Beta' }),
    workspace({ id: 'c', name: 'Gamma' }),
  ]);
  const user = userEvent.setup();
  render(Launcher, { props: { api, mode: 'popup', onClose: vi.fn() } });
  return { api, user };
}

const commands = (api: { calls: { name: string; payload: unknown }[] }) =>
  api.calls.filter((c) => c.name !== 'view.get');
const rowNames = () =>
  screen.queryAllByTestId('manage-name').map((el) => (el as HTMLInputElement).value);
const row = (name: string) =>
  screen
    .getAllByTestId('manage-row')
    .find((r) => within(r).getByTestId<HTMLInputElement>('manage-name').value === name)!;

async function openManage() {
  const ctx = setup();
  await ctx.user.click(await screen.findByTestId('manage-workspaces'));
  await waitFor(() => expect(rowNames()).toEqual(['Alpha', 'Beta', 'Gamma']));
  return ctx;
}

describe('Manage workspaces', () => {
  it('header shows Manage, Import and New in order', async () => {
    setup();
    await screen.findByTestId('manage-workspaces');
    const ids = [...document.querySelectorAll('.header-actions button')].map((b) =>
      b.getAttribute('data-testid'),
    );
    expect(ids).toEqual(['manage-workspaces', 'import-windows', 'new-workspace']);
  });

  it('up/down buttons move with the right beforeId; edges are disabled', async () => {
    const { api, user } = await openManage();
    expect(within(row('Alpha')).getByTestId('manage-up')).toHaveProperty('disabled', true);
    expect(within(row('Gamma')).getByTestId('manage-down')).toHaveProperty('disabled', true);
    await user.click(within(row('Alpha')).getByTestId('manage-down'));
    expect(commands(api).at(-1)).toEqual({
      name: 'workspace.move',
      payload: { id: 'a', beforeId: 'c' },
    });
    await waitFor(() => expect(rowNames()).toEqual(['Beta', 'Alpha', 'Gamma']));
    await user.click(within(row('Alpha')).getByTestId('manage-down'));
    expect(commands(api).at(-1)?.payload).toEqual({ id: 'a', beforeId: null });
    await waitFor(() => expect(rowNames()).toEqual(['Beta', 'Gamma', 'Alpha']));
    await user.click(within(row('Alpha')).getByTestId('manage-up'));
    expect(commands(api).at(-1)?.payload).toEqual({ id: 'a', beforeId: 'c' });
  });

  it('Alt+Down on a focused row moves it and keeps focus', async () => {
    const { api, user } = await openManage();
    row('Alpha').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(commands(api).at(-1)?.payload).toEqual({ id: 'a', beforeId: 'c' });
    await waitFor(() => expect(rowNames()).toEqual(['Beta', 'Alpha', 'Gamma']));
    await waitFor(() => expect(document.activeElement).toBe(row('Alpha')));
  });

  it('dropping a row computes beforeId in both directions', async () => {
    const { api } = await openManage();
    const drag = async (from: string, to: string) => {
      await fireEvent.dragStart(within(row(from)).getByTestId('manage-handle'));
      await fireEvent.dragOver(row(to));
      await fireEvent.drop(row(to));
    };
    await drag('Alpha', 'Gamma');
    expect(commands(api).at(-1)?.payload).toEqual({ id: 'a', beforeId: null });
    await waitFor(() => expect(rowNames()).toEqual(['Beta', 'Gamma', 'Alpha']));
    await drag('Alpha', 'Beta');
    expect(commands(api).at(-1)?.payload).toEqual({ id: 'a', beforeId: 'b' });
  });

  it('a sorted mode disables reorder controls and shows a hint', async () => {
    const { api, user } = await openManage();
    await user.selectOptions(screen.getByTestId('manage-sort'), 'name-desc');
    expect(commands(api).at(-1)).toEqual({
      name: 'settings.update',
      payload: { workspaceSort: 'name-desc' },
    });
    await screen.findByTestId('manage-sorted-hint');
    for (const button of screen.getAllByTestId('manage-up')) {
      expect(button).toHaveProperty('disabled', true);
    }
    expect(within(row('Beta')).getByTestId('manage-handle').getAttribute('draggable')).toBe(
      'false',
    );
  });

  it('renames inline: Enter commits, Escape reverts, blank is ignored', async () => {
    const { api, user } = await openManage();
    const name = within(row('Beta')).getByTestId<HTMLInputElement>('manage-name');
    await user.clear(name);
    await user.type(name, 'Work{Enter}');
    expect(commands(api).at(-1)).toEqual({
      name: 'workspace.rename',
      payload: { id: 'b', name: 'Work' },
    });
    const gamma = within(row('Gamma')).getByTestId<HTMLInputElement>('manage-name');
    await user.clear(gamma);
    await user.type(gamma, 'Nope{Escape}');
    expect(gamma.value).toBe('Gamma');
    await user.clear(gamma);
    gamma.blur();
    expect(gamma.value).toBe('Gamma');
    expect(commands(api).filter((c) => c.name === 'workspace.rename')).toHaveLength(1);
    // Escape inside the name field does not leave the manage view.
    expect(screen.getByTestId('manage')).toBeTruthy();
  });

  it('recolors inline', async () => {
    const { api } = await openManage();
    await fireEvent.change(within(row('Beta')).getByTestId('manage-color'), {
      target: { value: '#d83b01' },
    });
    expect(commands(api).at(-1)).toEqual({
      name: 'workspace.recolor',
      payload: { id: 'b', color: '#d83b01' },
    });
  });

  it('bulk delete asks once, cancel keeps the selection, confirm deletes', async () => {
    const { api, user } = await openManage();
    await user.click(screen.getByTestId('manage-select-mode'));
    const remove = screen.getByTestId('manage-delete');
    expect(remove).toHaveProperty('disabled', true);
    await user.click(within(row('Alpha')).getByTestId('manage-select'));
    await user.click(within(row('Gamma')).getByTestId('manage-select'));
    expect(remove.textContent).toContain('(2)');
    await user.click(remove);
    expect(screen.getByTestId('manage-confirm').textContent).toContain('Delete 2 workspaces?');
    await user.click(screen.getByTestId('manage-confirm-cancel'));
    expect(screen.queryByTestId('manage-confirm')).toBeNull();
    expect(remove.textContent).toContain('(2)');
    await user.click(remove);
    await user.click(screen.getByTestId('manage-confirm-delete'));
    expect(commands(api).at(-1)).toEqual({
      name: 'workspace.deleteMany',
      payload: { ids: ['a', 'c'] },
    });
    await waitFor(() => expect(rowNames()).toEqual(['Beta']));
    // A successful delete leaves select mode.
    expect(screen.queryByTestId('manage-select')).toBeNull();
    expect(screen.getByTestId('manage-select-mode')).toBeTruthy();
  });

  it('shows checkboxes and Delete only in select mode', async () => {
    const { user } = await openManage();
    expect(screen.queryByTestId('manage-select')).toBeNull();
    expect(screen.queryByTestId('manage-delete')).toBeNull();
    await user.click(screen.getByTestId('manage-select-mode'));
    expect(screen.getAllByTestId('manage-select')).toHaveLength(3);
    expect(screen.getByTestId('manage-delete').textContent).toContain('(0)');

    await user.click(within(row('Alpha')).getByTestId('manage-select'));
    await user.click(screen.getByTestId('manage-select-cancel'));
    expect(screen.queryByTestId('manage-select')).toBeNull();
    expect(screen.queryByTestId('manage-delete')).toBeNull();
    await user.click(screen.getByTestId('manage-select-mode'));
    expect(screen.getByTestId('manage-delete').textContent).toContain('(0)');
    expect(within(row('Alpha')).getByTestId<HTMLInputElement>('manage-select').checked).toBe(false);
  });

  it('Escape leaves select mode first, then Manage', async () => {
    const { user } = await openManage();
    await user.click(screen.getByTestId('manage-select-mode'));
    await user.click(within(row('Beta')).getByTestId('manage-select'));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('manage-select')).toBeNull();
    expect(screen.getByTestId('manage')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('manage')).toBeNull();
  });

  it('uses the singular confirmation for one workspace', async () => {
    const { user } = await openManage();
    await user.click(screen.getByTestId('manage-select-mode'));
    await user.click(within(row('Beta')).getByTestId('manage-select'));
    await user.click(screen.getByTestId('manage-delete'));
    expect(screen.getByTestId('manage-confirm').textContent).toContain('Delete 1 workspace?');
  });

  it('Done and Escape return to the normal list', async () => {
    const { user } = await openManage();
    await user.click(screen.getByTestId('manage-done'));
    expect(screen.queryByTestId('manage')).toBeNull();
    expect(screen.getAllByTestId('workspace-name')).toHaveLength(3);
    await user.click(screen.getByTestId('manage-workspaces'));
    await screen.findByTestId('manage');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('manage')).toBeNull();
  });

  it('reports command failures', async () => {
    const { api, user } = await openManage();
    api.failures.set('workspace.move', 'boom');
    await user.click(within(row('Alpha')).getByTestId('manage-down'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('boom'));
  });

  describe('icon picker', () => {
    const picker = () => screen.queryByTestId('icon-picker');
    const option = (value: string) =>
      within(picker()!)
        .getAllByTestId('icon-option')
        .find((b) => b.getAttribute('data-icon') === value)!;
    const iconCalls = (api: { calls: { name: string; payload: unknown }[] }) =>
      api.calls.filter((c) => c.name === 'workspace.setIcon').map((c) => c.payload);

    it('opens one picker at a time and starts on the app icon without a grid', async () => {
      const { user } = await openManage();
      await user.click(within(row('Alpha')).getByTestId('manage-icon'));
      expect(picker()).toBeTruthy();
      expect(screen.getByTestId('icon-style-app').getAttribute('aria-pressed')).toBe('true');
      expect(screen.queryByTestId('icon-grid')).toBeNull();
      await user.click(within(row('Beta')).getByTestId('manage-icon'));
      expect(screen.getAllByTestId('icon-picker')).toHaveLength(1);
      expect(within(row('Beta')).getByTestId('manage-icon').getAttribute('aria-expanded')).toBe(
        'true',
      );
    });

    it('switches style, picks a letter badge, a symbol and goes back to the app icon', async () => {
      const { api, user } = await openManage();
      await user.click(within(row('Alpha')).getByTestId('manage-icon'));

      await user.click(screen.getByTestId('icon-style-badge'));
      await waitFor(() => expect(screen.getByTestId('icon-grid')).toBeTruthy());
      // Automatic first, then A-Z and 0-9; no symbols for badges.
      expect(within(picker()!).getAllByTestId('icon-option')).toHaveLength(37);
      expect(option('badge').getAttribute('aria-pressed')).toBe('true');
      expect(option('badge').getAttribute('aria-label')).toBe('Automatic');
      await user.click(option('badge:B'));
      await waitFor(() => expect(option('badge:B').getAttribute('aria-pressed')).toBe('true'));
      expect(option('badge:7').getAttribute('aria-label')).toBe('Number 7');

      // The letter is kept when switching to a replacement icon.
      await user.click(screen.getByTestId('icon-style-glyph'));
      await waitFor(() => expect(option('glyph:B').getAttribute('aria-pressed')).toBe('true'));
      expect(within(picker()!).getAllByTestId('icon-option')).toHaveLength(53);
      await user.click(option('glyph:s:plane'));
      expect(option('glyph:s:plane').getAttribute('aria-label')).toBe('Travel');

      // A symbol is not a badge: switching back to badges starts at Automatic.
      await user.click(screen.getByTestId('icon-style-badge'));
      await user.click(screen.getByTestId('icon-style-app'));
      await waitFor(() => expect(screen.queryByTestId('icon-grid')).toBeNull());

      expect(iconCalls(api)).toEqual([
        { id: 'a', icon: 'badge' },
        { id: 'a', icon: 'badge:B' },
        { id: 'a', icon: 'glyph:B' },
        { id: 'a', icon: 'glyph:s:plane' },
        { id: 'a', icon: 'badge' },
        { id: 'a', icon: null },
      ]);
      expect(api.view.workspaces[0]?.icon).toBeNull();
    });

    it('moves with arrow keys and closes with Escape without leaving Manage', async () => {
      const { user } = await openManage();
      await user.click(within(row('Gamma')).getByTestId('manage-icon'));
      await user.click(screen.getByTestId('icon-style-glyph'));
      await waitFor(() => expect(screen.getByTestId('icon-grid')).toBeTruthy());
      option('glyph').focus();
      await user.keyboard('{ArrowRight}');
      expect(document.activeElement).toBe(option('glyph:A'));
      await user.keyboard('{ArrowDown}');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Letter K');
      await user.keyboard('{Escape}');
      await waitFor(() => expect(picker()).toBeNull());
      expect(screen.getByTestId('manage')).toBeTruthy();
      await waitFor(() =>
        expect(document.activeElement).toBe(within(row('Gamma')).getByTestId('manage-icon')),
      );
      await user.click(within(row('Gamma')).getByTestId('manage-icon'));
      await user.click(screen.getByTestId('icon-picker-close'));
      expect(picker()).toBeNull();
    });
  });
});
