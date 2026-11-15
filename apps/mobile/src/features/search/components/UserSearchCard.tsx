import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { searchColors } from '../searchTheme';
import type { SearchedUser } from '../types';
import { themed } from '../../../theme/themed';

const AVATAR_SIZE = 40;

function formatCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(count);
}

export type UserSearchCardProps = {
  /** The rows form one white block; the first and last carry its corners. */
  first?: boolean;
  isPending?: boolean;
  last?: boolean;
  onPressUser?: (user: SearchedUser) => void;
  onToggleFollow: (user: SearchedUser) => void;
  user: SearchedUser;
};

/**
 * One person in the search results or suggestions: avatar, name, a grey line
 * of who they are, and a tonal Follow button (an action repeated down a list).
 */
export const UserSearchCard = memo(function UserSearchCard({
  first = false,
  isPending = false,
  last = false,
  onPressUser,
  onToggleFollow,
  user,
}: UserSearchCardProps) {
  const { isDesktop } = useLayout();
  const handlePressFollow = useCallback(() => onToggleFollow(user), [onToggleFollow, user]);

  const displayName = user.displayName?.trim() || user.username;
  const isFollowing = user.isFollowing;
  // Line 3: the follower count as a figure; on desktop the bio follows it, which is what gets cut.
  // Phones have ~150px beside the avatar and the button: the figure alone, or the bio when it is unknown.
  const count = user.followersCount !== null ? `${formatCount(user.followersCount)} người theo dõi` : null;
  const details = isDesktop ? [count, user.bio].filter(Boolean).join(' · ') : (count ?? user.bio);

  return (
    <Pressable
      accessibilityLabel={`Xem trang cá nhân của @${user.username}`}
      accessibilityRole="button"
      onPress={() => onPressUser?.(user)}
      style={(state) => [
        styles.row,
        first ? styles.rowFirst : styles.rowRule,
        last && styles.rowLast,
        (state.pressed || isHovered(state)) && styles.rowPressed,
      ]}
    >
      <UserAvatar avatarUrl={user.avatarUrl} name={displayName} size={AVATAR_SIZE} />

      <View style={styles.info}>
        <ClayText numberOfLines={1} style={styles.displayName} variant="body">
          {displayName}
        </ClayText>
        <ClayText numberOfLines={1} style={styles.meta} variant="caption">
          @{user.username}
        </ClayText>
        {details ? (
          <ClayText numberOfLines={1} style={styles.bio} variant="caption">
            {details}
          </ClayText>
        ) : null}
      </View>

      <ClayButton
        accessibilityLabel={
          isFollowing ? `Bỏ theo dõi @${user.username}` : `Theo dõi @${user.username}`
        }
        isLoading={isPending}
        label={isFollowing ? 'Đang theo dõi' : 'Theo dõi'}
        onPress={handlePressFollow}
        size="sm"
        style={styles.followButton}
        variant={isFollowing ? 'secondary' : 'tonal'}
      />
    </Pressable>
  );
});

const edge = themed(() => ({ borderColor: clayColors.border, borderLeftWidth: 1, borderRightWidth: 1 }) as const);

const styles = themed(() => StyleSheet.create({
  bio: {
    color: searchColors.textSecondary,
    fontFamily: fontFamilies.regular,
    marginTop: 2,
  },
  displayName: {
    color: searchColors.text,
    fontFamily: fontFamilies.semiBold,
  },
  followButton: {
    minWidth: 104,
  },
  info: {
    flex: 1,
    justifyContent: 'center',
    marginHorizontal: claySpacing.md,
  },
  meta: {
    ...tabularNums,
    color: searchColors.caption,
    fontFamily: fontFamilies.regular,
    marginTop: 2,
  },
  // Rows share one block: side edges on every row, the corners on the first and last.
  row: {
    ...edge,
    alignItems: 'center',
    backgroundColor: searchColors.surface,
    flexDirection: 'row',
    minHeight: 72,
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  rowFirst: {
    borderTopLeftRadius: clayRadii.card,
    borderTopRightRadius: clayRadii.card,
    borderTopWidth: 1,
  },
  rowLast: {
    borderBottomLeftRadius: clayRadii.card,
    borderBottomRightRadius: clayRadii.card,
    borderBottomWidth: 1,
  },
  rowPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  rowRule: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
  },
}));
