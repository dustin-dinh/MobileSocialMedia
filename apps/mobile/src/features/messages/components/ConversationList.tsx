import { useCallback, useEffect, useState } from 'react';
import { Animated, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '../../../components/common/EmptyState';
import { LoadError } from '../../../components/common/LoadError';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { FolderTabs } from '../../../components/ui/FolderTabs';
import { PressableScale } from '../../../components/ui/PressableScale';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useIsScreenFocused } from '../../../navigation/useIsScreenFocused';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { useAuthSession } from '../../auth/authSession';
import { notificationSocket } from '../../notifications/services/notificationSocket';
import { useFadeIn } from '../../notifications/useFadeIn';
import { messagePreview } from '../messageActions';
import { messageService, type Conversation } from '../services/messageService';
import { unreadMessages } from '../unreadMessages';
import { PeerAvatar } from './PeerAvatar';
import { themed } from '../../../theme/themed';

type Folder = 'inbox' | 'requests';

type ConversationListProps = {
  /** The "new message" button and the empty inbox's button. */
  onNew: () => void;
  onSelect: (conversation: Conversation) => void;
  /** Desktop web: changes when the chat open beside the list sent, read or answered something. */
  reloadKey?: number;
  /** Desktop web: the conversation open beside the list. */
  selectedId?: string;
};

const AVATAR_SIZE = 52;

function preview(conversation: Conversation, currentUserId?: string): string {
  // Message requests never show their text before you open them: it may be a scam.
  return conversation.isRequest
    ? 'Muốn gửi tin nhắn cho bạn'
    : messagePreview(conversation.lastMessage, currentUserId);
}

/**
 * The inbox: conversations newest first, with message requests (strangers,
 * anonymous senders) in their own folder. The Messages tab on phones; the
 * left pane of the messages page on desktop web.
 */
