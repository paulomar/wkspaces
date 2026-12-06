import { DomainError } from '../domain/types';
import { recolorWorkspace, renameWorkspace } from '../domain/workspaces';
import type { Clock } from '../shared/env';
import type { CommandMap, CommandMessage, CommandName, CommandResponse } from '../shared/messages';
import { ReadOnlyError, type Repository } from '../storage/repository';
import type { LauncherTabManager } from './launcher-tabs';
import { buildView } from './view';
import type { WindowBinder } from './window-binder';

export interface RouterDeps {
  repo: Repository;
  binder: WindowBinder;
  launcher: LauncherTabManager;
  clock: Clock;
}

type Handlers = {
  [K in CommandName]: (payload: CommandMap[K]['req']) => Promise<CommandMap[K]['res']>;
};

export function createHandlers({ repo, binder, launcher, clock }: RouterDeps): Handlers {
  return {
    'view.get': async ({ windowId }) => {
      const status = await repo.init();
      if (status === 'ok') await binder.purgeStaleBindings();
      const [state, live] = await Promise.all([repo.read(), binder.liveWindowIds()]);
      return buildView(state, windowId, live, status);
    },
    'workspace.create': async ({ name, windowId }) => ({
      id: await binder.createFromWindow(name, windowId),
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
    'workspace.delete': async ({ id }) => {
      await binder.delete(id);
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
    'settings.update': async (patch) => {
      const settings = await repo.mutate((s) => {
        const next = { ...s.device.settings, ...patch };
        return { state: { ...s, device: { ...s.device, settings: next } }, result: next };
      });
      if (patch.showLauncherTab !== undefined) await launcher.setEnabled(patch.showLauncherTab);
      return settings;
    },
  };
}

function toError(error: unknown): { code: string; message: string } {
  if (error instanceof DomainError) return { code: error.code, message: error.message };
  if (error instanceof ReadOnlyError) return { code: 'read-only', message: error.message };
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
