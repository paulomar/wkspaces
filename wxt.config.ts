import { defineConfig } from 'wxt';
import extensionKey from './extension-key.json' with { type: 'json' };

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  outDir: '.output',
  modules: ['@wxt-dev/module-svelte'],
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // Fixed public key: keeps the unpacked extension ID identical on every browser/machine.
    key: extensionKey.key,
    permissions: ['tabs', 'tabGroups', 'storage', 'contextMenus', 'identity', 'alarms'],
    // Requested only when the user turns on the taskbar companion.
    optional_permissions: ['nativeMessaging'],
    host_permissions: ['https://www.googleapis.com/*'],
    action: {
      default_title: '__MSG_extName__',
    },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+W' },
        description: '__MSG_commandOpenLauncher__',
      },
    },
  },
});
