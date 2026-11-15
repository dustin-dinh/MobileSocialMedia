import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import type { HostInstance } from 'react-native';
import { Image } from 'expo-image';

import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { clayColors } from '../../../theme/colors';
import { clayStyles } from '../../../theme/clay';
import { isHovered, useLayout, webLayout } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { tabularNums } from '../../../theme/typography';
import { feedSpacing } from '../feedTheme';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { ClaySurface } from '../../../components/ui/ClaySurface';
import { ClayText } from '../../../components/ui/ClayText';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ImageViewer } from '../../../components/common/ImageViewer';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { zoomInCursor } from '../../../components/common/ZoomableImage';
import type { Post, PostMedia } from '../types';
import { FeedVideo } from './FeedVideo';
import { SENSITIVE_BLUR_RADIUS, SensitiveCover } from './SensitiveCover';
import { ReactionBar, ReactionPicker } from './ReactionPicker';
import { reactionOf, type ReactionType } from '../reactions';
import { RichText } from '../../../components/common/RichText';
import { showToast } from '../../../components/common/toast';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { useAuthSession } from '../../auth/authSession';
import { ReportModal } from '../../report/ReportModal';
import type { ReportTarget } from '../../report/reportService';
import { feedService } from '../services/feedService';
import { PostOptionsModal } from '../../post/components/PostOptionsModal';
import { SharePostModal } from '../../post/components/SharePostModal';
import { EditPostModal } from '../../post/components/EditPostModal';
import { DeletePostModal } from '../../post/components/DeletePostModal';
import { PostPrivacyModal } from '../../post/components/PostPrivacyModal';
import { postService } from '../../post/services/postService';
import { feedEvents } from '../feedEvents';
import { setUserMuted } from '../../profile/muteUser';
import { themed } from '../../../theme/themed';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AVATAR_SIZE = 40;
// Photos keep their own shape between portrait 4:5 and wide 1.91:1, like the
// chat and the profile grid; without a known size they are 4:3.
const MIN_RATIO = 0.8;
const MAX_RATIO = 1.91;
const DEFAULT_RATIO = 4 / 3;

/**
 * The media box: as wide as the card's media area (the whole card on phones,
 * inside the margins on desktop web) and never taller than the window allows.
 */
type MediaBox = { maxHeight: number; width: number };

const ratioOf = (media: PostMedia) =>
  media.width && media.height
    ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, media.width / media.height))
    : DEFAULT_RATIO;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Compact number formatter (1200 → "1.2K"). */
function formatCount(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }

  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }

  return String(n);
}

// ---------------------------------------------------------------------------
// Media section
// ---------------------------------------------------------------------------

/**
 * Signed media URLs change on every load (private bucket), so images cache by
 * media id. A sensitive image stays blurred under a cover until tapped; its
 * author sees it clear, as the sender of a chat image does.
 */
function PostImage({
  isBlurred,
  media,
  onOpen,
  onReveal,
  size,
}: {
  isBlurred: boolean;
  media: PostMedia;
  /** Opens the full-screen viewer on this picture; not for a video poster or a picture still under its cover. */
  onOpen?: () => void;
  onReveal: () => void;
  size: { height: number; width: number };
}) {
  // A video inside a carousel shows its poster.
  const uri = media.type === 'VIDEO' ? (media.thumbnailUrl ?? media.url) : media.url;
  const picture = (
    <Image
      accessibilityIgnoresInvertColors
      accessibilityLabel={isBlurred ? 'Ảnh có thể nhạy cảm, đang bị làm mờ' : undefined}
      blurRadius={isBlurred ? SENSITIVE_BLUR_RADIUS : 0}
      cachePolicy="memory-disk"
      contentFit="cover"
      source={{ cacheKey: `post-media-${media.id}`, uri }}
      style={size}
      transition={clayMotion.base}
    />
  );

  return (
    // The well shows until the picture fades in, so the post never jumps.
    <View style={[styles.mediaWell, size]}>
      {onOpen && !isBlurred ? (
        <Pressable accessibilityLabel="Xem ảnh phóng to" accessibilityRole="imagebutton" onPress={onOpen} style={zoomInCursor}>
          {picture}
        </Pressable>
      ) : (
        picture
      )}
      {isBlurred ? <SensitiveCover onReveal={onReveal} /> : null}
    </View>
  );
}

