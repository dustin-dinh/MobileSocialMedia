import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Platform, RefreshControl, StyleSheet, View } from 'react-native';

import { ListFooter } from '../../../components/common/ListFooter';
import { LoadError } from '../../../components/common/LoadError';
import { ScreenHeader } from '../../../components/common/ScreenHeader';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { FolderTabs } from '../../../components/ui/FolderTabs';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import { clayDimensions, claySpacing } from '../../../theme/spacing';
import { NotificationEmptyState } from '../components/NotificationEmptyState';
import { NotificationItem } from '../components/NotificationItem';
import { NotificationSkeleton } from '../components/NotificationSkeleton';
import { notificationService } from '../services/notificationService';
import { notificationSocket } from '../services/notificationSocket';
import { groupByTime } from '../timeGroups';
import type { AppNotification } from '../types';
import { unreadStore } from '../unreadStore';
import { useFadeIn } from '../useFadeIn';
import { themed } from '../../../theme/themed';

type FilterTab = 'all' | 'unread';

export function NotificationsScreen() {
  const navigation = useAppNavigation();
  const { feedColumn, isDesktop } = useLayout();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [pendingFollowIds, setPendingFollowIds] = useState<Set<string>>(new Set());
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  // Totals across every page, from the server; the list holds only the pages loaded so far.
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const pageRef = useRef(1);
  // Heights of the list and of its content, to spot a list too short to scroll.
  const listHeightRef = useRef({ content: 0, list: 0 });

  // ── Load Notifications ────────────────────────────────────────────────
  const loadNotifications = useCallback(async () => {
    try {
      const page = await notificationService.getNotifications(1);
      pageRef.current = 1;
      setNotifications(page.items);
      setHasMore(page.hasMore);
      setTotal(page.total);
      setUnreadCount(page.unreadCount);
      setLoadFailed(false);
      setLoadMoreFailed(false);
    } catch (error) {
      console.error('Failed to load notifications:', error);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore || isLoading) {
      return;
    }

    setIsLoadingMore(true);
    setLoadMoreFailed(false);

    try {
      const page = await notificationService.getNotifications(pageRef.current + 1);
      pageRef.current += 1;
      setHasMore(page.hasMore);
      setTotal(page.total);
      setUnreadCount(page.unreadCount);
      // Pages shift when new notifications arrive: skip rows already shown.
      setNotifications((current) => {
        const seen = new Set(current.map((n) => n.id));

        return [...current, ...page.items.filter((n) => !seen.has(n.id))];
      });
    } catch {
      setLoadMoreFailed(true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoading, isLoadingMore]);

  // A list shorter than the screen (a short page, a filter) cannot be scrolled to its end: load on.
  const fillShortList = () => {
    const { content, list } = listHeightRef.current;

    if (list > 0 && content <= list && !loadMoreFailed) {
      void loadMore();
    }
  };

  // Also after a page lands: the content height may not change (the list stretches to the screen).
  useEffect(fillShortList, [hasMore, isLoading, notifications]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  // Reload when the realtime channel reports a new notification.
  useEffect(() => notificationSocket.subscribe(() => void loadNotifications()), [loadNotifications]);

  // ── Pull-to-refresh ───────────────────────────────────────────────────
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadNotifications();
    setIsRefreshing(false);
  }, [loadNotifications]);

  // ── Mark single item as read (Optimistic) ─────────────────────────────
  const handlePressItem = useCallback(
    async (item: AppNotification) => {
      // Open what the notification is about: the follower's profile, or the post
      // (scrolled to the comment when there is one).
      if (item.type === 'FOLLOW_REQUEST') {
        navigation.open('FollowRequests');
      } else if (item.type === 'FOLLOW' || item.type === 'FOLLOW_ACCEPT') {
        navigation.openProfile(item.actor.id);
      } else if (item.postId) {
        navigation.open('PostDetail', { commentId: item.commentId, postId: item.postId });
      }

      if (item.isRead) {
        return;
      }

      // Optimistic update
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((count) => Math.max(0, count - 1));

      try {
        await notificationService.markAsRead(item.id);
      } catch (error) {
        console.error('Failed to mark notification as read:', error);
        // Rollback
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: false } : n)),
        );
        setUnreadCount((count) => count + 1);
      }
    },
    [navigation],
  );

  // ── Mark all as read (Optimistic) ─────────────────────────────────────
  const handleMarkAllAsRead = useCallback(async () => {
    const unreadItems = notifications.filter((n) => !n.isRead);
    const previousUnread = unreadCount;
    if (previousUnread === 0 || isMarkingAll) {
      return;
    }

    setIsMarkingAll(true);

    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);

    try {
      await notificationService.markAllAsRead();
    } catch (error) {
      console.error('Failed to mark all as read:', error);
      // Rollback
      setNotifications((prev) =>
        prev.map((n) => {
          const wasUnread = unreadItems.some((u) => u.id === n.id);
          return wasUnread ? { ...n, isRead: false } : n;
        }),
      );
      setUnreadCount(previousUnread);
    } finally {
      setIsMarkingAll(false);
    }
  }, [isMarkingAll, notifications, unreadCount]);

  // ── Toggle follow back directly from notification ────────────────────
  const handleToggleFollowBack = useCallback(async (item: AppNotification) => {
    const actorId = item.actor.id;
    const previousState = !!item.isFollowingBack;
    const nextState = !previousState;

    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) =>
        n.actor.id === actorId ? { ...n, isFollowingBack: nextState } : n,
      ),
    );

    setPendingFollowIds((prev) => new Set(prev).add(actorId));

    try {
      const updated = await notificationService.toggleFollowBack(actorId, previousState);
      setNotifications((prev) =>
        prev.map((n) =>
          n.actor.id === actorId ? { ...n, isFollowingBack: updated } : n,
        ),
      );
    } catch (error) {
      console.error('Failed to toggle follow back:', error);
      // Rollback
      setNotifications((prev) =>
        prev.map((n) =>
          n.actor.id === actorId ? { ...n, isFollowingBack: previousState } : n,
        ),
      );
    } finally {
      setPendingFollowIds((prev) => {
        const next = new Set(prev);
        next.delete(actorId);
        return next;
      });
    }
  }, []);

  // ── Computed data ─────────────────────────────────────────────────────
  const displayedNotifications = useMemo(() => {
    if (activeTab === 'unread') {
      return notifications.filter((n) => !n.isRead);
    }
    return notifications;
  }, [activeTab, notifications]);

  const hasUnread = unreadCount > 0;

  // Sections by time ("Hôm nay", "Tuần này", "Trước đó"), each header a row of its own.
  const rows = useMemo(() => groupByTime(isLoading ? [] : displayedNotifications), [displayedNotifications, isLoading]);
  const listOpacity = useFadeIn(!isLoading);

  // The home badge and the app icon badge show the same number as this screen.
  useEffect(() => {
    if (!isLoading) {
      unreadStore.set(unreadCount);
    }
  }, [isLoading, unreadCount]);

  return (
    <View style={styles.screen}>
      <ScreenHeader
        // Desktop web: a page of the side navigation, with nothing to go back to.
        onBack={isDesktop ? undefined : navigation.back}
        right={
          <ClayButton
            accessibilityLabel="Đọc tất cả thông báo"
            disabled={!hasUnread}
            isLoading={isMarkingAll}
            onPress={handleMarkAllAsRead}
            size="sm"
            title="Đọc tất cả"
            variant="ghost"
          />
        }
        title="Thông báo"
      />

      <View style={[styles.filters, isDesktop && styles.filtersDesktop, feedColumn]}>
        <FolderTabs
          onChange={setActiveTab}
          selected={activeTab}
          tabs={[
            {
              accessibilityLabel: `Tất cả thông báo, ${total} mục`,
              count: total,
              key: 'all',
              label: 'Tất cả',
            },
            {
              accessibilityLabel: `Thông báo chưa đọc, ${unreadCount} mục`,
              count: unreadCount,
              key: 'unread',
              label: 'Chưa đọc',
            },
          ]}
        />
      </View>

      <Animated.View style={[styles.list, { opacity: listOpacity }]}>
        <FlatList
          contentContainerStyle={[styles.listContent, feedColumn]}
          data={rows}
          keyExtractor={(row) => row.key}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          ListEmptyComponent={
            isLoading ? (
              <NotificationSkeleton />
            ) : loadFailed ? (
              <LoadError
                message="Kiểm tra kết nối rồi thử lại."
                onRetry={() => void loadNotifications()}
                title="Không tải được thông báo"
              />
            ) : (
              <NotificationEmptyState activeTab={activeTab} />
            )
          }
          ListFooterComponent={
            <ListFooter
              hasItems={displayedNotifications.length > 0}
              hasMore={hasMore}
              isLoadingMore={isLoadingMore}
              loadMoreFailed={loadMoreFailed}
              onRetry={loadMore}
            />
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          onContentSizeChange={(_, height) => {
            listHeightRef.current.content = height;
            fillShortList();
          }}
          onLayout={(event) => {
            listHeightRef.current.list = event.nativeEvent.layout.height;
            fillShortList();
          }}
          refreshControl={
            <RefreshControl
              colors={[clayColors.primary]}
              onRefresh={handleRefresh}
              refreshing={isRefreshing}
              tintColor={clayColors.primary}
            />
          }
          renderItem={({ index, item: row }) =>
            row.type === 'header' ? (
              <ClayText
                level={2}
                style={[styles.section, !isDesktop && styles.sectionInset, index === 0 && styles.sectionFirst]}
                variant="heading"
              >
                {row.title}
              </ClayText>
            ) : (
              <NotificationItem
                first={row.first}
                isFollowPending={pendingFollowIds.has(row.item.actor.id)}
                last={row.last}
                notification={row.item}
                onPressItem={handlePressItem}
                onToggleFollowBack={handleToggleFollowBack}
              />
            )
          }
          // A mouse needs the scrollbar; a touch screen does not.
          showsVerticalScrollIndicator={isDesktop}
          style={styles.list}
        />
      </Animated.View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  filters: {
    paddingBottom: claySpacing.base,
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.md,
  },
  // Desktop web: the folders line up with the blocks below.
  filtersDesktop: {
    paddingHorizontal: 0,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: claySpacing.xxl,
  },
  screen: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  section: {
    marginBottom: claySpacing.sm,
    marginTop: claySpacing.xl,
  },
  sectionFirst: {
    marginTop: 0,
  },
  sectionInset: {
    paddingHorizontal: clayDimensions.gutter,
  },
}));
