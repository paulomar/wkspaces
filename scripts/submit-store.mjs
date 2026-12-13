// Submits the store package to the Chrome Web Store.
//   node scripts/submit-store.mjs <zip>    upload and submit for review
//   node scripts/submit-store.mjs --check  only sign in and show what the store has
// Needs CWS_SERVICE_ACCOUNT_KEY (JSON) and CWS_PUBLISHER_ID; see docs/store/SETUP.md.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describeStatus, StoreApi, submitVersion } from './lib/store-api.mjs';

const root = path.resolve(import.meta.dirname, '..');
const readJson = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const print = (text) => process.stdout.write(`${text}\n`);

const { CWS_SERVICE_ACCOUNT_KEY: key, CWS_PUBLISHER_ID: publisherId } = process.env;
const argument = process.argv[2];
if (!argument) throw new Error('Usage: node scripts/submit-store.mjs <zip> | --check');

if (!key && !publisherId) {
  print('::notice::The Chrome Web Store is not set up yet (docs/store/SETUP.md): nothing was sent');
} else if (!key || !publisherId) {
  throw new Error('Set both CWS_SERVICE_ACCOUNT_KEY and CWS_PUBLISHER_ID');
} else {
  let account;
  try {
    account = JSON.parse(key);
  } catch {
    // The parser's message would quote part of the secret.
    throw new Error('CWS_SERVICE_ACCOUNT_KEY is not valid JSON');
  }
  const api = new StoreApi({
    account,
    publisherId,
    itemId: readJson('extension-key.json').extensionId,
  });
  if (argument === '--check') print(describeStatus(await api.status()));
  else print(await submitVersion(api, readJson('package.json').version, readFileSync(argument)));
}
