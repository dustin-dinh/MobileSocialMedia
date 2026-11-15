import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing } from 'react-native';

/**
 * Motion tokens (design v2). Short for feedback, longer for layers that travel;
 * things leave faster than they arrive. All animation uses transform and opacity
 * with the native driver.
 */
export const clayMotion = {
  /** Press feedback, toggles. */
  fast: 120,
  /** Fades, small moves. */
  base: 200,
  /** Sheets, dialogs, page-level changes. */
  slow: 320,
  /** Scale of a pressed control. */
  pressScale: 0.97,
  easeOut: Easing.out(Easing.cubic),
  easeInOut: Easing.inOut(Easing.cubic),
} as const;

/** True when the person asked the system for less motion: skip non-essential animation. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;

    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) {
        setReduced(value);
      }
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}
