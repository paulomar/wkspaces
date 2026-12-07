// Zips the unpacked build (.output/chrome-mv3) into openworkspaces-<version>.zip at the repo root.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const buildDir = path.join(root, '.output', 'chrome-mv3');
const manifest = path.join(buildDir, 'manifest.json');
if (!existsSync(manifest)) throw new Error('Build not found: run `pnpm build` first');

const { version } = JSON.parse(readFileSync(manifest, 'utf8'));
const zip = path.join(root, `openworkspaces-${version}.zip`);
rmSync(zip, { force: true });

if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${path.join(buildDir, '*')}' -DestinationPath '${zip}'`,
    ],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('zip', ['-qr', zip, '.'], { cwd: buildDir, stdio: 'inherit' });
}
process.stdout.write(`${path.basename(zip)}\n`);
