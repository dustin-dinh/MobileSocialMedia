import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

import { clayMotion, useReducedMotion } from '../../theme/motion';

/** Opacity for content that replaces a skeleton: it fades in once `ready`; at once under reduced motion. */
export function useFadeIn(ready: boolean): Animated.Value {
  const opacity = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!ready) {
      return;
    }

    Animated.timing(opacity, {
      duration: reduced ? 0 : clayMotion.base,
      easing: clayMotion.easeOut,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [opacity, ready, reduced]);

  return opacity;
}
