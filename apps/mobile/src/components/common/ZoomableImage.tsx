import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import type { HostInstance } from 'react-native';
import { Image } from 'expo-image';

import { clayColors } from '../../theme/colors';
import { clayMotion, useReducedMotion } from '../../theme/motion';
import { clayRadii, claySpacing } from '../../theme/spacing';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayText } from '../ui/ClayText';
import { themed } from '../../theme/themed';

/** Zoom limits and the double-tap level. */
export const MIN_SCALE = 1;
export const MAX_SCALE = 5;
export const DOUBLE_TAP_SCALE = 2.5;
const ZOOM_STEP = 1.5;
const DOUBLE_TAP_MS = 300;
const TAP_MAX_MS = 500;
const TAP_SLOP = 8;

type Point = { x: number; y: number };

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** How far the picture may be dragged on one axis: it stays centred while it is smaller than the window. */
export function panLimit(scale: number, windowSize: number, shownSize: number): number {
  return Math.max(0, (shownSize * scale - windowSize) / 2);
}

/**
 * New translation after changing the scale from `from` to `to` around `focal` (both measured from the
 * window's centre), so the point under the fingers or the cursor stays where it is.
 */
export function zoomAbout(from: number, translate: Point, to: number, focal: Point): Point {
  const ratio = to / from;

  return { x: focal.x - ratio * (focal.x - translate.x), y: focal.y - ratio * (focal.y - translate.y) };
}

/** Hover cursor of a picture that opens the viewer (web; phones have no pointer). */
export const zoomInCursor: ViewStyle = Platform.OS === 'web' ? ({ cursor: 'zoom-in' } as unknown as ViewStyle) : {};

export type ZoomHandle = {
  /** Multiply the scale about the picture's centre. */
  zoomBy: (factor: number) => void;
  reset: () => void;
};

type ZoomableImageProps = {
  /** Only the shown page keeps its zoom; the others reset. */
  active: boolean;
  height: number;
  label: string;
  /** A tap on the dark area around the picture (not while zoomed). */
  onBackdropPress: () => void;
  onScale: (scale: number) => void;
  ref?: Ref<ZoomHandle>;
  uri: string;
  width: number;
};

// touch-action is a CSS property React Native's types do not know; the web build needs it so the browser
// leaves a zoomed picture's drag (and a pinch) to us, while an un-zoomed page may still be swiped sideways.
const touchAction = (value: string): ViewStyle =>
  Platform.OS === 'web' ? ({ touchAction: value } as unknown as ViewStyle) : {};

/**
 * One picture of the viewer, fitted to the window, zoomable on Android, iOS and web with one engine:
 * double tap (double click) toggles fit / 2.5x, two fingers pinch, one finger (or the mouse) drags a
 * zoomed picture, the mouse wheel zooms on the web. The picture is moved with transforms only
 * (translate and scale on the native driver), so there are no nested ScrollViews to fight the pager.
 */
