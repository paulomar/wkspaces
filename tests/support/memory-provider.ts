import { SyncConflictError, type SyncProvider } from '../../src/background/sync-engine';
import type { SyncDoc } from '../../src/domain/sync/document';

/** Shared remote document in memory, with hooks to inject failures and concurrent writes. */
export class MemoryProvider implements SyncProvider {
  readonly id = 'memory';
  doc: SyncDoc | null = null;
  revision = 0;
  reads = 0;
  writes = 0;
  /** Thrown by the next read when set. */
  failRead: Error | null = null;
  /** Runs before each write (e.g. to simulate another device writing first). */
  beforeWrite: (() => void | Promise<void>) | null = null;

  async read(): Promise<{ doc: SyncDoc | null; revision: string | null }> {
    this.reads++;
    if (this.failRead) {
      const error = this.failRead;
      this.failRead = null;
      throw error;
    }
    return {
      doc: this.doc ? structuredClone(this.doc) : null,
      revision: this.doc ? String(this.revision) : null,
    };
  }

  async write(doc: SyncDoc, expectedRevision: string | null): Promise<{ revision: string }> {
    await this.beforeWrite?.();
    const current = this.doc ? String(this.revision) : null;
    if (current !== expectedRevision) throw new SyncConflictError();
    this.writes++;
    this.doc = structuredClone(doc);
    this.revision++;
    return { revision: String(this.revision) };
  }
}
