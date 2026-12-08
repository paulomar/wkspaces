import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../public/_locales/en/messages.json';
import ptBR from '../../public/_locales/pt_BR/messages.json';
import { formatBytes, formatMessage, t, tabCountLabel } from '../../src/shared/i18n';

type Messages = Record<
  string,
  { message: string; placeholders?: Record<string, { content: string }> }
>;

describe('locales', () => {
  it('pt_BR defines exactly the same keys as en', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort());
  });

  it('every message is non-empty and placeholders match in both locales', () => {
    for (const [key, entry] of Object.entries(en as Messages)) {
      const pt = (ptBR as Messages)[key]!;
      expect(entry.message.length).toBeGreaterThan(0);
      expect(pt.message.length).toBeGreaterThan(0);
      for (const name of Object.keys(entry.placeholders ?? {})) {
        expect(entry.message.toLowerCase()).toContain(`$${name}$`);
        expect(pt.message.toLowerCase()).toContain(`$${name}$`);
      }
    }
  });
});

describe('t()', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls back to English with substitutions when chrome.i18n is missing', () => {
    expect(t('tabCountMany', '3')).toBe('3 tabs');
    expect(t('moreOptions', 'Work')).toBe('More options for Work');
  });

  it('does not interpret $ patterns in substitutions', () => {
    expect(t('moreOptions', '$& $1')).toBe('More options for $& $1');
  });

  it('uses chrome.i18n when available', () => {
    vi.stubGlobal('chrome', {
      i18n: { getMessage: (key: string) => (key === 'close' ? 'Fechar' : '') },
    });
    expect(t('close')).toBe('Fechar');
    expect(t('cancel')).toBe('Cancel');
  });

  it('pluralizes tab counts', () => {
    expect(tabCountLabel(1)).toBe('1 tab');
    expect(tabCountLabel(0)).toBe('0 tabs');
  });

  it('formatMessage handles messages without placeholders', () => {
    expect(formatMessage({ message: 'Hi' }, ['x'])).toBe('Hi');
  });

  it('formats byte counts', () => {
    expect(formatBytes(512, 'en')).toBe('512 B');
    expect(formatBytes(2560, 'en')).toBe('2.5 kB');
    expect(formatBytes(1.25 * 1024 * 1024, 'en')).toBe('1.3 MB');
  });
});
