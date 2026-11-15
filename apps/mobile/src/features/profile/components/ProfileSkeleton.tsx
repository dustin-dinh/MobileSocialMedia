import { StyleSheet, View } from 'react-native';

import { Skeleton } from '../../../components/ui/Skeleton';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { PROFILE_AVATAR, PROFILE_COVER_HEIGHT } from './ProfileHeader';
import { themed } from '../../../theme/themed';

const GUTTER = clayDimensions.gutter;

/** Posts still loading under a profile: two blocks in the shape of a post card. */
export function PostListSkeleton() {
  const { feedColumn, isDesktop } = useLayout();

  return (
    <View accessibilityLabel="Đang tải bài viết" accessibilityRole="progressbar" style={feedColumn}>
      {[0, 1].map((item) => (
        <View key={item} style={[styles.post, isDesktop && styles.postDesktop]}>
          <View style={styles.postAuthor}>
            <Skeleton circle width={40} />
            <View style={styles.postAuthorLines}>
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

/** A profile still loading: the header's own layout (cover, avatar, name, counts, tabs), then posts. */
export function ProfileSkeleton() {
  const { isDesktop, wideColumn } = useLayout();
  const avatar = isDesktop ? PROFILE_AVATAR.desktop : PROFILE_AVATAR.phone;

  return (
    <View accessibilityLabel="Đang tải trang cá nhân" accessibilityRole="progressbar" style={styles.page}>
      <View style={wideColumn}>
        <View style={[styles.header, isDesktop && styles.headerDesktop]}>
          <Skeleton
            height={isDesktop ? PROFILE_COVER_HEIGHT.desktop : PROFILE_COVER_HEIGHT.phone}
            radius={0}
          />
          <View style={[styles.body, isDesktop && styles.bodyDesktop]}>
            <View style={[styles.avatarRing, { marginTop: -(avatar / 2 + PROFILE_AVATAR.ring) }]}>
              <Skeleton circle width={avatar} />
            </View>
            <Skeleton height={22} style={styles.name} width={180} />
            <Skeleton width={110} />
            <Skeleton style={styles.bio} width="80%" />
            <View style={styles.stats}>
              <Skeleton height={36} width={56} />
              <Skeleton height={36} width={96} />
              <Skeleton height={36} width={96} />
            </View>
          </View>
        </View>
        <PostListSkeleton />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  avatarRing: {
    alignSelf: 'flex-start',
    backgroundColor: clayColors.surface,
    borderRadius: clayRadii.avatar,
    padding: PROFILE_AVATAR.ring,
  },
  bio: {
    marginTop: claySpacing.md,
  },
  body: {
    gap: claySpacing.sm,
    paddingBottom: claySpacing.xl,
    paddingHorizontal: GUTTER,
  },
  bodyDesktop: {
    paddingHorizontal: claySpacing.xl,
  },
  header: {
    backgroundColor: clayColors.surface,
    marginBottom: claySpacing.sm,
  },
  headerDesktop: {
    ...clayStyles.raised,
    marginBottom: claySpacing.base,
    marginHorizontal: GUTTER,
    overflow: 'hidden',
  },
  name: {
    marginTop: claySpacing.sm,
  },
  page: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  post: {
    backgroundColor: clayColors.surface,
    gap: claySpacing.sm,
    marginBottom: claySpacing.sm,
    padding: GUTTER,
  },
  postAuthor: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    marginBottom: claySpacing.xs,
  },
  postAuthorLines: {
    gap: claySpacing.sm,
  },
  postDesktop: {
    ...clayStyles.raisedLite,
    marginBottom: claySpacing.base,
  },
  stats: {
    flexDirection: 'row',
    gap: claySpacing.xl,
    marginTop: claySpacing.sm,
  },
}));
