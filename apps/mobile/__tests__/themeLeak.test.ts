/* eslint-disable @typescript-eslint/no-require-imports */
import fs from 'fs';
import path from 'path';

/**
 * Guard for dark mode: a module that reads `clayColors` (or anything built with `themed`) while
 * it loads, outside a `themed(...)` build, keeps the launch theme's value for ever. Every source
 * file is loaded with a recording `themed`; such reads are reported with the line they come from.
 */
const state = { depth: 0, leaks: [] as string[], loading: false };

(global as any).__themeLeak = state;

jest.mock('../src/theme/themed', () => ({
  themed: (build: () => Record<string, unknown>) => {
    const leak = (global as any).__themeLeak;

    leak.depth += 1;

    try {
      const built = build();
      const view = {};

      for (const key of Object.keys(built)) {
        Object.defineProperty(view, key, {
          enumerable: true,
          get() {
            if (leak.loading && leak.depth === 0) {
              const frame = (new Error().stack ?? '').split('\n')[2] ?? '';

              leak.leaks.push(`${key} ${frame.trim()}`);
            }

            return built[key];
          },
        });
      }

      return view;
    } finally {
      leak.depth -= 1;
    }
  },
}));

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      return sources(full);
    }

    return /\.tsx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) ? [full] : [];
  });
}

it('no module reads themed values at import time outside themed()', () => {
  state.loading = true;

  for (const file of sources(path.join(__dirname, '..', 'src'))) {
    try {
      require(file);
    } catch {
      // A module that cannot load under Jest (native-only) is not this test's concern.
    }
  }

  state.loading = false;

  expect([...new Set(state.leaks)]).toEqual([]);
});
