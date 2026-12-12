// POC: does this browser find the helper with the registry keys present now?
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from './support/fixtures';

test('helper starts', async ({ world }) => {
  const log = () => readFileSync(path.join(tmpdir(), 'ow-taskbar-poc.log'), 'utf8');
  const start = log().length;
  await world.firstWindowId();
  await new Promise((r) => setTimeout(r, 3000));
  console.error(`HOST STARTED: ${log().slice(start).includes('started by')}`);
});