export function ConversationList({ onNew, onSelect, reloadKey, selectedId }: ConversationListProps) {
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const { user } = useAuthSession();
  const isFocused = useIsScreenFocused();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [folder, setFolder] = useState<Folder>('inbox');

  const load = useCallback(async () => {
    try {
      setConversations(await messageService.list());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Coming back from a chat: its last message and unread count have changed.
  useEffect(() => {
    if (isFocused) {
      void load();
      void unreadMessages.refresh();
    }
  }, [isFocused, load, reloadKey]);

  useEffect(() => {
    const unsubscribers = [
      notificationSocket.on('message:new', () => void load()),
      // A recalled last message changes the row's preview.
      notificationSocket.on('message:recalled', () => void load()),
      notificationSocket.onReconnect(() => void load()),
    ];

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [load]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }, [load]);

  const requests = conversations.filter((conversation) => conversation.isRequest);
  const inbox = conversations.filter((conversation) => !conversation.isRequest);
  const shown = folder === 'requests' ? requests : inbox;
  // The conversation open beside the list is being read: it never counts as unread.
  const unreadInbox = inbox.filter(
    (conversation) => conversation.unreadCount > 0 && conversation.id !== selectedId,
  ).length;

  const renderItem = useCallback(
    ({ item }: { item: Conversation }) => {
      const name = item.peer.displayName?.trim() || item.peer.username;
      const isSelected = item.id === selectedId;
      const hasUnread = item.unreadCount > 0 && !isSelected;
      const isHiddenSender = item.anonymous?.role === 'SENDER' && !item.anonymous.revealed;

      return (
        <Pressable
          accessibilityLabel={`Trò chuyện với ${name}${hasUnread ? `, ${item.unreadCount} tin chưa đọc` : ''}${
            item.muted ? ', đã tắt thông báo' : ''
          }`}
          accessibilityRole="button"
          accessibilityState={isDesktop ? { selected: isSelected } : undefined}
          onPress={() => onSelect(item)}
          style={(state) => [
            styles.row,
            isDesktop && styles.rowDesktop,
            (state.pressed || isHovered(state)) && styles.rowPressed,
            isSelected && styles.rowSelected,
          ]}
        >
          <PeerAvatar peer={item.peer} size={AVATAR_SIZE} />
          {/* The rule starts at the text column, so the avatars keep one clean edge. */}
          <View style={[styles.rowBody, isDesktop && styles.rowBodyDesktop]}>
            <View style={styles.line}>
              <ClayText numberOfLines={1} style={[styles.name, hasUnread && styles.nameUnread]} variant="body">
                {name}
              </ClayText>
              {item.muted ? <ClayIcon color={clayColors.caption} name="BellSlash" size={14} /> : null}
              <ClayText style={[styles.time, hasUnread && styles.timeUnread]} variant="meta">
                {formatTimeAgo(item.lastMessageAt)}
              </ClayText>
            </View>
            {isHiddenSender ? (
              <View style={styles.tag}>
                <ClayIcon color={clayColors.textSecondary} name="Mask" size={14} />
                <ClayText style={styles.tagText} variant="meta">
                  Bạn đang nhắn ẩn danh
                </ClayText>
              </View>
            ) : null}
            <View style={styles.line}>
              <ClayText
                numberOfLines={1}
                style={[styles.preview, hasUnread && styles.previewUnread]}
                variant="caption"
              >
                {preview(item, user?.id)}
              </ClayText>
              {hasUnread ? (
                <View style={styles.unreadBadge}>
                  <ClayText style={styles.unreadCount} variant="meta">
                    {item.unreadCount > 99 ? '99+' : item.unreadCount}
                  </ClayText>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      );
    },
    [isDesktop, onSelect, selectedId, user?.id],
  );

  return (
    <View style={[isDesktop ? styles.pane : styles.container, { paddingTop: insets.top }]}>
      <View style={[styles.header, isDesktop && styles.headerDesktop]}>
        <ClayText level={1} variant={isDesktop ? 'title' : 'display'}>
          Tin nhắn
        </ClayText>
        <PressableScale
          accessibilityLabel="Soạn tin nhắn mới"
          accessibilityRole="button"
          hitSlop={4}
          onPress={onNew}
          style={(state) => [styles.headerButton, isHovered(state) && styles.headerButtonHover]}
        >
          <ClayIcon color={clayColors.primaryInk} name="PencilSimple" size={20} />
        </PressableScale>
      </View>

      <View style={styles.folders}>
        <FolderTabs
          onChange={setFolder}
          selected={folder}
          tabs={[
            {
              accessibilityLabel: `Tin nhắn, ${unreadInbox} cuộc trò chuyện chưa đọc`,
              count: unreadInbox,
              key: 'inbox',
              label: 'Tin nhắn',
            },
            {
              accessibilityLabel: `Tin nhắn chờ, ${requests.length} tin`,
              count: requests.length,
              key: 'requests',
              label: 'Tin nhắn chờ',
            },
          ]}
        />
      </View>

      {isLoading ? (
        <ConversationSkeleton />
      ) : loadFailed && conversations.length === 0 ? (
        <LoadError message="Không tải được tin nhắn. Kiểm tra kết nối rồi thử lại." onRetry={load} />
      ) : (
        <FlatList
          contentContainerStyle={isDesktop ? styles.listDesktop : undefined}
          data={shown}
          initialNumToRender={12}
          windowSize={9}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            folder === 'requests' ? (
              <EmptyState
                icon="Inbox"
                text="Tin từ người bạn chưa theo dõi và tin ẩn danh sẽ chờ ở đây cho tới khi bạn chấp nhận."
                title="Không có tin nhắn chờ"
              />
            ) : (
              <EmptyState
                action={{ label: 'Bắt đầu trò chuyện', onPress: onNew }}
                icon="ChatCircle"
                text="Nhắn riêng cho người bạn đang theo dõi."
                title="Chưa có cuộc trò chuyện nào"
              />
            )
          }
          // Strangers and anonymous senders never land here unannounced: say where they wait.
          ListFooterComponent={
            folder === 'inbox' && shown.length > 0 ? (
              <View style={styles.footnote}>
                <ClayIcon color={clayColors.caption} name="ShieldCheck" size={16} />
                <ClayText style={styles.footnoteText} variant="caption">
                  Tin từ người bạn chưa theo dõi và tin ẩn danh nằm trong Tin nhắn chờ.
                </ClayText>
              </View>
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              colors={[clayColors.primary]}
              onRefresh={handleRefresh}
              refreshing={isRefreshing}
              tintColor={clayColors.primary}
            />
          }
          renderItem={renderItem}
        />
      )}
    </View>
  );
}

/** Loading, in the shape of the rows: avatar, a name line and a preview line. */
function ConversationSkeleton() {
  const { isDesktop } = useLayout();
  const opacity = useFadeIn(true);

  return (
    <Animated.View accessibilityLabel="Đang tải tin nhắn" style={[isDesktop && styles.listDesktop, { opacity }]}>
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <View key={row} style={[styles.row, isDesktop && styles.rowDesktop, styles.skeletonRow]}>
          <Skeleton circle width={AVATAR_SIZE} />
          <View style={styles.skeletonLines}>
            <Skeleton height={14} width={row % 2 ? '38%' : '52%'} />
            <Skeleton height={12} width={row % 3 ? '72%' : '58%'} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  folders: {
    borderBottomColor: clayColors.border,
    borderBottomWidth: 1,
    paddingBottom: claySpacing.md,
    paddingHorizontal: clayDimensions.gutter,
  },
  footnote: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: claySpacing.sm,
    padding: clayDimensions.gutter,
  },
  footnoteText: {
    color: clayColors.caption,
    flex: 1,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: claySpacing.md,
    paddingLeft: clayDimensions.gutter,
    paddingRight: clayDimensions.gutter - claySpacing.xs,
    paddingTop: claySpacing.sm,
  },
  // The one action of the screen: a tonal circle, the brand's tint with its ink.
  headerButton: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    marginRight: claySpacing.xs,
    width: clayDimensions.minTouchTarget,
  },
  headerButtonHover: {
    backgroundColor: clayColors.primaryTrack,
  },
  // Desktop web: the title's cap line sits on the page's 24px top margin.
  headerDesktop: {
    paddingRight: claySpacing.sm,
    paddingTop: claySpacing.base,
  },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm,
  },
  // Desktop web: rows are inset blocks with their own corners, like the side navigation's
  // items. The gap leaves room for the keyboard focus ring, which the next row would cover.
  listDesktop: {
    gap: claySpacing.xs,
    padding: claySpacing.sm,
  },
  name: {
    color: clayColors.text,
    flex: 1,
    fontFamily: fontFamilies.medium,
  },
  nameUnread: {
    fontFamily: fontFamilies.bold,
  },
  // Desktop web: the inbox is a white column beside the chat, 380 wide where the window
  // allows and narrower on a small one, so the chat keeps the larger share.
  pane: {
    backgroundColor: clayColors.surface,
    borderRightColor: clayColors.border,
    borderRightWidth: 1,
    maxWidth: 380,
    minWidth: 280,
    width: '40%',
  },
  preview: {
    color: clayColors.caption,
    flex: 1,
    fontFamily: fontFamilies.regular,
    marginTop: 2,
  },
  previewUnread: {
    color: clayColors.text,
    fontFamily: fontFamilies.medium,
  },
  row: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    flexDirection: 'row',
    gap: claySpacing.md,
    paddingLeft: clayDimensions.gutter,
  },
  rowBody: {
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    flex: 1,
    paddingRight: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  // The hover and selected fills separate the rows; a rule under each would cut through them.
  rowBodyDesktop: {
    borderBottomWidth: 0,
    paddingRight: claySpacing.sm,
  },
  rowDesktop: {
    borderRadius: clayRadii.control,
    paddingLeft: claySpacing.sm,
  },
  rowPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  rowSelected: {
    backgroundColor: clayColors.primarySoft,
  },
  tag: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.xs,
    marginTop: 2,
  },
  skeletonLines: {
    flex: 1,
    gap: claySpacing.sm,
    paddingVertical: claySpacing.md,
  },
  skeletonRow: {
    paddingRight: clayDimensions.gutter,
  },
  tagText: {
    color: clayColors.textSecondary,
  },
  time: {
    ...tabularNums,
    color: clayColors.caption,
  },
  timeUnread: {
    color: clayColors.primaryText,
    fontFamily: fontFamilies.semiBold,
  },
  // Unread is weight, tint and a count: the number says how many, the pill says where to look.
  unreadBadge: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    borderRadius: clayRadii.pill,
    height: 20,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 6,
  },
  unreadCount: {
    ...tabularNums,
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.semiBold,
  },
}));
