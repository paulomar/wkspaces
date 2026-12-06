/** Pure helpers for importing open windows as workspaces. */

export const FALLBACK_IMPORT_NAME = 'Imported workspace';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
/** Generic second-level labels used under country-code TLDs (co.uk, com.br, ...). */
const GENERIC_SECOND_LEVEL = new Set([
  'co',
  'com',
  'net',
  'org',
  'gov',
  'edu',
  'ac',
  'or',
  'ne',
  'go',
]);

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Human site name of a web URL ("https://www.github.com/x" -> "Github"), or null. */
export function siteName(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.replace(/^www\./, '');
  if (!host) return null;
  if (IPV4.test(host) || host.startsWith('[') || !host.includes('.')) return host;
  const labels = host.split('.');
  const tld = labels[labels.length - 1] as string;
  const second = labels[labels.length - 2] as string;
  const ccSecondLevel = tld.length === 2 && GENERIC_SECOND_LEVEL.has(second) && labels.length >= 3;
  const name = ccSecondLevel ? (labels[labels.length - 3] as string) : second;
  return capitalize(name);
}

/** Makes `name` unique among `taken` (case-insensitive) by appending " 2", " 3", ... */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.toLocaleLowerCase()));
  if (!used.has(name.toLocaleLowerCase())) return name;
  for (let i = 2; ; i++) {
    const candidate = `${name} ${i}`;
    if (!used.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

/** Suggested workspace name: the most frequent site (ties: first seen), unique among `taken`. */
export function suggestName(urls: readonly string[], taken: Iterable<string>): string {
  const counts = new Map<string, number>();
  for (const url of urls) {
    const name = siteName(url);
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [name, count] of counts) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return uniqueName(best ?? FALLBACK_IMPORT_NAME, taken);
}
