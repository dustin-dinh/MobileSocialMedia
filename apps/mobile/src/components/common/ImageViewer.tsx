import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type PressableStateCallbackType,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { saveImage } from '../../services/saveImage';
import { clayColors } from '../../theme/colors';
import { isHovered, useLayout } from '../../theme/layout';
import { useReducedMotion } from '../../theme/motion';
import { clayDimensions, clayRadii, claySpacing } from '../../theme/spacing';
import { tabularNums } from '../../theme/typography';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayText } from '../ui/ClayText';
import { useArrival } from '../ui/useArrival';
import { showToast, ToastHost } from './toast';
import { MAX_SCALE, ZoomableImage, type ZoomHandle } from './ZoomableImage';
import { themed } from '../../theme/themed';

/**
 * Full-screen picture viewer (Modal on a dark scrim). Mount it while it is open:
 *
 *   {open ? <ImageViewer images={urls} index={2} onClose={() => setOpen(false)} /> : null}
 *
 * - `images`: the pictures the person may see (callers leave out any still-blurred sensitive one).
 * - `index`: the one shown first. `fileNameHint`: base name of a downloaded file.
 * - `onClose`: Close button, a tap on the dark area, Android back, Escape on the web.
 *
 * Zoom (see ZoomableImage): double tap / double click, pinch, drag, mouse wheel; +, - and 0 keys and the
 * zoom buttons on the web and Android. Several pictures: swipe (not while zoomed), arrow buttons and
 * Left / Right keys on desktop web. The Download button saves the shown picture (see `saveImage`).
 */
export type ImageViewerProps = {
  fileNameHint?: string;
  images: string[];
  index?: number;
  onClose: () => void;
};

// The one neutral dark scrim the design system allows over photos, so white controls stay legible.
const STAGE = 'rgba(10, 10, 12, 0.94)';
const CONTROL = 'rgba(20, 20, 20, 0.6)';
const CONTROL_ACTIVE = 'rgba(20, 20, 20, 0.8)';
const ZOOM_STEP = 1.5;

function ViewerButton({
  disabled,
  icon,
  label,
  loading,
  onPress,
  style,
}: {
  disabled?: boolean;
  icon: string;
  label: string;
  loading?: boolean;
  onPress: () => void;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state: PressableStateCallbackType) => [
        styles.button,
        style,
        (state.pressed || isHovered(state)) && styles.buttonActive,
        disabled && !loading && styles.buttonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={clayColors.onPrimary} size="small" />
      ) : (
        <ClayIcon color={clayColors.onPrimary} name={icon} size={20} />
      )}
    </Pressable>
  );
}

