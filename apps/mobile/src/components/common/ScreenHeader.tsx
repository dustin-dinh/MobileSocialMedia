import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clayColors } from '../../theme/colors';
import { isHovered, useLayout } from '../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../theme/spacing';
import { fontFamilies } from '../../theme/typography';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayText } from '../ui/ClayText';
import { themed } from '../../theme/themed';

type ScreenHeaderProps = {
  /** 2 when the page already has its h1 (a pane beside the desktop inbox). */
  level?: 1 | 2;
  onBack?: () => void;
  /** Optional control on the right edge (e.g. a "more" button). */
  right?: ReactNode;
  title: string;
  /** Desktop web: line up with a wide page (profile) instead of the feed column. */
  wide?: boolean;
};

/**
 * Top bar for screens pushed on top of the tabs: back button, the screen's
 * title (its h1, left-aligned beside the back button), optional action.
 */
export function ScreenHeader({ level = 1, onBack, right, title, wide = false }: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const { feedColumn, isDesktop, wideColumn } = useLayout();

  return (
    <View
      style={[
        styles.bar,
        isDesktop && styles.barDesktop,
        { paddingTop: insets.top + (isDesktop ? claySpacing.base : claySpacing.sm) },
      ]}
    >
      <View style={[styles.container, wide ? wideColumn : feedColumn]}>
        {onBack ? (
          <Pressable
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onBack}
            style={(state) => [styles.back, (state.pressed || isHovered(state)) && styles.backActive]}
          >
            <ClayIcon color={clayColors.text} name="CaretLeft" size={24} />
          </Pressable>
        ) : isDesktop ? null : (
          // No back button: the title starts on the page gutter (desktop: on the column edge).
          <View style={styles.gutter} />
        )}
        <ClayText level={level} numberOfLines={1} style={styles.title} variant="heading">
          {title}
        </ClayText>
        <View style={styles.right}>{right}</View>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  back: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  backActive: {
    backgroundColor: clayColors.surfaceWell,
  },
  bar: {
    backgroundColor: clayColors.canvas,
    borderBottomColor: clayColors.border,
    borderBottomWidth: 1,
    paddingBottom: claySpacing.sm,
    paddingHorizontal: claySpacing.sm,
  },
  // Desktop web: the title row sits on the page with the content column, without a bar edge.
  barDesktop: {
    borderBottomWidth: 0,
    // The column below carries no side padding, so the title row must not either.
    paddingHorizontal: 0,
  },
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.xs,
  },
  gutter: {
    width: claySpacing.xs,
  },
  // As wide as its control (an icon button or a short text action), never narrower than a target.
  right: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
  },
  title: {
    flex: 1,
    fontFamily: fontFamilies.bold,
  },
}));
