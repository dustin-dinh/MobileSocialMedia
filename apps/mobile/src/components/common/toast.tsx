import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clayColors } from '../../theme/colors';
import { clayMotion, useReducedMotion } from '../../theme/motion';
import { clayRadii, claySpacing } from '../../theme/spacing';
import { ClayIcon } from '../icons/ClayIcon';
import { ClaySurface } from '../ui/ClaySurface';
import { ClayText } from '../ui/ClayText';
import { themed } from '../../theme/themed';

type ToastTone = 'error' | 'success';
type Toast = { id: number; text: string; tone: ToastTone };

const VISIBLE_MS = 2_600;
// One entry per mounted host. Every host shows the toast, so it stays visible
// whether a full-screen Modal is open, closing, or already gone.
const hosts: Array<(toast: Toast) => void> = [];
let nextId = 1;

/**
 * Show a short in-app pop-up message. Safe to call from anywhere (services,
 * event handlers); it is a no-op until a `ToastHost` is mounted.
 */
export function showToast(text: string, tone: ToastTone = 'success'): void {
  const toast = { id: nextId++, text, tone };

  hosts.forEach((host) => host(toast));
}

/**
 * Renders the toasts. Mounted once at the app root, and once inside every
 * full-screen `Modal` that can trigger a toast: a native modal covers the
 * root view, so a toast drawn there would be hidden behind it.
 */
export function ToastHost({ bottomOffset = 72 }: { bottomOffset?: number }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<Toast | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    hosts.push(setToast);

    return () => {
      hosts.splice(hosts.indexOf(setToast), 1);
    };
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }

    Animated.timing(opacity, {
      duration: clayMotion.base,
      easing: clayMotion.easeOut,
      toValue: 1,
      useNativeDriver: true,
    }).start();

    const timer = setTimeout(() => {
      Animated.timing(opacity, { duration: clayMotion.fast, toValue: 0, useNativeDriver: true }).start(
        ({ finished }) => {
          if (finished) {
            setToast((current) => (current?.id === toast.id ? null : current));
          }
        },
      );
    }, VISIBLE_MS);

    return () => clearTimeout(timer);
  }, [opacity, toast]);

  if (!toast) {
    return null;
  }

  const isError = toast.tone === 'error';

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={[
        styles.host,
        { bottom: insets.bottom + bottomOffset, opacity },
        // It rises a few px as it fades in; under reduced motion it only fades.
        reduced
          ? null
          : { transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
      ]}
    >
      <ClaySurface variant="dialog" borderRadius={clayRadii.card} style={styles.toast}>
        <View style={[styles.mark, isError && styles.markError]}>
          <ClayIcon
            color={isError ? clayColors.error : clayColors.success}
            name={isError ? 'WarningCircle' : 'Check'}
            size={16}
            weight="bold"
          />
        </View>
        <ClayText variant="caption" style={styles.text}>
          {toast.text}
        </ClayText>
      </ClaySurface>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  host: {
    alignItems: 'center',
    left: claySpacing.base,
    position: 'absolute',
    right: claySpacing.base,
  },
  mark: {
    alignItems: 'center',
    backgroundColor: clayColors.successBg,
    borderRadius: 12,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  markError: {
    backgroundColor: clayColors.errorBg,
  },
  text: {
    color: clayColors.text,
    flexShrink: 1,
  },
  toast: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    maxWidth: 420,
    paddingLeft: claySpacing.md,
    paddingRight: claySpacing.base,
    paddingVertical: claySpacing.md,
  },
}));
