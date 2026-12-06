const SYNCABLE_SCHEMES = new Set(['http:', 'https:', 'file:']);

/**
 * A URL is syncable when it is a regular web/file page and not one of the extension's own
 * pages (launcher). Browser-internal pages (chrome://, edge://, brave://, about:) are excluded.
 */
export function isSyncableUrl(url: string | undefined | null, extensionOrigin?: string): boolean {
  if (!url) return false;
  if (extensionOrigin && url.startsWith(extensionOrigin)) return false;
  try {
    return SYNCABLE_SCHEMES.has(new URL(url).protocol);
  } catch {
    return false;
  }
}
