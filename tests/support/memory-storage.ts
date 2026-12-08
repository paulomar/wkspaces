import type { StorageArea } from '../../src/ports/browser';

/** In-memory StorageArea that clones values like the real (JSON-serializing) storage does. */
export class MemoryStorage implements StorageArea {
  readonly data = new Map<string, unknown>();
  writes = 0;
  private readonly listeners: ((keys: string[]) => void)[] = [];

  onChange(listener: (keys: string[]) => void): void {
    this.listeners.push(listener);
  }

  async get(keys: string[]): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (this.data.has(key)) out[key] = structuredClone(this.data.get(key));
    }
    return out;
  }

  async set(items: Record<string, unknown>): Promise<void> {
    this.writes++;
    for (const [key, value] of Object.entries(items)) this.data.set(key, structuredClone(value));
    const keys = Object.keys(items);
    for (const listener of this.listeners) listener(keys);
  }

  async remove(keys: string[]): Promise<void> {
    for (const key of keys) this.data.delete(key);
  }

  async getBytesInUse(keys: string[]): Promise<number> {
    let bytes = 0;
    for (const key of keys) {
      if (!this.data.has(key)) continue;
      bytes += new TextEncoder().encode(key + JSON.stringify(this.data.get(key))).length;
    }
    return bytes;
  }

  clear(): void {
    this.data.clear();
  }

  snapshot(key: string): unknown {
    return structuredClone(this.data.get(key));
  }
}
