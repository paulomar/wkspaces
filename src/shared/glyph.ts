import { isValidColor } from '../domain/colors';
import { resolveIcon, type ResolvedIcon, type ResolvedSymbol } from '../domain/icons';

/** Color of the OpenWorkspaces icon when no workspace is shown. */
export const APP_COLOR = '#0078D4';

/** Stroke paths on a 24x24 grid, drawn for OpenWorkspaces. */
const SYMBOL_PATHS: Record<ResolvedSymbol, string> = {
  generic:
    'M5.5 4h7A2.5 2.5 0 0 1 15 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4zM15 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2M19 8h1.5A1.5 1.5 0 0 1 22 9.5v7a1.5 1.5 0 0 1-1.5 1.5H19',
  home: 'M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6',
  work: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  heart: 'M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  book: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
  cart: 'M2 3h3l3 12h11l2-8H6.5M9 20.5h.01M18 20.5h.01',
  globe:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3.5 3.8 3.5 14.2 0 18M12 3c-3.5 3.8-3.5 14.2 0 18',
  chat: 'M3 4h18v12H9l-6 5z',
  money: 'M2 6h20v12H2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  game: 'M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM7 10v4M5 12h4M15.5 11h.01M18 13.5h.01',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  flask: 'M9 3h6M10 3v6L4 20h16L14 9V3',
  plane: 'M2 12l20-9-6 18-4-7z',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4M4.6 4.6l2.8 2.8M16.6 16.6l2.8 2.8M4.6 19.4l2.8-2.8M16.6 7.4l2.8-2.8',
};

