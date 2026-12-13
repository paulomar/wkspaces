// Zips the unpacked build (.output/chrome-mv3) into openworkspaces-<version>.zip at the repo root.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { zipFolder } from './lib/zip.mjs';

const root = path.resolve(import.meta.dirname, '..');
const buildDir = path.join(root, '.output', 'chrome-mv3');
const manifest = path.join(buildDir, 'manifest.json');
if (!existsSync(manifest)) throw new Error('Build not found: run `pnpm build` first');

const { version } = JSON.parse(readFileSync(manifest, 'utf8'));
const zip = path.join(root, `openworkspaces-${version}.zip`);
zipFolder(buildDir, zip);
process.stdout.write(`${path.basename(zip)}\n`);
