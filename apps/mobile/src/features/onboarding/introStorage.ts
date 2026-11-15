import { secureKeyValue } from '../../services/secureKeyValue';

// The "intro seen" flag lives in the same store as the access token instead of
// pulling in another storage library.
const INTRO_SEEN_KEY = 'intro_seen_v1';

export const introStorage = {
  /** False when the flag cannot be read: showing the intro again is harmless. */
  async hasSeen(): Promise<boolean> {
    try {
      return (await secureKeyValue.get(INTRO_SEEN_KEY)) === '1';
    } catch {
      return false;
    }
  },

  async markSeen(): Promise<void> {
    try {
      await secureKeyValue.set(INTRO_SEEN_KEY, '1');
    } catch {
      // Not being able to persist the flag only means the intro shows once more.
    }
  },
} as const;
