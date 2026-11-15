import { ColorPalette, palettes } from './palettes';
import { themed } from './themed';
import { activeThemeName } from './themeStore';

export const googleBrandColors = {
  blue: '#4285F4',
  green: '#34A853',
  red: '#EA4335',
  yellow: '#FBBC05',
} as const;

/**
 * The active palette, read live: `clayColors.text` during render is the current theme's value.
 * At module level wrap whatever reads it in `themed(...)`, or it stays in the theme of the launch.
 */
export const clayColors: ColorPalette = themed(() => palettes[activeThemeName()]);

export type ClayColors = ColorPalette;

