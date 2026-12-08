import en from '../../public/_locales/en/messages.json';

export type MessageKey = keyof typeof en;

interface MessageEntry {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

/** Resolves a message the way chrome.i18n does; used when the i18n API is unavailable (tests). */
export function formatMessage(entry: MessageEntry, substitutions: string[]): string {
  let text = entry.message;
  for (const [name, { content }] of Object.entries(entry.placeholders ?? {})) {
    const value = content.replace(/\$(\d)/g, (_, n: string) => substitutions[Number(n) - 1] ?? '');
    const token = new RegExp('\\$' + name + '\\$', 'gi');
    text = text.replace(token, () => value);
  }
  return text;
}

export function t(key: MessageKey, ...substitutions: string[]): string {
  const getMessage = globalThis.chrome?.i18n?.getMessage;
  if (typeof getMessage === 'function') {
    const value = getMessage(key, substitutions);
    if (value) return value;
  }
  return formatMessage(en[key] as MessageEntry, substitutions);
}

export function tabCountLabel(count: number): string {
  return count === 1 ? t('tabCountOne') : t('tabCountMany', String(count));
}

/** Formats a byte count for people: "512 B", "2.5 KB", "1.2 MB" (in the UI language). */
export function formatBytes(bytes: number, locale?: string): string {
  const units = [
    ['megabyte', 1024 * 1024],
    ['kilobyte', 1024],
  ] as const;
  for (const [unit, size] of units) {
    if (bytes >= size) {
      return new Intl.NumberFormat(locale, {
        style: 'unit',
        unit,
        unitDisplay: 'short',
        maximumFractionDigits: 1,
      }).format(bytes / size);
    }
  }
  return `${new Intl.NumberFormat(locale).format(bytes)} B`;
}
