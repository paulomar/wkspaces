import { vi } from 'vitest';
import type {
  CommandMap,
  CommandName,
  LauncherView,
  WorkspaceView,
} from '../../src/shared/messages';
import { CommandFailure, type UiApi } from '../../src/ui/api';

export function workspace(
  partial: Partial<WorkspaceView> & { id: string; name: string },
): WorkspaceView {
  return { color: '#0078D4', tabCount: 2, status: 'closed', ...partial };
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

  const api: UiApi & {
    view: LauncherView;
    calls: typeof calls;
    failures: typeof failures;
    notify(): void;
  } = {
    view,
    calls,
    failures,
    notify: () => listeners.forEach((l) => l()),
    currentWindowId: vi.fn(async () => 7),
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
      if (name !== 'view.get') queueMicrotask(() => api.notify());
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
      case 'settings.update':
        view.settings = { ...view.settings, ...(payload as object) };
        return view.settings;
      default:
        return null;
    }
  }

  return api;
}
