import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ListViewToken,
} from 'react-native';
import type { HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet } from '../../../components/common/ActionSheet';
import { EmptyState } from '../../../components/common/EmptyState';
import { showToast } from '../../../components/common/toast';
import { ClayIcon, type ClayIconName } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { followApi } from '../../../services/followApi';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { useAuthSession } from '../../auth/authSession';
import { CommentModal } from '../../comment/components/CommentModal';
import { feedEvents } from '../../feed/feedEvents';
import { feedService } from '../../feed/services/feedService';
import type { Post } from '../../feed/types';
import { SharePostModal } from '../../post/components/SharePostModal';
import { setUserMuted } from '../../profile/muteUser';
import { ReportModal } from '../../report/ReportModal';
import type { ReportTarget } from '../../report/reportService';
import {
  ACTIONS_ON_PAGE_GAP,
  ACTIONS_ON_PAGE_WIDTH,
  ReelOverlay,
} from '../components/ReelOverlay';
import { REEL_TOUCH_LAYER_ID, ReelPlayer } from '../components/ReelPlayer';
import { useReelViewTracker } from '../hooks/useReelViewTracker';
import { reelService } from '../services/reelService';
import type { ReelViewStats } from '../types';
import { themed } from '../../../theme/themed';

/** Ask for the next batch when this many reels are left below the current one. */
const PREFETCH_REMAINING = 3;
const SAMPLE_NOTICE = 'Đây là video mẫu. Tính năng này hoạt động khi có video thật.';
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 80 };
// Media viewers keep a black ground with white text (the rest of the app is light).
const MEDIA_GROUND = '#000000';

// Desktop web: one 9:16 card centred in the main area, with the action column
// and the previous/next buttons on the page at its right.
const CARD_MAX_HEIGHT = 860;
const CARD_MARGIN = 24;
const NAV_OFFSET = ACTIONS_ON_PAGE_GAP + ACTIONS_ON_PAGE_WIDTH + claySpacing.md;
const CARD_SIDE_ROOM = NAV_OFFSET + clayDimensions.minTouchTarget + claySpacing.base;
/** Wheel events closer together than this belong to one gesture (a trackpad's glide). */
const WHEEL_GESTURE_GAP_MS = 150;
/** Elements that use Space or the arrow keys themselves. */
const TYPING_TARGETS = 'input, textarea, select, [contenteditable="true"]';
const SPACE_TARGETS = `${TYPING_TARGETS}, button, a, [role="button"], [role="tab"], [role="switch"]`;

type CardSize = { height: number; width: number };

type ReelRowProps = {
  bottomInset: number;
  canFollow: boolean;
  /** Desktop web: the size of the centred video card; undefined on phones (full bleed). */
  card?: CardSize;
  height: number;
  isActive: boolean;
  isMuted: boolean;
  /** Only the current reel and its neighbours hold a video player. */
  isNear: boolean;
  onAction: (action: ReelAction, post: Post) => void;
  onViewEnd: (post: Post, stats: ReelViewStats) => void;
  pauseToggleRef: MutableRefObject<(() => void) | null>;
  post: Post;
};

type ReelAction =
  | 'author'
  | 'comments'
  | 'follow'
  | 'like'
  | 'menu'
  | 'mute'
  | 'save'
  | 'share';

const ReelRow = memo(function ReelRow({
  bottomInset,
  canFollow,
  card,
  height,
  isActive,
  isMuted,
  isNear,
  onAction,
  onViewEnd,
  pauseToggleRef,
  post,
}: ReelRowProps) {
  const navigation = useAppNavigation();
  const media = post.media[0];

  return (
    <View style={[styles.row, { height }, card && styles.rowOnPage]}>
      {/* The same tree on phones and desktop, so crossing the breakpoint never restarts the video. */}
      <View style={card ?? styles.fill}>
        <View style={[styles.fill, card && styles.cardClip]}>
          {isNear && media ? (
            <ReelPlayer
              isActive={isActive}
              isMuted={isMuted}
              media={media}
              onDoubleTap={post.isLiked ? undefined : () => onAction('like', post)}
              onViewEnd={(stats) => onViewEnd(post, stats)}
              pauseToggleRef={pauseToggleRef}
            />
          ) : null}
        </View>
        <ReelOverlay
          bottomInset={bottomInset}
          canFollow={canFollow}
          isMuted={isMuted}
          onFollow={() => onAction('follow', post)}
          onOpenComments={() => onAction('comments', post)}
          onOpenMenu={() => onAction('menu', post)}
          onPressAuthor={() => onAction('author', post)}
          onPressHashtag={navigation.openHashtag}
          onPressMention={navigation.openMention}
          onShare={() => onAction('share', post)}
          onToggleLike={() => onAction('like', post)}
          onToggleMute={() => onAction('mute', post)}
          onToggleSave={() => onAction('save', post)}
          post={post}
        />
      </View>
    </View>
  );
});

