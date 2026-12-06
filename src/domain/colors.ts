export const PRESET_COLORS = [
  '#0078D4',
  '#107C10',
  '#881798',
  '#D83B01',
  '#008272',
  '#E3008C',
  '#4F6BED',
  '#CA5010',
  '#038387',
  '#8764B8',
  '#C239B3',
  '#5C6BC0',
] as const;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isValidColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

/** Normalizes a color to upper-case `#RRGGBB`. Returns null when invalid. */
export function normalizeColor(value: string): string | null {
  return isValidColor(value) ? value.toUpperCase() : null;
}

/** Rotates through the preset palette based on how many workspaces already exist. */
export function defaultColorFor(existingCount: number): string {
  const index =
    ((existingCount % PRESET_COLORS.length) + PRESET_COLORS.length) % PRESET_COLORS.length;
  return PRESET_COLORS[index] as string;
}
