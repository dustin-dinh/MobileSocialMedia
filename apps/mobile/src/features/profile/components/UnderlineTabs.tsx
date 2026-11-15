import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayDimensions } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { themed } from '../../../theme/themed';

export type UnderlineTab<Key extends string> = {
  accessibilityLabel: string;
  key: Key;
  label: string;
};

type UnderlineTabsProps<Key extends string> = {
  onChange: (key: Key) => void;
  selected: Key;
  style?: StyleProp<ViewStyle>;
  tabs: Array<UnderlineTab<Key>>;
};

// Desktop web: tabs keep a fixed width and sit centred; on phones they share the row.
const DESKTOP_TAB_WIDTH = 160;
const BAR_WIDTH = 40;

/**
 * Tabs on one rule with a short bar that slides to the selected one.
 * Used by the profile (posts / reposts) and the follow lists.
 */
export function UnderlineTabs<Key extends string>({ onChange, selected, style, tabs }: UnderlineTabsProps<Key>) {
  const { isDesktop } = useLayout();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);

  const index = Math.max(0, tabs.findIndex((tab) => tab.key === selected));
  const tabWidth = isDesktop ? Math.min(DESKTOP_TAB_WIDTH, width / tabs.length) : width / tabs.length;
  const target = (width - tabWidth * tabs.length) / 2 + index * tabWidth + (tabWidth - BAR_WIDTH) / 2;

  useEffect(() => {
    if (!width) {
      return;
    }

    // The first placement and reduced motion jump; later changes slide.
    if (!placed.current || reduced) {
      placed.current = true;
      x.setValue(target);
      return;
    }

    Animated.timing(x, {
      duration: clayMotion.base,
      easing: clayMotion.easeOut,
      toValue: target,
      useNativeDriver: true,
    }).start();
  }, [reduced, target, width, x]);

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.row, style]}
    >
      {tabs.map((tab) => {
        const isActive = tab.key === selected;

        return (
          <Pressable
            accessibilityLabel={tab.accessibilityLabel}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={(state) => [
              styles.tab,
              isDesktop ? styles.tabDesktop : styles.tabShare,
              state.pressed && styles.tabPressed,
            ]}
          >
            {(state) => (
              <ClayText
                numberOfLines={1}
                style={[styles.label, (isActive || isHovered(state)) && styles.labelActive]}
                variant="body"
              >
                {tab.label}
              </ClayText>
            )}
          </Pressable>
        );
      })}
      {width ? <Animated.View style={[styles.bar, { transform: [{ translateX: x }] }]} /> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: {
    backgroundColor: clayColors.primary,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    bottom: 0,
    height: 3,
    left: 0,
    position: 'absolute',
    width: BAR_WIDTH,
  },
  label: {
    color: clayColors.caption,
    fontFamily: fontFamilies.medium,
  },
  labelActive: {
    color: clayColors.text,
    fontFamily: fontFamilies.semiBold,
  },
  row: {
    borderBottomColor: clayColors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget + 4,
  },
  tabDesktop: {
    width: DESKTOP_TAB_WIDTH,
  },
  tabPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  tabShare: {
    flex: 1,
  },
}));
