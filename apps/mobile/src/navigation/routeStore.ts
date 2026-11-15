import { useSyncExternalStore } from 'react';

import { navigationRef } from './navigationRef';

type ActiveRoute = { name: string; params?: object } | undefined;

let current: ActiveRoute;
const listeners = new Set<() => void>();

/** Wired to NavigationContainer's `onReady` and `onStateChange`. */
export function publishActiveRoute(): void {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined;

  current = route ? { name: route.name, params: route.params } : undefined;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/** The focused screen, for code outside the navigators (the desktop side navigation). */
export function useActiveRoute(): ActiveRoute {
  return useSyncExternalStore(subscribe, () => current);
}
