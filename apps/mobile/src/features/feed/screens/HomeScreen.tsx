import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CommentModal } from '../../comment/components/CommentModal';
import { ListFooter } from '../../../components/common/ListFooter';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { LoadError } from '../../../components/common/LoadError';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { CloverMark } from '../../../components/ui/CloverMark';
import { ClayText } from '../../../components/ui/ClayText';
import { desktopEvents } from '../../../navigation/desktop/desktopEvents';
import type { MainTabParamList } from '../../../navigation/types';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { useIsScreenFocused } from '../../../navigation/useIsScreenFocused';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout, webLayout } from '../../../theme/layout';
import { clayStyles } from '../../../theme/clay';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { useUnreadNotifications } from '../../notifications/unreadStore';
import { ReelsFeed } from '../../reel/screens/ReelsFeed';
import { StoriesTray } from '../../stories/components/StoriesTray';
import { FeedEmptyState } from '../components/FeedEmptyState';
import { HomeAside } from '../components/HomeAside';
import { PostCard } from '../components/PostCard';
import { PostSkeleton } from '../components/PostSkeleton';
import { feedEvents } from '../feedEvents';
import { feedColors } from '../feedTheme';
import { usePostList } from '../hooks/usePostList';
import { feedService } from '../services/feedService';
import { postKey } from '../services/postMapper';
import type { Post } from '../types';
import { themed } from '../../../theme/themed';

const fetchFeedPage = (page: number) => feedService.getFeed(page);
const acceptCreated = () => true;

type HomePane = 'feed' | 'reels';

const PANES: Array<{ key: HomePane; label: string }> = [
  { key: 'feed', label: 'Bảng tin' },
  { key: 'reels', label: 'Reels' },
];

// Rendered without a navigator in tests, so the route is optional.
type HomeScreenProps = Partial<BottomTabScreenProps<MainTabParamList, 'Home'>>;

// Desktop web: room kept on each side of the feed-and-right-column block.
const ASIDE_MARGIN = 24;

