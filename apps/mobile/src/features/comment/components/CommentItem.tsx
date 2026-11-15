import { memo, useCallback, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { RichText } from '../../../components/common/RichText';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayText } from '../../../components/ui/ClayText';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import type { PostComment } from '../types';
import { themed } from '../../../theme/themed';

// Comments are a dense list: 32px avatars (24px for replies), one fixed slot so text starts on one edge.
const AVATAR_SIZE = 32;
const REPLY_AVATAR_SIZE = 24;
const GUTTER = 16;

/** A small text button under a comment. A Pressable, so the keyboard can use it on the web. */
function TextAction({
  accessibilityLabel,
  label,
  onPress,
  style,
}: {
  accessibilityLabel?: string;
  label: string;
  onPress: () => void;
  style: StyleProp<TextStyle>;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
      onPress={onPress}
    >
      {(state) => (
        <ClayText style={[style, isHovered(state) && styles.textActionHover]} variant="meta">
          {label}
        </ClayText>
      )}
    </Pressable>
  );
}

export type CommentItemProps = {
  comment: PostComment;
  /** Indents the row: the comment is a reply shown under its parent. */
  isReply?: boolean;
  /** Opens the action menu (edit, delete, report). */
  onOpenActions?: (comment: PostComment) => void;
  onPressAuthor?: (userId: string) => void;
  onPressHashtag?: (tag: string) => void;
  onPressMention?: (username: string) => void;
  onReply?: (comment: PostComment) => void;
  onToggleLike: (comment: PostComment) => void;
  onToggleReplies?: (comment: PostComment) => void;
  repliesExpanded?: boolean;
};

