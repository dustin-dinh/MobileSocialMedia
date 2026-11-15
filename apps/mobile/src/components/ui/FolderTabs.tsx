import { Pressable, StyleSheet, View } from 'react-native';

import { ClayText } from './ClayText';
import { clayColors } from '../../theme/colors';
import { isHovered } from '../../theme/layout';
import { clayRadii, claySpacing } from '../../theme/spacing';
import { fontFamilies, tabularNums } from '../../theme/typography';
import { themed } from '../../theme/themed';

export type FolderTab<Key extends string> = {
  accessibilityLabel: string;
  count: number;
  key: Key;
  label: string;
};

type FolderTabsProps<Key extends string> = {
  onChange: (key: Key) => void;
  selected: Key;
  tabs: FolderTab<Key>[];
};

// The options are 36 high inside a 44 track; touches reach the full 44.
const HIT_SLOP = { bottom: 4, top: 4 };

/**
 * A segmented control as wide as its options. The selected option takes the
 * brand's pale tint with its dark ink; each option carries its count.
 * Used by the inbox folders and the notification filter.
 */
export function FolderTabs<Key extends string>({ onChange, selected, tabs }: FolderTabsProps<Key>) {
  return (
    <View accessibilityRole="tablist" style={styles.track}>
      {tabs.map((tab) => {
        const isActive = tab.key === selected;

        return (
          <Pressable
            accessibilityLabel={tab.accessibilityLabel}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            hitSlop={HIT_SLOP}
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={(state) => [
              styles.option,
              isActive && styles.optionActive,
              !isActive && (state.pressed || isHovered(state)) && styles.optionHover,
            ]}
          >
            {/* One run of text ("Tất cả 12"): the count is a nested span, not a separate chip. */}
            <ClayText style={[styles.label, isActive && styles.labelActive]} variant="caption">
              {tab.label}{' '}
              <ClayText style={[styles.count, isActive && styles.countActive]} variant="caption">
                {tab.count > 99 ? '99+' : tab.count}
              </ClayText>
            </ClayText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  count: {
    ...tabularNums,
    color: clayColors.caption,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  countActive: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  label: {
    color: clayColors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  labelActive: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  option: {
    alignItems: 'center',
    borderRadius: clayRadii.small,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: claySpacing.md,
  },
  optionActive: {
    backgroundColor: clayColors.primarySoft,
  },
  optionHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  track: {
    alignSelf: 'flex-start',
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 2,
    padding: 3,
  },
}));
