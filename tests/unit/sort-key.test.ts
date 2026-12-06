import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isValidSortKey, keyBetween, keysAfter } from '../../src/domain/sort-key';

describe('sort keys', () => {
  it('creates a key in an empty list', () => {
    expect(keyBetween(null, null)).toBe('i');
  });

  it('creates keys before, after and between', () => {
    expect(keyBetween(null, 'i') < 'i').toBe(true);
    expect(keyBetween('i', null) > 'i').toBe(true);
    const mid = keyBetween('1', '2');
    expect(mid > '1' && mid < '2').toBe(true);
  });

  it('handles adjacent digits by extending the key', () => {
    const key = keyBetween('a', 'b');
    expect(key > 'a' && key < 'b').toBe(true);
    expect(isValidSortKey(key)).toBe(true);
  });

  it('rejects inverted bounds and invalid digits', () => {
    expect(() => keyBetween('b', 'a')).toThrow();
    expect(() => keyBetween('a', 'a')).toThrow();
    expect(() => keyBetween('A', null)).toThrow(/Invalid sort key digit/);
  });

  it('validates key format', () => {
    expect(isValidSortKey('i')).toBe(true);
    expect(isValidSortKey('')).toBe(false);
    expect(isValidSortKey('i0')).toBe(false);
    expect(isValidSortKey('I')).toBe(false);
  });

  it('generates ascending keys after a key', () => {
    const keys = keysAfter('i', 5);
    expect([...keys].sort()).toEqual(keys);
    expect(keys[0]! > 'i').toBe(true);
  });

  it('always produces a valid key strictly between any two valid keys (property)', () => {
    const keyArb = fc
      .array(fc.constantFrom(...'0123456789abcdefghijklmnopqrstuvwxyz'), {
        minLength: 1,
        maxLength: 6,
      })
      .map((chars) => chars.join(''))
      .filter(isValidSortKey);
    fc.assert(
      fc.property(keyArb, keyArb, (a, b) => {
        fc.pre(a !== b);
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const key = keyBetween(lo, hi);
        return key > lo && key < hi && isValidSortKey(key);
      }),
    );
  });

  it('supports repeated insertion at the same position (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 60 }), (choices) => {
        let lo: string | null = null;
        let hi: string | null = null;
        for (const goLow of choices) {
          const key = keyBetween(lo, hi);
          if (goLow) hi = key;
          else lo = key;
        }
        const key = keyBetween(lo, hi);
        return (lo === null || key > lo) && (hi === null || key < hi);
      }),
    );
  });
});
