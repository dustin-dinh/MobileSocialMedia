import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import type { AppNotification, NotificationType } from '../types';
import { themed } from '../../../theme/themed';

const AVATAR_SIZE = 44;
const GLYPH_SIZE = 20;
const THUMBNAIL_SIZE = 48;

const ACTION_TEXT: Record<NotificationType, string> = {
  COMMENT: 'đã bình luận về bài viết của bạn.',
  FOLLOW: 'đã bắt đầu theo dõi bạn.',
  FOLLOW_ACCEPT: 'đã chấp nhận yêu cầu theo dõi của bạn.',
  FOLLOW_REQUEST: 'muốn theo dõi bạn.',
  LIKE: 'đã thích bài viết của bạn.',
  MENTION: 'đã nhắc đến bạn.',
  REPLY: 'đã trả lời bình luận của bạn.',
  REPOST: 'đã đăng lại bài viết của bạn.',
};

/** The mark on the avatar says what happened: a like is the brand hue, talk is the accent, a follow is ink. */
const GLYPHS = themed<Record<NotificationType, { color: string; icon: string; filled: boolean }>>(() => ({
  COMMENT: { color: clayColors.accent, filled: false, icon: 'ChatCircle' },
  FOLLOW: { color: clayColors.text, filled: true, icon: 'User' },
  FOLLOW_ACCEPT: { color: clayColors.text, filled: true, icon: 'User' },
  FOLLOW_REQUEST: { color: clayColors.text, filled: true, icon: 'User' },
  LIKE: { color: clayColors.liked, filled: true, icon: 'Heart' },
  MENTION: { color: clayColors.accent, filled: false, icon: 'ChatCircle' },
  REPLY: { color: clayColors.accent, filled: false, icon: 'ChatCircle' },
  REPOST: { color: clayColors.success, filled: false, icon: 'Repeat' },
}));

function TypeGlyph({ ringColor, type }: { ringColor: string; type: NotificationType }) {
  const glyph = GLYPHS[type];

  return (
    <View style={[styles.glyph, { backgroundColor: glyph.color, borderColor: ringColor }]}>
      {/* Filled shapes read at 12px; a filled speech bubble or arrows do not, so those stay outlined. */}
      <ClayIcon
        // The inverse of the fill: white on the light theme, the dark surface on the lighter dark-theme hues.
        color={clayColors.surface}
        name={glyph.icon}
        size={12}
        weight={glyph.filled ? 'fill' : 'bold'}
      />
    </View>
  );
}

export type NotificationItemProps = {
  /** First and last row of its time section: they carry the block's corners. */
  first?: boolean;
  isFollowPending?: boolean;
  last?: boolean;
  notification: AppNotification;
  onPressItem: (notification: AppNotification) => void;
  onToggleFollowBack: (notification: AppNotification) => void;
};

/**
 * One notification: the actor's avatar with a type mark, what they did and
 * when, then the post it is about or a follow-back button. Rows of one time
 * section sit in one white block; an unread row is tinted and its name is bold.
 */
