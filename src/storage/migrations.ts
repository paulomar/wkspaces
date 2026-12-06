/**
 * Ordered schema migrations. `migrations[n]` upgrades raw stored data from version n to n + 1.
 * Each migration receives and returns the raw key/value record of `chrome.storage.local`.
 * Migrations must be pure and tolerate partially missing data.
 */
export type RawData = Record<string, unknown>;
export type Migration = (data: RawData) => RawData;

const WORKSPACES_KEY = 'ow.workspaces';

/** v1 -> v2: tabs gain `pinned` and `groupId`; workspaces gain `groups`. */
export function migrateV1ToV2(data: RawData): RawData {
  const workspaces = (data[WORKSPACES_KEY] ?? {}) as Record<string, Record<string, unknown>>;
  const upgraded = Object.fromEntries(
    Object.entries(workspaces).map(([id, ws]) => [
      id,
      {
        ...ws,
        tabs: ((ws.tabs as Record<string, unknown>[] | undefined) ?? []).map((tab) => ({
          ...tab,
          pinned: false,
          groupId: null,
        })),
        groups: [],
      },
    ]),
  );
  return { ...data, [WORKSPACES_KEY]: upgraded };
}

export const migrations: Readonly<Record<number, Migration>> = {
  1: migrateV1ToV2,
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
