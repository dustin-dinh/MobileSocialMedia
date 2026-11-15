import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import type { TextInputInstance } from 'react-native';

import { ActionSheet, type ActionSheetOption } from '../../../components/common/ActionSheet';
import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { EmptyState } from '../../../components/common/EmptyState';
import { LoadError } from '../../../components/common/LoadError';
import { ClayText } from '../../../components/ui/ClayText';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import type { Post } from '../../feed/types';
import { ReportModal } from '../../report/ReportModal';
import type { ReportTarget } from '../../report/reportService';
import { useCommentThread, type CommentRow } from '../hooks/useCommentThread';
import type { PostComment } from '../types';
import { CommentItem } from './CommentItem';
import { themed } from '../../../theme/themed';

function CommentEmptyState() {
  return (
    <EmptyState
      icon="ChatCircle"
      style={styles.emptyContainer}
      text="Hãy là người đầu tiên bình luận."
      title="Chưa có bình luận nào"
    />
  );
}

/** Loading rows in the shape of comments: avatar, a name, two lines of text. */
function CommentSkeleton() {
  return (
    <View accessibilityLabel="Đang tải bình luận" accessibilityRole="progressbar" style={styles.skeletonList}>
      {[0, 1, 2].map((index) => (
        <View key={index} style={styles.skeletonRow}>
          <Skeleton circle width={32} />
          <View style={styles.skeletonText}>
            <Skeleton height={12} width="30%" />
            <Skeleton height={14} />
            <Skeleton height={14} width={index === 1 ? '40%' : '75%'} />
          </View>
        </View>
      ))}
    </View>
  );
}

function CommentLoadError({ onRetry }: { onRetry: () => void }) {
  return <LoadError message="Kiểm tra kết nối mạng rồi thử lại." onRetry={onRetry} title="Không tải được bình luận" />;
}

export type CommentThreadProps = {
  /**
   * The thread is a page of its own (post detail), not a sheet: on desktop web
   * the list and the input bar form one block in the feed column.
   */
  asPage?: boolean;
  /** Extra bottom padding for the input bar (safe area of the host). */
  bottomInset?: number;
  /** Scroll to this comment once the list has loaded (opened from a notification). */
  focusCommentId?: string;
  /** Rendered above the comments and scrolls with them (the post, on the detail screen). */
  header?: ReactElement | null;
  /** Called before leaving the thread for another screen (e.g. to close the sheet). */
  onBeforeNavigate?: () => void;
  onCountChange?: (count: number) => void;
  post: Post;
};

/**
 * The comments of one post: list with replies, the input bar, and the menus
 * for editing, deleting and reporting. Hosted by the comment sheet and by the
 * Post detail screen.
 */