function MediaGrid({
  box,
  isOwn,
  items,
  onPressVideo,
  radius,
}: {
  box: MediaBox;
  isOwn: boolean;
  items: PostMedia[];
  onPressVideo: () => void;
  /** 0 on phones (edge to edge), the media radius inside a desktop card. */
  radius: number;
}) {
  const { isDesktop } = useLayout();
  const listRef = useRef<FlatList<PostMedia>>(null);
  const [slide, setSlide] = useState(0);
  // Sensitive pictures the person has chosen to show (the author sees their own clear).
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const first = items[0];
  const isBlurred = (media: PostMedia) => Boolean(media.sensitive) && !revealed.has(media.id) && !isOwn;
  // The viewer swipes through the pictures that are showing: videos and covered pictures stay out of it.
  const viewable = items.filter((media) => media.type === 'IMAGE' && !isBlurred(media));
  const renderImage = (media: PostMedia, size: { height: number; width: number }) => (
    <PostImage
      isBlurred={isBlurred(media)}
      media={media}
      onOpen={media.type === 'IMAGE' ? () => setViewerAt(viewable.findIndex((item) => item.id === media.id)) : undefined}
      onReveal={() => setRevealed((current) => new Set(current).add(media.id))}
      size={size}
    />
  );
  const viewer =
    viewerAt !== null && viewable.length > 0 ? (
      <ImageViewer images={viewable.map((media) => media.url)} index={viewerAt} onClose={() => setViewerAt(null)} />
    ) : null;

  if (items.length === 1 && first.type === 'VIDEO') {
    // A 4:5 poster as wide as the box would be taller than a short window:
    // it keeps its ratio and stands centred on a dark stage instead.
    const height = Math.min(Math.round(box.width * 1.25), box.maxHeight);

    return (
      <View style={[styles.videoStage, { borderRadius: radius }]}>
        <FeedVideo
          media={first}
          onPress={onPressVideo}
          style={{ alignSelf: 'center', borderRadius: 0, height, width: Math.round(height * 0.8) }}
        />
      </View>
    );
  }

  // One height for every slide, from the first picture, so the card does not resize while swiping.
  const size = { height: Math.min(Math.round(box.width / ratioOf(first)), box.maxHeight), width: box.width };

  if (items.length === 1) {
    return (
      <View style={[styles.clip, { borderRadius: radius }]}>
        {renderImage(first, size)}
        {viewer}
      </View>
    );
  }

  const goTo = (index: number) =>
    listRef.current?.scrollToOffset({ animated: true, offset: index * size.width });

  return (
    <View style={[styles.clip, { borderRadius: radius }]}>
      <FlatList
        data={items}
        decelerationRate="fast"
        extraData={revealed}
        getItemLayout={(_, index) => ({ index, length: size.width, offset: index * size.width })}
        horizontal
        keyExtractor={(item) => item.id}
        onScroll={(event) => setSlide(Math.round(event.nativeEvent.contentOffset.x / size.width))}
        pagingEnabled
        ref={listRef}
        renderItem={({ item }) => renderImage(item, size)}
        scrollEventThrottle={32}
        showsHorizontalScrollIndicator={false}
        style={{ width: size.width }}
      />
      {viewer}
      <View pointerEvents="none" style={styles.dots}>
        {items.map((item, index) => (
          <View key={item.id} style={[styles.dot, index === slide && styles.dotActive]} />
        ))}
      </View>
      {/* A mouse cannot swipe: desktop web gets previous / next buttons. */}
      {isDesktop && slide > 0 ? (
        <Pressable
          accessibilityLabel="Ảnh trước"
          accessibilityRole="button"
          onPress={() => goTo(slide - 1)}
          style={(state) => [
            styles.carouselArrow,
            styles.carouselArrowLeft,
            isHovered(state) && styles.carouselArrowHover,
          ]}
        >
          <ClayIcon color={clayColors.onPrimary} name="CaretLeft" size={20} weight="bold" />
        </Pressable>
      ) : null}
      {isDesktop && slide < items.length - 1 ? (
        <Pressable
          accessibilityLabel="Ảnh sau"
          accessibilityRole="button"
          onPress={() => goTo(slide + 1)}
          style={(state) => [
            styles.carouselArrow,
            styles.carouselArrowRight,
            isHovered(state) && styles.carouselArrowHover,
          ]}
        >
          <ClayIcon color={clayColors.onPrimary} name="CaretRight" size={20} weight="bold" />
        </Pressable>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main PostCard (memoized)
// ---------------------------------------------------------------------------

export type PostCardProps = {
  /** The card is the subject of the Post detail screen: tapping it must not reopen it. */
  isDetail?: boolean;
  onPressComment?: (post: Post) => void;
  onToggleLike?: (post: Post) => void;
  onToggleSave?: (post: Post) => void;
  post: Post;
};

export const PostCard = memo(function PostCard({
  isDetail = false,
  onPressComment,
  onToggleLike,
  onToggleSave,
  post,
}: PostCardProps) {
  const { user } = useAuthSession();
  const likeScale = useRef(new Animated.Value(1)).current;
  const reducedMotion = useReducedMotion();
  const { isDesktop } = useLayout();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  // The media box is measured: the card, not the screen, sets its width (a phone's
  // card is the screen; on desktop web it is the column inside its margins).
  const [measuredWidth, setMeasuredWidth] = useState(
    isDesktop ? webLayout.feedWidth - 2 - feedSpacing.cardPadding * 2 : windowWidth,
  );
  // Media stops short of the window's height, leaving the page's title row in view.
  const mediaBox: MediaBox = { maxHeight: Math.max(240, windowHeight - 140), width: measuredWidth };

  // ── Modal states ───────────────────────────────────────────────────
  const [isOptionsModalOpen, setIsOptionsModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const navigation = useAppNavigation();

  const isAuthor = Boolean(user && user.id === post.author.id);

  const handleToggleRepost = useCallback(async () => {
    try {
      const updated = await feedService.toggleRepost(post);

      feedEvents.emitPostUpdated(updated);
      showToast(
        updated.isReposted ? 'Đã đăng lại lên bảng tin của bạn.' : 'Đã huỷ đăng lại.',
      );
    } catch {
      showToast('Không đăng lại được. Vui lòng thử lại.', 'error');
    }
  }, [post]);

  const handleHide = useCallback(async () => {
    try {
      await feedService.hidePost(post.id);
      feedEvents.emitPostHidden({ postId: post.id });
      showToast('Đã ẩn bài viết khỏi bảng tin.');
    } catch {
      showToast('Không ẩn được bài viết. Vui lòng thử lại.', 'error');
    }
  }, [post.id]);

  // The heart pops when a like is given, not when it is taken back.
  const popLike = useCallback(() => {
    if (reducedMotion) {
      return;
    }

    Animated.sequence([
      Animated.timing(likeScale, {
        duration: clayMotion.fast,
        easing: clayMotion.easeOut,
        toValue: 1.3,
        useNativeDriver: true,
      }),
      Animated.spring(likeScale, { friction: 4, toValue: 1, useNativeDriver: true }),
    ]).start();
  }, [likeScale, reducedMotion]);

  const handleLike = useCallback(() => {
    if (!post.isLiked) {
      popLike();
    }

    onToggleLike?.(post);
  }, [onToggleLike, popLike, post]);

  // Held like button: pick one of the reactions. Picking the current one removes it.
  const likeButtonRef = useRef<HostInstance>(null);
  const [reactionAnchor, setReactionAnchor] = useState<{ x: number; y: number } | null>(null);

  // Desktop web: a mouse cannot long-press comfortably, so the reactions also
  // open after a short hover on the like button and close once the pointer has
  // left both the button and the bar.
  const [isHoverPickerOpen, setIsHoverPickerOpen] = useState(false);
  const hover = useRef({
    onBar: false,
    onButton: false,
    timer: null as ReturnType<typeof setTimeout> | null,
  });

  // Leaving the button and entering the bar arrive in either order, so each
  // event records where the pointer is and the outcome is decided after a pause.
  const trackHover = useCallback((change: { onBar?: boolean; onButton?: boolean }) => {
    const state = Object.assign(hover.current, change);
    const isInside = state.onBar || state.onButton;

    if (state.timer) {
      clearTimeout(state.timer);
    }

    state.timer = setTimeout(() => setIsHoverPickerOpen(isInside), isInside ? 400 : 200);
  }, []);

  useEffect(
    () => () => {
      if (hover.current.timer) {
        clearTimeout(hover.current.timer);
      }
    },
    [],
  );

  const handleReact = useCallback(
    async (type: ReactionType) => {
      setReactionAnchor(null);
      // The bar goes away under the pointer, so no "left the bar" event will come.
      hover.current.onBar = false;
      setIsHoverPickerOpen(false);

      const next = post.myReaction === type ? null : type;

      if (next !== null) {
        popLike();
      }

      // Every list showing this post updates through the feed event.
      feedEvents.emitPostUpdated({
        ...post,
        isLiked: next !== null,
        likesCount: post.likesCount + (next !== null ? 1 : 0) - (post.isLiked ? 1 : 0),
        myReaction: next,
      });

      try {
        await feedService.react(post.id, next);
      } catch {
        feedEvents.emitPostUpdated(post);
        showToast('Không gửi được cảm xúc. Vui lòng thử lại.', 'error');
      }
    },
    [popLike, post],
  );

  // The plain heart is LIKE; any other reaction shows its own emoji.
  const otherReaction = post.myReaction && post.myReaction !== 'LIKE' ? reactionOf(post.myReaction) : null;

  const handleSave = useCallback(() => {
    onToggleSave?.(post);
  }, [onToggleSave, post]);

  const displayName = post.author.displayName ?? post.author.username;
  const canRepost = !isAuthor && post.privacy !== 'ONLY_ME';

  const privacyIconName =
    post.privacy === 'FRIENDS'
      ? 'Users'
      : post.privacy === 'ONLY_ME'
        ? 'LockKey'
        : 'GlobeSimple';

  const repostBanner = post.repost ? (
    <Pressable
      accessibilityLabel={`Xem trang cá nhân của ${post.repost.by.displayName ?? post.repost.by.username}`}
      accessibilityRole="button"
      onPress={() => navigation.openProfile(post.repost!.by.id)}
      style={styles.repostBanner}
    >
      <ClayIcon name="Repeat" size={16} weight="bold" color={clayColors.textSecondary} />
      <ClayText variant="meta" style={styles.repostBannerText} numberOfLines={1}>
        {post.repost.by.id === user?.id
          ? 'Bạn'
          : (post.repost.by.displayName ?? post.repost.by.username)}{' '}
        đã đăng lại · {formatTimeAgo(post.repost.createdAt)}
      </ClayText>
    </Pressable>
  ) : null;

  const cardStyle = [
    styles.card,
    isDesktop && (isDetail ? styles.cardDesktopDetail : styles.cardDesktop),
  ];
  const openAuthor = () => navigation.openProfile(post.author.id);
  const openDetail = isDetail
    ? undefined
    : () => navigation.open('PostDetail', { postId: post.id });
  // Audience mark: a small glyph after the time, so the card says who can see it without words.
  const privacyIcon = Boolean(post.privacy) && (
    <ClayIcon name={privacyIconName} size={16} weight="light" color={clayColors.caption} />
  );

  // The original of this repost was deleted or is no longer visible.
  if (post.unavailable) {
    return (
      <ClaySurface variant="flat" style={cardStyle}>
        {repostBanner}
        <View style={styles.unavailable}>
          <ClayIcon name="EyeSlash" size={20} weight="regular" color={clayColors.caption} />
          <ClayText variant="caption" style={styles.unavailableText}>
            Bài viết này không còn khả dụng.
          </ClayText>
        </View>
      </ClaySurface>
    );
  }

  return (
    <ClaySurface variant="flat" style={cardStyle}>
      {repostBanner}
      {/* ── Header ─────────────────────────────────────────── */}
      <View style={styles.header}>
        {isDesktop ? (
          // Desktop web: the avatar and the name open the profile, and the time is
          // its own link to the post (a mouse expects each to be a separate target).
          <View style={styles.authorButton}>
            <Pressable
              accessibilityLabel={`Xem trang cá nhân của ${displayName}`}
              accessibilityRole="button"
              onPress={openAuthor}
            >
              <UserAvatar avatarUrl={post.author.avatarUrl} name={displayName} size={AVATAR_SIZE} />
            </Pressable>
            <View style={styles.headerText}>
              <ClayText
                numberOfLines={1}
                onPress={openAuthor}
                style={[styles.displayName, styles.nameLink]}
                variant="heading"
              >
                {displayName}
              </ClayText>
              <View style={styles.headerMeta}>
                <ClayText variant="caption" style={styles.metaText} numberOfLines={1}>
                  @{post.author.username} ·
                </ClayText>
                {/* A button, not a link: react-native-web's link has no href, so Enter would not open it. */}
                <Pressable
                  accessibilityLabel={`Mở bài viết, ${formatTimeAgo(post.createdAt)}`}
                  accessibilityRole="button"
                  disabled={!openDetail}
                  onPress={openDetail}
                  style={styles.timeLink}
                >
                  {(state) => (
                    <ClayText
                      style={[styles.metaTime, isHovered(state) && styles.linkHover]}
                      variant="caption"
                    >
                      {formatTimeAgo(post.createdAt)}
                    </ClayText>
                  )}
                </Pressable>
                {privacyIcon}
              </View>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityLabel={`Xem trang cá nhân của ${displayName}`}
            accessibilityRole="button"
            onPress={openAuthor}
            style={styles.authorButton}
          >
            <UserAvatar avatarUrl={post.author.avatarUrl} name={displayName} size={AVATAR_SIZE} />
            <View style={styles.headerText}>
              <ClayText variant="heading" style={styles.displayName} numberOfLines={1}>
                {displayName}
              </ClayText>
              <View style={styles.headerMeta}>
                <ClayText variant="caption" style={styles.metaText} numberOfLines={1}>
                  @{post.author.username} · {formatTimeAgo(post.createdAt)}
                </ClayText>
                {privacyIcon}
              </View>
            </View>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More options"
          hitSlop={4}
          onPress={() => setIsOptionsModalOpen(true)}
          style={(state) => [
            styles.moreButton,
            (state.pressed || isHovered(state)) && styles.actionHover,
          ]}
        >
          <ClayIcon name="DotsThree" size={24} weight="bold" color={clayColors.textSecondary} />
        </Pressable>
      </View>

      {/* ── Content ────────────────────────────────────────── */}
      {post.content.trim().length > 0 && (
        <RichText
          onPressHashtag={navigation.openHashtag}
          onPressMention={navigation.openMention}
          onPressText={openDetail}
          style={[styles.content, isDesktop && styles.contentDesktop]}
          text={post.content}
        />
      )}

      {/* ── Media ──────────────────────────────────── */}
      {post.media.length > 0 && (
        <View
          onLayout={(event) =>
            setMeasuredWidth(
              Math.floor(event.nativeEvent.layout.width) - (isDesktop ? feedSpacing.cardPadding * 2 : 0),
            )
          }
          style={[styles.mediaContainer, isDesktop && styles.mediaContainerDesktop]}
        >
          <MediaGrid
            box={mediaBox}
            isOwn={isAuthor}
            items={post.media}
            onPressVideo={() => navigation.open('ReelViewer', { post })}
            radius={isDesktop ? clayRadii.media : 0}
          />
        </View>
      )}

      {/* ── Action Bar ─────────────────────────────────────── */}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.isLiked ? 'Unlike post' : 'Like post'}
          accessibilityHint="Nhấn giữ để chọn cảm xúc khác"
          delayLongPress={280}
          onHoverIn={isDesktop ? () => trackHover({ onButton: true }) : undefined}
          onHoverOut={isDesktop ? () => trackHover({ onButton: false }) : undefined}
          onLongPress={() =>
            likeButtonRef.current?.measureInWindow((x, y) => setReactionAnchor({ x, y }))
          }
          onPress={handleLike}
          ref={likeButtonRef}
          style={(state) => [
            styles.actionButton,
            (state.pressed || isHovered(state)) && styles.actionHover,
          ]}
        >
          <Animated.View style={{ transform: [{ scale: likeScale }] }}>
            {otherReaction ? (
              <ClayText style={styles.reactionEmoji} variant="body">
                {otherReaction.emoji}
              </ClayText>
            ) : (
              <ClayIcon
                name="Heart"
                size={24}
                weight={post.isLiked ? 'fill' : 'regular'}
                color={post.isLiked ? clayColors.liked : clayColors.textSecondary}
              />
            )}
          </Animated.View>
          <ClayText
            variant="caption"
            style={[styles.actionCount, post.isLiked && styles.actionCountLiked]}
          >
            {formatCount(post.likesCount)}
          </ClayText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Comments"
          onPress={() => onPressComment?.(post)}
          style={(state) => [
            styles.actionButton,
            (state.pressed || isHovered(state)) && styles.actionHover,
          ]}
        >
          <ClayIcon name="ChatCircle" size={24} weight="regular" color={clayColors.textSecondary} />
          <ClayText variant="caption" style={styles.actionCount}>
            {formatCount(post.commentsCount)}
          </ClayText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.isReposted ? 'Undo repost' : 'Repost'}
          accessibilityState={{ disabled: !canRepost }}
          disabled={!canRepost}
          onPress={handleToggleRepost}
          style={(state) => [
            styles.actionButton,
            (state.pressed || isHovered(state)) && styles.actionHover,
            !canRepost && styles.actionDisabled,
          ]}
        >
          <ClayIcon
            name="Repeat"
            size={24}
            weight={post.isReposted ? 'bold' : 'regular'}
            color={post.isReposted ? clayColors.accent : clayColors.textSecondary}
          />
          {(post.repostsCount ?? 0) > 0 && (
            <ClayText
              variant="caption"
              style={[styles.actionCount, post.isReposted && styles.actionCountReposted]}
            >
              {formatCount(post.repostsCount ?? 0)}
            </ClayText>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share post"
          onPress={() => setIsShareModalOpen(true)}
          style={(state) => [
            styles.actionButton,
            styles.shareButton,
            (state.pressed || isHovered(state)) && styles.actionHover,
          ]}
        >
          <ClayIcon name="ShareNetwork" size={24} weight="regular" color={clayColors.textSecondary} />
        </Pressable>

        {isHoverPickerOpen ? (
          <ReactionBar
            onHoverIn={() => trackHover({ onBar: true })}
            onHoverOut={() => trackHover({ onBar: false })}
            onSelect={handleReact}
            selected={post.myReaction}
            style={styles.hoverReactions}
          />
        ) : null}
      </View>

      <ReactionPicker
        anchor={reactionAnchor}
        onClose={() => setReactionAnchor(null)}
        onSelect={handleReact}
        selected={post.myReaction}
      />

      {/* ── Modals ─────────────────────────────────────────── */}
      <PostOptionsModal
        isAuthor={isAuthor}
        isAuthorMuted={post.isAuthorMuted}
        isSaved={post.isSaved}
        onChangePrivacy={() => setIsPrivacyModalOpen(true)}
        onClose={() => setIsOptionsModalOpen(false)}
        onDelete={() => setIsDeleteModalOpen(true)}
        onEdit={() => setIsEditModalOpen(true)}
        onHide={handleHide}
        onReport={() => setReportTarget({ id: post.id, type: 'POST' })}
        onSave={handleSave}
        onShare={() => setIsShareModalOpen(true)}
        onToggleMute={() => void setUserMuted(post.author.id, !post.isAuthorMuted)}
        post={post}
        visible={isOptionsModalOpen}
      />

      <SharePostModal
        canRepost={canRepost}
        onClose={() => setIsShareModalOpen(false)}
        onToggleRepost={handleToggleRepost}
        post={post}
        visible={isShareModalOpen}
      />

      <ReportModal
        onClose={() => setReportTarget(null)}
        onReported={() => feedEvents.emitPostHidden({ postId: post.id })}
        target={reportTarget}
      />

      <EditPostModal
        onClose={() => setIsEditModalOpen(false)}
        post={post}
        visible={isEditModalOpen}
      />

      <DeletePostModal
        onClose={() => setIsDeleteModalOpen(false)}
        post={post}
        visible={isDeleteModalOpen}
      />

      <PostPrivacyModal
        currentPrivacy={post.privacy ?? 'PUBLIC'}
        onClose={() => setIsPrivacyModalOpen(false)}
        onSelectPrivacy={async (newPrivacy) => {
          try {
            const updated = await postService.updatePrivacy(post.id, newPrivacy, post);
            feedEvents.emitPostUpdated(updated);
          } catch (error) {
            console.error('Update privacy failed:', error);
          }
        }}
        visible={isPrivacyModalOpen}
      />
    </ClaySurface>
  );
});

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = themed(() => StyleSheet.create({
  // Buttons pad 12 inside a row padded 4, so the first icon starts on the 16px margin.
  actionButton: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: claySpacing.sm - 2,
    height: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.md,
  },
  actionCount: {
    ...tabularNums,
    color: clayColors.textSecondary,
  },
  actionCountLiked: {
    color: clayColors.liked,
  },
  actionCountReposted: {
    color: clayColors.success,
  },
  actionDisabled: {
    opacity: 0.4,
  },
  actionHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingBottom: claySpacing.xs,
    paddingHorizontal: feedSpacing.cardPadding - claySpacing.md,
    paddingTop: claySpacing.xs,
  },
  authorButton: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
  },
  // Phones: a full-width block of the feed, set apart by the strip of ground below it.
  card: {
    backgroundColor: clayColors.surface,
    marginBottom: feedSpacing.cardGap,
  },
  // Desktop web: a raised block in the column; on the detail page the column is the block.
  cardDesktop: {
    ...clayStyles.raised,
    marginBottom: claySpacing.md,
  },
  cardDesktopDetail: {
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    borderTopLeftRadius: clayRadii.card,
    borderTopRightRadius: clayRadii.card,
    marginBottom: 0,
  },
  carouselArrow: {
    alignItems: 'center',
    // Neutral scrim so the white arrow reads on any photo.
    backgroundColor: 'rgba(20, 20, 20, 0.6)',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginTop: -18,
    position: 'absolute',
    top: '50%',
    width: 36,
  },
  carouselArrowHover: {
    backgroundColor: 'rgba(20, 20, 20, 0.8)',
  },
  carouselArrowLeft: {
    left: claySpacing.sm,
  },
  carouselArrowRight: {
    right: claySpacing.sm,
  },
  clip: {
    overflow: 'hidden',
  },
  content: {
    paddingBottom: claySpacing.md,
    paddingHorizontal: feedSpacing.cardPadding,
  },
  // About 75 characters of post text per line, however wide the block is.
  contentDesktop: {
    maxWidth: 560 + feedSpacing.cardPadding * 2,
  },
  displayName: {
    fontSize: 15,
    lineHeight: 20,
  },
  // Pager: a small dark pill on the picture, so it reads on any photo.
  dot: {
    backgroundColor: clayColors.onPrimary,
    borderRadius: 3,
    height: 6,
    opacity: 0.55,
    width: 6,
  },
  dotActive: {
    opacity: 1,
    width: 16,
  },
  dots: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(20, 20, 20, 0.45)',
    borderRadius: clayRadii.pill,
    bottom: claySpacing.md,
    flexDirection: 'row',
    gap: claySpacing.xs,
    paddingHorizontal: claySpacing.sm,
    paddingVertical: claySpacing.sm - 1,
    position: 'absolute',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingBottom: claySpacing.md,
    paddingLeft: feedSpacing.cardPadding,
    // The menu's glyph, not its 44px target, lines up with the margin.
    paddingRight: claySpacing.sm,
    paddingTop: claySpacing.md,
  },
  headerMeta: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.xs + 2,
  },
  headerText: {
    flex: 1,
    marginLeft: claySpacing.md,
  },
  // Opens upward from the like button, inside the card.
  hoverReactions: {
    bottom: clayDimensions.minTouchTarget + claySpacing.xs,
    left: claySpacing.sm,
  },
  linkHover: {
    textDecorationLine: 'underline',
  },
  mediaContainer: {
    paddingBottom: claySpacing.xs,
  },
  mediaContainerDesktop: {
    paddingHorizontal: feedSpacing.cardPadding,
  },
  mediaWell: {
    backgroundColor: clayColors.surfaceWell,
  },
  metaText: {
    flexShrink: 1,
  },
  metaTime: {
    ...tabularNums,
  },
  moreButton: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
  },
  // As wide as the name, so the empty rest of the row is not a link.
  nameLink: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  reactionEmoji: {
    fontSize: 22,
    lineHeight: 24,
  },
  repostBanner: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm - 2,
    minHeight: 32,
    paddingHorizontal: feedSpacing.cardPadding,
    paddingTop: claySpacing.md,
  },
  repostBannerText: {
    color: clayColors.textSecondary,
    flexShrink: 1,
  },
  shareButton: {
    justifyContent: 'flex-end',
    marginLeft: 'auto',
  },
  // The dot before it already carries a space: keep both sides of the dot even.
  timeLink: {
    marginLeft: -3,
  },
  unavailable: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm,
    padding: feedSpacing.cardPadding,
  },
  unavailableText: {
    color: clayColors.caption,
  },
  // Media ground: black in both themes.
  videoStage: {
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
}));
