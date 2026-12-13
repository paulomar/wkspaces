import type { BrowserPorts } from '../ports/browser';
import { AUX_KEYS } from '../storage/schema';
import { openSettings } from './extension-pages';

interface Reopen {
  windowId: number;
  /** Tabs that only kept their windows open during the restart. */
  placeholders: number[];
}

/**
 * Restarts the extension to make a new permission usable, and opens the settings page again.
 * The browser closes the extension's own tabs meanwhile, as in every extension update.
 */
export class ExtensionRestarter {
  constructor(private readonly deps: { ports: BrowserPorts; delayMs?: number }) {}

  async restart(windowId: number): Promise<void> {
    const { ports, delayMs = 300 } = this.deps;
    const placeholders: number[] = [];
    for (const win of await ports.windows.getAll(true)) {
      // Without any other tab, the window would close together with the extension's tabs.
      const own = (win.tabs ?? []).every((t) =>
        (t.url || t.pendingUrl || '').startsWith(ports.extensionOrigin),
      );
      if (win.type === 'normal' && own)
        placeholders.push((await ports.tabs.create({ windowId: win.id, active: false })).id);
    }
    const reopen: Reopen = { windowId, placeholders };
    await ports.local.set({ [AUX_KEYS.reopenSettings]: reopen });
    // The page that asked still gets its answer.
    setTimeout(() => ports.restartExtension(), delayMs);
  }

  /** After a restart: opens the settings page where it was. */
  async resume(): Promise<void> {
    const { ports } = this.deps;
    const raw = await ports.local.get([AUX_KEYS.reopenSettings]);
    const reopen = raw[AUX_KEYS.reopenSettings] as Reopen | undefined;
    if (!reopen) return;
    await ports.local.remove([AUX_KEYS.reopenSettings]);
    await openSettings(ports, reopen.windowId);
    for (const win of await ports.windows.getAll(true)) {
      const tabs = win.tabs ?? [];
      // A tab that the user has used in the meantime stays.
      const unused = tabs.filter((t) => reopen.placeholders.includes(t.id) && !t.active);
      if (unused.length > 0 && unused.length < tabs.length)
        await ports.tabs.remove(unused.map((t) => t.id));
    }
  }
}
