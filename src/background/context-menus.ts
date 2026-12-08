import { orderedWorkspaces } from '../domain/workspaces';
import type { BrowserPorts, BrowserTab } from '../ports/browser';
import { t } from '../shared/i18n';
import type { Repository } from '../storage/repository';
import { Debouncer } from './debouncer';
import type { WindowBinder } from './window-binder';

export const MOVE_MENU_ID = 'ow.move';
const CHILD_PREFIX = `${MOVE_MENU_ID}:`;

/** Escapes `&`, which context-menu titles use for keyboard mnemonics. */
export function menuTitle(name: string): string {
  return name.replace(/&/g, '&&');
}

/**
 * Page context menu "Move tab to workspace" with one entry per workspace. Chromium cannot change
 * menus at show time, so entries for the focused window's own workspace are hidden on focus change.
 */
export class ContextMenuManager {
  private readonly rebuilds = new Debouncer(100);
  private focusedWindowId = -1;
  private children: string[] = [];

  constructor(
    private readonly deps: { repo: Repository; ports: BrowserPorts; binder: WindowBinder },
  ) {}

  async rebuild(): Promise<void> {
    const { contextMenus } = this.deps.ports;
    const state = await this.deps.repo.read();
    await contextMenus.removeAll();
    const workspaces = orderedWorkspaces(state.workspaces, state.device.settings.workspaceSort);
    this.children = [];
    if (workspaces.length === 0) return;
    await contextMenus.create({ id: MOVE_MENU_ID, title: t('menuMoveTab'), contexts: ['page'] });
    for (const ws of workspaces) {
      const id = `${CHILD_PREFIX}${ws.id}`;
      await contextMenus.create({
        id,
        parentId: MOVE_MENU_ID,
        title: menuTitle(ws.name),
        contexts: ['page'],
      });
      this.children.push(id);
    }
    await this.applyFocus();
  }

  scheduleRebuild(): void {
    this.rebuilds.schedule('rebuild', () => this.rebuild());
  }

  /** Hides the entry of the focused window's workspace; hides the parent when nothing is left. */
  private async applyFocus(): Promise<void> {
    if (this.children.length === 0) return;
    const { contextMenus } = this.deps.ports;
    const state = await this.deps.repo.read();
    const own = state.device.bindings[String(this.focusedWindowId)];
    let visible = 0;
    for (const id of this.children) {
      const show = id !== `${CHILD_PREFIX}${own}`;
      if (show) visible++;
      await contextMenus.update(id, { visible: show });
    }
    await contextMenus.update(MOVE_MENU_ID, { visible: visible > 0 });
  }

  async onFocusChanged(windowId: number): Promise<void> {
    if (windowId < 0) return;
    this.focusedWindowId = windowId;
    await this.applyFocus();
  }

  async initFocus(): Promise<void> {
    const focused = (await this.deps.ports.windows.getAll(false)).find((w) => w.focused);
    if (focused) this.focusedWindowId = focused.id;
  }

  async onClicked(menuItemId: string, tab: BrowserTab | undefined): Promise<void> {
    if (!tab || !menuItemId.startsWith(CHILD_PREFIX)) return;
    await this.deps.binder.moveTabToWorkspace(tab.id, menuItemId.slice(CHILD_PREFIX.length));
  }

  hasPendingWork(): boolean {
    return this.rebuilds.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.rebuilds.flush();
  }
}
