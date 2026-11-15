import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { ClayText, type ClayTextVariant } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayDimensions } from '../../../theme/spacing';

type AuthLinkProps = {
  accessibilityLabel?: string;
  /** Text colour at rest. */
  color?: string;
  disabled?: boolean;
  /** Drawn before the label (the back caret). */
  icon?: ReactNode;
  label: string;
  onPress: () => void;
  role?: 'button' | 'link';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  variant?: ClayTextVariant;
};

/** A text link with a full-size touch target; under a mouse (web) the label is underlined. */
export function AuthLink({
  accessibilityLabel,
  color = clayColors.primaryInk,
  disabled = false,
  icon,
  label,
  onPress,
  role = 'button',
  style,
  textStyle,
  variant = 'button',
}: AuthLinkProps) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole={role}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={[styles.target, style]}
    >
      {(state) => (
        <>
          {icon}
          <ClayText style={[{ color }, isHovered(state) && styles.hovered, textStyle]} variant={variant}>
            {label}
          </ClayText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hovered: {
    textDecorationLine: 'underline',
  },
  target: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
  },
});
