import { DomainError, WORKSPACE_SORTS } from '../domain/types';
import { canMoveSessionTab, moveSessionTab, removeSessionTab } from '../domain/tabs';
import { isSyncableUrl } from '../domain/url';
import {
  editSession,
  moveWorkspace,
  recolorWorkspace,
  setWorkspaceIcon,
  renameWorkspace,
} from '../domain/workspaces';
import type { BrowserPorts } from '../ports/browser';
import { fromSyncDoc, toSyncDoc } from '../domain/sync/document';
import { mergeDocs } from '../domain/sync/merge';
import { exportFileName, exportWorkspaces, parseExport } from '../domain/sync/portable';
import type { SyncController } from './sync-controller';
import { AuthRequiredError } from '../sync/google/auth';
import type { SnapshotStore } from './snapshot-store';
import type { StateApplier } from './state-applier';
import type { Clock } from '../shared/env';
import type { CommandMap, CommandMessage, CommandName, CommandResponse } from '../shared/messages';
import { ReadOnlyError, type Repository } from '../storage/repository';
import type { LauncherTabManager } from './launcher-tabs';
import { buildView } from './view';
import { openImportGuide, openSettings } from './extension-pages';
import type { ExtensionRestarter } from './extension-restarter';
import type { TaskbarCompanion } from './taskbar-companion';
import type { WindowBinder } from './window-binder';

export interface RouterDeps {
  repo: Repository;
  binder: WindowBinder;
  launcher: LauncherTabManager;
  clock: Clock;
  ports: BrowserPorts;
  snapshots: SnapshotStore;
  applier: StateApplier;
  sync: SyncController;
  companion: TaskbarCompanion;
  restarter: ExtensionRestarter;
}

type Handlers = {
  [K in CommandName]: (payload: CommandMap[K]['req']) => Promise<CommandMap[K]['res']>;
};

