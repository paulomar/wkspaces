/**
 * POC only (branch poc/taskbar-helper, never merged): tells the native helper which browser window
 * shows which workspace.
 */
import { resolveIcon } from '../domain/icons';
import type { WorkspaceMap } from '../domain/types';
import { KEYS } from '../storage/schema';

const HOST = 'io.openworkspaces.taskbar_poc';
const DEBOUNCE_MS = 50;

export interface SnapshotWindow {
  id: number;
  focused: boolean;
  state: string;
  bounds: { left: number; top: number; width: number; height: number };
  title: string;
  workspace: { name: string; color: string; letter: string | null } | null;
}

export function buildSnapshot(
  windows: chrome.windows.Window[],
  bindings: Record<string, string>,
  workspaces: WorkspaceMap,
): { windows: SnapshotWindow[] } {
  return {
    windows: windows
      .filter((w) => w.id !== undefined)
      .map((w) => {
        const ws = workspaces[bindings[String(w.id)] ?? ''];
        const icon = ws && resolveIcon(ws);
        return {
          id: w.id as number,
          focused: w.focused,
          state: w.state ?? 'normal',
          bounds: {
            left: w.left ?? 0,
            top: w.top ?? 0,
            width: w.width ?? 0,
            height: w.height ?? 0,
          },
          title: w.tabs?.find((tab) => tab.active)?.title ?? '',
          workspace: ws
            ? {
                name: ws.name,
                color: ws.color,
                letter: icon && 'text' in icon ? (icon.text ?? null) : null,
              }
            : null,
        };
      }),
  };
}

export function connectTaskbarHelper(): void {
  let port: chrome.runtime.Port | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let enabled = true;

  async function send(): Promise<void> {
    if (!enabled) return;
    const [windows, stored] = await Promise.all([
      chrome.windows.getAll({ populate: true, windowTypes: ['normal'] }),
      chrome.storage.local.get([KEYS.workspaces, KEYS.device]),
    ]);
    if (!port) {
      port = chrome.runtime.connectNative(HOST);
      port.onDisconnect.addListener(() => {
        console.warn('[taskbar-poc] disconnected', chrome.runtime.lastError?.message ?? '');
        port = null;
      });
    }
    const device = stored[KEYS.device] as { bindings?: Record<string, string> } | undefined;
    port.postMessage(
      buildSnapshot(
        windows,
        device?.bindings ?? {},
        (stored[KEYS.workspaces] as WorkspaceMap | undefined) ?? {},
      ),
    );
  }
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(
      () => void send().catch((error: unknown) => console.error('[taskbar-poc]', error)),
      DEBOUNCE_MS,
    );
  };

  for (const event of [
    chrome.windows.onCreated,
    chrome.windows.onRemoved,
    chrome.windows.onFocusChanged,
    chrome.windows.onBoundsChanged,
    chrome.tabs.onActivated,
    chrome.tabs.onAttached,
    chrome.tabs.onRemoved,
  ])
    (event as chrome.events.Event<() => void>).addListener(schedule);
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    if (tab.active && (change.title !== undefined || change.status !== undefined)) schedule();
  });
  chrome.storage.local.onChanged.addListener((changes) => {
    if (changes[KEYS.workspaces] || changes[KEYS.device]) schedule();
  });
  // Switch used from the service worker console and by the measurements: taskbarPoc(false).
  (globalThis as Record<string, unknown>).taskbarPoc = (on: boolean) => {
    enabled = on;
    if (on) schedule();
    else {
      port?.disconnect();
      port = null;
    }
  };
  schedule();
}
