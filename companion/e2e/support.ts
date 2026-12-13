import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, type WorldType as World } from '../../e2e/support/fixtures';

const INSTALLED = path.join(
  process.env.LOCALAPPDATA ?? '',
  'Programs/OpenWorkspaces Companion/openworkspaces-companion.exe',
);
const MENU_ENTRY = path.join(
  process.env.APPDATA ?? '',
  'Microsoft/Windows/Start Menu/Programs/OpenWorkspaces Companion.lnk',
);

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function required(name: string): string {
  const value = process.env[name];
  if (!value || !existsSync(value)) throw new Error(`${name} must be an existing file: ${value}`);
  return path.resolve(value);
}

const isInstalled = () => existsSync(INSTALLED);
export const installQuietly = () =>
  void execFileSync(required('OW_COMPANION_SETUP'), ['--quiet'], { stdio: 'ignore' });
export const uninstallQuietly = () =>
  void execFileSync(INSTALLED, ['--uninstall', '--quiet'], { stdio: 'ignore' });

export function refuseIfInstalled(): void {
  if (isInstalled()) throw new Error('The companion is installed: uninstall it first');
}
export async function removeLeftovers(): Promise<void> {
  // Setup windows that a failed test left open.
  for (const pid of pidsOf('dialog')) process.kill(pid);
  if (isInstalled()) uninstallQuietly();
  // The program file is deleted shortly after the removal has ended.
  await expect.poll(isInstalled).toBe(false);
}
export async function expectNothingInstalledOnDisk(): Promise<void> {
  await expect.poll(() => existsSync(path.dirname(INSTALLED))).toBe(false);
}
export async function expectNothingLeft(): Promise<void> {
  await expectNothingInstalledOnDisk();
  expect(existsSync(MENU_ENTRY)).toBe(false);
  await expect.poll(() => companions()).toEqual([]);
}
export function expectInstalled(): void {
  expect(isInstalled()).toBe(true);
  expect(existsSync(MENU_ENTRY)).toBe(true);
}

/** Shows the setup of the downloaded file, or the status window of the installed app. */
export function start(what: 'setup' | 'installed', language: 'pt' | 'en'): void {
  const file = what === 'setup' ? required('OW_COMPANION_SETUP') : INSTALLED;
  spawn(file, [`--language=${language}`], { detached: true, stdio: 'ignore' }).unref();
}

interface Companion {
  pid: number;
  /** The icon near the clock, or a copy that a browser started. */
  role: 'icon' | 'browser' | 'dialog';
}

/** Running processes of the app. */
export function companions(): Companion[] {
  const script =
    'Get-CimInstance Win32_Process -Filter "Name like \'openworkspaces-companion%\'" | ' +
    'ForEach-Object { "$($_.ProcessId)|$($_.CommandLine)" }';
  return execFileSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const command = line.slice(line.indexOf('|'));
      const role = command.includes('--tray')
        ? 'icon'
        : command.includes('chrome-extension://')
          ? 'browser'
          : 'dialog';
      return { pid: Number.parseInt(line), role };
    });
}
export const pidsOf = (role: Companion['role']): number[] =>
  companions()
    .filter((c) => c.role === role)
    .map((c) => c.pid);

/** Runs desktop.ps1, which sees the windows that web automation cannot reach. */
function desktop(...args: string[]): void {
  const { status, stdout, stderr } = spawnSync(
    'pwsh',
    ['-NoProfile', '-File', path.join('companion', 'e2e', 'desktop.ps1'), ...args],
    { encoding: 'utf8' },
  );
  if (status !== 0) throw new Error(`desktop.ps1 ${args.join(' ')}: ${stdout}${stderr}`);
}
const PICTURES = path.resolve(
  process.env.OW_PICTURES ?? '.output/companion-images',
  process.env.OW_BROWSER ?? '',
);

/** Presses a button or menu item of the app (or of `pid`) by the start of its name. */
export const press = (name: string, pid?: number) =>
  desktop('-Press', name, ...(pid ? ['-ProcessId', String(pid)] : []));
export const picture = (name: string) => desktop('-Picture', path.join(PICTURES, `${name}.png`));
/** The whole screen, with the icons near the clock. */
export const screenPicture = (name: string) =>
  desktop('-Screen', '-HiddenIcons', '-Picture', path.join(PICTURES, `${name}.png`));
/** Opens the menu of the icon, takes a picture and chooses an item. */
export function iconMenu(name: string, item: string): void {
  desktop('-IconMenu', '-Picture', path.join(PICTURES, `${name}.png`), '-Press', item);
}

export async function browserPid(world: World): Promise<number> {
  const session = await world.context.browser()!.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  return processInfo.find((p) => p.type === 'browser')!.id;
}
