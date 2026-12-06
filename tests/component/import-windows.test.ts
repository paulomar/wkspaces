import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ImportWindows from '../../src/ui/ImportWindows.svelte';
import Launcher from '../../src/ui/Launcher.svelte';
import Settings from '../../src/ui/Settings.svelte';
import { candidate, createFakeUiApi } from '../support/fake-ui-api';

const EDGE_UA = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0';
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36';

const commands = (api: { calls: { name: string; payload: unknown }[] }) =>
  api.calls.filter((c) => c.name !== 'import.view.get' && c.name !== 'view.get');

function setup(
  candidates = [
    candidate(1, { isCurrentWindow: true, importable: false, tabCount: 0, tabs: [] }),
    candidate(2),
    candidate(3),
  ],
  ua = CHROME_UA,
) {
  const api = createFakeUiApi();
  api.importView.candidates = candidates;
  const user = userEvent.setup();
  render(ImportWindows, { props: { api, userAgent: ua, pollMs: 20 } });
  return { api, user };
}

const rowOf = (windowId: number) =>
  screen
    .getAllByTestId('candidate')
    .find((r) => r.getAttribute('data-window-id') === String(windowId))!;

describe('ImportWindows', () => {
  it('lists candidates with preview and suggested names; own empty window is not selectable', async () => {
    setup();
    await waitFor(() => expect(screen.getAllByTestId('candidate')).toHaveLength(3));
    const own = within(rowOf(1));
    expect(own.getByText('This window')).toBeTruthy();
    expect(own.getByText('No web pages to import')).toBeTruthy();
    expect((own.getByTestId('candidate-select') as HTMLInputElement).disabled).toBe(true);
    const second = within(rowOf(2));
    expect((second.getByTestId('candidate-name') as HTMLInputElement).value).toBe('W2');
    expect(second.getByText('Page 2a')).toBeTruthy();
    expect(screen.getByTestId('guide-text').textContent).toContain(
      'Start watching, then open the windows',
    );
    expect((screen.getByTestId('import-selected') as HTMLButtonElement).disabled).toBe(true);
  });

  it('imports the selected windows with edited names, colors and close-after', async () => {
    const { api, user } = setup();
    await waitFor(() => expect(screen.getAllByTestId('candidate')).toHaveLength(3));
    const second = within(rowOf(2));
    await user.click(second.getByTestId('candidate-select'));
    const name = second.getByTestId('candidate-name');
    await user.clear(name);
    await user.type(name, 'Research');
    await user.click(second.getByTestId('candidate-close-after'));
    await user.click(within(rowOf(3)).getByTestId('candidate-select'));
    expect(screen.getByTestId('import-selected').textContent).toContain('Import selected (2)');
    await user.click(screen.getByTestId('import-selected'));
    await waitFor(() => expect(screen.getAllByTestId('imported')).toHaveLength(2));
    const imports = commands(api).filter((c) => c.name === 'import.window');
    expect(imports).toEqual([
      {
        name: 'import.window',
        payload: {
          windowId: 2,
          name: 'Research',
          color: expect.stringMatching(/^#/),
          closeAfter: true,
        },
      },
      {
        name: 'import.window',
        payload: { windowId: 3, name: 'W3', color: expect.stringMatching(/^#/), closeAfter: false },
      },
    ]);
    expect(screen.getAllByTestId('imported').map((p) => p.textContent)).toEqual([
      'Imported "Research".',
      'Imported "W3".',
    ]);
    await waitFor(() => expect(screen.getAllByTestId('candidate')).toHaveLength(1));
  });

  it('offers to update a similar workspace', async () => {
    const { api, user } = setup([candidate(4, { similar: { id: 'ws-1', name: 'Work' } })]);
    await waitFor(() =>
      expect(screen.getByTestId('candidate-similar').textContent).toBe('Looks like "Work".'),
    );
    await user.click(screen.getByTestId('candidate-update'));
    expect((screen.getByTestId('candidate-name') as HTMLInputElement).disabled).toBe(true);
    await user.click(screen.getByTestId('candidate-select'));
    await user.click(screen.getByTestId('import-selected'));
    await waitFor(() =>
      expect(screen.getByTestId('imported').textContent).toBe('Imported "Work".'),
    );
    expect(commands(api).at(-1)).toEqual({
      name: 'import.update',
      payload: { windowId: 4, workspaceId: 'ws-1', closeAfter: false },
    });
  });

  it('shows per-candidate errors and rejects empty names', async () => {
    const { api, user } = setup([candidate(5), candidate(6)]);
    await waitFor(() => expect(screen.getAllByTestId('candidate')).toHaveLength(2));
    await user.click(within(rowOf(5)).getByTestId('candidate-select'));
    await user.clear(within(rowOf(5)).getByTestId('candidate-name'));
    await user.click(within(rowOf(6)).getByTestId('candidate-select'));
    api.failures.set('import.window', 'Window 6 is no longer open');
    await user.click(screen.getByTestId('import-selected'));
    await waitFor(() =>
      expect(within(rowOf(6)).getByTestId('candidate-error').textContent).toContain(
        'no longer open',
      ),
    );
    expect(within(rowOf(5)).getByTestId('candidate-error').textContent).toContain('name');
  });

  it('runs the guided watch flow with Edge guidance and loading state', async () => {
    const { api, user } = setup([candidate(2)], EDGE_UA);
    await waitFor(() => expect(screen.getAllByTestId('candidate')).toHaveLength(1));
    expect(screen.getByTestId('guide-text').textContent).toContain('Edge workspace');
    await user.click(screen.getByTestId('start-watching'));
    expect(commands(api).at(-1)).toEqual({
      name: 'import.watch.start',
      payload: { ownerTabId: 70 },
    });
    await waitFor(() => expect(screen.getByTestId('watching')).toBeTruthy());
    expect(screen.getByTestId('no-new-windows')).toBeTruthy();

    // A window appears while watching (picked up by polling, no storage event needed).
    api.importView.candidates = [
      ...api.importView.candidates,
      candidate(9, { watched: true, settled: false }),
    ];
    await waitFor(() =>
      expect(
        within(screen.getByTestId('new-windows')).getByTestId('candidate-loading'),
      ).toBeTruthy(),
    );
    expect((within(rowOf(9)).getByTestId('candidate-select') as HTMLInputElement).disabled).toBe(
      true,
    );
    api.importView.candidates = api.importView.candidates.map((c) =>
      c.windowId === 9 ? { ...c, settled: true } : c,
    );
    await waitFor(() => expect(within(rowOf(9)).queryByTestId('candidate-loading')).toBeNull());
    expect((within(rowOf(9)).getByTestId('candidate-select') as HTMLInputElement).disabled).toBe(
      false,
    );

    await user.click(screen.getByTestId('stop-watching'));
    expect(commands(api).at(-1)).toEqual({ name: 'import.watch.stop', payload: {} });
    await waitFor(() => expect(screen.getByTestId('start-watching')).toBeTruthy());
  });

  it('reports load failures and shows the empty state', async () => {
    const api = createFakeUiApi();
    api.failures.set('import.view.get', 'boom');
    render(ImportWindows, { props: { api, userAgent: CHROME_UA } });
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Something went wrong: boom'),
    );
    expect(screen.getByTestId('no-candidates')).toBeTruthy();
  });

  it('reports watch failures', async () => {
    const { api, user } = setup([]);
    api.failures.set('import.watch.start', 'nope');
    await user.click(screen.getByTestId('start-watching'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('nope'));
  });
});

describe('import entry points', () => {
  it('launcher popup opens the importer and closes', async () => {
    const api = createFakeUiApi();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(Launcher, { props: { api, mode: 'popup', onClose } });
    await user.click(await screen.findByTestId('import-windows'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(
      api.calls.some(
        (c) => c.name === 'import.open' && (c.payload as { windowId: number }).windowId === 7,
      ),
    ).toBe(true);
  });

  it('launcher tab keeps itself open (the importer tab becomes active)', async () => {
    const api = createFakeUiApi();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(Launcher, { props: { api, mode: 'tab', onClose } });
    await user.click(await screen.findByTestId('import-windows'));
    await waitFor(() => expect(api.calls.some((c) => c.name === 'import.open')).toBe(true));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('settings page opens the importer and reports errors', async () => {
    const api = createFakeUiApi();
    const user = userEvent.setup();
    render(Settings, { props: { api } });
    await user.click(screen.getByTestId('open-importer'));
    expect(
      api.calls.filter((c) => c.name !== 'snapshot.list' && c.name !== 'sync.status.get').at(-1),
    ).toEqual({
      name: 'import.open',
      payload: { windowId: 7 },
    });
    api.failures.set('import.open', 'fail');
    await user.click(screen.getByTestId('open-importer'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('fail'));
  });
});
