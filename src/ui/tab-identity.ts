import type { LauncherView } from '../shared/messages';
import { APP_ICON_URL, workspaceIconUrl } from '../shared/glyph';

export const APP_TITLE = 'OpenWorkspaces';

/**
 * Shows the window's workspace on the launcher tab: its name as the title and its icon as the
 * favicon. Unbound windows (or no view) get the OpenWorkspaces title and icon.
 */
export function applyTabIdentity(doc: Document, view: LauncherView | null): void {
  const ws = view?.workspaces.find((w) => w.id === view.currentWorkspaceId);
  const title = ws ? ws.name : APP_TITLE;
  const href = ws ? workspaceIconUrl(ws) : APP_ICON_URL;
  if (doc.title !== title) doc.title = title;
  let link = doc.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = doc.createElement('link');
    link.rel = 'icon';
    doc.head.append(link);
  }
  link.type = 'image/svg+xml';
  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
}