export function CommentThread({
  asPage = false,
  bottomInset = 0,
  focusCommentId,
  header = null,
  onBeforeNavigate,
  onCountChange,
  post,
}: CommentThreadProps) {
  const { feedColumn, isDesktop } = useLayout();
  // Set on desktop web when the thread is a page; undefined on phones and in the dialog.
  const pageColumn = asPage ? feedColumn : undefined;
  const [isInputFocused, setIsInputFocused] = useState(false);
  const { user } = useAuthSession();
  const navigation = useAppNavigation();
  const thread = useCommentThread(post, true);
  const listRef = useRef<FlatList<CommentRow>>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const [menuComment, setMenuComment] = useState<PostComment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PostComment | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  useEffect(() => {
    onCountChange?.(thread.commentsCount);
  }, [onCountChange, thread.commentsCount]);

  // Bring the comment a notification pointed at into view.
  useEffect(() => {
    if (!focusCommentId || thread.isLoading) {
      return;
    }

    const index = thread.rows.findIndex((row) => row.id === focusCommentId);

    if (index >= 0) {
      listRef.current?.scrollToIndex({ animated: true, index, viewPosition: 0.2 });
    }
    // Only when the first page arrives; later row changes must not re-scroll.
  }, [focusCommentId, thread.isLoading]);

  const leaveFor = useCallback(
    (go: () => void) => {
      onBeforeNavigate?.();
      go();
    },
    [onBeforeNavigate],
  );

  const handlePressAuthor = useCallback(
    (userId: string) => leaveFor(() => navigation.openProfile(userId)),
    [leaveFor, navigation],
  );
  const handlePressHashtag = useCallback(
    (tag: string) => leaveFor(() => navigation.openHashtag(tag)),
    [leaveFor, navigation],
  );
  const handlePressMention = useCallback(
    (username: string) => leaveFor(() => navigation.openMention(username)),
    [leaveFor, navigation],
  );

  const handleReply = useCallback(
    (comment: PostComment) => {
      thread.startReply(comment);
      inputRef.current?.focus();
    },
    [thread.startReply],
  );

  const menuOptions = useMemo<ActionSheetOption[]>(() => {
    if (!menuComment) {
      return [];
    }

    const isMine = menuComment.author.id === user?.id;
    const options: ActionSheetOption[] = [];

    if (isMine) {
      options.push({
        icon: 'PencilSimple',
        key: 'edit',
        label: 'Sửa bình luận',
        onPress: () => {
          thread.startEdit(menuComment);
          inputRef.current?.focus();
        },
      });
    }

    // The post's author moderates the comments under their own post.
    if (isMine || post.author.id === user?.id) {
      options.push({
        destructive: true,
        icon: 'Trash',
        key: 'delete',
        label: 'Xoá bình luận',
        onPress: () => setDeleteTarget(menuComment),
      });
    }

    if (!isMine) {
      options.push({
        destructive: true,
        icon: 'Flag',
        key: 'report',
        label: 'Báo cáo bình luận',
        onPress: () => setReportTarget({ id: menuComment.id, type: 'COMMENT' }),
      });
    }

    return options;
  }, [menuComment, post.author.id, thread.startEdit, user?.id]);

  const renderItem = useCallback(
    ({ item }: { item: CommentRow }) => (
      <CommentItem
        comment={item}
        isReply={item.isReply}
        onOpenActions={setMenuComment}
        onPressAuthor={handlePressAuthor}
        onPressHashtag={handlePressHashtag}
        onPressMention={handlePressMention}
        onReply={handleReply}
        onToggleLike={thread.toggleLike}
        onToggleReplies={thread.toggleReplies}
        repliesExpanded={thread.expandedIds.has(item.id)}
      />
    ),
    [
      handlePressAuthor,
      handlePressHashtag,
      handlePressMention,
      handleReply,
      thread.expandedIds,
      thread.toggleLike,
      thread.toggleReplies,
    ],
  );

  const isEditing = thread.editing !== null;
  const unchangedEdit = isEditing && thread.inputText.trim() === thread.editing?.content;
  const canSend = thread.inputText.trim().length > 0 && !thread.isSending && !unchangedEdit;
  const composeTarget = thread.replyTo
    ? `Đang trả lời @${thread.replyTo.author.username}`
    : isEditing
      ? 'Đang sửa bình luận'
      : null;

  return (
    <>
      {/* ── Comment List ─────────────────────────────── */}
      {thread.isLoading && !header ? (
        <CommentSkeleton />
      ) : (
        <FlatList
          ref={listRef}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
          contentContainerStyle={[
            thread.rows.length === 0 && !header ? styles.emptyListContent : styles.listContent,
            pageColumn,
            pageColumn && styles.pageList,
          ]}
          data={thread.rows}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            thread.isLoading ? (
              <CommentSkeleton />
            ) : thread.loadFailed ? (
              <CommentLoadError onRetry={() => void thread.refresh()} />
            ) : (
              CommentEmptyState
            )
          }
          ListFooterComponent={
            thread.isLoadingMore ? (
              <ActivityIndicator color={clayColors.caption} style={styles.inlineLoading} />
            ) : undefined
          }
          ListHeaderComponent={header ?? undefined}
          onEndReached={thread.loadMore}
          onEndReachedThreshold={0.5}
          // A row's height varies, so a failed jump is retried once it is measured.
          onScrollToIndexFailed={({ index }) => {
            setTimeout(() => listRef.current?.scrollToIndex({ animated: true, index }), 250);
          }}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              colors={[clayColors.primary]}
              onRefresh={thread.refresh}
              refreshing={thread.isRefreshing}
              tintColor={clayColors.primary}
            />
          }
          renderItem={renderItem}
          // Desktop web: a visible scrollbar (the page's own, or the dialog's).
          showsVerticalScrollIndicator={isDesktop}
          style={styles.list}
        />
      )}

      {/* ── Reply / edit banner ──────────────────────── */}
      {composeTarget ? (
        <View style={[styles.composeBanner, pageColumn, pageColumn && styles.pageEdges]}>
          <ClayText numberOfLines={1} style={styles.composeBannerText} variant="meta">
            {composeTarget}
          </ClayText>
          <Pressable
            accessibilityLabel={isEditing ? 'Huỷ sửa bình luận' : 'Huỷ trả lời'}
            accessibilityRole="button"
            hitSlop={12}
            onPress={thread.cancelCompose}
            style={styles.composeBannerClose}
          >
            <ClayIcon name="X" size={16} weight="bold" color={clayColors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      {/* ── Bottom Input Bar ─────────────────────────── */}
      <View
        style={[
          styles.inputContainer,
          { paddingBottom: bottomInset },
          pageColumn,
          pageColumn && [styles.pageEdges, styles.pageFooter],
        ]}
      >
        <View style={styles.composerAvatar}>
          <UserAvatar
            avatarUrl={user?.avatarUrl ?? null}
            name={user?.displayName?.trim() || user?.username || '?'}
            size={32}
          />
        </View>

        {/* Desktop web: the browser's focus box is off for text fields, so the border shows focus. */}
        <View style={[styles.inputWrap, isDesktop && isInputFocused && styles.inputWrapFocused]}>
          <TextInput
            accessibilityLabel={thread.replyTo ? 'Viết trả lời' : 'Thêm bình luận'}
            autoCapitalize="sentences"
            autoCorrect
            maxLength={1000}
            multiline
            // Desktop web: a textarea is two lines tall by default; start at one like the phone's field.
            numberOfLines={isDesktop ? 1 : undefined}
            onBlur={() => setIsInputFocused(false)}
            onChangeText={thread.setInputText}
            onFocus={() => setIsInputFocused(true)}
            // Desktop web: Enter sends, Shift+Enter starts a new line (not while an
            // input method is composing a character). Phones keep Enter as a new line.
            onKeyPress={
              isDesktop
                ? (event) => {
                    const key = event.nativeEvent as typeof event.nativeEvent & {
                      isComposing?: boolean;
                      shiftKey?: boolean;
                    };

                    if (key.key === 'Enter' && !key.shiftKey && !key.isComposing) {
                      event.preventDefault();

                      if (canSend) {
                        void thread.submit();
                      }
                    }
                  }
                : undefined
            }
            placeholder={thread.replyTo ? 'Viết trả lời...' : 'Thêm bình luận...'}
            placeholderTextColor={clayColors.caption}
            ref={inputRef}
            style={styles.input}
            value={thread.inputText}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isEditing ? 'Save comment' : 'Send comment'}
            disabled={!canSend}
            hitSlop={8}
            onPress={thread.submit}
            style={styles.sendButton}
          >
            {(state) => (
              <View
                style={[
                  styles.sendDisc,
                  canSend ? styles.sendDiscActive : styles.sendDiscDisabled,
                  canSend && isHovered(state) && styles.sendDiscHover,
                ]}
              >
                {thread.isSending ? (
                  <ActivityIndicator size="small" color={clayColors.onPrimary} />
                ) : (
                  <ClayIcon
                    name={isEditing ? 'Check' : 'ArrowUp'}
                    size={16}
                    weight="bold"
                    color={canSend ? clayColors.onPrimary : clayColors.caption}
                  />
                )}
              </View>
            )}
          </Pressable>
        </View>
      </View>

      <ActionSheet
        onClose={() => setMenuComment(null)}
        options={menuOptions}
        title="Tuỳ chọn bình luận"
        visible={menuComment !== null}
      />

      <ConfirmModal
        confirmLabel="Xoá"
        destructive
        icon="Trash"
        message={
          (deleteTarget?.repliesCount ?? 0) > 0
            ? 'Bình luận này và các trả lời của nó sẽ bị xoá vĩnh viễn.'
            : 'Bình luận này sẽ bị xoá vĩnh viễn.'
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;

          setDeleteTarget(null);

          if (target) {
            void thread.remove(target);
          }
        }}
        title="Xoá bình luận này?"
        visible={deleteTarget !== null}
      />

      <ReportModal onClose={() => setReportTarget(null)} target={reportTarget} />
    </>
  );
}

