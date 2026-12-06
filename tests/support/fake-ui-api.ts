import { vi } from 'vitest';
import type {
  CommandMap,
  CommandName,
  EditorTab,
  ImportCandidate,
  ImportView,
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

export function candidate(windowId: number, extra: Partial<ImportCandidate> = {}): ImportCandidate {
  return {
    windowId,
    tabCount: 2,
    tabs: [
      { title: `Page ${windowId}a`, url: `https://w${windowId}.test/a` },
      { title: `Page ${windowId}b`, url: `https://w${windowId}.test/b` },
    ],
    importable: true,
    suggestedName: `W${windowId}`,
    similar: null,
    isCurrentWindow: false,
    watched: false,
    settled: true,
    ...extra,
  };
}

export function workspace(
  partial: Partial<WorkspaceView> & { id: string; name: string },
): WorkspaceView {
  return { color: '#0078D4', tabCount: 2, status: 'closed', updateAvailable: false, ...partial };
}

/** In-memory UiApi that records calls and lets tests mutate the view. */
export function createFakeUiApi(initial: WorkspaceView[] = []) {
  const listeners = new Set<() => void>();
  const view: LauncherView = {
    status: 'ok',
    workspaces: initial,
    currentWorkspaceId: initial.find((w) => w.status === 'current')?.id ?? null,
    settings: { showLauncherTab: true },
  };
  const calls: { name: CommandName; payload: unknown }[] = [];
  const failures = new Map<CommandName, string>();
  const tabs = new Map<string, EditorTab[]>();
  const importView: ImportView = { watching: null, candidates: [] };
  const snapshots: SnapshotInfo[] = [];
  const data = { workspaceCount: 2, changed: true };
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
    needsChoice: false,
  };

  const api: UiApi & {
    view: LauncherView;
    calls: typeof calls;
    failures: typeof failures;
    tabs: typeof tabs;
    importView: ImportView;
    snapshots: SnapshotInfo[];
    data: typeof data;
    sync: typeof sync;
    notify(): void;
  } = {
    view,
    calls,
    failures,
    tabs,
    importView,
    snapshots,
    data,
    sync,
    notify: () => listeners.forEach((l) => l()),
    currentWindowId: vi.fn(async () => 7),
    currentTabId: vi.fn(async () => 70),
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
        name !== 'import.view.get' &&
        name !== 'snapshot.list' &&
        name !== 'data.export' &&
        name !== 'sync.status.get'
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
        view.workspaces = [
          ...view.workspaces,
          workspace({ id, name: String(payload.name).trim(), status: 'current' }),
        ];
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
      case 'import.view.get':
        return structuredClone(importView);
      case 'import.watch.start':
        importView.watching = { until: 999 };
        return null;
      case 'import.watch.stop':
        importView.watching = null;
        return null;
      case 'import.window':
      case 'import.update':
        importView.candidates = importView.candidates.filter(
          (c) => c.windowId !== payload.windowId,
        );
        return name === 'import.window' ? { id: `new-${String(payload.windowId)}` } : null;
      case 'snapshot.list':
        return structuredClone(snapshots);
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
      case 'settings.update':
        view.settings = { ...view.settings, ...(payload as object) };
        return view.settings;
      default:
        return null;
    }
  }

  return api;
}
