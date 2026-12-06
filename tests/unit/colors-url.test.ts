import { describe, expect, it } from 'vitest';
import {
  PRESET_COLORS,
  defaultColorFor,
  isValidColor,
  normalizeColor,
} from '../../src/domain/colors';
import { isSyncableUrl } from '../../src/domain/url';

describe('colors', () => {
  it('has 12 valid presets', () => {
    expect(PRESET_COLORS).toHaveLength(12);
    expect(PRESET_COLORS.every(isValidColor)).toBe(true);
  });

  it('rotates default colors', () => {
    expect(defaultColorFor(0)).toBe(PRESET_COLORS[0]);
    expect(defaultColorFor(12)).toBe(PRESET_COLORS[0]);
    expect(defaultColorFor(13)).toBe(PRESET_COLORS[1]);
    expect(defaultColorFor(-1)).toBe(PRESET_COLORS[11]);
  });

  it('normalizes and validates colors', () => {
    expect(normalizeColor('#123abc')).toBe('#123ABC');
    expect(normalizeColor('123abc')).toBeNull();
    expect(normalizeColor('#12345')).toBeNull();
    expect(normalizeColor('red')).toBeNull();
  });
});

describe('isSyncableUrl', () => {
  const origin = 'chrome-extension://abc/';
  it.each([
    ['https://a.test/', true],
    ['http://a.test/x?y=1', true],
    ['file:///C:/notes.txt', true],
    ['chrome://newtab/', false],
    ['edge://settings', false],
    ['brave://rewards', false],
    ['about:blank', false],
    ['chrome-extension://abc/launcher.html', false],
    ['javascript:alert(1)', false],
    ['not a url', false],
    ['', false],
  ])('%s -> %s', (url, expected) => {
    expect(isSyncableUrl(url, origin)).toBe(expected);
  });

  it('handles nullish input', () => {
    expect(isSyncableUrl(undefined)).toBe(false);
    expect(isSyncableUrl(null)).toBe(false);
  });
});
