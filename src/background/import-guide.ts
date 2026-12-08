import type { BrowserPorts } from '../ports/browser';

export const IMPORT_PAGE = 'import.html';

/** Opens the import guide in a tab of `windowId`, or focuses an already open guide tab. */
export async function openImportGuide(ports: BrowserPorts, windowId: number): Promise<void> {
  const { tabs, windows } = ports;
  const url = `${ports.extensionOrigin}${IMPORT_PAGE}`;
  const existing = (await windows.getAll(true))
    .flatMap((w) => w.tabs ?? [])
    .find((t) => (t.url || t.pendingUrl || '').startsWith(url));
  if (existing) {
    await tabs.update(existing.id, { active: true });
    await windows.focus(existing.windowId);
    return;
  }
  await tabs.create({ windowId, url, active: true });
}