export const NotificationItem = memo(function NotificationItem({
  first = true,
  isFollowPending = false,
  last = true,
  notification,
  onPressItem,
  onToggleFollowBack,
}: NotificationItemProps) {
  const { isDesktop } = useLayout();
  const actorName = notification.actor.displayName?.trim() || notification.actor.username;
  const isUnread = !notification.isRead;
  const hasCommentText = notification.type === 'COMMENT' && Boolean(notification.commentText);
  const restTone = isUnread ? clayColors.primarySoft : clayColors.surface;

  return (
    <View style={[styles.block, !isDesktop && styles.blockInset, first && styles.blockFirst, last && styles.blockLast]}>
      <Pressable
        accessibilityLabel={`Thông báo từ ${actorName}${isUnread ? ', chưa đọc' : ''}`}
        accessibilityRole="button"
        onPress={() => onPressItem(notification)}
        style={(state) => [
          styles.row,
          !first && styles.rowRule,
          { backgroundColor: restTone },
          (state.pressed || isHovered(state)) && {
            backgroundColor: isUnread ? clayColors.primaryTrack : clayColors.surfaceWell,
          },
        ]}
      >
        <View style={styles.avatar}>
          <UserAvatar avatarUrl={notification.actor.avatarUrl} name={actorName} size={AVATAR_SIZE} />
          <TypeGlyph ringColor={restTone} type={notification.type} />
        </View>

        <View style={styles.content}>
          <ClayText numberOfLines={3} style={[styles.description, isUnread && styles.descriptionUnread]}>
            <ClayText style={[styles.actorName, isUnread && styles.actorNameUnread]}>{actorName}</ClayText>{' '}
            {hasCommentText ? 'đã bình luận:' : ACTION_TEXT[notification.type]}
          </ClayText>
          {hasCommentText ? (
            <ClayText numberOfLines={2} style={styles.quote} variant="caption">
              “{notification.commentText}”
            </ClayText>
          ) : !notification.postImageUrl && notification.postPreview && notification.type !== 'FOLLOW' ? (
            <ClayText numberOfLines={1} style={styles.quote} variant="caption">
              “{notification.postPreview}”
            </ClayText>
          ) : null}
          <ClayText style={[styles.time, isUnread && styles.timeUnread]} variant="meta">
            {formatTimeAgo(notification.createdAt)}
          </ClayText>
        </View>

        {notification.type === 'FOLLOW' ? (
          <ClayButton
            accessibilityLabel={
              notification.isFollowingBack ? `Đang theo dõi ${actorName}` : `Theo dõi lại ${actorName}`
            }
            disabled={isFollowPending}
            isLoading={isFollowPending}
            onPress={() => onToggleFollowBack(notification)}
            size="sm"
            style={styles.trailing}
            title={notification.isFollowingBack ? 'Đang theo dõi' : 'Theo dõi lại'}
            variant={notification.isFollowingBack ? 'secondary' : 'primary'}
          />
        ) : notification.postImageUrl ? (
          <Image
            cachePolicy="memory-disk"
            contentFit="cover"
            source={{ uri: notification.postImageUrl }}
            style={[styles.thumbnail, styles.trailing]}
          />
        ) : null}
      </Pressable>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  actorName: {
    color: clayColors.text,
    fontFamily: fontFamilies.semiBold,
  },
  actorNameUnread: {
    fontFamily: fontFamilies.bold,
  },
  avatar: {
    height: AVATAR_SIZE,
    width: AVATAR_SIZE,
  },
  // The block: rows of one section share its white face, its edge and its corners.
  block: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden',
  },
  blockFirst: {
    borderTopLeftRadius: clayRadii.card,
    borderTopRightRadius: clayRadii.card,
    borderTopWidth: 1,
  },
  // Phones: inset by the page gutter. Desktop: the column is the inset.
  blockInset: {
    marginHorizontal: clayDimensions.gutter,
  },
  blockLast: {
    borderBottomLeftRadius: clayRadii.card,
    borderBottomRightRadius: clayRadii.card,
    borderBottomWidth: 1,
  },
  content: {
    flex: 1,
  },
  description: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  descriptionUnread: {
    color: clayColors.text,
  },
  glyph: {
    alignItems: 'center',
    borderRadius: GLYPH_SIZE / 2,
    borderWidth: 2,
    bottom: -4,
    height: GLYPH_SIZE + 4,
    justifyContent: 'center',
    position: 'absolute',
    right: -4,
    width: GLYPH_SIZE + 4,
  },
  quote: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.regular,
    marginTop: 2,
  },
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: claySpacing.md,
    padding: claySpacing.base,
  },
  rowRule: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
  },
  thumbnail: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.small,
    height: THUMBNAIL_SIZE,
    width: THUMBNAIL_SIZE,
  },
  time: {
    ...tabularNums,
    color: clayColors.caption,
    marginTop: claySpacing.xs,
  },
  timeUnread: {
    color: clayColors.primaryText,
    fontFamily: fontFamilies.medium,
  },
  // The action or the picture sits in the middle of the row's height, on one right edge.
  trailing: {
    alignSelf: 'center',
  },
}));
