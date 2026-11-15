import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small persistent key-value store: the platform's secure storage on Android and iOS
 * (Keychain / Keystore). `expo-secure-store` has no web implementation, so the web build
 * keeps the value in the browser's `localStorage` (this site's origin only) and falls back
 * to memory when the browser refuses storage (private windows): the session then lasts
 * until the tab closes instead of failing to sign in.
 */
const memory = new Map<string, string>();

function webStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const secureKeyValue = {
  async delete(key: string): Promise<void> {
    if (Platform.OS !== 'web') {
      return SecureStore.deleteItemAsync(key);
    }

    memory.delete(key);
    try {
      webStorage()?.removeItem(key);
    } catch {
      // Nothing stored, nothing to remove.
    }

    return undefined;
  },

  async get(key: string): Promise<string | null> {
    if (Platform.OS !== 'web') {
      return SecureStore.getItemAsync(key);
    }

    try {
      return webStorage()?.getItem(key) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },

  async set(key: string, value: string): Promise<void> {
    if (Platform.OS !== 'web') {
      return SecureStore.setItemAsync(key, value);
    }

    memory.set(key, value);
    try {
      webStorage()?.setItem(key, value);
    } catch {
      // Kept in memory above.
    }

    return undefined;
  },
} as const;