export function createHandlers({
  repo,
  binder,
  launcher,
  clock,
  ports,
  snapshots,
  applier,
  sync,
  companion,
  restarter,
}: RouterDeps): Handlers {
  const requireClosed = async (id: string): Promise<void> => {
    if (await binder.isOpen(id)) {
      throw new DomainError('workspace-open', 'Close the workspace before editing its saved tabs');
    }
  };
  const editTabs = async (id: string, edit: Parameters<typeof editSession>[2]): Promise<null> => {
    await requireClosed(id);
    await repo.mutate((s) => ({
      ...s,
      workspaces: editSession(s.workspaces, id, edit, clock.now()),
    }));
    return null;
  };

  return {
    'view.get': async ({ windowId }) => {
      const status = await repo.init();
      if (status === 'ok') await binder.purgeStaleBindings();
      const [state, live, syncStatus, importable] = await Promise.all([
        repo.read(),
        binder.liveWindowIds(),
        sync.status(),
        binder.importableTabCount(windowId),
      ]);
      return buildView(state, windowId, live, {
        status,
        pending: new Set(syncStatus.pending),
        importableTabCount: importable,
        signInNeeded: syncStatus.authRequired,
      });
    },
    'workspace.create': async ({ name, windowId, placement }) => ({
      id: await binder.createFromWindow(name, windowId, placement),
    }),
    'workspace.rename': async ({ id, name }) => {
      await repo.mutate((s) => ({
        ...s,
        workspaces: renameWorkspace(s.workspaces, id, name, clock.now()),
      }));
      return null;
    },
    'workspace.recolor': async ({ id, color }) => {
      await repo.mutate((s) => ({
        ...s,
        workspaces: recolorWorkspace(s.workspaces, id, color, clock.now()),
      }));
      return null;
    },
    'workspace.setIcon': async ({ id, icon }) => {
      await repo.mutate((s) => ({
        ...s,
        workspaces: setWorkspaceIcon(s.workspaces, id, icon, clock.now()),
      }));
      return null;
    },
    'workspace.delete': async ({ id }) => {
      await binder.delete(id);
      return null;
    },
    'workspace.deleteMany': async ({ ids }) => {
      const { workspaces } = await repo.read();
      if (!ids.some((id) => workspaces[id])) return null;
      await snapshots.add('delete', workspaces);
      await binder.deleteMany(ids);
      return null;
    },
    'workspace.move': async ({ id, beforeId }) => {
      await repo.mutate((s) => ({
        ...s,
        workspaces: moveWorkspace(s.workspaces, id, beforeId, clock.now()),
      }));
      return null;
    },
    'workspace.open': async ({ id, windowId, fromLauncherTab }) => {
      if (fromLauncherTab) await launcher.dismiss(windowId);
      await binder.open(id);
      return null;
    },
    'launcher.dismiss': async ({ windowId }) => {
      await launcher.dismiss(windowId);
      return null;
    },
    'workspace.close': async ({ id }) => {
      await binder.closeAndSave(id);
      return null;
    },
    'workspace.tabs.get': async ({ id }) => {
      const state = await repo.read();
      const ws = state.workspaces[id];
      if (!ws) throw new DomainError('not-found', `Workspace ${id} not found`);
      const editable = !(await binder.isOpen(id));
      const groups = new Map(ws.groups.map((g) => [g.id, g]));
      return {
        id: ws.id,
        name: ws.name,
        color: ws.color,
        icon: ws.icon ?? null,
        editable,
        tabs: ws.tabs.map((tab) => {
          const group = tab.groupId ? groups.get(tab.groupId) : undefined;
          return {
            id: tab.id,
            url: tab.url,
            title: tab.title,
            pinned: tab.pinned,
            groupTitle: group ? group.title : null,
            groupColor: group ? group.color : null,
            canMoveUp: editable && canMoveSessionTab(ws, tab.id, 'up'),
            canMoveDown: editable && canMoveSessionTab(ws, tab.id, 'down'),
          };
        }),
      };
    },
    'workspace.tabs.remove': ({ id, tabId }) => editTabs(id, (s) => removeSessionTab(s, tabId)),
    'workspace.tabs.move': ({ id, tabId, direction }) =>
      editTabs(id, (s) => moveSessionTab(s, tabId, direction)),
    'tab.openHere': async ({ url, windowId }) => {
      if (!isSyncableUrl(url, ports.extensionOrigin)) throw new DomainError('not-syncable', url);
      await ports.tabs.create({ windowId, url, active: true });
      return null;
    },
    'tab.moveToWorkspace': async ({ tabId, workspaceId }) => {
      await binder.moveTabToWorkspace(tabId, workspaceId);
      return null;
    },
    'import.open': async ({ windowId }) => {
      await openImportGuide(ports, windowId);
      return null;
    },
    'settings.open': async ({ windowId, section }) => {
      await openSettings(ports, section, windowId);
      return null;
    },
    'sync.status.get': () => sync.status(),
    'sync.config.set': (input) => sync.configure(input),
    'sync.connect': () => sync.connect(),
    'sync.connect.complete': async ({ mode }) => {
      await sync.completeConnect(mode);
      return null;
    },
    'sync.now': async () => {
      await sync.syncNow();
      return null;
    },
    'sync.disconnect': async () => {
      await sync.disconnect();
      return null;
    },
    'sync.reauthorize': async () => {
      await sync.reauthorize();
      return null;
    },
    'sync.applyPending': async ({ id }) => {
      await sync.applyPending(id);
      return null;
    },
    'snapshot.list': async () => {
      const [list, bytesInUse] = await Promise.all([snapshots.list(), snapshots.bytesInUse()]);
      return { snapshots: list, bytesInUse };
    },
    'snapshot.create': async () => {
      const info = await snapshots.add('manual', (await repo.read()).workspaces);
      return info as NonNullable<typeof info>;
    },
    'snapshot.restore': async ({ id }) => {
      const snapshot = await snapshots.get(id);
      if (!snapshot) throw new DomainError('not-found', `Backup ${id} not found`);
      await applier.apply(() => snapshot.workspaces, 'restore');
      return null;
    },
    'data.export': async () => {
      const now = clock.now();
      const file = exportWorkspaces((await repo.read()).workspaces, now);
      return { fileName: exportFileName(now), json: JSON.stringify(file, null, 2) };
    },
    'data.import': async ({ json, mode }) => {
      const now = clock.now();
      const incoming = parseExport(json, ports.extensionOrigin, now);
      const { changed } = await applier.apply(
        (current) =>
          mode === 'replace'
            ? incoming
            : fromSyncDoc(
                mergeDocs(null, toSyncDoc(current, null, now), toSyncDoc(incoming, null, now)),
              ),
        'import',
      );
      return { changed, workspaceCount: Object.keys((await repo.read()).workspaces).length };
    },
    'companion.check': ({ retry }) => companion.check(retry ?? false),
    'companion.enable': async ({ windowId }) => {
      await repo.mutate((s) => ({
        ...s,
        device: { ...s.device, settings: { ...s.device.settings, taskbarCompanion: true } },
      }));
      const restarting = (await ports.companion.permitted()) && !ports.companion.available();
      if (restarting) await restarter.restart(windowId);
      else await companion.update();
      return { restarting };
    },
    'settings.update': async (patch) => {
      if (patch.workspaceSort !== undefined && !WORKSPACE_SORTS.includes(patch.workspaceSort)) {
        throw new DomainError('invalid-input', `Unknown sort ${String(patch.workspaceSort)}`);
      }
      const settings = await repo.mutate((s) => {
        const next = { ...s.device.settings, ...patch };
        return { state: { ...s, device: { ...s.device, settings: next } }, result: next };
      });
      if (patch.showLauncherTab !== undefined) await launcher.setEnabled(patch.showLauncherTab);
      if (patch.taskbarCompanion !== undefined) await companion.update();
      return settings;
    },
  };
}

function toError(error: unknown): { code: string; message: string } {
  if (error instanceof DomainError) return { code: error.code, message: error.message };
  if (error instanceof ReadOnlyError) return { code: 'read-only', message: error.message };
  if (error instanceof AuthRequiredError) return { code: 'auth-required', message: error.message };
  return { code: 'internal', message: error instanceof Error ? error.message : String(error) };
}

export async function dispatch(
  handlers: Handlers,
  message: CommandMessage,
): Promise<CommandResponse> {
  const handler = handlers[message.name] as ((p: unknown) => Promise<unknown>) | undefined;
  if (!handler) return { ok: false, error: { code: 'unknown-command', message: message.name } };
  try {
    const data = await handler(message.payload);
    return { ok: true, data } as CommandResponse;
  } catch (error) {
    return { ok: false, error: toError(error) };
  }
}
