import { StyleSheet, View } from 'react-native';

import { Skeleton } from '../../../components/ui/Skeleton';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';

const ROWS = [0, 1, 2, 3, 4, 5];

/** Loading: one block of rows in the shape of the real ones (avatar, two lines, a picture). */
export function NotificationSkeleton() {
  const { isDesktop } = useLayout();

  return (
    <View accessibilityLabel="Đang tải thông báo" style={[styles.block, !isDesktop && styles.blockInset]}>
      {ROWS.map((row) => (
        <View key={row} style={[styles.row, row > 0 && styles.rowRule]}>
          <Skeleton circle width={44} />
          <View style={styles.lines}>
            <Skeleton height={14} width={row % 2 ? '70%' : '88%'} />
            <Skeleton height={12} width="30%" />
          </View>
          <Skeleton height={48} radius={claySpacing.sm} width={48} />
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  block: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  blockInset: {
    marginHorizontal: clayDimensions.gutter,
  },
  lines: {
    flex: 1,
    gap: claySpacing.sm,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    padding: claySpacing.base,
  },
  rowRule: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
  },
}));
