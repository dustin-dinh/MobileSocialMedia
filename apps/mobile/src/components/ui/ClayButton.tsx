import React from 'react';
import { ActivityIndicator, StyleSheet, View, ViewStyle, StyleProp, TextStyle } from 'react-native';
import { getClayBoxShadow } from '../../theme/clay';
import { clayColors } from '../../theme/colors';
import { isHovered } from '../../theme/layout';
import { clayRadii, claySpacing } from '../../theme/spacing';
import { ClayText } from './ClayText';
import { PressableScale } from './PressableScale';
import { themed } from '../../theme/themed';

/**
 * primary: the brand hue, one per screen. tonal: the hue's pale tint with its
 * dark ink, for an action repeated down a list (Follow). secondary: white with
 * a 1px edge. ghost: text only. destructive: the pale negative pair, for an
 * entry point to something destructive. danger: solid red, for the final
 * confirmation of it. pill: a white rounded chip.
 */
export type ClayButtonVariant =
  | 'primary'
  | 'tonal'
  | 'secondary'
  | 'ghost'
  | 'destructive'
  | 'danger'
  | 'pill';

export type ClayButtonProps = {
  accessibilityLabel: string;
  variant?: ClayButtonVariant;
  label?: string;
  title?: string;
  /** sm 36 (its touch area reaches 44), md 44, lg 52. */
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  isLoading?: boolean;
  loading?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  children?: React.ReactNode;
};

// Each variant: its look at rest, under a pointer or a finger, and its ink.
const VARIANTS = themed<Record<ClayButtonVariant, { rest: ViewStyle; active: ViewStyle; ink: string }>>(() => ({
  primary: {
    rest: { backgroundColor: clayColors.primary },
    active: { backgroundColor: clayColors.primaryPressed },
    ink: clayColors.onPrimary,
  },
  tonal: {
    rest: { backgroundColor: clayColors.primarySoft },
    active: { backgroundColor: clayColors.primaryTrack },
    ink: clayColors.primaryInk,
  },
  secondary: {
    rest: { backgroundColor: clayColors.surfaceHigh, borderColor: clayColors.control, borderWidth: 1 },
    active: { backgroundColor: clayColors.surfaceWell },
    ink: clayColors.text,
  },
  ghost: {
    rest: { backgroundColor: 'transparent' },
    active: { backgroundColor: clayColors.surfaceWell },
    // `primary` as text only passes on white; a ghost button also sits on the ground.
    ink: clayColors.primaryText,
  },
  destructive: {
    rest: { backgroundColor: clayColors.errorBg },
    active: { backgroundColor: clayColors.errorBg, opacity: 0.8 },
    ink: clayColors.errorInk,
  },
  danger: {
    rest: { backgroundColor: clayColors.error },
    active: { backgroundColor: clayColors.errorPressed },
    ink: clayColors.onError,
  },
  pill: {
    rest: {
      backgroundColor: clayColors.surfaceHigh,
      borderColor: clayColors.control,
      borderRadius: clayRadii.pill,
      borderWidth: 1,
    },
    active: { backgroundColor: clayColors.surfaceWell },
    ink: clayColors.text,
  },
}));

// A 36px button still takes touches over 44px (native; the web build is pointer-first).
const SM_HIT_SLOP = { bottom: 4, top: 4 };

export function ClayButton({
  accessibilityLabel,
  variant = 'primary',
  label,
  title,
  size = 'md',
  icon,
  isLoading = false,
  loading = false,
  disabled = false,
  onPress,
  style,
  labelStyle,
  children,
}: ClayButtonProps) {
  // Plain-text children are a label too: raw strings cannot render outside a Text.
  const textChild = typeof children === 'string' ? children : undefined;
  const buttonText = label || title || textChild;
  const isButtonLoading = isLoading || loading;
  const isDisabled = disabled || isButtonLoading;
  // Disabled stays legible: a grey well with caption text, never faded brand colour.
  const looksDisabled = isDisabled && !isButtonLoading;
  const tone = VARIANTS[variant];
  const ink = looksDisabled ? clayColors.caption : tone.ink;

  const content = (
    <>
      {icon}
      {buttonText ? (
        <ClayText
          variant="button"
          style={[size === 'sm' && styles.labelSm, { color: ink }, labelStyle]}
        >
          {buttonText}
        </ClayText>
      ) : null}
      {textChild === undefined ? children : null}
    </>
  );

  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ busy: isButtonLoading, disabled: isDisabled }}
      disabled={isDisabled}
      hitSlop={size === 'sm' ? SM_HIT_SLOP : undefined}
      onPress={onPress}
      style={(state) => [
        styles.base,
        size === 'sm' && styles.sizeSm,
        size === 'lg' && styles.sizeLg,
        tone.rest,
        // The main action lifts off the page; small ones in rows stay flat.
        variant === 'primary' && size !== 'sm' && !isDisabled && !state.pressed && styles.primaryLift,
        // A mouse hover (web) shows the pressed tone; a press also scales.
        (state.pressed || isHovered(state)) && !isDisabled && tone.active,
        looksDisabled && (variant === 'ghost' ? null : styles.disabled),
        style,
      ]}
    >
      {isButtonLoading ? (
        // The label keeps its place (hidden) so the button does not change width while it works.
        <>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.contentHidden}
          >
            {content}
          </View>
          <ActivityIndicator color={ink} size="small" style={StyleSheet.absoluteFill} />
        </>
      ) : (
        content
      )}
    </PressableScale>
  );
}

const styles = themed(() => StyleSheet.create({
  base: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: claySpacing.sm,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: claySpacing.lg,
  },
  contentHidden: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm,
    opacity: 0,
  },
  disabled: {
    backgroundColor: clayColors.surfaceWell,
    borderColor: clayColors.surfaceWell,
  },
  labelSm: {
    fontSize: 14,
  },
  primaryLift: {
    boxShadow: getClayBoxShadow('raisedPrimary'),
  },
  sizeLg: {
    minHeight: 52,
    paddingHorizontal: claySpacing.xl,
  },
  sizeSm: {
    minHeight: 36,
    paddingHorizontal: claySpacing.base,
  },
}));
