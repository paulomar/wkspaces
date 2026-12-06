/**
 * Keyed debouncer with deterministic flushing for tests. Errors are logged, never thrown into the
 * browser event loop.
 */
export class Debouncer {
  private readonly timers = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; task: () => Promise<unknown> }
  >();
  private readonly pending = new Set<Promise<unknown>>();

  constructor(private readonly delayMs: number) {}

  schedule(key: string, task: () => Promise<unknown>, delayMs = this.delayMs): void {
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing.timer);
    const timer = setTimeout(() => {
      this.timers.delete(key);
      this.run(task);
    }, delayMs);
    this.timers.set(key, { timer, task });
  }

  private run(task: () => Promise<unknown>): void {
    const promise = task().catch((error: unknown) => console.error('[OpenWorkspaces]', error));
    this.pending.add(promise);
    void promise.finally(() => this.pending.delete(promise));
  }

  hasPendingWork(): boolean {
    return this.timers.size > 0 || this.pending.size > 0;
  }

  /** Runs every scheduled task now and waits for all running tasks. */
  async flush(): Promise<void> {
    for (const [key, { timer, task }] of [...this.timers]) {
      clearTimeout(timer);
      this.timers.delete(key);
      this.run(task);
    }
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }
}
