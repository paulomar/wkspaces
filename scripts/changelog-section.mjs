// Prints the changelog section of a version (without its heading). Default file: CHANGELOG.md.
import { readFileSync } from 'node:fs';

const [version, file = 'CHANGELOG.md'] = process.argv.slice(2);
if (!version) throw new Error('Usage: node scripts/changelog-section.mjs <version> [file]');
const lines = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').split('\n');
const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
if (start < 0) throw new Error(`${file} has no section for ${version}`);
const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
const section = lines
  .slice(start + 1, end < 0 ? undefined : end)
  .join('\n')
  .trim();
process.stdout.write(`${section}\n`);
