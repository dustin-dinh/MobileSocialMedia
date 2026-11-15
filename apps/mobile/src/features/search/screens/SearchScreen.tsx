import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import { ListFooter } from '../../../components/common/ListFooter';
import { LoadError } from '../../../components/common/LoadError';
import { showToast } from '../../../components/common/toast';
import { USE_MOCK_API } from '../../../config/runtime';
import { useDebounce } from '../../../hooks/useDebounce';
import type { MainTabParamList } from '../../../navigation/types';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { CommentModal } from '../../comment/components/CommentModal';
import { PostCard } from '../../feed/components/PostCard';
import { feedEvents } from '../../feed/feedEvents';
import { usePostList } from '../../feed/hooks/usePostList';
import { feedService } from '../../feed/services/feedService';
import { postKey } from '../../feed/services/postMapper';
import type { Post } from '../../feed/types';
import { profileService } from '../../profile/services/profileService';
import { suggestionReason } from '../../profile/suggestionReason';
import { SearchEmptyState } from '../components/SearchEmptyState';
import { SearchSkeleton } from '../components/SearchSkeleton';
import { UserSearchCard } from '../components/UserSearchCard';
import { searchColors, searchRadii } from '../searchTheme';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayStyles } from '../../../theme/clay';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { ClayText } from '../../../components/ui/ClayText';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { searchService, type TrendingHashtag, type UserSearchPage } from '../services/searchService';
import type { SearchedUser } from '../types';
import { themed } from '../../../theme/themed';

/** Adjust a follower total by one, leaving an unknown (null) total untouched. */
function shiftFollowersCount(count: number | null, delta: 1 | -1): number | null {
  return count === null ? null : Math.max(0, count + delta);
}

type SearchScreenProps = Partial<BottomTabScreenProps<MainTabParamList, 'Search'>>;
type SearchMode = 'posts' | 'users';

/**
 * Users for a query; with an empty query, people the viewer may know (the
 * mock layer already answers an empty query with suggestions).
 */
async function loadUsers(searchQuery: string, page: number): Promise<UserSearchPage> {
  if (USE_MOCK_API || searchQuery.trim()) {
    return searchService.searchUsers(searchQuery, page);
  }

  // Suggestions come as one short list.
  const suggestions = await profileService.getSuggestions();

  const users = suggestions.map((user) => ({
    avatarUrl: user.avatarUrl,
    bio: suggestionReason(user),
    displayName: user.displayName,
    followersCount: null,
    id: user.id,
    isFollowing: user.isFollowing,
    username: user.username,
  }));

  return { hasMore: false, total: users.length, users };
}