export function ZoomableImage({ active, height, label, onBackdropPress, onScale, ref, uri, width }: ZoomableImageProps) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const pageRef = useRef<HostInstance>(null);
  const current = useRef({ s: 1, x: 0, y: 0 });
  // Size of the picture inside the window at scale 1 (contentFit contain); the whole window until it loads.
  const shown = useRef({ h: height, w: width });
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const gesture = useRef({
    base: { d: 1, mid: { x: 0, y: 0 }, s: 1, x: 0, y: 0 },
    mode: 'none' as 'none' | 'pan' | 'pinch',
    moved: false,
    start: { px: 0, py: 0, x: 0, y: 0 },
    startedAt: 0,
  });
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Everything the responder callbacks read is kept here, because the responder is created once.
  const latest = useRef({ height, onBackdropPress, onScale, reduced, width });
  latest.current = { height, onBackdropPress, onScale, reduced, width };

  const apply = (next: { s: number; x: number; y: number }, animate: boolean) => {
    const { reduced: noMotion, width: w, height: h } = latest.current;
    const s = clamp(next.s, MIN_SCALE, MAX_SCALE);
    const target = {
      s,
      x: clamp(next.x, -panLimit(s, w, shown.current.w), panLimit(s, w, shown.current.w)),
      y: clamp(next.y, -panLimit(s, h, shown.current.h), panLimit(s, h, shown.current.h)),
    };
    const changed = target.s !== current.current.s;

    current.current = target;
    animation.current?.stop();

    if (animate && !noMotion) {
      animation.current = Animated.parallel(
        [
          [scale, target.s],
          [translateX, target.x],
          [translateY, target.y],
        ].map(([value, toValue]) =>
          Animated.timing(value as Animated.Value, {
            duration: clayMotion.base,
            easing: clayMotion.easeOut,
            toValue: toValue as number,
            useNativeDriver: true,
          }),
        ),
      );
      animation.current.start();
    } else {
      scale.setValue(target.s);
      translateX.setValue(target.x);
      translateY.setValue(target.y);
    }

    if (changed) {
      setZoomed(target.s > 1.01);
      latest.current.onScale(target.s);
    }
  };

  const zoomAt = (to: number, focal: Point, animate: boolean) => {
    const c = current.current;

    apply({ s: to, ...zoomAbout(c.s, c, clamp(to, MIN_SCALE, MAX_SCALE), focal) }, animate);
  };

  useImperativeHandle(ref, () => ({
    reset: () => apply({ s: 1, x: 0, y: 0 }, true),
    zoomBy: (factor) => zoomAt(current.current.s * factor, { x: 0, y: 0 }, true),
  }));

  // Switched away from: back to fit, without animation.
  useEffect(() => {
    if (!active && current.current.s !== 1) {
      apply({ s: 1, x: 0, y: 0 }, false);
    }
    // apply only reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const g = gesture.current;
        const c = current.current;

        animation.current?.stop();
        g.mode = 'none';
        g.moved = false;
        g.startedAt = Date.now();
        g.start = { px: event.nativeEvent.pageX, py: event.nativeEvent.pageY, x: c.x, y: c.y };
      },
      onPanResponderMove: (event: GestureResponderEvent) => {
        const g = gesture.current;
        const c = current.current;
        const { height: h, width: w } = latest.current;
        const touches = event.nativeEvent.touches;

        if (touches.length >= 2) {
          const [a, b] = touches;
          const d = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
          const mid = { x: (a.pageX + b.pageX) / 2 - w / 2, y: (a.pageY + b.pageY) / 2 - h / 2 };

          g.moved = true;
          if (g.mode !== 'pinch') {
            g.mode = 'pinch';
            g.base = { d, mid, s: c.s, x: c.x, y: c.y };

            return;
          }

          const s = clamp((g.base.s * d) / g.base.d, MIN_SCALE, MAX_SCALE);
          const moved = zoomAbout(g.base.s, g.base, s, g.base.mid);

          apply({ s, x: moved.x + mid.x - g.base.mid.x, y: moved.y + mid.y - g.base.mid.y }, false);

          return;
        }

        const point = touches[0] ?? event.nativeEvent;

        if (g.mode === 'pinch') {
          // One finger is left after a pinch: it carries on as a drag from where it is now.
          g.mode = 'none';
          g.start = { px: point.pageX, py: point.pageY, x: c.x, y: c.y };

          return;
        }

        const dx = point.pageX - g.start.px;
        const dy = point.pageY - g.start.py;

        if (!g.moved && Math.hypot(dx, dy) < TAP_SLOP) {
          return;
        }

        g.moved = true;
        if (c.s > 1) {
          g.mode = 'pan';
          apply({ s: c.s, x: g.start.x + dx, y: g.start.y + dy }, false);
        }
      },
      // An un-zoomed page hands the touch back, so the pager can scroll; a zoomed one keeps it for the drag.
      onPanResponderTerminationRequest: () => current.current.s === 1 && gesture.current.mode !== 'pinch',
      onPanResponderRelease: () => {
        const g = gesture.current;
        const { height: h, onBackdropPress: close, width: w } = latest.current;
        const { px, py } = g.start;
        const now = Date.now();

        g.mode = 'none';
        if (g.moved || now - g.startedAt > TAP_MAX_MS) {
          return;
        }

        const focal = { x: px - w / 2, y: py - h / 2 };
        const previous = lastTap.current;

        if (previous && now - previous.at < DOUBLE_TAP_MS && Math.hypot(px - previous.x, py - previous.y) < 40) {
          lastTap.current = null;
          if (current.current.s > 1.05) {
            apply({ s: 1, x: 0, y: 0 }, true);
          } else {
            zoomAt(DOUBLE_TAP_SCALE, focal, true);
          }

          return;
        }

        lastTap.current = { at: now, x: px, y: py };
        // A tap on the dark area around the picture closes the viewer, as long as nothing is zoomed.
        const outside =
          Math.abs(focal.x) > shown.current.w / 2 || Math.abs(focal.y) > shown.current.h / 2;

        if (outside && current.current.s === 1) {
          close();
        }
      },
      onPanResponderTerminate: () => {
        gesture.current.mode = 'none';
      },
      onStartShouldSetPanResponder: () => true,
    }),
  );

  // Mouse wheel (and trackpad pinch) zooms about the cursor. A DOM listener: React's wheel handler is passive,
  // and the page must not scroll or the browser zoom while the picture does.
  useEffect(() => {
    const node = pageRef.current as unknown as HTMLElement | null;

    if (Platform.OS !== 'web' || !node || !active) {
      return;
    }

    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        return; // a sideways trackpad swipe belongs to the pager
      }

      event.preventDefault();
      const { height: h, width: w } = latest.current;
      const bounds = node.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015));

      zoomAt(current.current.s * factor, { x: event.clientX - bounds.left - w / 2, y: event.clientY - bounds.top - h / 2 }, false);
    };

    node.addEventListener('wheel', onWheel, { passive: false });

    return () => node.removeEventListener('wheel', onWheel);
    // zoomAt only reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const box = { height, width };

  return (
    <View
      ref={pageRef}
      style={[
        box,
        touchAction(zoomed ? 'none' : 'pan-x'),
        Platform.OS === 'web' && zoomed ? ({ cursor: 'grab' } as unknown as ViewStyle) : null,
      ]}
      {...responder.panHandlers}
    >
      {failed ? (
        <View style={styles.error}>
          <ClayIcon color={clayColors.onPrimary} name="Image" size={24} />
          <ClayText style={styles.errorText} variant="caption">
            Không tải được ảnh
          </ClayText>
          <Pressable
            accessibilityLabel="Thử lại tải ảnh"
            accessibilityRole="button"
            onPress={() => {
              setFailed(false);
              setLoaded(false);
              setAttempt((count) => count + 1);
            }}
            style={(state) => [styles.retry, (state.pressed || (state as { hovered?: boolean }).hovered) && styles.retryActive]}
          >
            <ClayText style={styles.retryText} variant="button">
              Thử lại
            </ClayText>
          </Pressable>
        </View>
      ) : (
        <Animated.View
          pointerEvents="none"
          style={[box, { transform: [{ translateX }, { translateY }, { scale }] }]}
        >
          <Image
            accessibilityIgnoresInvertColors
            accessibilityLabel={label}
            cachePolicy="memory-disk"
            contentFit="contain"
            key={attempt}
            onError={() => setFailed(true)}
            onLoad={({ source }) => {
              if (source.width > 0 && source.height > 0) {
                const fit = Math.min(width / source.width, height / source.height);

                shown.current = { h: source.height * fit, w: source.width * fit };
              }
              setLoaded(true);
            }}
            source={{ uri }}
            style={box}
          />
        </Animated.View>
      )}
      {!loaded && !failed ? (
        <View pointerEvents="none" style={styles.loading}>
          <ActivityIndicator color={clayColors.onPrimary} />
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  error: {
    alignItems: 'center',
    flex: 1,
    gap: claySpacing.md,
    justifyContent: 'center',
    padding: claySpacing.lg,
  },
  errorText: {
    color: clayColors.onPrimary,
  },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retry: {
    alignItems: 'center',
    // Neutral dark scrim over the photo stage, like the other dark chips.
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderColor: clayColors.onPrimary,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: claySpacing.lg,
  },
  retryActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  retryText: {
    color: clayColors.onPrimary,
  },
}));
