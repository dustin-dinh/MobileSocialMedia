import { StyleSheet, View } from 'react-native';

import { Skeleton } from '../../../components/ui/Skeleton';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { clayDimensions, claySpacing } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';

const ROWS = [1, 2, 3, 4, 5];

type SearchSkeletonProps = {
  /** `posts` stands in for post cards; `users` (default) for the people block. */
  variant?: 'posts' | 'users';
};

/** Loading in the shape of what is coming: the people block, or two post cards. */
export function SearchSkeleton({ variant = 'users' }: SearchSkeletonProps) {
  if (variant === 'posts') {
    return (
      <View accessibilityLabel="Đang tải" accessibilityRole="progressbar">
        {[0, 1].map((item) => (
          <View key={item} style={styles.post}>
            <View style={styles.postAuthor}>
              <Skeleton circle width={40} />
              <View style={styles.lines}>
                <Skeleton width={140} />
                <Skeleton height={12} width={90} />
              </View>
            </View>
            <Skeleton width="92%" />
            <Skeleton width="64%" />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View accessibilityLabel="Đang tải" accessibilityRole="progressbar" style={styles.block}>
      {ROWS.map((item, index) => (
        <View key={item} style={[styles.row, index > 0 && styles.rowRule]}>
          <Skeleton circle width={40} />
          <View style={styles.lines}>
            <Skeleton height={15} width="60%" />
            <Skeleton height={13} width="40%" />
          </View>
          <Skeleton height={36} radius={12} width={96} />
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  block: {
    ...clayStyles.raisedLite,
    overflow: 'hidden',
  },
  lines: {
    flex: 1,
    gap: claySpacing.sm,
  },
  post: {
    backgroundColor: clayColors.surface,
    gap: claySpacing.sm,
    marginBottom: claySpacing.sm,
    padding: clayDimensions.gutter,
  },
  postAuthor: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    marginBottom: claySpacing.xs,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 72,
    paddingHorizontal: clayDimensions.gutter,
  },
  rowRule: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
  },
}));
