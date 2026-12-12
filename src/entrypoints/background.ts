import { createBackground } from '../background/app';
import { createChromePorts } from '../ports/chrome-adapter';
import { connectTaskbarHelper } from '../poc/taskbar';

export default defineBackground({
  type: 'module',
  main() {
    const app = createBackground(createChromePorts(), {
      googleClientId: (import.meta.env.WXT_GOOGLE_CLIENT_ID as string | undefined) || null,
      version: chrome.runtime.getManifest().version,
    });

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!app.isCommandMessage(message)) return false;
      void app.handle(message).then(sendResponse);
      return true; // keep the channel open for the async response
    });

    connectTaskbarHelper();

    // Runs on every service-worker start (install, browser startup, wake-up): idempotent.
    void app
      .start()
      .catch((error: unknown) => console.error('[OpenWorkspaces] start failed', error));
  },
});
