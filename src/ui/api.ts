import {
  COMMAND_CHANNEL,
  type CommandMap,
  type CommandMessage,
  type CommandName,
  type CommandResponse,
} from '../shared/messages';

export class CommandFailure extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CommandFailure';
  }
}

/** What UI components need from the extension runtime. Injected so components are testable. */
export interface UiApi {
  call<K extends CommandName>(
    name: K,
    payload: CommandMap[K]['req'],
  ): Promise<CommandMap[K]['res']>;
  /** Notifies when persisted state changes. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  currentWindowId(): Promise<number>;
  /** Id of the tab hosting the page, or -1 (popup). */
  currentTabId(): Promise<number>;
  /** Installed extension version, from the manifest. */
  extensionVersion(): string;
  /** Operating system: win, mac, linux, cros... */
  platform(): Promise<string>;
  /** Asks the user to allow talking to the companion app. Call directly after a click. */
  requestCompanionPermission(): Promise<boolean>;
}

/* c8 ignore start -- runtime glue, covered by E2E */
export const chromeApi: UiApi = {
  async call(name, payload) {
    const message: CommandMessage = { channel: COMMAND_CHANNEL, name, payload } as CommandMessage;
    const response = (await chrome.runtime.sendMessage(message)) as CommandResponse | undefined;
    if (!response) throw new CommandFailure('no-response', 'The background service did not answer');
    if (!response.ok) throw new CommandFailure(response.error.code, response.error.message);
    return response.data as never;
  },
  subscribe(listener) {
    const handler = (_changes: Record<string, unknown>, area: string) => {
      if (area === 'local') listener();
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  },
  async currentWindowId() {
    const win = await chrome.windows.getCurrent();
    return win.id ?? -1;
  },
  async currentTabId() {
    return (await chrome.tabs.getCurrent())?.id ?? -1;
  },
  extensionVersion() {
    return chrome.runtime.getManifest().version;
  },
  async platform() {
    return (await chrome.runtime.getPlatformInfo()).os;
  },
  requestCompanionPermission() {
    return chrome.permissions.request({ permissions: ['nativeMessaging'] });
  },
};
/* c8 ignore stop */
