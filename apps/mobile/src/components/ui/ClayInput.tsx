import React, { useState } from 'react';
import {
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
  StyleProp,
  Platform,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import { clayColors } from '../../theme/colors';
import { clayRadii, clayDimensions, claySpacing } from '../../theme/spacing';
import { fontFamilies } from '../../theme/typography';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayText } from './ClayText';
import { themed } from '../../theme/themed';

export type ClayInputProps = TextInputProps & {
  label?: string;
  /** Help under the field; an error replaces it. */
  helper?: string;
  error?: string;
  inputRef?: React.RefObject<TextInputInstance | null>;
  leftIcon?: React.ReactNode;
  rightAction?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
};

export function ClayInput({
  label,
  helper,
  error,
  inputRef,
  leftIcon,
  rightAction,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...props
}: ClayInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const isInvalid = Boolean(error);

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <ClayText variant="caption" style={styles.label}>
          {label}
        </ClayText>
      ) : null}

      <View
        style={[
          styles.inputShell,
          isFocused && styles.inputShellFocused,
          isInvalid && styles.inputShellInvalid,
          isInvalid && isFocused && styles.inputShellInvalidFocused,
        ]}
      >
        {leftIcon ? <View style={styles.leftIconWrapper}>{leftIcon}</View> : null}

        <TextInput
          placeholderTextColor={clayColors.caption}
          ref={inputRef}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
          {...props}
        />

        {rightAction ? <View style={styles.rightActionWrapper}>{rightAction}</View> : null}
      </View>

      {error ? (
        // An icon beside the words: colour is not the only sign of an error.
        <View style={styles.errorRow}>
          <ClayIcon color={clayColors.error} name="WarningCircle" size={16} />
          <ClayText variant="caption" style={styles.errorText} accessibilityLiveRegion="polite">
            {error}
          </ClayText>
        </View>
      ) : helper ? (
        <ClayText variant="meta" style={styles.helper}>
          {helper}
        </ClayText>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  container: {
    marginBottom: claySpacing.base,
  },
  errorRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  errorText: {
    color: clayColors.error,
    flex: 1,
  },
  helper: {
    marginTop: 6,
  },
  input: {
    flex: 1,
    color: clayColors.text,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    minHeight: clayDimensions.minTouchTarget,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: clayColors.surfaceHigh,
    borderColor: clayColors.control,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    paddingHorizontal: claySpacing.base,
    minHeight: 48,
  } as ViewStyle,
  // Focus: the edge takes the brand hue and a soft ring of its tint grows around it.
  inputShellFocused: {
    borderColor: clayColors.primary,
    boxShadow: `0px 0px 0px 3px ${clayColors.primaryTrack}`,
  },
  inputShellInvalid: {
    borderColor: clayColors.error,
  },
  inputShellInvalidFocused: {
    boxShadow: `0px 0px 0px 3px ${clayColors.errorBg}`,
  },
  label: {
    marginBottom: claySpacing.sm,
    color: clayColors.text,
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  leftIconWrapper: {
    marginRight: claySpacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rightActionWrapper: {
    marginLeft: claySpacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
