import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { EmptyState } from '../../../components/common/EmptyState';
import { LoadError } from '../../../components/common/LoadError';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayInput } from '../../../components/ui/ClayInput';
import { ClayText } from '../../../components/ui/ClayText';
import { useDebounce } from '../../../hooks/useDebounce';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { splitMatches } from '../messageActions';
import { clockTime, dayLabel } from '../messageRuns';
import { messageService, type Message } from '../services/messageService';

type ConversationSearchProps = {
  conversationId: string;
  currentUserId: string;
  /** A result was chosen: the chat scrolls to it. */
  onPick: (message: Message) => void;
  peerName: string;
};

type Status = 'error' | 'idle' | 'loading' | 'ready';

/** Search inside one conversation: a debounced field, then the matching messages, newest first. */
export function ConversationSearch({ conversationId, currentUserId, onPick, peerName }: ConversationSearchProps) {
  const [query, setQuery] = useState('');
  const term = useDebounce(query.trim());
  const [results, setResults] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  // Only the answer to the latest request is shown: an older one may arrive after it.
  const requestRef = useRef(0);

  const search = useCallback(async () => {
    const request = ++requestRef.current;

    if (!term) {
      setResults([]);
      setHasMore(false);
      setStatus('idle');
      return;
    }

    setStatus('loading');

    try {
      const page = await messageService.search(conversationId, term);

      if (request === requestRef.current) {
        setResults(page.messages);
        setHasMore(page.hasMore);
        setStatus('ready');
      }
    } catch {
      if (request === requestRef.current) {
        setStatus('error');
      }
    }
  }, [conversationId, term]);

  useEffect(() => {
    void search();
  }, [search]);

  const loadMore = async () => {
    const oldest = results[results.length - 1];

    if (!hasMore || isLoadingMore || !oldest) {
      return;
    }

    const request = requestRef.current;

    setIsLoadingMore(true);

    try {
      const page = await messageService.search(conversationId, term, oldest.createdAt);

      if (request === requestRef.current) {
        setResults((current) => {
          const known = new Set(current.map((message) => message.id));

          return [...current, ...page.messages.filter((message) => !known.has(message.id))];
        });
        setHasMore(page.hasMore);
      }
    } catch {
      // Scrolling to the end again retries.
    } finally {
      setIsLoadingMore(false);
    }
  };

  const renderItem = ({ item }: { item: Message }) => {
    const date = new Date(item.createdAt);
    const sender = item.senderId === currentUserId ? 'Bạn' : peerName;
    const when = `${dayLabel(date)} · ${clockTime(date)}`;

    return (
      <Pressable
        accessibilityHint="Mở tin nhắn này trong cuộc trò chuyện"
        accessibilityLabel={`${sender}, ${when}: ${item.content ?? ''}`}
        accessibilityRole="button"
        onPress={() => onPick(item)}
        style={(state) => [styles.row, (state.pressed || isHovered(state)) && styles.rowActive]}
      >
        <View style={styles.rowHead}>
          <ClayText numberOfLines={1} style={styles.sender} variant="caption">
            {sender}
          </ClayText>
          <ClayText style={styles.when} variant="meta">
            {when}
          </ClayText>
        </View>
        <ClayText numberOfLines={3} style={styles.text} variant="body">
          {splitMatches(item.content ?? '', term).map((part, index) =>
            part.match ? (
              <ClayText key={index} style={styles.match} variant="body">
                {part.text}
              </ClayText>
            ) : (
              part.text
            ),
          )}
        </ClayText>
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <ClayInput
        accessibilityLabel="Tìm trong cuộc trò chuyện"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        containerStyle={styles.field}
        leftIcon={<ClayIcon color={clayColors.caption} name="MagnifyingGlass" size={20} />}
        maxLength={100}
        onChangeText={setQuery}
        placeholder="Tìm tin nhắn"
        returnKeyType="search"
        rightAction={
          query ? (
            <Pressable
              accessibilityLabel="Xoá nội dung tìm kiếm"
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => setQuery('')}
            >
              <ClayIcon color={clayColors.caption} name="X" size={20} />
            </Pressable>
          ) : undefined
        }
        value={query}
      />

      {status === 'idle' ? (
        <EmptyState
          icon="MagnifyingGlass"
          text="Nhập một từ hoặc cụm từ để tìm trong tin nhắn của cuộc trò chuyện này."
          title="Tìm trong cuộc trò chuyện"
          tone="accent"
        />
      ) : status === 'loading' ? (
        <ActivityIndicator accessibilityLabel="Đang tìm" color={clayColors.primary} style={styles.spinner} />
      ) : status === 'error' ? (
        <LoadError message="Không tìm được. Kiểm tra kết nối rồi thử lại." onRetry={search} />
      ) : (
        <FlatList
          contentContainerStyle={styles.list}
          data={results}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <EmptyState
              icon="MagnifyingGlass"
              text="Thử một từ khác, hoặc kiểm tra lại dấu tiếng Việt."
              title={`Không có tin nhắn nào chứa "${term}"`}
              tone="accent"
            />
          }
          ListFooterComponent={
            isLoadingMore ? <ActivityIndicator color={clayColors.primary} style={styles.spinner} /> : undefined
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          renderItem={renderItem}
          style={styles.container}
        />
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    field: {
      paddingHorizontal: clayDimensions.gutter,
      paddingTop: claySpacing.md,
    },
    list: {
      padding: claySpacing.sm,
    },
    // The match keeps the text's ink on the brand's pale tint: readable in both themes.
    match: {
      backgroundColor: clayColors.primarySoft,
      color: clayColors.primaryInk,
      fontFamily: fontFamilies.semiBold,
    },
    row: {
      borderRadius: clayRadii.control,
      minHeight: clayDimensions.minTouchTarget,
      paddingHorizontal: claySpacing.md,
      paddingVertical: claySpacing.md,
    },
    rowActive: {
      backgroundColor: clayColors.surfaceWell,
    },
    rowHead: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: claySpacing.sm,
    },
    sender: {
      color: clayColors.text,
      flex: 1,
      fontFamily: fontFamilies.semiBold,
    },
    spinner: {
      paddingVertical: claySpacing.xl,
    },
    text: {
      color: clayColors.textSecondary,
      marginTop: 2,
    },
    when: {
      ...tabularNums,
      color: clayColors.caption,
    },
  }),
);
