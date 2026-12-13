// Turns an unpacked build into a Chrome Web Store package folder.
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const FORBIDDEN_NAMES = /(\.(pem|key|p12|pfx|map|ts|svelte|log)$)|(^|\/)\./i;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;

/** Relative paths ("/" separators) of every file in a folder. */
export function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'),
    )
    .sort();
}

/** What makes a folder unfit for the store (empty when it is fine). */
export function packageProblems(dir, expectedVersion) {
  const files = listFiles(dir);
  const problems = files.filter((f) => FORBIDDEN_NAMES.test(f)).map((f) => `forbidden file: ${f}`);
  for (const file of files) {
    if (PRIVATE_KEY.test(readFileSync(path.join(dir, file), 'latin1'))) {
      problems.push(`private key inside: ${file}`);
    }
  }
  if (!files.includes('manifest.json')) return [...problems, 'manifest.json is missing'];
  const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  if ('key' in manifest) problems.push('the manifest has "key"');
  if (manifest.version !== expectedVersion) {
    problems.push(`the manifest version is ${manifest.version}, expected ${expectedVersion}`);
  }
  return problems;
}

/** Copies the build without the manifest `key` and checks the result. */
export function prepareStorePackage(buildDir, outDir, expectedVersion) {
  rmSync(outDir, { recursive: true, force: true });
  cpSync(buildDir, outDir, { recursive: true });
  const file = path.join(outDir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  delete manifest.key;
  writeFileSync(file, JSON.stringify(manifest));
  const problems = packageProblems(outDir, expectedVersion);
  if (problems.length > 0) throw new Error(`Not fit for the store:\n- ${problems.join('\n- ')}`);
}

/**
 * Adds the private key as `key.pem`, which makes the store keep the extension ID. Only for the very
 * first upload: the result must never leave this computer except to the store.
 */
export function addFirstUploadKey(packageDir, privateKeyPem, expectedPublicKey) {
  const publicKey = createPublicKey(createPrivateKey(privateKeyPem))
    .export({ type: 'spki', format: 'der' })
    .toString('base64');
  if (publicKey !== expectedPublicKey) {
    throw new Error('The private key does not match extension-key.json');
  }
  writeFileSync(path.join(packageDir, 'key.pem'), privateKeyPem);
}
