import { describe, expect, it } from 'vitest';
import { ICON_SYMBOLS, type ResolvedIcon } from '../../src/domain/icons';
import {
  APP_COLOR,
  APP_ICON_URL,
  drawIcon,
  iconSvg,
  inkFor,
  svgDataUrl,
  workspaceIconUrl,
} from '../../src/shared/glyph';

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

describe('drawIcon', () => {
  /** Records what is drawn, with the style in effect. */
  function draw(icon: ResolvedIcon, color: string) {
    const log: string[] = [];
    const ctx = {
      globalAlpha: 1,
      beginPath: () => undefined,
      save: () => undefined,
      restore: () => void (ctx.globalAlpha = 1),
      translate: () => undefined,
      scale: (x: number) => log.push(`scale ${x}`),
      roundRect: (...args: number[]) => log.push(`rect ${args.join(' ')} @${ctx.globalAlpha}`),
      arc: (x: number, y: number, r: number) => log.push(`circle ${x} ${y} ${r}`),
      fill: () => log.push(`fill ${ctx.fillStyle}`),
      stroke: (path?: string) => log.push(`stroke ${ctx.strokeStyle} ${path ?? ''}`.trim()),
      fillText: (text: string, x: number, y: number) =>
        log.push(`text ${text} ${x} ${y} ${ctx.fillStyle}`),
    } as Record<string, unknown>;
    drawIcon(ctx as never, 48, icon, color, (data) => data as never);
    return log;
  }

  it('draws the four squares of the app icon', () => {
    expect(draw({ style: 'app' }, '#107c10')).toEqual([
      'scale 2',
      'rect 3 3 8 8 2 @1',
      'fill #107C10',
      'rect 13 3 8 8 2 @0.75',
      'fill #107C10',
      'rect 3 13 8 8 2 @0.75',
      'fill #107C10',
      'rect 13 13 8 8 2 @0.5',
      'fill #107C10',
    ]);
  });

  it('adds the badge with its letter', () => {
    const log = draw({ style: 'badge', text: 'W' }, '#FFEB3B');
    expect(log.slice(-4)).toEqual([
      'circle 16.5 16.5 7',
      'fill #FFEB3B',
      'stroke #FFFFFF',
      'text W 16.5 20 #1B1B1B',
    ]);
  });

  it('draws replacement letters and symbols on a square', () => {
    expect(draw({ style: 'glyph', text: '7' }, '#008272').slice(1)).toEqual([
      'rect 0 0 24 24 5 @1',
      'fill #008272',
      'text 7 12 17.6 #FFFFFF',
    ]);
    expect(draw({ style: 'glyph', symbol: 'home' }, '#008272').at(-1)).toMatch(/^stroke #FFFFFF M/);
  });
});
