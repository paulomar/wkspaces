// Zips the contents of a folder (its files at the root of the archive).
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

export function zipFolder(folder, zipFile) {
  rmSync(zipFile, { force: true });
  if (process.platform === 'win32') {
    // bsdtar ships with Windows and, unlike Compress-Archive, always writes "/" separators.
    const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    execFileSync(tar, ['-a', '-c', '-f', zipFile, '-C', folder, ...readdirSync(folder)], {
      stdio: 'inherit',
    });
  } else {
    execFileSync('zip', ['-qr', zipFile, '.'], { cwd: folder, stdio: 'inherit' });
  }
}
