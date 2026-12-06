import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FALLBACK_IMPORT_NAME, siteName, suggestName, uniqueName } from '../../src/domain/import';

describe('siteName', () => {
  it.each([
    ['https://www.github.com/a', 'Github'],
    ['https://docs.google.com/x', 'Google'],
    ['https://bbc.co.uk/news', 'Bbc'],
    ['https://news.bbc.co.uk/', 'Bbc'],
    ['https://www.globo.com.br/', 'Globo'],
    ['https://example.de/', 'Example'],
    ['http://localhost:3000/', 'localhost'],
    ['http://192.168.0.1/admin', '192.168.0.1'],
    ['http://[::1]:8080/', '[::1]'],
  ])('%s -> %s', (url, expected) => {
    expect(siteName(url)).toBe(expected);
  });

  it('ignores non-web and invalid URLs', () => {
    expect(siteName('file:///C:/x.txt')).toBeNull();
    expect(siteName('edge://settings')).toBeNull();
    expect(siteName('not a url')).toBeNull();
  });
});

describe('suggestName', () => {
  it('uses the most frequent site, first seen on ties', () => {
    expect(
      suggestName(['https://github.com/a', 'https://example.org/', 'https://github.com/b'], []),
    ).toBe('Github');
    expect(suggestName(['https://b.com/', 'https://a.com/'], [])).toBe('B');
  });

  it('falls back when no site is recognized', () => {
    expect(suggestName([], [])).toBe(FALLBACK_IMPORT_NAME);
    expect(suggestName(['file:///x'], [FALLBACK_IMPORT_NAME])).toBe(`${FALLBACK_IMPORT_NAME} 2`);
  });

  it('is unique among taken names, case-insensitively', () => {
    expect(suggestName(['https://github.com/'], ['github', 'Github 2'])).toBe('Github 3');
  });

  it('never returns a taken name (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('Github', 'github 2', 'Imported workspace', 'X')),
        (taken) => {
          const lower = taken.map((t) => t.toLowerCase());
          return (
            !lower.includes(suggestName(['https://github.com/'], taken).toLowerCase()) &&
            !lower.includes(uniqueName('X', taken).toLowerCase())
          );
        },
      ),
    );
  });
});
