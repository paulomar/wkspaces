import { vi } from 'vitest';
import type {
  CommandMap,
  CommandName,
  CompanionStatus,
  EditorTab,
  SnapshotInfo,
  SyncStatus,
  LauncherView,
  WorkspaceView,
} from '../../src/shared/messages';
import { CommandFailure, type UiApi } from '../../src/ui/api';

export function editorTab(id: string, extra: Partial<EditorTab> = {}): EditorTab {
  return {
    id,
    url: `https://${id}.test/path`,
    title: `Tab ${id}`,
    pinned: false,
    groupTitle: null,
    groupColor: null,
    canMoveUp: true,
    canMoveDown: true,
    ...extra,
  };
}

export function workspace(
  partial: Partial<WorkspaceView> & { id: string; name: string },
): WorkspaceView {
  return {
    color: '#0078D4',
    icon: null,
    tabCount: 2,
    status: 'closed',
    updateAvailable: false,
    ...partial,
  };
}

/** In-memory UiApi that records calls and lets tests mutate the view. */
export function createFakeUiApi(initial: WorkspaceView[] = []) {
  const listeners = new Set<() => void>();
  const view: LauncherView = {
    status: 'ok',
    workspaces: initial,
    currentWorkspaceId: initial.find((w) => w.status === 'current')?.id ?? null,
    settings: { showLauncherTab: true, workspaceSort: 'manual', taskbarCompanion: false },
    importableTabCount: 0,
    signInNeeded: false,
  };
  const calls: { name: CommandName; payload: unknown }[] = [];
  const failures = new Map<CommandName, string>();
  const tabs = new Map<string, EditorTab[]>();
  const snapshots: SnapshotInfo[] = [];
  const data = { workspaceCount: 2, changed: true, bytesInUse: 2560, restarting: false };
  const sync: SyncStatus & { needsChoice: boolean } = {
    clientIdAvailable: false,
    clientId: null,
    connected: false,
    awaitingChoice: false,
    account: null,
    lastSyncAt: null,
    lastError: null,
    authRequired: false,
    liveApply: true,
    pending: [],
    olderDeviceSeenAt: null,
    needsChoice: false,
  };

  const companion: CompanionStatus = { state: 'off', version: null, reason: null };

  const api: UiApi & {
    view: LauncherView;
    calls: typeof calls;
    failures: typeof failures;
    tabs: typeof tabs;
    snapshots: SnapshotInfo[];
    data: typeof data;
    sync: typeof sync;
    companion: CompanionStatus;
    notify(): void;
  } = {
    view,
    calls,
    failures,
    tabs,
    snapshots,
    data,
    sync,
    companion,
    notify: () => listeners.forEach((l) => l()),
    currentWindowId: vi.fn(async () => 7),
    currentTabId: vi.fn(async () => 70),
    extensionVersion: () => '1.3.0',
    platform: vi.fn(async () => 'linux'),
    requestCompanionPermission: vi.fn(async () => true),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async call<K extends CommandName>(
      name: K,
      payload: CommandMap[K]['req'],
    ): Promise<CommandMap[K]['res']> {
      calls.push({ name, payload });
      const failure = failures.get(name);
      if (failure) throw new CommandFailure('internal', failure);
      const result = handle(name, payload as never);
      // Like storage.onChanged: only state-changing commands notify subscribers.
      if (
        name !== 'view.get' &&
        name !== 'workspace.tabs.get' &&
        name !== 'snapshot.list' &&
        name !== 'data.export' &&
        name !== 'sync.status.get' &&
        name !== 'companion.check'
      ) {
        queueMicrotask(() => api.notify());
      }
      return result as CommandMap[K]['res'];
    },
  };

  function handle(name: CommandName, payload: Record<string, unknown>): unknown {
    const find = (id: unknown) => view.workspaces.find((w) => w.id === id);
    switch (name) {
      case 'view.get':
        return structuredClone(view);
      case 'workspace.create': {
        const id = `ws-${view.workspaces.length + 1}`;
        const status = payload.placement === 'new-window' ? 'open' : 'current';
        view.workspaces = [
          ...view.workspaces,
          workspace({ id, name: String(payload.name).trim(), status }),
        ];
        if (status === 'current') view.importableTabCount = 0;
        return { id };
      }
      case 'workspace.rename': {
        const ws = find(payload.id);
        const name = String(payload.name).trim();
        if (ws && name) ws.name = name;
        return null;
      }
      case 'workspace.recolor': {
        const ws = find(payload.id);
        if (ws) ws.color = String(payload.color).toUpperCase();
        return null;
      }
      case 'workspace.setIcon': {
        const ws = find(payload.id);
        const icon = payload.icon as string | null;
        if (ws) ws.icon = icon === 'app' ? null : icon;
        return null;
      }
      case 'workspace.deleteMany': {
        const ids = payload.ids as string[];
        view.workspaces = view.workspaces.filter((w) => !ids.includes(w.id));
        return null;
      }
      case 'workspace.move': {
        const moving = find(payload.id);
        if (!moving) throw new CommandFailure('not-found', 'missing');
        const rest = view.workspaces.filter((w) => w !== moving);
        const at =
          payload.beforeId === null
            ? rest.length
            : rest.findIndex((w) => w.id === payload.beforeId);
        rest.splice(at, 0, moving);
        view.workspaces = rest;
        return null;
      }
      case 'workspace.delete':
        view.workspaces = view.workspaces.filter((w) => w.id !== payload.id);
        return null;
      case 'workspace.tabs.get': {
        const ws = find(payload.id);
        if (!ws) throw new CommandFailure('not-found', 'missing');
        return {
          id: ws.id,
          name: ws.name,
          color: ws.color,
          icon: ws.icon,
          editable: ws.status === 'closed',
          tabs: structuredClone(tabs.get(ws.id) ?? []),
        };
      }
      case 'workspace.tabs.remove':
        tabs.set(
          String(payload.id),
          (tabs.get(String(payload.id)) ?? []).filter((t) => t.id !== payload.tabId),
        );
        return null;
      case 'workspace.tabs.move': {
        const list = [...(tabs.get(String(payload.id)) ?? [])];
        const i = list.findIndex((t) => t.id === payload.tabId);
        const j = payload.direction === 'up' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= list.length) return null;
        [list[i], list[j]] = [list[j] as EditorTab, list[i] as EditorTab];
        tabs.set(String(payload.id), list);
        return null;
      }
      case 'snapshot.list':
        return { snapshots: structuredClone(snapshots), bytesInUse: data.bytesInUse };
      case 'snapshot.create': {
        const info: SnapshotInfo = {
          id: `s${snapshots.length + 1}`,
          createdAt: Date.UTC(2026, 11, 6, 12),
          reason: 'manual',
          workspaceCount: 2,
        };
        snapshots.unshift(info);
        return info;
      }
      case 'snapshot.restore':
        snapshots.unshift({
          id: `s${snapshots.length + 1}`,
          createdAt: 0,
          reason: 'restore',
          workspaceCount: 1,
        });
        return null;
      case 'data.export':
        return {
          fileName: 'openworkspaces-2026-12-06.json',
          json: '{"format":"openworkspaces-export"}',
        };
      case 'data.import':
        return { ...data };
      case 'sync.status.get': {
        const { needsChoice: _ignored, ...status } = sync;
        return structuredClone(status);
      }
      case 'sync.config.set': {
        const input = payload as { clientId?: string | null; liveApply?: boolean };
        if (input.clientId !== undefined) {
          sync.clientId = input.clientId || null;
          sync.clientIdAvailable = Boolean(input.clientId);
        }
        if (input.liveApply !== undefined) sync.liveApply = input.liveApply;
        return structuredClone(sync);
      }
      case 'sync.connect':
        sync.account = { email: 'me@example.com', name: 'Me' };
        if (sync.needsChoice) sync.awaitingChoice = true;
        else Object.assign(sync, { connected: true, lastSyncAt: Date.UTC(2026, 11, 6) });
        return { needsChoice: sync.needsChoice };
      case 'sync.connect.complete':
        Object.assign(sync, {
          awaitingChoice: false,
          connected: true,
          lastSyncAt: Date.UTC(2026, 11, 6),
        });
        return null;
      case 'sync.now':
      case 'sync.reauthorize':
        Object.assign(sync, {
          lastSyncAt: Date.UTC(2026, 11, 7),
          lastError: null,
          authRequired: false,
        });
        return null;
      case 'sync.disconnect':
        Object.assign(sync, {
          connected: false,
          awaitingChoice: false,
          account: null,
          lastSyncAt: null,
        });
        return null;
      case 'sync.applyPending': {
        const ws = find(payload.id);
        if (ws) ws.updateAvailable = false;
        return null;
      }
      case 'companion.check':
        return { ...companion };
      case 'companion.enable':
        companion.state = 'not-found';
        return { restarting: data.restarting };
      case 'settings.update':
        if (payload.taskbarCompanion !== undefined)
          companion.state = payload.taskbarCompanion ? 'not-found' : 'off';
        view.settings = { ...view.settings, ...(payload as object) };
        return view.settings;
      default:
        return null;
    }
  }

  return api;
}
