import type { ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clayColors } from '../../theme/colors';
import { isHovered, useLayout } from '../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../theme/spacing';
import { ClayIcon } from '../icons/ClayIcon';
import { ClaySurface } from '../ui/ClaySurface';
import { ClayText } from '../ui/ClayText';
import { useArrival } from '../ui/useArrival';
import { themed } from '../../theme/themed';

export type ActionSheetOption = {
  description?: string;
  destructive?: boolean;
  icon: string;
  key: string;
  label: string;
  onPress: () => void;
};

type ActionSheetProps = {
  /** Content between the title and the rows (the reactions of a message). */
  header?: ReactNode;
  onClose: () => void;
  options: ActionSheetOption[];
  title: string;
  visible: boolean;
};

/**
 * A list of actions: a bottom sheet on phones (drag handle, title, rows, clear
 * of the home indicator), a centred dialog with a close button on desktop web.
 * It rises into place while the scrim fades in, and closes itself before
 * running the chosen action.
 */
export function ActionSheet({ header, onClose, options, title, visible }: ActionSheetProps) {
  const { dialogOverlay, dialogSheet } = useLayout();
  const insets = useSafeAreaInsets();
  const arrival = useArrival(visible, dialogSheet ? 12 : 40);

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable
        accessibilityLabel="Đóng bảng lựa chọn"
        accessibilityRole="button"
        onPress={onClose}
        style={[styles.overlay, dialogOverlay]}
      >
        <Animated.View style={[styles.sheetWrap, dialogSheet, arrival]}>
          <Pressable
            accessibilityLabel={title}
            onPress={() => {
              // Taps inside the sheet must not dismiss it.
            }}
            style={[styles.sheetWrap, dialogSheet]}
          >
            <ClaySurface variant="modal" style={[styles.sheet, dialogSheet && styles.sheetDialog]}>
              {/* The drag handle belongs to the phone sheet; a desktop dialog has a close button. */}
              {dialogSheet ? null : (
                <View style={styles.handleWrap}>
                  <View style={styles.handle} />
                </View>
              )}

              <View style={[styles.header, dialogSheet && styles.headerDialog]}>
                <ClayText level={2} numberOfLines={2} variant="heading" style={styles.headerTitle}>
                  {title}
                </ClayText>
                {dialogSheet ? (
                  <Pressable
                    accessibilityLabel="Đóng"
                    accessibilityRole="button"
                    onPress={onClose}
                    style={(state) => [styles.close, (state.pressed || isHovered(state)) && styles.rowActive]}
                  >
                    <ClayIcon color={clayColors.textSecondary} name="X" size={20} />
                  </Pressable>
                ) : null}
              </View>

              {header}

              <View
                style={[
                  styles.list,
                  { paddingBottom: dialogSheet ? claySpacing.md : insets.bottom + claySpacing.base },
                ]}
              >
                {options.map((item) => {
                  const color = item.destructive ? clayColors.error : clayColors.text;

                  return (
                    <Pressable
                      accessibilityLabel={item.label}
                      accessibilityRole="button"
                      key={item.key}
                      onPress={() => {
                        onClose();
                        item.onPress();
                      }}
                      style={(state) => [
                        styles.optionRow,
                        (state.pressed || isHovered(state)) && styles.rowActive,
                      ]}
                    >
                      <View style={styles.iconSlot}>
                        <ClayIcon color={color} name={item.icon} size={20} />
                      </View>
                      <View style={styles.optionContent}>
                        <ClayText variant="body" weight="medium" style={{ color }}>
                          {item.label}
                        </ClayText>
                        {item.description ? (
                          <ClayText variant="caption" weight="regular" style={styles.optionDescription}>
                            {item.description}
                          </ClayText>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </ClaySurface>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  close: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    marginRight: -claySpacing.md,
    width: clayDimensions.minTouchTarget,
  },
  handle: {
    backgroundColor: clayColors.control,
    borderRadius: clayRadii.pill,
    height: 4,
    width: 36,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: claySpacing.sm,
    paddingTop: claySpacing.md,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.lg,
  },
  headerDialog: {
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    minHeight: 60,
  },
  headerTitle: {
    flex: 1,
  },
  // One fixed, unboxed icon slot so every label starts on the same edge.
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
  },
  list: {
    paddingHorizontal: claySpacing.sm,
    paddingTop: claySpacing.xs,
  },
  optionContent: {
    flex: 1,
  },
  optionDescription: {
    marginTop: 2,
  },
  optionRow: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: claySpacing.base,
    minHeight: 52,
    paddingHorizontal: claySpacing.md,
    paddingVertical: claySpacing.sm,
  },
  overlay: {
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'flex-end',
  },
  rowActive: {
    backgroundColor: clayColors.surfaceWell,
  },
  sheet: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: clayRadii.modal,
    borderTopRightRadius: clayRadii.modal,
  },
  sheetDialog: {
    borderBottomWidth: 1,
    borderRadius: clayRadii.dialog,
  },
  sheetWrap: {
    width: '100%',
  },
}));
