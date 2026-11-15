import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';

import { showToast } from '../../../components/common/toast';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayText } from '../../../components/ui/ClayText';
import { SHARE_LINKS_ENABLED } from '../../../config/links';
import { clayColors } from '../../../theme/colors';
import { clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { SENSITIVE_BLUR_RADIUS } from '../../feed/components/SensitiveCover';
import type { Post } from '../../feed/types';
import { PostSheet, SheetOption } from './PostSheet';
import { themed } from '../../../theme/themed';

export type SharePostModalProps = {
  /** False for the viewer's own posts and for "only me" posts. */
  canRepost?: boolean;
  onClose: () => void;
  /** Repost, or undo the repost when `post.isReposted` is already true. */
  onToggleRepost?: () => void;
  post: Post;
  visible: boolean;
};

export function SharePostModal({
  canRepost = true,
  onClose,
  onToggleRepost,
  post,
  visible,
}: SharePostModalProps) {
  const [copied, setCopied] = useState(false);

  // Uses the app's own scheme (see `scheme` in app.json): there is no web
  // domain behind the app yet, so an https link would lead nowhere.
  const postUrl = `mobilesocial://p/${post.id}`;

  const handleCopyLink = async () => {
    try {
      await Clipboard.setStringAsync(postUrl);
      setCopied(true);
      showToast('Đã sao chép liên kết bài viết.');
      onClose();
    } catch {
      showToast('Không sao chép được liên kết.', 'error');
    }
  };

  // Without share links the system sheet shares the post text alone, so it is
  // offered only for posts that have text.
  const canSystemShare = SHARE_LINKS_ENABLED || Boolean(post.content);

  const handleSystemShare = async () => {
    try {
      if (!SHARE_LINKS_ENABLED) {
        await Share.share({ message: post.content });
        onClose();
        return;
      }

      const shareMessage = post.content
        ? `${post.content}\n\n${postUrl}`
        : postUrl;

      await Share.share({
        message: shareMessage,
        url: postUrl,
      });
      onClose();
    } catch (error) {
      console.error('System share error:', error);
    }
  };

  const handleRepost = () => {
    onClose();
    onToggleRepost?.();
  };

  const displayName = post.author.displayName ?? post.author.username;
  const firstMedia = post.media[0];
  // A video is previewed by its poster; without one there is no picture to show.
  const previewUri = firstMedia?.type === 'VIDEO' ? firstMedia.thumbnailUrl : firstMedia?.url;
  const hasText = post.content.trim().length > 0;

  return (
    <PostSheet
      closeLabel="Đóng bảng chia sẻ bài viết"
      onClose={onClose}
      sheetLabel="Bảng chia sẻ bài viết"
      title="Chia sẻ bài viết"
      visible={visible}
    >
      {/* What is being shared: author, the first lines, the first picture. */}
      <View style={styles.preview}>
        <View style={styles.previewText}>
          <View style={styles.previewAuthor}>
            <UserAvatar avatarUrl={post.author.avatarUrl} name={displayName} size={24} />
            <ClayText numberOfLines={1} style={styles.previewName} variant="caption">
              {displayName}
            </ClayText>
          </View>
          <ClayText numberOfLines={2} style={styles.previewContent} variant="caption">
            {hasText ? post.content.trim() : `@${post.author.username}`}
          </ClayText>
        </View>
        {previewUri ? (
          <Image
            blurRadius={firstMedia.sensitive ? SENSITIVE_BLUR_RADIUS : 0}
            cachePolicy="memory-disk"
            contentFit="cover"
            source={{ cacheKey: `post-media-${firstMedia.id}`, uri: previewUri }}
            style={styles.previewThumb}
          />
        ) : null}
      </View>

      {SHARE_LINKS_ENABLED ? (
        <SheetOption
          accessibilityLabel="Sao chép liên kết bài viết"
          description={postUrl}
          icon={copied ? 'Check' : 'LinkSimple'}
          label="Sao chép liên kết"
          onPress={handleCopyLink}
        />
      ) : null}

      {canRepost ? (
        <SheetOption
          accessibilityLabel={
            post.isReposted ? 'Huỷ đăng lại bài viết' : 'Đăng lại lên Bảng tin của bạn'
          }
          description={
            post.isReposted
              ? 'Gỡ bài viết này khỏi trang cá nhân của bạn'
              : 'Chia sẻ bài viết này đến người theo dõi của bạn'
          }
          icon="Repeat"
          label={post.isReposted ? 'Huỷ đăng lại' : 'Đăng lại lên Bảng tin'}
          onPress={handleRepost}
        />
      ) : null}

      {canSystemShare ? (
        <SheetOption
          accessibilityLabel="Mở chia sẻ ứng dụng khác của hệ thống"
          description="Zalo, Messenger, tin nhắn và các ứng dụng trên máy"
          icon="Export"
          label="Chia sẻ qua ứng dụng khác"
          onPress={handleSystemShare}
        />
      ) : null}
    </PostSheet>
  );
}

const THUMB_SIZE = 56;

const styles = themed(() => StyleSheet.create({
  // A quiet well, not a second card: the sheet is already the floating layer.
  preview: {
    alignItems: 'center',
    backgroundColor: clayColors.canvas,
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: claySpacing.md,
    marginBottom: claySpacing.sm,
    marginHorizontal: claySpacing.lg,
    padding: claySpacing.md,
  },
  previewAuthor: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm,
  },
  previewContent: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.regular,
    marginTop: claySpacing.xs,
  },
  previewName: {
    color: clayColors.text,
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
  },
  previewText: {
    flex: 1,
  },
  previewThumb: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.small,
    height: THUMB_SIZE,
    width: THUMB_SIZE,
  },
}));