const SEND_SIZE = 32;

const styles = themed(() => StyleSheet.create({
  composeBanner: {
    alignItems: 'center',
    backgroundColor: clayColors.surfaceWell,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: clayDimensions.gutter,
    paddingRight: 4,
  },
  composeBannerClose: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  composeBannerText: {
    color: clayColors.textSecondary,
    flex: 1,
    fontFamily: fontFamilies.medium,
  },
  composerAvatar: {
    // Centres the 32px avatar on a one-line input (44px tall).
    paddingBottom: 6,
  },
  emptyContainer: {
    backgroundColor: clayColors.surface,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  inlineLoading: {
    paddingVertical: 24,
  },
  input: {
    color: clayColors.text,
    fontFamily: fontFamilies.regular,
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    maxHeight: 96,
    minHeight: 40,
    paddingVertical: 10,
  },
  inputContainer: {
    alignItems: 'flex-end',
    backgroundColor: clayColors.surface,
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.md,
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.sm,
  },
  // A tinted field with a clear edge only while it has focus (desktop web).
  inputWrap: {
    alignItems: 'flex-end',
    backgroundColor: clayColors.surfaceWell,
    borderColor: 'transparent',
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    minHeight: clayDimensions.minTouchTarget,
    paddingLeft: claySpacing.md,
  },
  inputWrapFocused: {
    borderColor: clayColors.primary,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: claySpacing.sm,
  },
  // Desktop web page: the list and the input bar below it read as one bordered block.
  pageEdges: {
    borderColor: clayColors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  pageFooter: {
    borderBottomLeftRadius: clayRadii.card,
    borderBottomRightRadius: clayRadii.card,
    borderBottomWidth: 1,
    marginBottom: claySpacing.xl,
  },
  pageList: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopLeftRadius: clayRadii.card,
    borderTopRightRadius: clayRadii.card,
    borderTopWidth: 1,
    flexGrow: 1,
  },
  skeletonList: {
    backgroundColor: clayColors.surface,
    gap: claySpacing.base,
    padding: clayDimensions.gutter,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: claySpacing.md,
  },
  skeletonText: {
    flex: 1,
    gap: claySpacing.sm,
  },
  sendButton: {
    alignItems: 'center',
    height: 42,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  sendDisc: {
    alignItems: 'center',
    borderRadius: SEND_SIZE / 2,
    height: SEND_SIZE,
    justifyContent: 'center',
    width: SEND_SIZE,
  },
  sendDiscActive: {
    backgroundColor: clayColors.primary,
  },
  sendDiscDisabled: {
    // Nothing to send yet: a plain grey arrow, the disc appears with the text.
    backgroundColor: 'transparent',
  },
  sendDiscHover: {
    backgroundColor: clayColors.primaryPressed,
  },
}));
