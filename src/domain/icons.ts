/**
 * Workspace icons. A workspace stores `icon?: string` with the grammar `<style>[:<glyph>]`:
 * - absent: never set (shown as the app icon; in sync it means "no information");
 * - `app`: the app icon drawn in the workspace color, chosen explicitly;
 * - `badge` / `badge:<C>`: the app icon with a letter or digit badge (no glyph = Automatic);
 * - `glyph` / `glyph:<C>` / `glyph:s:<symbol>`: a replacement icon (no glyph = Automatic).
 * `<C>` is one of A-Z or 0-9. Automatic uses the first letter or digit of the name.
 */

export const ICON_STYLES = ['app', 'badge', 'glyph'] as const;
export type IconStyle = (typeof ICON_STYLES)[number];

/** Letters and digits usable as a badge or replacement glyph. */
export const ICON_CHARS: readonly string[] = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];

/** Symbols the user can pick for a replacement icon. */
export const ICON_SYMBOLS = [
  'home',
  'work',
  'star',
  'heart',
  'code',
  'music',
  'book',
  'cart',
  'globe',
  'chat',
  'money',
  'game',
  'camera',
  'flask',
  'plane',
  'gear',
] as const;
export type IconSymbol = (typeof ICON_SYMBOLS)[number];

/** Drawn when a replacement icon is Automatic and the name has no letter or digit. */
export type ResolvedSymbol = IconSymbol | 'generic';

export type ResolvedIcon =
  | { style: 'app' }
  | { style: 'badge'; text: string | null }
  | { style: 'glyph'; text: string; symbol?: undefined }
  | { style: 'glyph'; symbol: ResolvedSymbol; text?: undefined };

const SYMBOL_PREFIX = 's:';

function isChar(value: string): boolean {
  return value.length === 1 && ICON_CHARS.includes(value);
}

function isSymbol(value: string): value is IconSymbol {
  return (ICON_SYMBOLS as readonly string[]).includes(value);
}

/** Splits a stored icon into its style and glyph (null = Automatic). Invalid values read as `app`. */
export function splitIcon(icon: string | undefined): { style: IconStyle; glyph: string | null } {
  const canonical = normalizeIcon(icon);
  if (canonical === undefined) return { style: 'app', glyph: null };
  const sep = canonical.indexOf(':');
  if (sep < 0) return { style: canonical as IconStyle, glyph: null };
  return { style: canonical.slice(0, sep) as IconStyle, glyph: canonical.slice(sep + 1) };
}

/** Builds the stored value for a style and glyph; returns undefined for the app icon. */
export function joinIcon(style: IconStyle, glyph: string | null): string | undefined {
  if (style === 'app') return undefined;
  return normalizeIcon(glyph === null ? style : `${style}:${glyph}`);
}

/**
 * Returns the value when it is a valid icon (`app` included), or undefined for anything else
 * (unknown values from newer versions or edited files are shown as the app icon).
 */
export function normalizeIcon(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (raw === 'app' || raw === 'badge' || raw === 'glyph') return raw;
  if (raw.startsWith('badge:')) {
    const glyph = raw.slice('badge:'.length);
    return isChar(glyph) ? raw : undefined;
  }
  if (raw.startsWith('glyph:')) {
    const glyph = raw.slice('glyph:'.length);
    if (isChar(glyph)) return raw;
    if (glyph.startsWith(SYMBOL_PREFIX) && isSymbol(glyph.slice(SYMBOL_PREFIX.length))) return raw;
    return undefined;
  }
  return undefined;
}

/** True when `raw` is a value the user may store (`app` included). */
export function isValidIcon(raw: string): boolean {
  return normalizeIcon(raw) !== undefined;
}

/** First letter or digit of the name, without accents and upper-cased; null when there is none. */
export function automaticGlyph(name: string): string | null {
  const folded = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const match = /[a-z0-9]/.exec(folded);
  return match ? match[0].toUpperCase() : null;
}

/** What to draw for a workspace. */
export function resolveIcon(ws: { name: string; icon?: string }): ResolvedIcon {
  const { style, glyph } = splitIcon(ws.icon);
  if (style === 'app') return { style };
  const value = glyph ?? automaticGlyph(ws.name);
  if (style === 'badge') return { style, text: value };
  if (value === null) return { style, symbol: 'generic' };
  if (value.startsWith(SYMBOL_PREFIX))
    return { style, symbol: value.slice(SYMBOL_PREFIX.length) as IconSymbol };
  return { style, text: value };
}

/** Stored glyph value for a symbol (`s:<symbol>`). */
export function symbolGlyph(symbol: IconSymbol): string {
  return SYMBOL_PREFIX + symbol;
}
