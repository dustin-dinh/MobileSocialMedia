import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClayIcon, type ClayIconName } from '../../../components/icons/ClayIcon';
import { ClaySurface } from '../../../components/ui/ClaySurface';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { themed } from '../../../theme/themed';

/**
 * Entrance of a floating layer, to pair with a `Modal` that fades its scrim:
 * a bottom sheet rises a short way, a desktop dialog grows from 97%. It runs
 * on mount, so render it inside the Modal. Nothing moves under reduced motion.
 */
export function SheetEntrance({
  children,
  isDialog,
  style,
}: {
  children: ReactNode;
  isDialog: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    Animated.timing(progress, {
      duration: reduced ? 0 : clayMotion.slow,
      easing: clayMotion.easeOut,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [progress, reduced]);

  const transform = isDialog
    ? [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }]
    : [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [48, 0] }) }];

  return <Animated.View style={[style, { transform }]}>{children}</Animated.View>;
}

/** The drag handle of a phone's bottom sheet. */
export function SheetHandle() {
  return (
    <View style={styles.handleWrap}>
      <View style={styles.handle} />
    </View>
  );
}

type PostSheetProps = {
  children: ReactNode;
  /** Accessible name of the scrim, which closes the sheet. */
  closeLabel: string;
  onClose: () => void;
  /** Accessible name of the sheet itself. */
  sheetLabel: string;
  subtitle?: string;
  title: string;
  visible: boolean;
};

/**
 * The shell of the post menus (options, audience, share): a bottom sheet on
 * phones, a centred dialog on desktop web. Title, optional line of help, then
 * the rows given as children.
 */
export function PostSheet({ visible, ...props }: PostSheetProps) {
  return (
    <Modal animationType="fade" onRequestClose={props.onClose} transparent visible={visible}>
      {/* Mounted with the Modal, so the entrance runs each time it opens. */}
      <SheetBody {...props} />
    </Modal>
  );
}

function SheetBody({ children, closeLabel, onClose, sheetLabel, subtitle, title }: Omit<PostSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { dialogOverlay, dialogSheet } = useLayout();

  return (
    <Pressable
      accessibilityLabel={closeLabel}
      accessibilityRole="button"
      onPress={onClose}
      style={[styles.overlay, dialogOverlay]}
    >
      <SheetEntrance
        isDialog={Boolean(dialogSheet)}
        style={[styles.sheetWrap, dialogSheet && styles.sheetWrapDialog]}
      >
        {/* A Pressable only so that taps inside do not reach the scrim. */}
        <Pressable accessibilityLabel={sheetLabel} onPress={() => undefined} style={styles.sheetPressable}>
          <ClaySurface
            variant={dialogSheet ? 'dialog' : 'modal'}
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, claySpacing.base) },
              dialogSheet && styles.sheetDialog,
            ]}
          >
            {dialogSheet ? null : <SheetHandle />}
            <View style={styles.header}>
              <ClayText level={2} variant="heading">
                {title}
              </ClayText>
              {subtitle ? (
                <ClayText style={styles.subtitle} variant="caption">
                  {subtitle}
                </ClayText>
              ) : null}
            </View>
            {children}
          </ClaySurface>
        </Pressable>
      </SheetEntrance>
    </Pressable>
  );
}

type SheetOptionProps = {
  accessibilityLabel?: string;
  description?: string;
  destructive?: boolean;
  icon: ClayIconName;
  /** Draws the icon solid: the option is switched on (saved, reposted). */
  iconActive?: boolean;
  label: string;
  onPress: () => void;
  /** The current choice of a pick-one list: tinted row with a check. Undefined for plain actions. */
  selected?: boolean;
};

/** One row of a post sheet: icon, label, a line of help, and a check when it is the current choice. */
export function SheetOption({
  accessibilityLabel,
  description,
  destructive = false,
  icon,
  iconActive = false,
  label,
  onPress,
  selected,
}: SheetOptionProps) {
  const iconColor = destructive ? clayColors.error : selected ? clayColors.primaryInk : clayColors.text;

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={(state) => [
        styles.option,
        (state.pressed || isHovered(state)) && (destructive ? styles.optionPressedDestructive : styles.optionPressed),
        selected && styles.optionSelected,
      ]}
    >
      <View style={styles.iconSlot}>
        <ClayIcon color={iconColor} name={icon} size={20} weight={iconActive ? 'fill' : 'regular'} />
      </View>
      <View style={styles.optionText}>
        <ClayText
          style={[styles.optionLabel, destructive && styles.optionLabelDestructive, selected && styles.optionLabelSelected]}
          variant="body"
        >
          {label}
        </ClayText>
        {description ? (
          <ClayText style={styles.optionDescription} variant="caption">
            {description}
          </ClayText>
        ) : null}
      </View>
      {selected ? <ClayIcon color={clayColors.primary} name="Check" size={20} weight="bold" /> : null}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  handle: {
    backgroundColor: clayColors.control,
    borderRadius: clayRadii.pill,
    height: 4,
    width: 36,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: claySpacing.md,
    paddingTop: claySpacing.sm,
  },
  header: {
    paddingBottom: claySpacing.md,
    paddingHorizontal: claySpacing.lg,
  },
  // One fixed, unboxed icon slot so every label starts on the same edge.
  iconSlot: {
    alignItems: 'center',
    width: 24,
  },
  // Rows are inset and rounded, so the pressed tone never touches the sheet's edge.
  option: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: claySpacing.base,
    marginHorizontal: claySpacing.sm,
    minHeight: 56,
    paddingHorizontal: claySpacing.md,
    paddingVertical: claySpacing.sm,
  },
  optionDescription: {
    fontFamily: fontFamilies.regular,
    marginTop: 2,
  },
  optionLabel: {
    fontFamily: fontFamilies.medium,
  },
  // The dark ink of the negative pair: still 4.5:1 on the pressed tint.
  optionLabelDestructive: {
    color: clayColors.errorInk,
  },
  optionLabelSelected: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  optionPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  optionPressedDestructive: {
    backgroundColor: clayColors.errorBg,
  },
  optionSelected: {
    backgroundColor: clayColors.primarySoft,
  },
  optionText: {
    flex: 1,
  },
  overlay: {
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderBottomWidth: 0,
  },
  sheetDialog: {
    borderBottomWidth: 1,
    paddingTop: claySpacing.lg,
  },
  // No hand cursor over the sheet (web): only its rows are buttons.
  sheetPressable: {
    cursor: 'auto',
  },
  sheetWrap: {
    width: '100%',
  },
  sheetWrapDialog: {
    maxWidth: 480,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    marginTop: claySpacing.xs,
  },
}));
