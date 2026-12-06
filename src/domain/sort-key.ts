/**
 * Fractional indexing: keys are base-36 fractions ("0.xyz") written without the "0." prefix.
 * Keys never end with "0", so a key strictly between any two distinct keys always exists.
 * This lets two devices reorder independently and still merge without renumbering.
 */
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

function digitValue(char: string): number {
  const value = DIGITS.indexOf(char);
  if (value < 0) throw new Error(`Invalid sort key digit: ${char}`);
  return value;
}

export function isValidSortKey(key: string): boolean {
  return key.length > 0 && !key.endsWith('0') && [...key].every((c) => DIGITS.includes(c));
}

function midpoint(a: string, b: string | null): string {
  let prefix = '';
  for (let i = 0; ; i++) {
    const da = i < a.length ? digitValue(a[i] as string) : 0;
    const db = b !== null && i < b.length ? digitValue(b[i] as string) : BASE;
    if (da === db) {
      prefix += DIGITS[da];
      continue;
    }
    if (db - da > 1) {
      return prefix + DIGITS[Math.floor((da + db) / 2)];
    }
    // Adjacent digits: keep a's digit and find a key above the rest of a (unbounded above).
    return prefix + DIGITS[da] + midpoint(a.slice(i + 1), null);
  }
}

/** Returns a key strictly between `before` and `after` (either may be null = open end). */
export function keyBetween(before: string | null, after: string | null): string {
  if (before !== null && after !== null && before >= after) {
    throw new Error(`keyBetween: "${before}" must be lower than "${after}"`);
  }
  return midpoint(before ?? '', after);
}

/** Generates `count` ascending keys after `last` (or from the start). */
export function keysAfter(last: string | null, count: number): string[] {
  const keys: string[] = [];
  let previous = last;
  for (let i = 0; i < count; i++) {
    previous = keyBetween(previous, null);
    keys.push(previous);
  }
  return keys;
}
