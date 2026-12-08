import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ImportGuide from '../../src/ui/ImportGuide.svelte';
import Launcher from '../../src/ui/Launcher.svelte';
import Settings from '../../src/ui/Settings.svelte';
import { createFakeUiApi } from '../support/fake-ui-api';

describe('ImportGuide', () => {
  it('shows the numbered steps and closes on Got it', async () => {
    const onClose = vi.fn();
    render(ImportGuide, { props: { onClose } });
    expect(screen.getByRole('heading').textContent).toBe('Import Edge workspaces');
    const steps = screen.getAllByTestId('import-guide-step');
    expect(steps).toHaveLength(5);
    expect(steps[2]?.textContent).toContain('click New');
    await userEvent.setup().click(screen.getByTestId('import-guide-close'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('import entry points', () => {
  it('launcher popup opens the guide and closes', async () => {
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

  it('launcher tab keeps itself open (the guide tab becomes active)', async () => {
    const api = createFakeUiApi();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(Launcher, { props: { api, mode: 'tab', onClose } });
    await user.click(await screen.findByTestId('import-windows'));
    await waitFor(() => expect(api.calls.some((c) => c.name === 'import.open')).toBe(true));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('settings page opens the guide and reports errors', async () => {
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
