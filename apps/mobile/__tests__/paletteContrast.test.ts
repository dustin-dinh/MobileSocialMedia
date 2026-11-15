import { palettes, type ColorPalette } from '../src/theme/palettes';

type Key = keyof ColorPalette;

/** WCAG 2 relative luminance of a `#RRGGBB` colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return (hi + 0.05) / (lo + 0.05);
}

const GROUNDS: Key[] = ['canvas', 'surface', 'surfaceWell'];
// Ink on the ground it sits on: body text needs 4.5:1 in every theme.
const TEXT_PAIRS: Array<[Key, Key]> = [
  ...(['text', 'textSecondary', 'caption', 'primaryText', 'accent'] as Key[]).flatMap((ink) =>
    GROUNDS.map((ground): [Key, Key] => [ink, ground]),
  ),
  ['primaryInk', 'primarySoft'],
  ['accentInk', 'accentSoft'],
  ['errorInk', 'errorBg'],
  ['warningInk', 'warningBg'],
  ['onPrimary', 'primary'],
  ['onPrimary', 'primaryPressed'],
  ['onError', 'error'],
  ['onError', 'errorPressed'],
  ['error', 'surface'],
  ['text', 'successBg'],
];
// Marks and icons (not text) need 3:1.
const MARK_PAIRS: Array<[Key, Key]> = [
  ['primary', 'canvas'],
  ['primary', 'surface'],
  ['liked', 'surface'],
  ['success', 'surface'],
  ['tabBarIcon', 'tabBarBg'],
  ['tabBarIconActive', 'tabBarBg'],
];

describe.each(Object.entries(palettes))('%s palette', (_name, colors) => {
  it('has the same keys as the light palette', () => {
    expect(Object.keys(colors).sort()).toEqual(Object.keys(palettes.light).sort());
  });

  it.each(TEXT_PAIRS)('%s on %s reaches 4.5:1', (ink, ground) => {
    expect(contrast(colors[ink], colors[ground])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(MARK_PAIRS)('%s on %s reaches 3:1', (ink, ground) => {
    expect(contrast(colors[ink], colors[ground])).toBeGreaterThanOrEqual(3);
  });
});
