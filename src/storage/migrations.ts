/**
 * Ordered schema migrations. `migrations[n]` upgrades raw stored data from version n to n + 1.
 * Each migration receives and returns the raw key/value record of `chrome.storage.local`.
 */
export type RawData = Record<string, unknown>;
export type Migration = (data: RawData) => RawData;

export const migrations: Readonly<Record<number, Migration>> = {
  // v1 is the first schema; future migrations are added here, e.g. 1: (data) => ({ ...data })
};

export function migrate(data: RawData, from: number, to: number, list = migrations): RawData {
  let current = data;
  for (let version = from; version < to; version++) {
    const step = list[version];
    if (!step) throw new Error(`Missing migration from schema v${version} to v${version + 1}`);
    current = step(current);
  }
  return current;
}
