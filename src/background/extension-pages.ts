import type { BrowserPorts } from '../ports/browser';

export const IMPORT_PAGE = 'import.html';
/** Section to show. */
export type SettingsSection = 'taskbar' | 'sync';

/** Focuses an open tab of an extension page, or opens it in `windowId` (default: focused window). */
async function openPage(ports: BrowserPorts, page: string, windowId?: number): Promise<void> {
  const { tabs, windows } = ports;
  const url = `${ports.extensionOrigin}${page}`;
  const all = await windows.getAll(true);
  const existing = all
    .flatMap((w) => w.tabs ?? [])
    .find((t) => (t.url || t.pendingUrl || '').startsWith(url.split('#')[0] as string));
  if (existing) {
    // Only another section changes the address: that does not load the page again.
    await tabs.update(existing.id, { active: true, ...(page.includes('#') ? { url } : {}) });
    await windows.focus(existing.windowId);
    return;
  }
  const normal = all.filter((w) => w.type === 'normal');
  const target =
    normal.find((w) => w.id === windowId) ?? normal.find((w) => w.focused) ?? normal[0];
  if (!target) {
    await windows.create({ urls: [url], focused: true });
    return;
  }
  await tabs.create({ windowId: target.id, url, active: true });
  await windows.focus(target.id);
}

export const openImportGuide = (ports: BrowserPorts, windowId: number): Promise<void> =>
  openPage(ports, IMPORT_PAGE, windowId);

export const openSettings = (
  ports: BrowserPorts,
  section: SettingsSection,
  windowId?: number,
): Promise<void> => openPage(ports, `options.html#${section}`, windowId);
