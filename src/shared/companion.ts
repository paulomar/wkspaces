/** Name under which the companion app registers itself for Native Messaging. */
export const COMPANION_HOST = 'io.openworkspaces.companion';

/** Version of the messages between extension and app; new optional fields do not change it. */
export const COMPANION_PROTOCOL = 1;

/** Companion release offered by this version of the extension. */
export const COMPANION_VERSION = '1.1.0';

export const PROJECT_URL = 'https://github.com/paulomar/wkspaces';

export const COMPANION_DOWNLOAD_URL =
  `${PROJECT_URL}/releases/download/companion-v${COMPANION_VERSION}/` +
  `openworkspaces-companion-${COMPANION_VERSION}-setup.exe`;
