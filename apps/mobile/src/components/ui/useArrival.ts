import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

import { clayMotion, useReducedMotion } from '../../theme/motion';

/**
 * Arrival motion of a layer inside a `Modal animationType="fade"`: while the
 * scrim fades in, the sheet or dialog rises `distance` px into place. Spread the
 * result on an `Animated.View` around the layer. The exit is the Modal's own
 * (shorter) fade. Under reduced motion nothing travels.
 */
export function useArrival(visible: boolean, distance = 24) {
  const progress = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!visible || reduced) {
      return;
    }

    progress.setValue(0);
    Animated.timing(progress, {
      duration: clayMotion.slow,
      easing: clayMotion.easeOut,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [progress, reduced, visible]);

  return {
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
  };
}
