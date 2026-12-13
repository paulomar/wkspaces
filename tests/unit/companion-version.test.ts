import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  COMPANION_DOWNLOAD_URL,
  COMPANION_HOST,
  COMPANION_VERSION,
} from '../../src/shared/companion';

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

it('offers the companion version of this repository, under the file name of its release', () => {
  expect(read('companion/App/App.csproj')).toContain(`<Version>${COMPANION_VERSION}</Version>`);
  expect(read('companion/CHANGELOG.md')).toContain(`## [${COMPANION_VERSION}]`);
  expect(read('companion/App/Installer.cs')).toContain(`HostName = "${COMPANION_HOST}"`);
  expect(COMPANION_DOWNLOAD_URL).toBe(
    'https://github.com/paulomar/wkspaces/releases/download/' +
      `companion-v${COMPANION_VERSION}/openworkspaces-companion-${COMPANION_VERSION}-setup.exe`,
  );
});
