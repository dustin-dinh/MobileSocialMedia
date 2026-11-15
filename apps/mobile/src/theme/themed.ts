import type { ThemeName } from './palettes';
import { activeThemeName } from './themeStore';

/**
 * A module-level object that depends on the palette (a style sheet, a colour map), built once
 * per theme and read through getters, so `styles.card` during render is the active theme's.
 * The app remounts its tree when the theme changes (see `App.tsx`), so nothing keeps old values.
 * Keys are taken from the first build: `build` must return the same keys for every theme.
 */
export function themed<T extends object>(build: () => T): T {
  const cache: Partial<Record<ThemeName, T>> = {};
  const current = () => (cache[activeThemeName()] ??= build());
  const view = {} as T;

  for (const key of Object.keys(current()) as (keyof T)[]) {
    Object.defineProperty(view, key, { enumerable: true, get: () => current()[key] });
  }

  return view;
}
