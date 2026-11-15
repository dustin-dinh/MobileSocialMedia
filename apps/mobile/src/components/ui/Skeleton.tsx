import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { clayColors } from '../../theme/colors';
import { clayMotion, useReducedMotion } from '../../theme/motion';
import { clayRadii } from '../../theme/spacing';
import { themed } from '../../theme/themed';

type SkeletonProps = {
  /** `true` for a circle (avatars); give `width` only. */
  circle?: boolean;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  width?: DimensionValue;
};

/**
 * A grey placeholder that breathes while content loads. Build loading states
 * from these in the shape of the real content, so nothing jumps when it arrives.
 * Still under reduced motion.
 */
export function Skeleton({ circle = false, height = 14, radius = clayRadii.small, style, width = '100%' }: SkeletonProps) {
  const opacity = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      return undefined;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { duration: 700, easing: clayMotion.easeInOut, toValue: 0.45, useNativeDriver: true }),
        Animated.timing(opacity, { duration: 700, easing: clayMotion.easeInOut, toValue: 1, useNativeDriver: true }),
      ]),
    );

    loop.start();

    return () => loop.stop();
  }, [opacity, reduced]);

  return (
    <Animated.View
      // Decorative: the screen announces loading once, not per block.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.block,
        circle
          ? { aspectRatio: 1, borderRadius: clayRadii.pill, opacity, width }
          : { borderRadius: radius, height, opacity, width },
        style,
      ]}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  block: {
    backgroundColor: clayColors.surfaceWell,
  },
}));
