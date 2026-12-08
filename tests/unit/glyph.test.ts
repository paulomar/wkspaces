import { describe, expect, it } from 'vitest';
import { ICON_SYMBOLS } from '../../src/domain/icons';
import {
  APP_COLOR,
  APP_ICON_URL,
  iconSvg,
  inkFor,
  svgDataUrl,
  workspaceIconUrl,
} from '../../src/ui/glyph';

describe('inkFor', () => {
  it('uses white on dark fills and near-black on light fills', () => {
    expect(inkFor('#0078D4')).toBe('#FFFFFF');
    expect(inkFor('#881798')).toBe('#FFFFFF');
    expect(inkFor('#FFEB3B')).toBe('#1B1B1B');
    expect(inkFor('#FFFFFF')).toBe('#1B1B1B');
  });
});

describe('iconSvg', () => {
  it('draws the app icon in the workspace color', () => {
    const svg = iconSvg({ style: 'app' }, '#107c10');
    expect(svg.match(/<rect /g)).toHaveLength(4);
    expect(svg).toContain('fill="#107C10"');
    expect(svg).not.toContain('<text');
  });

  it('adds a badge with the letter, or none without a letter', () => {
    const svg = iconSvg({ style: 'badge', text: 'W' }, '#D83B01');
    expect(svg).toContain('<circle');
    expect(svg).toContain('>W</text>');
    const none = iconSvg({ style: 'badge', text: null }, '#D83B01');
    expect(none).not.toContain('<circle');
    expect(none.match(/<rect /g)).toHaveLength(4);
  });

  it('draws replacement letters and every symbol', () => {
    expect(iconSvg({ style: 'glyph', text: '7' }, '#008272')).toContain('>7</text>');
    for (const symbol of [...ICON_SYMBOLS, 'generic' as const]) {
      const svg = iconSvg({ style: 'glyph', symbol }, '#008272');
      expect(svg).toMatch(/<path d="M[^"]+"/);
    }
  });

  it('escapes text and falls back to the app color for invalid colors', () => {
    const svg = iconSvg({ style: 'glyph', text: '<&>' }, 'red" onload="x');
    expect(svg).toContain('&#60;&#38;&#62;');
    expect(svg).toContain(`fill="${APP_COLOR}"`);
    expect(svg).not.toContain('onload');
  });
});

describe('icon URLs', () => {
  it('builds data URLs from a workspace', () => {
    const url = workspaceIconUrl({ name: 'Música', color: '#881798', icon: 'glyph' });
    expect(url.startsWith('data:image/svg+xml,')).toBe(true);
    expect(decodeURIComponent(url)).toContain('>M</text>');
    expect(workspaceIconUrl({ name: 'X', color: '#881798', icon: null })).toBe(
      svgDataUrl(iconSvg({ style: 'app' }, '#881798')),
    );
    expect(decodeURIComponent(APP_ICON_URL)).toContain(APP_COLOR);
  });
});