/** Desktop web: previous / next video. The icon set has no vertical chevron, so one is turned. */
function StepButton({
  disabled,
  direction,
  onPress,
}: {
  disabled: boolean;
  direction: 'next' | 'previous';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={direction === 'next' ? 'Video tiếp theo' : 'Video trước'}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.stepButton,
        isHovered(state) && styles.stepButtonHover,
        disabled && styles.stepButtonDisabled,
      ]}
    >
      <View style={styles.quarterTurn}>
        <ClayIcon name={direction === 'next' ? 'CaretRight' : 'CaretLeft'} size={22} />
      </View>
    </Pressable>
  );
}

/**
 * Nothing to play: an end card, an empty feed, a failed load. The same calm as
 * `EmptyState` (icon in a circle, title, one line, one action): on the desktop
 * page it is that component, on a phone the same layout in white on the black ground.
 */
function ReelState({
  action,
  height,
  icon,
  isDesktop,
  text,
  title,
}: {
  action?: { accessibilityLabel: string; label: string; onPress: () => void };
  height?: number;
  icon: ClayIconName;
  isDesktop: boolean;
  text?: string;
  title: string;
}) {
  const style = height === undefined ? styles.fill : { height };

  if (isDesktop) {
    return (
      <View style={[styles.stateCenter, style]}>
        <EmptyState
          action={action && { label: action.label, onPress: action.onPress }}
          icon={icon}
          text={text}
          title={title}
        />
      </View>
    );
  }

  return (
    <View style={[styles.stateCenter, style]}>
      <View style={styles.stateBadge}>
        <ClayIcon color={clayColors.onPrimary} name={icon} size={28} />
      </View>
      <ClayText level={2} style={styles.stateTitle} variant="heading">
        {title}
      </ClayText>
      {text ? (
        <ClayText style={styles.stateText} variant="body">
          {text}
        </ClayText>
      ) : null}
      {action ? (
        <ClayButton
          accessibilityLabel={action.accessibilityLabel}
          onPress={action.onPress}
          size="sm"
          style={styles.stateAction}
          title={action.label}
          variant="secondary"
        />
      ) : null}
    </View>
  );
}

type ReelsFeedProps = {
  /** Space kept free under the caption; the full-screen viewer passes the safe-area inset. */
  bottomInset?: number;
  /** Start on this video (a video tapped in a post); recommended reels follow it. */
  initialPost?: Post;
  /** False while the host screen is not the one on screen: playback stops. */
  isActive: boolean;
};

/**
 * Vertical, full-height feed of short videos. Rendered inside the Home tab
 * (the tab bar stays where it is) and by the full-screen reel viewer.
 */