/** One comment (or reply) row: avatar, name and time, text, then its actions. */
export const CommentItem = memo(function CommentItem({
  comment,
  isReply = false,
  onOpenActions,
  onPressAuthor,
  onPressHashtag,
  onPressMention,
  onReply,
  onToggleLike,
  onToggleReplies,
  repliesExpanded = false,
}: CommentItemProps) {
  const heartScale = useRef(new Animated.Value(1)).current;
  const reducedMotion = useReducedMotion();

  // The heart pops when a like is given, not when it is taken back.
  const handleLikePress = useCallback(() => {
    if (!comment.isLiked && !reducedMotion) {
      Animated.sequence([
        Animated.timing(heartScale, {
          duration: clayMotion.fast,
          easing: clayMotion.easeOut,
          toValue: 1.3,
          useNativeDriver: true,
        }),
        Animated.spring(heartScale, { friction: 4, toValue: 1, useNativeDriver: true }),
      ]).start();
    }

    onToggleLike(comment);
  }, [comment, heartScale, onToggleLike, reducedMotion]);

  const displayName = comment.author.displayName?.trim() || comment.author.username;
  // A comment still being sent has no server id yet, so it cannot be acted on.
  const isPending = comment.id.startsWith('temp-');
  const repliesCount = comment.repliesCount ?? 0;

  return (
    <Pressable
      accessibilityLabel={`Bình luận của ${displayName}`}
      delayLongPress={300}
      disabled={isPending || !onOpenActions}
      onLongPress={() => onOpenActions?.(comment)}
      style={[styles.container, isReply && styles.containerReply, isPending && styles.pending]}
    >
      {/* A reply hangs off a thin line in its parent's avatar column. */}
      {isReply ? <View style={styles.threadLine} /> : null}

      {/* ── Left: Author Avatar ─────────────────────────────── */}
      <Pressable
        accessibilityLabel={`Xem trang cá nhân của ${displayName}`}
        accessibilityRole="button"
        disabled={!onPressAuthor}
        onPress={() => onPressAuthor?.(comment.author.id)}
      >
        <UserAvatar
          avatarUrl={comment.author.avatarUrl}
          name={displayName}
          size={isReply ? REPLY_AVATAR_SIZE : AVATAR_SIZE}
        />
      </Pressable>

      {/* ── Center: Author Meta & Content ───────────────────── */}
      <View style={styles.contentWrap}>
        <View style={styles.metaRow}>
          <ClayText
            variant="caption"
            style={styles.displayName}
            numberOfLines={1}
            onPress={onPressAuthor ? () => onPressAuthor(comment.author.id) : undefined}
          >
            {displayName}
          </ClayText>
          <ClayText variant="meta" style={styles.timeAgo} numberOfLines={1}>
            {formatTimeAgo(comment.createdAt)}
          </ClayText>
        </View>

        <RichText
          onPressHashtag={onPressHashtag}
          onPressMention={onPressMention}
          style={styles.commentText}
          text={comment.content}
        />

        {!isPending ? (
          <View style={styles.footerRow}>
            {onReply ? (
              <TextAction
                label="Trả lời"
                onPress={() => onReply(comment)}
                style={styles.footerAction}
              />
            ) : null}
            {comment.editedAt ? (
              <ClayText style={styles.footerNote} variant="meta">
                đã chỉnh sửa
              </ClayText>
            ) : null}
            {onOpenActions ? (
              <TextAction
                accessibilityLabel="Tuỳ chọn bình luận"
                label="Thêm"
                onPress={() => onOpenActions(comment)}
                style={styles.footerAction}
              />
            ) : null}
          </View>
        ) : null}

        {!isReply && repliesCount > 0 && onToggleReplies ? (
          <TextAction
            label={repliesExpanded ? 'Ẩn trả lời' : `Xem ${repliesCount} trả lời`}
            onPress={() => onToggleReplies(comment)}
            style={styles.repliesToggle}
          />
        ) : null}
      </View>

      {/* ── Right: Like button ──────────────────────────────── */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={comment.isLiked ? 'Unlike comment' : 'Like comment'}
        disabled={isPending}
        hitSlop={10}
        onPress={handleLikePress}
        style={(state) => [
          styles.likeButton,
          (state.pressed || isHovered(state)) && styles.likeButtonHover,
        ]}
      >
        <Animated.View style={{ transform: [{ scale: heartScale }] }}>
          <ClayIcon
            name="Heart"
            size={16}
            weight={comment.isLiked ? 'fill' : 'regular'}
            color={comment.isLiked ? clayColors.liked : clayColors.caption}
          />
        </Animated.View>

        {comment.likesCount > 0 ? (
          <ClayText
            variant="meta"
            style={[
              styles.likesCount,
              comment.isLiked ? styles.likesCountLiked : undefined,
            ]}
          >
            {comment.likesCount}
          </ClayText>
        ) : null}
      </Pressable>
    </Pressable>
  );
});

const styles = themed(() => StyleSheet.create({
  commentText: {
    color: clayColors.text,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 2,
  },
  container: {
    alignItems: 'flex-start',
    backgroundColor: clayColors.surface,
    flexDirection: 'row',
    paddingLeft: GUTTER,
    paddingRight: claySpacing.xs,
    paddingVertical: claySpacing.sm,
  },
  containerReply: {
    paddingLeft: GUTTER + AVATAR_SIZE + claySpacing.md,
  },
  contentWrap: {
    flex: 1,
    marginLeft: claySpacing.md,
  },
  footerAction: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.semiBold,
    paddingVertical: 4,
  },
  footerNote: {
    color: clayColors.caption,
    paddingVertical: 4,
  },
  footerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.base,
  },
  pending: {
    opacity: 0.6,
  },
  textActionHover: {
    textDecorationLine: 'underline',
  },
  repliesToggle: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.semiBold,
    paddingVertical: 4,
  },
  displayName: {
    color: clayColors.text,
    flexShrink: 1,
    fontSize: 14,
    fontFamily: fontFamilies.semiBold,
    lineHeight: 20,
  },
  likeButton: {
    alignItems: 'center',
    minHeight: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
    paddingTop: 4,
  },
  likeButtonHover: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.control,
  },
  // Centred under the parent's avatar (16 margin + half of 32), full height of the row.
  threadLine: {
    backgroundColor: clayColors.border,
    bottom: 0,
    left: GUTTER + AVATAR_SIZE / 2 - 1,
    position: 'absolute',
    top: 0,
    width: 2,
  },
  likesCount: {
    ...tabularNums,
    color: clayColors.caption,
    marginTop: 2,
  },
  likesCountLiked: {
    color: clayColors.liked,
  },
  metaRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: claySpacing.sm,
  },
  timeAgo: {
    color: clayColors.caption,
    flexShrink: 0,
  },
}));
