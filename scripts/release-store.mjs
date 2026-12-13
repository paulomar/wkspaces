// Builds the Chrome Web Store package from an unpacked build.
//   node scripts/release-store.mjs [--from <folder>]   openworkspaces-<version>-store.zip
//   node scripts/release-store.mjs --first-upload      .keys/first-upload/ (with the private key)
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { addFirstUploadKey, prepareStorePackage } from './lib/store-package.mjs';
import { zipFolder } from './lib/zip.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { values } = parseArgs({
  options: { from: { type: 'string' }, 'first-upload': { type: 'boolean', default: false } },
});
const buildDir = path.resolve(values.from ?? path.join(root, '.output', 'chrome-mv3'));
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const first = values['first-upload'];
if (first && process.env.CI) throw new Error('The first upload is built only on your computer');

// `.keys/` is ignored by Git: the private key never reaches a folder that could be committed.
const target = first ? path.join(root, '.keys', 'first-upload') : root;
const staging = first ? path.join(target, 'package') : path.join(root, '.output', 'store');
mkdirSync(target, { recursive: true });
prepareStorePackage(buildDir, staging, version);

const zip = path.join(target, `openworkspaces-${version}-${first ? 'first-upload' : 'store'}.zip`);
if (first) {
  const pem = readFileSync(path.join(root, '.keys', 'extension-private-key.pem'), 'utf8');
  const { key } = JSON.parse(readFileSync(path.join(root, 'extension-key.json'), 'utf8'));
  addFirstUploadKey(staging, pem, key);
}
zipFolder(staging, zip);
if (first) rmSync(staging, { recursive: true, force: true });
process.stdout.write(`${path.relative(root, zip)}\n`);
