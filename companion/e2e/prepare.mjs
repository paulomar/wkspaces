// Copies the extension build with `nativeMessaging` already granted: automation cannot click the
// browser's permission prompt. Everything else is the normal build.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const target = '.output/companion-test';
rmSync(target, { recursive: true, force: true });
cpSync('.output/chrome-mv3', target, { recursive: true });
const file = `${target}/manifest.json`;
const manifest = JSON.parse(readFileSync(file, 'utf8'));
manifest.permissions.push(...manifest.optional_permissions);
delete manifest.optional_permissions;
writeFileSync(file, JSON.stringify(manifest));
