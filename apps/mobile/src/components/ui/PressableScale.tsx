import { useRef } from 'react';
import {
  Animated,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { clayMotion, useReducedMotion } from '../../theme/motion';

type PressableScaleProps = PressableProps & {
  /** Style of the animated wrapper (layout: flex, margins, width). */
  containerStyle?: StyleProp<ViewStyle>;
  /** Scale while pressed; defaults to the shared press scale. */
  pressedScale?: number;
};

/**
 * A Pressable that shrinks slightly while pressed and springs back: the touch
 * feedback for cards, tiles and icon buttons. It scales with a transform, so
 * nothing around it moves. Skipped when the system asks for reduced motion.
 */
export function PressableScale({
  containerStyle,
  onPressIn,
  onPressOut,
  pressedScale = clayMotion.pressScale,
  ...props
}: PressableScaleProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();

  const handlePressIn = (event: GestureResponderEvent) => {
    if (!reduced && !props.disabled) {
      Animated.timing(scale, {
        duration: clayMotion.fast,
        easing: clayMotion.easeOut,
        toValue: pressedScale,
        useNativeDriver: true,
      }).start();
    }
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    Animated.spring(scale, { friction: 6, tension: 120, toValue: 1, useNativeDriver: true }).start();
    onPressOut?.(event);
  };

  return (
    <Animated.View style={[containerStyle, { transform: [{ scale }] }]}>
      <Pressable {...props} onPressIn={handlePressIn} onPressOut={handlePressOut} />
    </Animated.View>
  );
}