export function SearchScreen({ route }: SearchScreenProps = {}) {
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  // Desktop web: the page is the feed column, its lists are bordered blocks that answer the mouse.
  const { feedColumn, isDesktop } = useLayout();
  const [isFieldFocused, setIsFieldFocused] = useState(false);

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 350);
  const [mode, setMode] = useState<SearchMode>('users');
  const [activeCommentPost, setActiveCommentPost] = useState<Post | null>(null);

  // A tapped hashtag opens this tab with the query pre-filled, on the Posts tab.
  const routeQuery = route?.params?.query;

  useEffect(() => {
    if (routeQuery) {
      setQuery(routeQuery);
      setMode('posts');
    }
  }, [routeQuery]);

  const fetchPostPage = useCallback(
    (page: number) => feedService.searchPosts(mode === 'posts' ? debouncedQuery : '', page),
    [debouncedQuery, mode],
  );
  const postList = usePostList(fetchPostPage);

  const [users, setUsers] = useState<SearchedUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [usersFailed, setUsersFailed] = useState(false);
  const [trending, setTrending] = useState<TrendingHashtag[]>([]);

  // Best effort: the screen works the same without the trending list.
  useEffect(() => {
    searchService.getTrendingHashtags().then(setTrending).catch(() => undefined);
  }, []);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pendingFollowIds, setPendingFollowIds] = useState<Set<string>>(new Set());
  const [hasMore, setHasMore] = useState(false);
  const [usersTotal, setUsersTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const pageRef = useRef(1);
  // Heights of the list and of its content, to spot a list too short to scroll.
  const usersListHeightRef = useRef({ content: 0, list: 0 });
  // The query being shown: a late answer for an older query is dropped.
  const queryRef = useRef('');

  // ── Fetch users ────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async (searchQuery: string) => {
    queryRef.current = searchQuery;
    setIsLoading(true);
    try {
      const page = await loadUsers(searchQuery, 1);
      if (queryRef.current === searchQuery) {
        pageRef.current = 1;
        setUsers(page.users);
        setHasMore(page.hasMore);
        setUsersTotal(page.total);
        setUsersFailed(false);
        setLoadMoreFailed(false);
      }
    } catch (error) {
      console.error('Failed to search users:', error);
      // Shown inside the list with a retry, not as a toast.
      if (queryRef.current === searchQuery) {
        setUsers([]);
        setUsersFailed(true);
      }
    } finally {
      if (queryRef.current === searchQuery) {
        setIsLoading(false);
      }
    }
  }, []);

  // Trigger search on debounced query change
  useEffect(() => {
    void fetchUsers(debouncedQuery);
  }, [debouncedQuery, fetchUsers]);

  // Follows made on other screens (a profile, a list) show up here too.
  useEffect(
    () =>
      feedEvents.on('followChanged', ({ isFollowing, userId }) => {
        setUsers((current) =>
          current.map((item) =>
            item.id === userId && item.isFollowing !== isFollowing
              ? {
                  ...item,
                  followersCount: shiftFollowersCount(item.followersCount, isFollowing ? 1 : -1),
                  isFollowing,
                }
              : item,
          ),
        );
      }),
    [],
  );

  // ── Handle Clear ───────────────────────────────────────────────────────
  const handleClearQuery = useCallback(() => {
    setQuery('');
  }, []);

  // ── Pull to refresh ────────────────────────────────────────────────────
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const page = await loadUsers(debouncedQuery, 1);
      pageRef.current = 1;
      setUsers(page.users);
      setHasMore(page.hasMore);
      setUsersTotal(page.total);
      setLoadMoreFailed(false);
    } catch (error) {
      console.error('Refresh search failed:', error);
    } finally {
      setIsRefreshing(false);
    }
  }, [debouncedQuery]);

  const loadMoreUsers = useCallback(async () => {
    if (!hasMore || isLoadingMore || isLoading) {
      return;
    }

    const searchQuery = debouncedQuery;
    setIsLoadingMore(true);
    setLoadMoreFailed(false);

    try {
      const page = await loadUsers(searchQuery, pageRef.current + 1);
      if (queryRef.current !== searchQuery) {
        return;
      }
      pageRef.current += 1;
      setHasMore(page.hasMore);
      setUsers((current) => {
        const seen = new Set(current.map((user) => user.id));

        return [...current, ...page.users.filter((user) => !seen.has(user.id))];
      });
    } catch {
      setLoadMoreFailed(true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [debouncedQuery, hasMore, isLoading, isLoadingMore]);

  // A list shorter than the screen (a short page, a filter) cannot be scrolled to its end: load on.
  const fillShortList = () => {
    const { content, list } = usersListHeightRef.current;

    if (list > 0 && content <= list && !loadMoreFailed) {
      void loadMoreUsers();
    }
  };

  // Also after a page lands: the content height may not change (the list stretches to the screen).
  useEffect(fillShortList, [hasMore, isLoading, users]);

  // ── Optimistic Toggle Follow ───────────────────────────────────────────
  const handleToggleFollow = useCallback(async (targetUser: SearchedUser) => {
    const userId = targetUser.id;
    const previousFollowing = targetUser.isFollowing;
    const nextFollowing = !previousFollowing;

    // 1. Optimistic UI update
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === userId) {
          return {
            ...u,
            followersCount: shiftFollowersCount(u.followersCount, nextFollowing ? 1 : -1),
            isFollowing: nextFollowing,
          };
        }
        return u;
      }),
    );

    // 2. Mark this user action as pending
    setPendingFollowIds((prev) => new Set(prev).add(userId));

    // 3. Call API
    try {
      const updatedStatus = await searchService.toggleFollowUser(userId, previousFollowing);

      // Re-sync with actual server response
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, isFollowing: updatedStatus } : u)),
      );
    } catch (error) {
      console.error('Toggle follow failed:', error);

      // Rollback on failure
      setUsers((prev) =>
        prev.map((u) => {
          if (u.id === userId) {
            return {
              ...u,
              followersCount: shiftFollowersCount(u.followersCount, previousFollowing ? 1 : -1),
              isFollowing: previousFollowing,
            };
          }
          return u;
        }),
      );

      showToast('Không thể cập nhật theo dõi lúc này. Vui lòng thử lại sau.', 'error');
    } finally {
      setPendingFollowIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  }, []);

  // ── List Header ────────────────────────────────────────────────────────
  const renderListHeader = useCallback(() => {
    if (isLoading) {
      return null;
    }

    const hasQuery = debouncedQuery.trim().length > 0;

    // Trending hashtags as rows of one block: a tinted mark, the tag over its post count, a chevron.
    const trendingSection =
      !hasQuery && trending.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ClayText level={2} variant="heading">
              Xu hướng
            </ClayText>
          </View>
          <View style={styles.block}>
            {trending.map((item, index) => (
              <Pressable
                accessibilityLabel={`Xem bài viết có hashtag ${item.tag}`}
                accessibilityRole="button"
                key={item.tag}
                onPress={() => {
                  setQuery(`#${item.tag}`);
                  setMode('posts');
                }}
                style={(state) => [
                  styles.trendingRow,
                  index > 0 && styles.rowRule,
                  (state.pressed || isHovered(state)) && styles.rowPressed,
                ]}
              >
                <View style={styles.trendingMark}>
                  <ClayText style={styles.trendingHash} variant="heading">
                    #
                  </ClayText>
                </View>
                <View style={styles.trendingText}>
                  <ClayText numberOfLines={1} style={styles.trendingTag} variant="body">
                    {item.tag}
                  </ClayText>
                  <ClayText style={styles.trendingCount} variant="caption">
                    {item.postsCount} bài viết
                  </ClayText>
                </View>
                <ClayIcon color={clayColors.caption} name="CaretRight" size={16} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null;

    // The empty state already prompts for a query when there are no suggestions.
    if (!hasQuery && users.length === 0) {
      return trendingSection;
    }

    return (
      <>
        {trendingSection}
        <View style={[styles.section, styles.sectionHeader, styles.sectionHeaderRow]}>
          <ClayText level={2} variant="heading">
            {hasQuery ? 'Người dùng' : 'Gợi ý cho bạn'}
          </ClayText>
          <ClayText style={styles.sectionSubtitle} variant="caption">
            {hasQuery ? `${usersTotal} người phù hợp` : 'Những người bạn có thể quen'}
          </ClayText>
        </View>
      </>
    );
  }, [debouncedQuery, isLoading, trending, users.length, usersTotal]);

  const renderItem = useCallback(
    ({ index, item }: { index: number; item: SearchedUser }) => (
      <UserSearchCard
        user={item}
        first={index === 0}
        last={index === users.length - 1}
        isPending={pendingFollowIds.has(item.id)}
        onPressUser={(target) => navigation.openProfile(target.id)}
        onToggleFollow={handleToggleFollow}
      />
    ),
    [handleToggleFollow, navigation, pendingFollowIds, users.length],
  );

  const renderPost = useCallback(
    ({ item }: { item: Post }) => (
      <PostCard
        post={item}
        onPressComment={setActiveCommentPost}
        onToggleLike={postList.toggleLike}
        onToggleSave={postList.toggleSave}
      />
    ),
    [postList.toggleLike, postList.toggleSave],
  );

  const keyExtractor = useCallback((item: SearchedUser) => item.id, []);

  const hasQueryInput = query.length > 0;
  const isDebouncing = query !== debouncedQuery;

  const usersEmpty = isLoading ? (
    <SearchSkeleton />
  ) : usersFailed ? (
    <LoadError message="Không tải được danh sách người dùng." onRetry={() => void fetchUsers(debouncedQuery)} />
  ) : debouncedQuery.trim().length > 0 || users.length === 0 ? (
    <SearchEmptyState query={debouncedQuery} onClear={handleClearQuery} />
  ) : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* ── Title, search field and the users/posts switch ─────── */}
      <View style={[styles.headerContainer, feedColumn, isDesktop && styles.headerDesktop]}>
        <ClayText level={1} variant={isDesktop ? 'title' : 'display'} style={styles.screenTitle}>
          Tìm kiếm
        </ClayText>

        <View style={[styles.searchBar, isFieldFocused && styles.searchBarFocused]}>
          <ClayIcon name="MagnifyingGlass" size={20} color={clayColors.caption} />

          <TextInput
            accessibilityLabel="Tìm kiếm"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="never"
            onBlur={() => setIsFieldFocused(false)}
            onChangeText={setQuery}
            onFocus={() => setIsFieldFocused(true)}
            // A hardware keyboard's Escape empties the field (typing already searches, so Enter has nothing left to do).
            onKeyPress={(event) => {
              if (event.nativeEvent.key === 'Escape') {
                handleClearQuery();
              }
            }}
            onSubmitEditing={Keyboard.dismiss}
            placeholder="Tìm người dùng, bài viết, #hashtag..."
            placeholderTextColor={searchColors.placeholder}
            returnKeyType="search"
            style={styles.searchInput}
            value={query}
          />

          {isDebouncing || isLoading ? (
            <ActivityIndicator
              size="small"
              color={clayColors.caption}
              style={styles.loaderIcon}
            />
          ) : hasQueryInput ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xoá nội dung tìm kiếm"
              hitSlop={8}
              onPress={handleClearQuery}
              style={(state) => [styles.clearButton, isHovered(state) && styles.clearButtonHover]}
            >
              <ClayIcon name="X" size={16} color={clayColors.caption} />
            </Pressable>
          ) : null}
        </View>

        {hasQueryInput ? (
          <View accessibilityRole="tablist" style={[styles.segmented, isDesktop && styles.segmentedDesktop]}>
            {(['users', 'posts'] as const).map((item) => {
              const isActive = item === mode;

              return (
                <Pressable
                  accessibilityLabel={item === 'users' ? 'Tìm người dùng' : 'Tìm bài viết'}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  key={item}
                  onPress={() => setMode(item)}
                  style={(state) => [
                    styles.segment,
                    isDesktop && styles.segmentDesktop,
                    isActive ? styles.segmentActive : isHovered(state) && styles.segmentHover,
                  ]}
                >
                  <ClayText
                    variant="caption"
                    style={[styles.segmentText, isActive && styles.segmentTextActive]}
                  >
                    {item === 'users' ? 'Người dùng' : 'Bài viết'}
                  </ClayText>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {/* ── Results ─────────────────────────────────────────────── */}
      {mode === 'posts' && hasQueryInput ? (
        <FlatList
          contentContainerStyle={[styles.listContent, feedColumn]}
          data={postList.isLoading ? [] : postList.posts}
          initialNumToRender={6}
          windowSize={7}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          keyExtractor={postKey}
          ListEmptyComponent={
            postList.isLoading || isDebouncing ? (
              <SearchSkeleton variant="posts" />
            ) : postList.loadFailed ? (
              <LoadError message="Không tải được bài viết." onRetry={() => void postList.refresh()} />
            ) : (
              <SearchEmptyState query={debouncedQuery} onClear={handleClearQuery} />
            )
          }
          ListFooterComponent={
            <ListFooter
              hasItems={postList.posts.length > 0}
              hasMore={postList.hasMore}
              isLoadingMore={postList.isLoadingMore}
              loadMoreFailed={postList.loadMoreFailed}
              onRetry={postList.loadMore}
            />
          }
          onEndReached={postList.loadMore}
          onEndReachedThreshold={0.5}
          renderItem={renderPost}
          showsVerticalScrollIndicator={isDesktop}
        />
      ) : (
        <FlatList
          contentContainerStyle={[styles.listContent, !isDesktop && styles.listPad, feedColumn]}
          data={isLoading ? [] : users}
          ItemSeparatorComponent={undefined}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          keyExtractor={keyExtractor}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          ListEmptyComponent={usersEmpty ?? undefined}
          ListFooterComponent={
            <ListFooter
              hasItems={users.length > 0}
              hasMore={hasMore}
              isLoadingMore={isLoadingMore}
              loadMoreFailed={loadMoreFailed}
              onRetry={loadMoreUsers}
            />
          }
          ListHeaderComponent={renderListHeader}
          onEndReached={loadMoreUsers}
          onEndReachedThreshold={0.5}
          onContentSizeChange={(_, height) => {
            usersListHeightRef.current.content = height;
            fillShortList();
          }}
          onLayout={(event) => {
            usersListHeightRef.current.list = event.nativeEvent.layout.height;
            fillShortList();
          }}
          refreshControl={
            <RefreshControl
              colors={[searchColors.primary]}
              onRefresh={handleRefresh}
              refreshing={isRefreshing}
              tintColor={searchColors.primary}
            />
          }
          renderItem={renderItem}
          showsVerticalScrollIndicator={isDesktop}
        />
      )}

      <CommentModal
        onClose={() => setActiveCommentPost(null)}
        post={activeCommentPost}
        visible={!!activeCommentPost}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const GUTTER = clayDimensions.gutter;

const styles = themed(() => StyleSheet.create({
  // A group of rows: one white block with a faint edge.
  block: {
    ...clayStyles.raisedLite,
    overflow: 'hidden',
  },
  clearButton: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    justifyContent: 'center',
    marginRight: -claySpacing.md,
    minHeight: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
  },
  clearButtonHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  headerContainer: {
    backgroundColor: searchColors.background,
    paddingBottom: claySpacing.md,
    paddingHorizontal: GUTTER,
    paddingTop: claySpacing.md,
  },
  // Desktop web: the column is the margin, so the title block starts on its edge.
  headerDesktop: {
    paddingBottom: 0,
    paddingHorizontal: 0,
    paddingTop: claySpacing.xl,
  },
  listContent: {
    backgroundColor: searchColors.background,
    flexGrow: 1,
    paddingBottom: claySpacing.xxl,
  },
  // People and trending are inset blocks on phones; on desktop the column is the margin.
  listPad: {
    paddingHorizontal: GUTTER,
  },
  loaderIcon: {
    marginLeft: claySpacing.sm,
  },
  rowPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  rowRule: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
  },
  screen: {
    backgroundColor: searchColors.background,
    flex: 1,
  },
  screenTitle: {
    marginBottom: claySpacing.base,
  },
  // The prominent field: tall, white, a 1px control edge that turns brand-coloured when focused.
  searchBar: {
    alignItems: 'center',
    backgroundColor: searchColors.surface,
    borderColor: clayColors.control,
    borderRadius: searchRadii.input,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingHorizontal: claySpacing.base,
  },
  searchBarFocused: {
    borderColor: clayColors.primary,
  },
  searchInput: {
    color: searchColors.text,
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    marginLeft: claySpacing.md,
    minHeight: 50,
    paddingVertical: 0,
  },
  section: {
    paddingTop: claySpacing.xl,
  },
  sectionHeader: {
    paddingBottom: claySpacing.md,
  },
  sectionHeaderRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sectionSubtitle: {
    ...tabularNums,
    fontFamily: fontFamilies.regular,
  },
  // Users / posts: a segmented control as wide as the screen below 480px.
  segment: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
  },
  segmentActive: {
    backgroundColor: clayColors.primarySoft,
    borderRadius: searchRadii.input - 2,
  },
  // Desktop web: each option as wide as its label.
  segmentDesktop: {
    flex: 0,
    flexBasis: 'auto',
    paddingHorizontal: claySpacing.base,
  },
  segmentHover: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: searchRadii.input - 2,
  },
  segmentText: {
    color: searchColors.textSecondary,
    fontFamily: fontFamilies.medium,
  },
  segmentTextActive: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  segmented: {
    backgroundColor: searchColors.surface,
    borderColor: clayColors.border,
    borderRadius: searchRadii.input,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: claySpacing.md,
    maxWidth: 480,
    padding: 3,
  },
  segmentedDesktop: {
    alignSelf: 'flex-start',
  },
  trendingCount: {
    ...tabularNums,
    fontFamily: fontFamilies.regular,
  },
  trendingHash: {
    color: clayColors.accentInk,
  },
  trendingMark: {
    alignItems: 'center',
    backgroundColor: clayColors.accentSoft,
    borderRadius: clayRadii.control,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  trendingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 60,
    paddingHorizontal: GUTTER,
    paddingVertical: claySpacing.sm,
  },
  trendingTag: {
    color: searchColors.text,
    fontFamily: fontFamilies.semiBold,
  },
  trendingText: {
    flex: 1,
  },
}));
