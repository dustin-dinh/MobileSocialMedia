import { Platform } from 'react-native';

import { clayColors } from './colors';
import { activeThemeName } from './themeStore';

/**
 * Web only: the parts of the page the components do not draw (text selection,
 * the caret, the keyboard focus ring, scrollbars, the page behind the app) take
 * the palette instead of browser defaults. Text fields show focus with their own
 * border, so the browser's focus box is removed there.
 * Called at launch and again when the theme changes: it rewrites the same style element.
 */
export function installWebGlobalStyles(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return;
  }

  let style = document.getElementById('ms-global');

  if (!style) {
    style = document.createElement('style');
    style.id = 'ms-global';
    document.head.appendChild(style);
  }

  // Native form controls, scrollbars and autofill follow `color-scheme`.
  document.documentElement.style.colorScheme = activeThemeName();
  document.documentElement.style.backgroundColor = clayColors.canvas;
  style.textContent = `
    ::selection { background: ${clayColors.primaryTrack}; color: ${clayColors.text}; }
    html { caret-color: ${clayColors.primary}; scrollbar-color: ${clayColors.control} transparent; }
    body { background-color: ${clayColors.canvas}; }
    * { scrollbar-width: thin; }
    :focus-visible { outline: 2px solid ${clayColors.primaryText}; outline-offset: 2px; }
    input:focus-visible, textarea:focus-visible { outline: none; }
  `;
}