export function ImageViewer({ fileNameHint, images, index = 0, onClose }: ImageViewerProps) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const reduced = useReducedMotion();
  const arrival = useArrival(true, 16);
  const [current, setCurrent] = useState(() => Math.min(Math.max(index, 0), Math.max(images.length - 1, 0)));
  const [scale, setScale] = useState(1);
  const [saving, setSaving] = useState(false);
  const listRef = useRef<FlatList<string>>(null);
  const pages = useRef<Array<ZoomHandle | null>>([]);
  const many = images.length > 1;
  // The zoom buttons: a mouse and Android have no pinch handle for the eye; iOS has the pinch everyone knows.
  const showZoomButtons = Platform.OS !== 'ios';

  const goTo = useCallback(
    (next: number) => {
      if (next < 0 || next >= images.length) {
        return;
      }
      setCurrent(next);
      setScale(1);
      listRef.current?.scrollToOffset({ animated: !reduced, offset: next * width });
    },
    [images.length, reduced, width],
  );

  const zoomBy = (factor: number) => pages.current[current]?.zoomBy(factor);
  const reset = () => pages.current[current]?.reset();

  // Web: keyboard. Escape is the Modal's own (onRequestClose); Tab stays inside the viewer.
  const keys = useRef({ current, goTo });
  keys.current = { current, goTo };
  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      const handle = pages.current[keys.current.current];

      if (event.key === 'ArrowLeft') {
        keys.current.goTo(keys.current.current - 1);
      } else if (event.key === 'ArrowRight') {
        keys.current.goTo(keys.current.current + 1);
      } else if (event.key === '+' || event.key === '=') {
        handle?.zoomBy(ZOOM_STEP);
      } else if (event.key === '-' || event.key === '_') {
        handle?.zoomBy(1 / ZOOM_STEP);
      } else if (event.key === '0') {
        handle?.reset();
      } else {
        return;
      }
      event.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(event.nativeEvent.contentOffset.x / width);

    if (page !== current && page >= 0 && page < images.length) {
      setCurrent(page);
      setScale(1);
    }
  };

  const download = async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    const result = await saveImage(images[current], fileNameHint);

    setSaving(false);
    if (result === 'saved') {
      showToast('Đã lưu ảnh');
    } else if (result === 'opened') {
      showToast('Đã mở ảnh ở thẻ mới. Hãy lưu ảnh từ đó.');
    } else if (result === 'denied') {
      showToast('Không có quyền lưu ảnh. Hãy cho phép trong Cài đặt.', 'error');
    } else {
      showToast('Không tải được ảnh. Vui lòng thử lại.', 'error');
    }
  };

  const sideInset = Math.max(claySpacing.md, insets.left, insets.right);
  const bottomBar = insets.bottom + claySpacing.base;

  return (
    // statusBarTranslucent: on Android the scrim must cover the status bar like it does on iOS.
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible>
      <View accessibilityViewIsModal style={styles.stage}>
        <Animated.View style={[StyleSheet.absoluteFill, arrival]}>
          <FlatList
            data={images}
            extraData={current}
            getItemLayout={(_, position) => ({ index: position, length: width, offset: position * width })}
            horizontal
            initialNumToRender={1}
            initialScrollIndex={current}
            key={width}
            keyExtractor={(url, position) => `${position}-${url}`}
            onScroll={onScroll}
            pagingEnabled
            // Swiping and dragging a zoomed picture are the same gesture: while zoomed, only the drag.
            scrollEnabled={scale <= 1}
            scrollEventThrottle={32}
            ref={listRef}
            renderItem={({ index: position, item }) => (
              <ZoomableImage
                active={position === current}
                height={height}
                label={many ? `Ảnh ${position + 1} trên ${images.length}` : 'Ảnh phóng to'}
                onBackdropPress={onClose}
                onScale={(next) => position === current && setScale(next)}
                ref={(handle) => {
                  pages.current[position] = handle;
                }}
                uri={item}
                width={width}
              />
            )}
            showsHorizontalScrollIndicator={false}
            windowSize={3}
          />
        </Animated.View>

        <View
          pointerEvents="box-none"
          style={[styles.topBar, { paddingLeft: sideInset, paddingRight: sideInset, paddingTop: insets.top + claySpacing.sm }]}
        >
          <ViewerButton icon="X" label="Đóng" onPress={onClose} />
          {many ? (
            <View accessibilityLabel={`Ảnh ${current + 1} trên ${images.length}`} style={styles.counter}>
              <ClayText style={styles.counterText} variant="caption" weight="medium">
                {current + 1} / {images.length}
              </ClayText>
            </View>
          ) : null}
          <ViewerButton
            disabled={saving}
            icon="DownloadSimple"
            label="Tải ảnh về"
            loading={saving}
            onPress={download}
          />
        </View>

        {/* A mouse cannot swipe: desktop web gets previous / next buttons. */}
        {isDesktop && many && current > 0 ? (
          <ViewerButton
            icon="CaretLeft"
            label="Ảnh trước"
            onPress={() => goTo(current - 1)}
            style={styles.arrowLeft}
          />
        ) : null}
        {isDesktop && many && current < images.length - 1 ? (
          <ViewerButton
            icon="CaretRight"
            label="Ảnh sau"
            onPress={() => goTo(current + 1)}
            style={styles.arrowRight}
          />
        ) : null}

        {showZoomButtons ? (
          <View pointerEvents="box-none" style={[styles.zoomBar, { bottom: bottomBar }]}>
            <View style={styles.zoomPill}>
              <ViewerButton
                disabled={scale <= 1}
                icon="ZoomOut"
                label="Thu nhỏ"
                onPress={() => zoomBy(1 / ZOOM_STEP)}
                style={styles.inPill}
              />
              <Pressable
                accessibilityLabel="Về vừa khung hình"
                accessibilityRole="button"
                disabled={scale <= 1}
                onPress={reset}
                style={styles.zoomValue}
              >
                <ClayText style={styles.counterText} variant="caption" weight="medium">
                  {Math.round(scale * 100)}%
                </ClayText>
              </Pressable>
              <ViewerButton
                disabled={scale >= MAX_SCALE}
                icon="ZoomIn"
                label="Phóng to"
                onPress={() => zoomBy(ZOOM_STEP)}
                style={styles.inPill}
              />
            </View>
          </View>
        ) : null}

        <ToastHost bottomOffset={showZoomButtons ? bottomBar + clayDimensions.minTouchTarget + claySpacing.base : bottomBar} />
      </View>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  arrowLeft: {
    left: claySpacing.base,
    marginTop: -clayDimensions.minTouchTarget / 2,
    position: 'absolute',
    top: '50%',
  },
  arrowRight: {
    marginTop: -clayDimensions.minTouchTarget / 2,
    position: 'absolute',
    right: claySpacing.base,
    top: '50%',
  },
  button: {
    alignItems: 'center',
    backgroundColor: CONTROL,
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  buttonActive: {
    backgroundColor: CONTROL_ACTIVE,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  counter: {
    backgroundColor: CONTROL,
    borderRadius: clayRadii.pill,
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: claySpacing.md,
  },
  counterText: {
    color: clayColors.onPrimary,
    textAlign: 'center',
    ...tabularNums,
  },
  inPill: {
    backgroundColor: 'transparent',
  },
  stage: {
    backgroundColor: STAGE,
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  zoomBar: {
    alignItems: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  zoomPill: {
    alignItems: 'center',
    backgroundColor: CONTROL,
    borderRadius: clayRadii.pill,
    flexDirection: 'row',
  },
  zoomValue: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    minWidth: 56,
  },
}));
