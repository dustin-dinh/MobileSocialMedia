import { StyleSheet, View } from 'react-native';

import { Skeleton } from '../../../components/ui/Skeleton';
import { clayColors } from '../../../theme/colors';
import { clayStyles } from '../../../theme/clay';
import { useLayout } from '../../../theme/layout';
import { claySpacing } from '../../../theme/spacing';
import { feedSpacing } from '../feedTheme';
import { themed } from '../../../theme/themed';

/** One post in the shape of a post: header, three lines of text and a picture. */
function PostSkeletonCard({ withMedia }: { withMedia: boolean }) {
  const { isDesktop } = useLayout();

  return (
    <View style={[styles.card, isDesktop && styles.cardDesktop]}>
      <View style={styles.header}>
        <Skeleton circle width={40} />
        <View style={styles.headerText}>
          <Skeleton height={14} width="38%" />
          <Skeleton height={12} width="26%" />
        </View>
      </View>
      <View style={styles.lines}>
        <Skeleton height={14} />
        <Skeleton height={14} width="92%" />
        <Skeleton height={14} width="64%" />
      </View>
      {withMedia ? (
        <View style={isDesktop && styles.mediaDesktop}>
          <Skeleton height={240} radius={isDesktop ? 14 : 0} />
        </View>
      ) : null}
      <View style={styles.actions}>
        <Skeleton height={20} width={44} />
        <Skeleton height={20} width={44} />
        <Skeleton height={20} width={44} />
      </View>
    </View>
  );
}

/** Loading state of the feed: a few posts, so the page keeps its shape when the real ones arrive. */
export function PostSkeleton({ accessibilityLabel = 'Đang tải bài viết' }: { accessibilityLabel?: string }) {
  return (
    <View accessibilityLabel={accessibilityLabel} accessibilityRole="progressbar">
      <PostSkeletonCard withMedia={false} />
      <PostSkeletonCard withMedia />
      <PostSkeletonCard withMedia={false} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: claySpacing.lg,
    padding: feedSpacing.cardPadding,
  },
  card: {
    backgroundColor: clayColors.surface,
    marginBottom: feedSpacing.cardGap,
  },
  cardDesktop: {
    ...clayStyles.raised,
    marginBottom: claySpacing.md,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    padding: feedSpacing.cardPadding,
  },
  headerText: {
    flex: 1,
    gap: claySpacing.sm - 2,
  },
  lines: {
    gap: claySpacing.sm,
    paddingBottom: claySpacing.base,
    paddingHorizontal: feedSpacing.cardPadding,
  },
  mediaDesktop: {
    paddingHorizontal: feedSpacing.cardPadding,
  },
}));
