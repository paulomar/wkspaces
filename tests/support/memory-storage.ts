import type { StorageArea } from '../../src/ports/browser';

/** In-memory StorageArea that clones values like the real (JSON-serializing) storage does. */
export class MemoryStorage implements StorageArea {
  readonly data = new Map<string, unknown>();
  writes = 0;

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
  }

  async remove(keys: string[]): Promise<void> {
    for (const key of keys) this.data.delete(key);
  }

  snapshot(key: string): unknown {
    return structuredClone(this.data.get(key));
  }
}
