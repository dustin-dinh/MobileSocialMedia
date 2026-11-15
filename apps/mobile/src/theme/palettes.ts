/**
 * The app's one palette (design v2, "Bloom"): a neutral, slightly cool ground so
 * photographs carry the colour; one warm brand hue (rose) for actions and marks;
 * one cool accent (indigo) for links, hashtags, mentions and information; and a
 * rose-to-violet gradient kept for the brand mark, story rings and a few hero
 * moments. Tints of each hue carry areas (selected rows, pills). White blocks
 * sit on the ground with a soft shadow.
 * Every text colour reaches 4.5:1 on the surface it sits on.
 */
export interface ColorPalette {
  /** Page ground, behind lists and between blocks. */
  canvas: string;
  /** Blocks on the ground: posts, list rows, sheets. */
  surface: string;
  /** Same as surface; kept for older call sites. */
  surfaceHigh: string;
  /** One tone step off the ground: wells, pressed rows, neutral chips. */
  surfaceWell: string;
  /** 1px edges of cards and controls at rest. */
  border: string;
  /** Row rules inside lists, one step lighter than border. */
  rule: string;
  /** Borders of inputs and outlined buttons, one step darker than border. */
  control: string;
  text: string;
  textSecondary: string;
  /** Meta text: times, counts, labels. Still 4.5:1 on the ground. */
  caption: string;
  tabBarBg: string;
  tabBarIcon: string;
  tabBarIconActive: string;
  /** The brand hue: small marks only. */
  primary: string;
  primaryPressed: string;
  /** The hue as text or a small label on the ground (the fill itself is too dim on dark). */
  primaryText: string;
  /** Palest tint: selected rows, accent pills, request bar. */
  primarySoft: string;
  /** Mid tint: progress tracks, selected borders. */
  primaryTrack: string;
  /** Dark ink of the hue, for text on primarySoft. */
  primaryInk: string;
  onPrimary: string;
  liked: string;
  saved: string;
  success: string;
  error: string;
  errorPressed: string;
  /** Label on an `error` fill. */
  onError: string;
  errorBg: string;
  errorInk: string;
  warningBg: string;
  warningBorder: string;
  warningInk: string;
  /** Cool accent: links, hashtags, mentions, information. */
  accent: string;
  /** Palest accent tint, with accentInk as its text. */
  accentSoft: string;
  accentInk: string;
  successBg: string;
  /** Brand gradient stops (see `BrandGradient`): mark, story rings, hero moments. */
  gradientStart: string;
  gradientEnd: string;
  /** Scrim behind dialogs and sheets. */
  scrim: string;
}

export const palette: ColorPalette = {
  canvas: '#F5F4F8',
  surface: '#FFFFFF',
  surfaceHigh: '#FFFFFF',
  surfaceWell: '#EDEBF2',
  border: '#E7E4EE',
  rule: '#F0EEF5',
  control: '#C9C4D6',
  text: '#17151C',
  textSecondary: '#56515F',
  caption: '#6B6675',
  tabBarBg: '#FFFFFF',
  tabBarIcon: '#6B6675',
  tabBarIconActive: '#E0245E',
  primary: '#E0245E',
  primaryPressed: '#BE1A4D',
  primaryText: '#BE1A4D',
  primarySoft: '#FFF0F4',
  primaryTrack: '#FFD3E0',
  primaryInk: '#8F1239',
  onPrimary: '#FFFFFF',
  // A like is the brand hue, a save is ink.
  liked: '#E0245E',
  saved: '#17151C',
  success: '#15803D',
  error: '#DC2626',
  errorPressed: '#B91C1C',
  onError: '#FFFFFF',
  errorBg: '#FEECEC',
  errorInk: '#8A1A1A',
  warningBg: '#FFFBEB',
  warningBorder: '#FDE68A',
  warningInk: '#92400E',
  accent: '#4F46E5',
  accentSoft: '#EEF0FF',
  accentInk: '#3730A3',
  successBg: '#E8F7EE',
  gradientStart: '#F0326E',
  gradientEnd: '#8B5CF6',
  scrim: 'rgba(23, 21, 28, 0.5)',
};

/**
 * The dark theme: a slightly cool near-black ground, blocks one step lighter, the
 * same hues. `primary` keeps the light value because it is a fill under white
 * labels (white is also the ink on photos and video, so `onPrimary` cannot go
 * dark); where the hue is text it is `primaryText`. `error` is mostly text and
 * icons, so it is lightened and its fill takes a dark label (`onError`).
 * Contrast pairs are checked in `__tests__/paletteContrast.test.ts`.
 */
export const darkPalette: ColorPalette = {
  canvas: '#111015',
  surface: '#1B1A21',
  surfaceHigh: '#1B1A21',
  surfaceWell: '#27252E',
  border: '#302E38',
  rule: '#25232B',
  control: '#6B6777',
  text: '#F3F1F7',
  textSecondary: '#BBB6C6',
  caption: '#A39EAF',
  tabBarBg: '#1B1A21',
  tabBarIcon: '#A39EAF',
  tabBarIconActive: '#FF5C8A',
  primary: '#E0245E',
  primaryPressed: '#BE1A4D',
  primaryText: '#FF7FA3',
  primarySoft: '#3A1524',
  primaryTrack: '#6E2542',
  primaryInk: '#FFB6CA',
  onPrimary: '#FFFFFF',
  liked: '#FF5C8A',
  saved: '#F3F1F7',
  success: '#4ADE80',
  error: '#F87171',
  errorPressed: '#EF4444',
  onError: '#2B0A0A',
  errorBg: '#3B1619',
  errorInk: '#FFB8B8',
  warningBg: '#33280F',
  warningBorder: '#6B5418',
  warningInk: '#FCD34D',
  accent: '#A9ACFF',
  accentSoft: '#25264D',
  accentInk: '#CBCDFF',
  successBg: '#12301E',
  gradientStart: '#F0326E',
  gradientEnd: '#8B5CF6',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

export type ThemeName = 'light' | 'dark';

export const palettes: Record<ThemeName, ColorPalette> = { dark: darkPalette, light: palette };
