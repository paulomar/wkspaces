import type { ResolvedIcon } from '../../src/domain/icons';
import type { CompanionConnection, CompanionPort } from '../../src/ports/browser';

export interface SentWindow {
  id: number;
  title: string;
  state: string;
  focused: boolean;
  name: string | null;
  iconKey: string | null;
  recent?: number;
}

type Sent = { type: string; key?: string; png?: string; windows?: SentWindow[] };

/** One started copy of the app: records what it receives and can end at any time. */
export class FakeCompanionProcess implements CompanionConnection {
  readonly received: Sent[] = [];
  running = true;
  private message: (message: unknown) => void = () => undefined;
  private disconnect: (reason: string) => void = () => undefined;

  constructor(private readonly app: FakeCompanion) {}

  send(message: object): void {
    if (!this.running) throw new Error('Attempting to use a disconnected port object');
    this.received.push(structuredClone(message) as Sent);
    const { protocols, version } = this.app;
    if ((message as Sent).type === 'hello' && this.app.answers)
      queueMicrotask(() => this.reply({ type: 'hello', protocols, version }));
  }
  onMessage(cb: (message: unknown) => void): void {
    this.message = cb;
  }
  onDisconnect(cb: (reason: string) => void): void {
    this.disconnect = cb;
  }
  close(): void {
    this.running = false;
  }

  reply(message: unknown): void {
    if (this.running) this.message(message);
  }
  /** Ends the app from outside, as the Task Manager would. */
  kill(reason = 'Native host has exited.'): void {
    if (!this.running) return;
    this.running = false;
    this.disconnect(reason);
  }
  /** Windows of the last update, by id. */
  windows(): Map<number, SentWindow> {
    const last = this.received.findLast((m) => m.type === 'windows');
    return new Map((last?.windows ?? []).map((w) => [w.id, w]));
  }
}

/** The companion app as the browser sees it: installed or not, with some protocol versions. */
export class FakeCompanion implements CompanionPort {
  allowed = true;
  /** False: the permission was granted after the extension started. */
  usable = true;
  installed = true;
  /** False: the app starts but never answers. */
  answers = true;
  protocols = [1];
  version = '1.0.0';
  iconFails = false;
  readonly started: FakeCompanionProcess[] = [];

  get current(): FakeCompanionProcess | undefined {
    return this.started.findLast((p) => p.running);
  }

  permitted = async (): Promise<boolean> => this.allowed;

  available = (): boolean => this.usable;

  connect = (): CompanionConnection => {
    if (!this.allowed || !this.usable)
      throw new TypeError('chrome.runtime.connectNative is not a function');
    const process = new FakeCompanionProcess(this);
    this.started.push(process);
    if (!this.installed)
      queueMicrotask(() => process.kill('Specified native messaging host not found.'));
    return process;
  };

  renderIcon = async (icon: ResolvedIcon, color: string): Promise<string> => {
    if (this.iconFails) throw new Error('No canvas context');
    return `png of ${icon.style} ${color}`;
  };
}