export function ReelsFeed({ bottomInset = 12, initialPost, isActive }: ReelsFeedProps) {
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  const { user } = useAuthSession();
  const tracker = useReelViewTracker();
  const { isDesktop } = useLayout();

  const [reels, setReels] = useState<Post[]>([]);
  const [height, setHeight] = useState(0);
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [followedIds, setFollowedIds] = useState<ReadonlySet<string>>(new Set());
  const [commentPost, setCommentPost] = useState<Post | null>(null);
  const [sharePost, setSharePost] = useState<Post | null>(null);
  const [menuPost, setMenuPost] = useState<Post | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const reelsRef = useRef<Post[]>([]);
  reelsRef.current = reels;
  /** Which recommendation response each reel came from, for the view log. */
  const requestIdsRef = useRef(new Map<string, string>());
  const isFetchingRef = useRef(false);
  const containerRef = useRef<HostInstance>(null);
  const listRef = useRef<FlatList<Post>>(null);
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;
  const pauseToggleRef = useRef<(() => void) | null>(null);
  const lastWheelAtRef = useRef(0);

  // ── Loading ───────────────────────────────────────────────────────────
  const loadBatch = useCallback(async (reset: boolean) => {
    if (isFetchingRef.current) {
      return;
    }

    isFetchingRef.current = true;

    try {
      const current = reset ? (initialPost ? [initialPost] : []) : reelsRef.current;
      const batch = await reelService.getFeed(current.map((reel) => reel.id));

      batch.items.forEach((reel) => requestIdsRef.current.set(reel.id, batch.requestId));

      const known = new Set(current.map((reel) => reel.id));

      setReels([...current, ...batch.items.filter((reel) => !known.has(reel.id))]);
      setReachedEnd(batch.items.length === 0);
      setLoadFailed(false);

      if (reset) {
        setActiveIndex(0);
      }
    } catch (error) {
      console.error('Failed to load reels:', error);
      setLoadFailed(true);
    } finally {
      isFetchingRef.current = false;
    }
  }, [initialPost]);

  useEffect(() => {
    void loadBatch(true).finally(() => setIsLoading(false));
  }, [loadBatch]);

  useEffect(() => {
    if (!reachedEnd && !loadFailed && reels.length - activeIndex <= PREFETCH_REMAINING) {
      void loadBatch(false);
    }
  }, [activeIndex, loadBatch, loadFailed, reachedEnd, reels.length]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadBatch(true);
    setIsRefreshing(false);
  }, [loadBatch]);

  // ── Changes made in the comment sheet or on other screens ─────────────
  useEffect(() => {
    const unsubscribers = [
      feedEvents.on('commentAdded', ({ commentsCount, postId }) => {
        setReels((current) =>
          current.map((reel) => (reel.id === postId ? { ...reel, commentsCount } : reel)),
        );
      }),
      feedEvents.on('postUpdated', (updated) => {
        setReels((current) => current.map((reel) => (reel.id === updated.id ? updated : reel)));
      }),
      feedEvents.on('postHidden', ({ authorId, postId }) => {
        setReels((current) =>
          current.filter((reel) => reel.id !== postId && reel.author.id !== authorId),
        );
      }),
      feedEvents.on('muteChanged', ({ isMuted, userId }) => {
        if (isMuted) {
          setReels((current) => current.filter((reel) => reel.author.id !== userId));
        }
      }),
      feedEvents.on('followChanged', ({ isFollowing, userId }) => {
        setFollowedIds((current) => {
          const next = new Set(current);

          if (isFollowing) {
            next.add(userId);
          } else {
            next.delete(userId);
          }

          return next;
        });
      }),
    ];

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, []);

  // ── Which reel is on screen ───────────────────────────────────────────
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems[0];

    if (first?.index !== null && first?.index !== undefined) {
      setActiveIndex(first.index);
    }
  }).current;

  const handleViewEnd = useCallback(
    (post: Post, stats: ReelViewStats) => {
      tracker.trackView(
        {
          position: reelsRef.current.findIndex((reel) => reel.id === post.id),
          post,
          requestId: requestIdsRef.current.get(post.id) ?? '',
        },
        stats,
      );
    },
    [tracker],
  );

  // ── Actions ───────────────────────────────────────────────────────────
  const toggleFlag = useCallback(
    async (post: Post, flag: 'isLiked' | 'isSaved') => {
      const optimistic: Post =
        flag === 'isLiked'
          ? {
              ...post,
              isLiked: !post.isLiked,
              likesCount: Math.max(0, post.likesCount + (post.isLiked ? -1 : 1)),
            }
          : { ...post, isSaved: !post.isSaved };

      // Sample reels have no server record: the change stays on the device.
      if (post.isSample) {
        setReels((current) => current.map((reel) => (reel.id === post.id ? optimistic : reel)));
        return;
      }

      feedEvents.emitPostUpdated(optimistic);

      if (optimistic[flag]) {
        tracker.track(flag === 'isLiked' ? 'LIKE' : 'SAVE', {
          position: reelsRef.current.findIndex((reel) => reel.id === post.id),
          post,
          requestId: requestIdsRef.current.get(post.id) ?? '',
        });
      }

      try {
        await (flag === 'isLiked' ? feedService.toggleLike(post) : feedService.toggleSave(post));
      } catch {
        feedEvents.emitPostUpdated(post);
        showToast('Không thực hiện được. Vui lòng thử lại.', 'error');
      }
    },
    [tracker],
  );

  const handleAction = useCallback(
    (action: ReelAction, post: Post) => {
      if (action === 'mute') {
        setIsMuted((muted) => !muted);
        return;
      }

      if (action === 'like' || action === 'save') {
        void toggleFlag(post, action === 'like' ? 'isLiked' : 'isSaved');
        return;
      }

      if (action === 'menu') {
        setMenuPost(post);
        return;
      }

      // Everything below talks to the API about this post or its author.
      if (post.isSample) {
        showToast(SAMPLE_NOTICE);
        return;
      }

      if (action === 'comments') {
        setCommentPost(post);
      } else if (action === 'share') {
        setSharePost(post);
      } else if (action === 'author') {
        navigation.openProfile(post.author.id);
      } else if (action === 'follow') {
        followApi
          .follow(post.author.id)
          .catch(() => showToast('Không theo dõi được. Vui lòng thử lại.', 'error'));
      }
    },
    [navigation, toggleFlag],
  );

  const handleNotInterested = useCallback(
    (post: Post) => {
      setReels((current) => current.filter((reel) => reel.id !== post.id));
      tracker.track('NOT_INTERESTED', {
        position: reelsRef.current.findIndex((reel) => reel.id === post.id),
        post,
        requestId: requestIdsRef.current.get(post.id) ?? '',
      });
      void reelService.notInterested(post.id).catch(() => undefined);
      showToast('Đã ẩn video. Chúng tôi sẽ gợi ý ít nội dung tương tự hơn.');
    },
    [tracker],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setHeight(Math.round(event.nativeEvent.layout.height));
    setWidth(Math.round(event.nativeEvent.layout.width));
  }, []);

  // ── Desktop web: a centred card, stepped by buttons, arrow keys and the wheel ──
  const card = useMemo<CardSize | undefined>(() => {
    if (!isDesktop) {
      return undefined;
    }

    const cardHeight = Math.floor(
      Math.min(height - CARD_MARGIN * 2, CARD_MAX_HEIGHT, ((width - CARD_SIDE_ROOM * 2) * 16) / 9),
    );

    return { height: cardHeight, width: Math.floor((cardHeight * 9) / 16) };
  }, [height, isDesktop, width]);

  /** The "seen everything" card is one more page after the last reel. */
  const lastPage = reels.length - (reachedEnd ? 0 : 1);

  const goToPage = useCallback(
    (page: number) => {
      listRef.current?.scrollToOffset({ offset: height * Math.max(0, Math.min(page, lastPage)) });
    },
    [height, lastPage],
  );

  // The page nearest the scroll position is the current one: unlike the
  // viewability callback it also knows the end card, where no video may play.
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setActiveIndex(Math.round(event.nativeEvent.contentOffset.y / height));
    },
    [height],
  );

  const hasDialog =
    commentPost !== null || sharePost !== null || menuPost !== null || reportTarget !== null;

  useEffect(() => {
    // `isDesktop` is only true in the web build, so `document` exists here.
    if (!isDesktop || !isActive || hasDialog) {
      return;
    }

    const node = containerRef.current as unknown as HTMLElement | null;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;

      if (event.altKey || event.ctrlKey || event.metaKey || target?.closest(TYPING_TARGETS)) {
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        goToPage(activeIndexRef.current + (event.key === 'ArrowDown' ? 1 : -1));
      } else if (
        event.key === ' ' &&
        // Space on a focused button stays that button's own key, except on a
        // video's tap layer: the focused one may be a reel that is no longer on screen.
        (!target?.closest(SPACE_TARGETS) ||
          target.closest(`[data-testid="${REEL_TOUCH_LAYER_ID}"]`))
      ) {
        event.preventDefault();
        event.stopPropagation();
        pauseToggleRef.current?.();
      }
    };

    // One video per wheel gesture, whatever its length (the browser's own
    // scroll would stop between two videos and snap back).
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();

      const now = Date.now();
      const isNewGesture = now - lastWheelAtRef.current > WHEEL_GESTURE_GAP_MS;

      lastWheelAtRef.current = now;

      if (isNewGesture && event.deltaY !== 0) {
        goToPage(activeIndexRef.current + Math.sign(event.deltaY));
      }
    };

    // Capture: the feed decides about Space before the focused element's own handler runs.
    document.addEventListener('keydown', onKeyDown, true);
    node?.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      node?.removeEventListener('wheel', onWheel);
    };
  }, [goToPage, hasDialog, isActive, isDesktop]);

  // Opening Reels leaves the focus on the link that was clicked (the side
  // navigation, a video in a post); released, Space reaches the video.
  useEffect(() => {
    if (!isDesktop || !isActive) {
      return;
    }

    const focused = document.activeElement;
    const node = containerRef.current as unknown as HTMLElement | null;

    if (focused instanceof HTMLElement && !node?.contains(focused)) {
      focused.blur();
    }
  }, [isActive, isDesktop]);

  const renderItem = useCallback(
    ({ index, item }: { index: number; item: Post }) => (
      <ReelRow
        bottomInset={bottomInset}
        canFollow={
          !item.isSample && item.author.id !== user?.id && !followedIds.has(item.author.id)
        }
        card={card}
        height={height}
        isActive={isActive && index === activeIndex}
        isMuted={isMuted}
        isNear={Math.abs(index - activeIndex) <= 1}
        onAction={handleAction}
        onViewEnd={handleViewEnd}
        pauseToggleRef={pauseToggleRef}
        post={item}
      />
    ),
    [
      activeIndex,
      bottomInset,
      card,
      followedIds,
      handleAction,
      handleViewEnd,
      height,
      isActive,
      isMuted,
      user?.id,
    ],
  );

  const menuOptions = useMemo(
    () =>
      menuPost
        ? [
            {
              icon: 'EyeSlash',
              key: 'not-interested',
              label: 'Không quan tâm',
              onPress: () => handleNotInterested(menuPost),
            },
            ...(menuPost.isSample || menuPost.author.id === user?.id
              ? []
              : [
                  {
                    icon: 'SpeakerSlash',
                    key: 'mute',
                    label: 'Tắt tiếng người đăng',
                    onPress: () => void setUserMuted(menuPost.author.id, true),
                  },
                  {
                    destructive: true,
                    icon: 'Flag',
                    key: 'report',
                    label: 'Báo cáo video',
                    onPress: () => setReportTarget({ id: menuPost.id, type: 'POST' as const }),
                  },
                ]),
          ]
        : [],
    [handleNotInterested, menuPost, user?.id],
  );

  return (
    <View
      onLayout={handleLayout}
      ref={containerRef}
      style={[styles.container, isDesktop && styles.containerOnPage]}
    >
      {isLoading || height === 0 ? (
        card && card.height > 0 ? (
          // Desktop: the card's own shape, so nothing jumps when the first video arrives.
          <View style={[styles.fill, styles.rowOnPage]}>
            <Skeleton height={card.height} radius={clayRadii.media} width={card.width} />
          </View>
        ) : (
          <ActivityIndicator
            color={isDesktop ? clayColors.caption : clayColors.onPrimary}
            size="large"
            style={styles.fill}
          />
        )
      ) : loadFailed && reels.length === 0 ? (
        <ReelState
          action={{ accessibilityLabel: 'Thử tải lại video', label: 'Thử lại', onPress: handleRefresh }}
          icon="WarningCircle"
          isDesktop={isDesktop}
          text="Kiểm tra kết nối mạng rồi thử lại."
          title="Không tải được video"
        />
      ) : (
        <FlatList
          data={reels}
          initialNumToRender={2}
          windowSize={3}
          getItemLayout={(_, index) => ({ index, length: height, offset: height * index })}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <ReelState
              height={height}
              icon="VideoCamera"
              isDesktop={isDesktop}
              text="Hãy quay lại sau, hoặc đăng video đầu tiên của bạn."
              title="Chưa có video nào"
            />
          }
          ListFooterComponent={
            reachedEnd && reels.length > 0 ? (
              <ReelState
                action={{
                  accessibilityLabel: 'Tải lại danh sách video',
                  label: 'Làm mới',
                  onPress: handleRefresh,
                }}
                height={height}
                icon="Check"
                isDesktop={isDesktop}
                text="Quay lại sau để xem thêm video mới."
                title="Bạn đã xem hết video mới"
              />
            ) : undefined
          }
          maxToRenderPerBatch={2}
          onScroll={isDesktop ? handleScroll : undefined}
          onViewableItemsChanged={onViewableItemsChanged}
          pagingEnabled
          ref={listRef}
          refreshControl={
            <RefreshControl
              colors={[clayColors.primary]}
              onRefresh={handleRefresh}
              refreshing={isRefreshing}
              tintColor={clayColors.onPrimary}
            />
          }
          renderItem={renderItem}
          scrollEventThrottle={isDesktop ? 16 : undefined}
          showsVerticalScrollIndicator={false}
          viewabilityConfig={VIEWABILITY_CONFIG}
        />
      )}

      {card && !isLoading && reels.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={[styles.steps, { left: Math.round((width + card.width) / 2) + NAV_OFFSET }]}
        >
          <StepButton
            direction="previous"
            disabled={activeIndex <= 0}
            onPress={() => goToPage(activeIndex - 1)}
          />
          <StepButton
            direction="next"
            disabled={activeIndex >= lastPage}
            onPress={() => goToPage(activeIndex + 1)}
          />
        </View>
      ) : null}

      <CommentModal
        onClose={() => setCommentPost(null)}
        post={commentPost}
        visible={commentPost !== null}
      />

      {sharePost ? (
        <SharePostModal
          canRepost={sharePost.author.id !== user?.id}
          onClose={() => setSharePost(null)}
          onToggleRepost={() => {
            feedService
              .toggleRepost(sharePost)
              .then((updated) => {
                feedEvents.emitPostUpdated(updated);
                showToast(updated.isReposted ? 'Đã đăng lại video.' : 'Đã huỷ đăng lại.');
              })
              .catch(() => showToast('Không đăng lại được. Vui lòng thử lại.', 'error'));
          }}
          post={sharePost}
          visible
        />
      ) : null}

      <ActionSheet
        onClose={() => setMenuPost(null)}
        options={menuOptions}
        title="Tuỳ chọn video"
        visible={menuPost !== null}
      />

      <ReportModal
        onClose={() => setReportTarget(null)}
        onReported={() => feedEvents.emitPostHidden({ postId: reportTarget?.id })}
        target={reportTarget}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  cardClip: {
    backgroundColor: MEDIA_GROUND,
    borderRadius: clayRadii.media,
    overflow: 'hidden',
  },
  container: {
    backgroundColor: MEDIA_GROUND,
    flex: 1,
  },
  // Desktop web: the page ground stays light around the video card.
  containerOnPage: {
    backgroundColor: clayColors.canvas,
  },
  fill: {
    flex: 1,
  },
  quarterTurn: {
    transform: [{ rotate: '90deg' }],
  },
  row: {
    backgroundColor: MEDIA_GROUND,
    width: '100%',
  },
  rowOnPage: {
    alignItems: 'center',
    backgroundColor: clayColors.canvas,
    justifyContent: 'center',
  },
  stepButton: {
    ...clayStyles.pill,
    alignItems: 'center',
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  stepButtonDisabled: {
    opacity: 0.4,
  },
  stepButtonHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  stateAction: {
    marginTop: claySpacing.base,
  },
  // The EmptyState circle, in a translucent white on the black ground.
  stateBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)', // taste-skill-ignore: a neutral tint on the media ground
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: claySpacing.base,
    width: 64,
  },
  stateCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: claySpacing.xl,
  },
  stateText: {
    color: clayColors.onPrimary,
    marginTop: claySpacing.xs,
    opacity: 0.8,
    textAlign: 'center',
  },
  stateTitle: {
    color: clayColors.onPrimary,
    textAlign: 'center',
  },
  // Beside the card and the action column, centred on the card's height.
  steps: {
    bottom: 0,
    gap: claySpacing.sm,
    justifyContent: 'center',
    position: 'absolute',
    top: 0,
  },
}));
