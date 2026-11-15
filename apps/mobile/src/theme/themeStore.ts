import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

import { secureKeyValue } from '../services/secureKeyValue';
import type { ThemeName } from './palettes';

export type ThemePreference = 'system' | ThemeName;

const KEY = 'ms.theme';
const listeners = new Set<() => void>();

// Read synchronously (localStorage on web, the sync Keychain / Keystore read on native) so the
// first frame is already in the saved theme.
function readSaved(): ThemePreference {
  try {
    const saved = Platform.OS === 'web' ? localStorage.getItem(KEY) : SecureStore.getItem(KEY);

    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

// Native: keyboards, alerts and pickers follow the choice too. The web build has no such call.
function applyToPlatform(): void {
  if (Platform.OS !== 'web') {
    Appearance.setColorScheme?.(preference === 'system' ? 'unspecified' : preference);
  }
}

function resolve(): ThemeName {
  return preference === 'system'
    ? Appearance.getColorScheme() === 'dark'
      ? 'dark'
      : 'light'
    : preference;
}

function refresh(): void {
  active = resolve();
  // Hooks compare their own snapshot, so an unchanged theme re-renders nothing.
  listeners.forEach((listener) => listener());
}

let preference = readSaved();

applyToPlatform();

let active = resolve();

// The device switched (or the browser's prefers-color-scheme did): only matters on 'system'.
Appearance.addChangeListener(refresh);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/** The theme being drawn right now: what `clayColors` and `themed` read. */
export function activeThemeName(): ThemeName {
  return active;
}

export function themePreference(): ThemePreference {
  return preference;
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  applyToPlatform();
  void secureKeyValue.set(KEY, next).catch(() => undefined);
  refresh();
}

/** The user's choice, for the settings row. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, themePreference, themePreference);
}

/** Re-renders the caller when the drawn theme changes. */
export function useThemeName(): ThemeName {
  return useSyncExternalStore(subscribe, activeThemeName, activeThemeName);
}
