// Prints the CHANGELOG.md section of the given version (without its heading).
import { readFileSync } from 'node:fs';

const version = process.argv[2];
if (!version) throw new Error('Usage: node scripts/changelog-section.mjs <version>');
const lines = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split('\n');
const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
if (start < 0) throw new Error(`CHANGELOG.md has no section for ${version}`);
const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
const section = lines
  .slice(start + 1, end < 0 ? undefined : end)
  .join('\n')
  .trim();
process.stdout.write(`${section}\n`);
