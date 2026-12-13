import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addFirstUploadKey,
  listFiles,
  packageProblems,
  prepareStorePackage,
} from '../../scripts/lib/store-package.mjs';

let root: string;
let build: string;
let out: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'ow-store-'));
  build = path.join(root, 'build');
  out = path.join(root, 'out');
  mkdirSync(path.join(build, 'chunks'), { recursive: true });
  writeFileSync(
    path.join(build, 'manifest.json'),
    JSON.stringify({ name: 'x', version: '1.5.0', key: 'PUBLIC' }),
  );
  writeFileSync(path.join(build, 'chunks', 'a.js'), 'let a;');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('store package', () => {
  it('copies the build without the manifest key', () => {
    prepareStorePackage(build, out, '1.5.0');
    expect(listFiles(out)).toEqual(['chunks/a.js', 'manifest.json']);
    expect(JSON.parse(readFileSync(path.join(out, 'manifest.json'), 'utf8'))).toEqual({
      name: 'x',
      version: '1.5.0',
    });
    // The build itself keeps the key, for the GitHub release.
    expect(readFileSync(path.join(build, 'manifest.json'), 'utf8')).toContain('PUBLIC');
  });

  it('removes leftovers of an earlier package', () => {
    mkdirSync(out);
    writeFileSync(path.join(out, 'old.js'), '');
    prepareStorePackage(build, out, '1.5.0');
    expect(listFiles(out)).not.toContain('old.js');
  });

  it.each(['key.pem', 'chunks/a.js.map', '.env', 'chunks/.env.local'])('rejects %s', (file) => {
    writeFileSync(path.join(build, file), 'x');
    expect(() => prepareStorePackage(build, out, '1.5.0')).toThrow(`forbidden file: ${file}`);
  });

  it('rejects a private key hidden in another file', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    writeFileSync(path.join(build, 'chunks', 'a.js'), `let a = \`${pem}\`;`);
    expect(() => prepareStorePackage(build, out, '1.5.0')).toThrow('private key inside');
  });

  it('rejects another version and reports a missing manifest or a remaining key', () => {
    expect(() => prepareStorePackage(build, out, '1.6.0')).toThrow('expected 1.6.0');
    expect(packageProblems(build, '1.5.0')).toEqual(['the manifest has "key"']);
    rmSync(path.join(build, 'manifest.json'));
    expect(packageProblems(build, '1.5.0')).toEqual(['manifest.json is missing']);
  });
});

describe('first upload', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

  it('adds the private key that gives the extension its ID', () => {
    prepareStorePackage(build, out, '1.5.0');
    addFirstUploadKey(out, pem, spki);
    expect(readFileSync(path.join(out, 'key.pem'), 'utf8')).toBe(pem);
    // Such a package never passes the check used for CI packages.
    expect(packageProblems(out, '1.5.0')).toContain('forbidden file: key.pem');
  });

  it('refuses a key of another extension', () => {
    prepareStorePackage(build, out, '1.5.0');
    expect(() => addFirstUploadKey(out, pem, 'other')).toThrow('does not match');
    expect(listFiles(out)).not.toContain('key.pem');
  });
});