export function HomeScreen({ route }: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const { feedColumn, hasAside, isDesktop, navLabels } = useLayout();
  const { width: windowWidth } = useWindowDimensions();
  const { user } = useAuthSession();
  const listRef = useRef<FlatList<Post>>(null);
  const feed = usePostList(fetchFeedPage, { acceptCreated, dropMuted: true });
  const [activeCommentPost, setActiveCommentPost] = useState<Post | null>(null);
  const [pane, setPane] = useState<HomePane>('feed');
  const isFocused = useIsScreenFocused();
  const navigation = useAppNavigation();
  const unreadNotifications = useUnreadNotifications();
  const [storiesKey, setStoriesKey] = useState(0);
  const paneOpacity = useRef(new Animated.Value(1)).current;
  // 0 = feed, 1 = reels: the tab indicator slides between the two halves of the switch.
  const paneProgress = useRef(new Animated.Value(0)).current;
  const [switchWidth, setSwitchWidth] = useState(0);
  const reducedMotion = useReducedMotion();
  // Desktop web: the side navigation picks the pane (route param) and the switch
  // below is not shown; phones keep the switch and its state.
  const activePane = isDesktop ? (route?.params?.pane ?? 'feed') : pane;

  // Desktop web with the right column: [feed + gap + right column] is centred as
  // one block. The gap gives way first where the window is only just wide enough.
  const mainWidth = windowWidth - (navLabels ? webLayout.navWidth : webLayout.navRailWidth);
  const asideGap = Math.max(
    32,
    Math.min(
      webLayout.asideGap,
      mainWidth - webLayout.feedWidth - webLayout.asideWidth - ASIDE_MARGIN * 2,
    ),
  );
  const blockWidth = webLayout.feedWidth + asideGap + webLayout.asideWidth;
  const columnStyle = [
    feedColumn,
    hasAside && { maxWidth: blockWidth, paddingRight: asideGap + webLayout.asideWidth },
  ];
  // Web only (the right column exists on desktop web): it sits beside the scroller,
  // not inside it, so its wheel is handed to the feed and the page scrolls from anywhere.
  const forwardWheel = {
    onWheel: (event: { deltaY: number }) =>
      (
        listRef.current?.getScrollableNode() as
          | { scrollBy?: (x: number, y: number) => void }
          | undefined
      )?.scrollBy?.(0, event.deltaY),
  } as object;

  // A muted user's stories leave the tray too.
  useEffect(() => feedEvents.on('muteChanged', () => setStoriesKey((key) => key + 1)), []);

  // Fade the new pane in instead of swapping it instantly.
  const switchPane = useCallback(
    (next: HomePane) => {
      if (next === pane) {
        return;
      }

      setPane(next);

      if (reducedMotion) {
        paneProgress.setValue(next === 'feed' ? 0 : 1);

        return;
      }

      paneOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(paneOpacity, {
          duration: clayMotion.base,
          easing: clayMotion.easeOut,
          toValue: 1,
          useNativeDriver: true,
        }),
        Animated.timing(paneProgress, {
          duration: clayMotion.base,
          easing: clayMotion.easeOut,
          toValue: next === 'feed' ? 0 : 1,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [pane, paneOpacity, paneProgress, reducedMotion],
  );

  // ── Render helpers ────────────────────────────────────────────────────
  const renderPost = useCallback(
    ({ item }: { item: Post }) => (
      <PostCard
        post={item}
        onPressComment={setActiveCommentPost}
        onToggleLike={feed.toggleLike}
        onToggleSave={feed.toggleSave}
      />
    ),
    [feed.toggleLike, feed.toggleSave],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Desktop web: the mark, the bell and the pane switch live in the side navigation. */}
      {isDesktop ? null : (
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {/* The product's mark beside its name; the name is the screen's h1. */}
          <CloverMark size={36} style={styles.mark} />
          <ClayText level={1} numberOfLines={1} style={styles.headerTitle} variant="title">
            Clover
          </ClayText>
          <Pressable
            accessibilityLabel={
              unreadNotifications > 0
                ? `Thông báo, ${unreadNotifications} chưa đọc`
                : 'Thông báo'
            }
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => navigation.open('Notifications')}
            style={({ pressed }) => [styles.bellButton, pressed && styles.bellPressed]}
          >
            <ClayIcon color={feedColors.text} name="Bell" size={22} />
            {unreadNotifications > 0 ? (
              <View style={styles.bellBadge}>
                <ClayText style={[styles.bellBadgeText, tabularNums]} variant="meta">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </ClayText>
              </View>
            ) : null}
          </Pressable>
        </View>
        <View
          accessibilityRole="tablist"
          onLayout={(event) => setSwitchWidth(event.nativeEvent.layout.width)}
          style={styles.paneSwitch}
        >
          {PANES.map((item) => {
            const isActive = item.key === pane;

            return (
              <Pressable
                accessibilityLabel={`Xem ${item.label}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                key={item.key}
                onPress={() => switchPane(item.key)}
                style={(state) => [
                  styles.paneButton,
                  !isActive && (state.pressed || isHovered(state)) && styles.paneButtonHover,
                ]}
              >
                <ClayText
                  style={[styles.paneText, isActive && styles.paneTextActive]}
                  variant="caption"
                >
                  {item.label}
                </ClayText>
              </Pressable>
            );
          })}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.paneIndicator,
              {
                transform: [
                  {
                    translateX: paneProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, switchWidth / PANES.length],
                    }),
                  },
                ],
              },
            ]}
          />
        </View>
      </View>
      )}

      <Animated.View style={[styles.list, { opacity: paneOpacity }]}>
      {activePane === 'reels' ? (
        // Rendered inside this tab (not a separate screen) so the tab bar stays put.
        <ReelsFeed isActive={isFocused} />
      ) : feed.isLoading ? (
        <View style={[styles.list, columnStyle, isDesktop && styles.listContentDesktop]}>
          <PostSkeleton />
        </View>
      ) : feed.loadFailed && feed.posts.length === 0 ? (
        <View style={[styles.list, columnStyle]}>
          <LoadError onRetry={feed.refresh} />
        </View>
      ) : (
        <FlatList
          contentContainerStyle={[
            feed.posts.length === 0 ? styles.emptyContainer : styles.listContent,
            columnStyle,
            isDesktop && styles.listContentDesktop,
          ]}
          data={feed.posts}
          keyExtractor={postKey}
          ListEmptyComponent={
            <FeedEmptyState onFindPeople={() => navigation.openTab('Search')} />
          }
          ListHeaderComponent={
            <>
              {isDesktop ? (
                // The page's h1 for screen readers; the side navigation already names the page.
                <ClayText level={1} style={styles.srOnly}>
                  Bảng tin
                </ClayText>
              ) : null}
              <View style={[styles.trayWrap, isDesktop && styles.blockDesktop]}>
                <StoriesTray refreshKey={storiesKey} />
              </View>
              {isDesktop ? (
                <Pressable
                  accessibilityLabel="Viết bài mới"
                  accessibilityRole="button"
                  onPress={desktopEvents.openCompose}
                  style={[styles.composer, styles.blockDesktop]}
                >
                  {(state) => (
                    <>
                      <UserAvatar
                        avatarUrl={user?.avatarUrl ?? null}
                        name={user?.displayName?.trim() || user?.username || '?'}
                        size={40}
                      />
                      <View
                        style={[styles.composerField, isHovered(state) && styles.composerFieldHover]}
                      >
                        <ClayText style={styles.composerText} variant="body">
                          Bạn đang nghĩ gì?
                        </ClayText>
                      </View>
                    </>
                  )}
                </Pressable>
              ) : null}
            </>
          }
          ListFooterComponent={
            <ListFooter
              endMessage="Bạn đã xem hết bài viết mới."
              hasItems={feed.posts.length > 0}
              hasMore={feed.hasMore}
              isLoadingMore={feed.isLoadingMore}
              loadMoreFailed={feed.loadMoreFailed}
              onRetry={feed.loadMore}
            />
          }
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          onEndReached={feed.loadMore}
          onEndReachedThreshold={0.5}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              colors={[feedColors.primary]}
              onRefresh={() => {
                setStoriesKey((key) => key + 1);
                void feed.refresh();
              }}
              refreshing={feed.isRefreshing}
              tintColor={feedColors.primary}
            />
          }
          ref={listRef}
          renderItem={renderPost}
          // Desktop web: the page's scrollbar, at the window's edge.
          showsVerticalScrollIndicator={isDesktop}
          style={styles.list}
        />
      )}
      {hasAside && activePane === 'feed' ? (
        <View pointerEvents="box-none" style={styles.asideLayer}>
          <View pointerEvents="box-none" style={[styles.asideTrack, { maxWidth: blockWidth }]}>
            <View style={styles.aside} {...forwardWheel}>
              <HomeAside />
            </View>
          </View>
        </View>
      ) : null}
      </Animated.View>

      <CommentModal
        onClose={() => setActiveCommentPost(null)}
        post={activeCommentPost}
        visible={!!activeCommentPost}
      />
    </View>
  );
}

const BADGE_HEIGHT = 18;

const styles = themed(() => StyleSheet.create({
  aside: {
    paddingTop: claySpacing.xl,
    width: webLayout.asideWidth,
  },
  // Covers the pane without taking its clicks; only the column itself does.
  asideLayer: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  asideTrack: {
    alignItems: 'flex-end',
    alignSelf: 'center',
    flex: 1,
    width: '100%',
  },
  bellBadge: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    // A ring in the header's colour keeps the count apart from the bell's outline.
    borderColor: clayColors.surface,
    borderRadius: (BADGE_HEIGHT + 4) / 2,
    borderWidth: 2,
    height: BADGE_HEIGHT + 4,
    justifyContent: 'center',
    left: 22,
    minWidth: BADGE_HEIGHT + 4,
    paddingHorizontal: 4,
    position: 'absolute',
    top: 4,
  },
  bellBadgeText: {
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.semiBold,
    lineHeight: 14,
  },
  bellButton: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    // The bell's glyph, not its touch area, lines up with the right margin.
    marginRight: -11,
    width: clayDimensions.minTouchTarget,
  },
  bellPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  // Desktop web: a white block on the page's ground.
  blockDesktop: {
    ...clayStyles.raised,
    marginBottom: claySpacing.md,
    overflow: 'hidden',
  },
  composer: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  // Looks like the text field it stands for; a click opens the new-post dialog.
  composerField: {
    borderColor: clayColors.control,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.md,
  },
  composerFieldHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  composerText: {
    color: clayColors.caption,
  },
  container: {
    backgroundColor: feedColors.background,
    flex: 1,
  },
  emptyContainer: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: feedColors.surface,
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    paddingHorizontal: clayDimensions.gutter,
  },
  headerTitle: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: claySpacing.xl,
  },
  listContentDesktop: {
    paddingTop: claySpacing.xl,
  },
  mark: {
    marginRight: claySpacing.sm,
  },
  paneButton: {
    alignItems: 'center',
    borderRadius: clayRadii.small,
    flex: 1,
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
  },
  paneButtonHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  // Half of the switch wide, sliding over the header's own bottom rule.
  paneIndicator: {
    backgroundColor: clayColors.primary,
    borderRadius: 1,
    bottom: 0,
    height: 2,
    left: 0,
    position: 'absolute',
    width: '50%',
  },
  paneSwitch: {
    flexDirection: 'row',
  },
  paneText: {
    color: clayColors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
  },
  paneTextActive: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  srOnly: {
    height: 1,
    opacity: 0,
    overflow: 'hidden',
    position: 'absolute',
    width: 1,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 52,
  },
  trayWrap: {
    backgroundColor: feedColors.surface,
    marginBottom: claySpacing.sm,
  },
}));