const FONT = 'Segoe UI, Arial, Helvetica, sans-serif';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or near-black, whichever contrasts more with the fill (WCAG contrast ratio). */
export function inkFor(color: string): string {
  const l = luminance(color);
  const white = 1.05 / (l + 0.05);
  const dark = (l + 0.05) / (luminance('#1B1B1B') + 0.05);
  return white >= dark ? '#FFFFFF' : '#1B1B1B';
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Part of an icon on a 24x24 grid. */
type Shape =
  | { kind: 'square'; x: number; y: number; size: number; radius: number; opacity: number }
  | { kind: 'badge'; x: number; y: number; radius: number }
  | { kind: 'text'; value: string; x: number; y: number; size: number }
  | { kind: 'symbol'; path: string };

const APP_SHAPES: Shape[] = [
  { kind: 'square', x: 3, y: 3, size: 8, radius: 2, opacity: 1 },
  { kind: 'square', x: 13, y: 3, size: 8, radius: 2, opacity: 0.75 },
  { kind: 'square', x: 3, y: 13, size: 8, radius: 2, opacity: 0.75 },
  { kind: 'square', x: 13, y: 13, size: 8, radius: 2, opacity: 0.5 },
];

const BADGE_BORDER = { color: '#FFFFFF', width: 1.5 };
const SYMBOL = { offset: 4.2, scale: 0.65, width: 2.6 };
/** Distance from the middle of a capital letter to its baseline, relative to the font size. */
const TEXT_BASELINE = 0.35;

function iconShapes(icon: ResolvedIcon): Shape[] {
  if (icon.style === 'app') return APP_SHAPES;
  if (icon.style === 'badge') {
    if (icon.text === null) return APP_SHAPES;
    return [
      ...APP_SHAPES,
      { kind: 'badge', x: 16.5, y: 16.5, radius: 7 },
      { kind: 'text', value: icon.text, x: 16.5, y: 16.5, size: 10 },
    ];
  }
  return [
    { kind: 'square', x: 0, y: 0, size: 24, radius: 5, opacity: 1 },
    icon.symbol === undefined
      ? { kind: 'text', value: icon.text, x: 12, y: 12, size: 16 }
      : { kind: 'symbol', path: SYMBOL_PATHS[icon.symbol] },
  ];
}

function iconColors(rawColor: string): { fill: string; ink: string } {
  const fill = isValidColor(rawColor) ? rawColor.toUpperCase() : APP_COLOR;
  return { fill, ink: inkFor(fill) };
}

function shapeSvg(shape: Shape, fill: string, ink: string): string {
  switch (shape.kind) {
    case 'square':
      return (
        `<rect x="${shape.x}" y="${shape.y}" width="${shape.size}" height="${shape.size}" ` +
        `rx="${shape.radius}" fill="${fill}" fill-opacity="${shape.opacity}"/>`
      );
    case 'badge':
      return (
        `<circle cx="${shape.x}" cy="${shape.y}" r="${shape.radius}" fill="${fill}" ` +
        `stroke="${BADGE_BORDER.color}" stroke-width="${BADGE_BORDER.width}"/>`
      );
    case 'text':
      return (
        `<text x="${shape.x}" y="${shape.y}" dy="${TEXT_BASELINE}em" text-anchor="middle" ` +
        `font-family="${FONT}" font-weight="700" font-size="${shape.size}" ` +
        `fill="${ink}">${escapeXml(shape.value)}</text>`
      );
    case 'symbol':
      return (
        `<path d="${shape.path}" transform="translate(${SYMBOL.offset} ${SYMBOL.offset}) ` +
        `scale(${SYMBOL.scale})" fill="none" stroke="${ink}" stroke-width="${SYMBOL.width}" ` +
        `stroke-linecap="round" stroke-linejoin="round"/>`
      );
  }
}

/** SVG markup (24x24 viewBox) for a resolved icon in a color. */
export function iconSvg(icon: ResolvedIcon, rawColor: string): string {
  const { fill, ink } = iconColors(rawColor);
  const body = iconShapes(icon).map((shape) => shapeSvg(shape, fill, ink));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body.join('')}</svg>`;
}

/** Canvas operations used to draw icons (service workers cannot turn SVG into an image). */
export type IconCanvas = Pick<
  OffscreenCanvasRenderingContext2D,
  | 'beginPath'
  | 'roundRect'
  | 'arc'
  | 'fill'
  | 'stroke'
  | 'fillText'
  | 'save'
  | 'restore'
  | 'scale'
  | 'translate'
  | 'fillStyle'
  | 'strokeStyle'
  | 'globalAlpha'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
  | 'font'
  | 'textAlign'
>;

/** Draws the same icon as `iconSvg` on a square canvas of `size` pixels. */
export function drawIcon(
  ctx: IconCanvas,
  size: number,
  icon: ResolvedIcon,
  rawColor: string,
  createPath: (data: string) => Path2D,
): void {
  const { fill, ink } = iconColors(rawColor);
  ctx.scale(size / 24, size / 24);
  for (const shape of iconShapes(icon)) {
    ctx.save();
    ctx.fillStyle = shape.kind === 'text' ? ink : fill;
    if (shape.kind === 'square') {
      ctx.globalAlpha = shape.opacity;
      ctx.beginPath();
      ctx.roundRect(shape.x, shape.y, shape.size, shape.size, shape.radius);
      ctx.fill();
    } else if (shape.kind === 'badge') {
      ctx.strokeStyle = BADGE_BORDER.color;
      ctx.lineWidth = BADGE_BORDER.width;
      ctx.beginPath();
      ctx.arc(shape.x, shape.y, shape.radius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    } else if (shape.kind === 'text') {
      ctx.font = `700 ${shape.size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(shape.value, shape.x, shape.y + TEXT_BASELINE * shape.size);
    } else {
      ctx.translate(SYMBOL.offset, SYMBOL.offset);
      ctx.scale(SYMBOL.scale, SYMBOL.scale);
      ctx.strokeStyle = ink;
      ctx.lineWidth = SYMBOL.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(createPath(shape.path));
    }
    ctx.restore();
  }
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Data URL of a workspace's icon, usable as an image source or favicon. */
export function workspaceIconUrl(ws: {
  name: string;
  color: string;
  icon?: string | null;
}): string {
  return svgDataUrl(iconSvg(resolveIcon({ name: ws.name, icon: ws.icon ?? undefined }), ws.color));
}

/** The OpenWorkspaces icon in its default blue (unbound windows). */
export const APP_ICON_URL = svgDataUrl(iconSvg({ style: 'app' }, APP_COLOR));
