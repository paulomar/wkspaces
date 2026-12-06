/** Injectable sources of time and identity, so logic stays deterministic under test. */
export interface Clock {
  now(): number;
}

export interface IdGenerator {
  next(): string;
}

export const systemClock: Clock = { now: () => Date.now() };

export const uuidGenerator: IdGenerator = { next: () => crypto.randomUUID() };
