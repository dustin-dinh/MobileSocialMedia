import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { EmptyState } from '../../../components/common/EmptyState';
import { LoadError } from '../../../components/common/LoadError';
import { ScreenHeader } from '../../../components/common/ScreenHeader';
import { ClayText } from '../../../components/ui/ClayText';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { MainStackParamList } from '../../../navigation/types';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, claySpacing } from '../../../theme/spacing';
import { tabularNums } from '../../../theme/typography';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { reactionOf } from '../../feed/reactions';
import { PeerAvatar } from '../../messages/components/PeerAvatar';
import { ANONYMOUS_USER_ID } from '../../messages/services/messageService';
import { storyService, type StoryReaction } from '../services/storyService';
import { themed } from '../../../theme/themed';

type StoryReactionsScreenProps = NativeStackScreenProps<MainStackParamList, 'StoryReactions'>;

const ANONYMOUS_AUTHOR = {
  avatarUrl: null,
  displayName: 'Người ẩn danh',
  id: ANONYMOUS_USER_ID,
  username: 'nguoi_an_danh',
};

/** Who reacted to one of your stories. Viewers are never listed, only reactions. */
export function StoryReactionsScreen({ route }: StoryReactionsScreenProps) {
  const { storyId } = route.params;
  const navigation = useAppNavigation();
  const { feedColumn } = useLayout();
  const [reactions, setReactions] = useState<StoryReaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setReactions(await storyService.getReactions(storyId));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, [storyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const renderItem = ({ item }: { item: StoryReaction }) => {
    const author = item.user ?? ANONYMOUS_AUTHOR;
    const name = author.displayName?.trim() || author.username;
    const emoji = reactionOf(item.type)?.emoji ?? '';

    return (
      <Pressable
        accessibilityLabel={`${name} đã thả ${reactionOf(item.type)?.label ?? 'cảm xúc'}`}
        accessibilityRole={item.user ? 'button' : 'text'}
        disabled={!item.user}
        onPress={() => item.user && navigation.openProfile(item.user.id)}
        style={(state) => [styles.row, isHovered(state) && styles.rowHover]}
      >
        <PeerAvatar peer={author} size={40} />
        <View style={styles.rowText}>
          <ClayText numberOfLines={1} variant="body" weight="semiBold">
            {name}
          </ClayText>
          <ClayText style={styles.time} variant="meta">
            {formatTimeAgo(item.createdAt)}
          </ClayText>
        </View>
        <ClayText style={styles.emoji} variant="title">
          {emoji}
        </ClayText>
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader onBack={navigation.back} title="Cảm xúc về tin" />
      {isLoading ? (
        <View style={feedColumn}>
          {[0, 1, 2, 3].map((item) => (
            <View key={item} style={styles.row}>
              <Skeleton circle width={40} />
              <View style={styles.rowText}>
                <Skeleton height={14} width="45%" />
                <Skeleton height={12} style={styles.skeletonTime} width="25%" />
              </View>
            </View>
          ))}
        </View>
      ) : loadFailed && reactions.length === 0 ? (
        <LoadError onRetry={load} />
      ) : (
        <FlatList
          contentContainerStyle={feedColumn}
          data={reactions}
          initialNumToRender={15}
          keyExtractor={(item, index) => `${item.user?.id ?? 'anonymous'}-${item.createdAt}-${index}`}
          ListEmptyComponent={
            <EmptyState
              icon="Heart"
              text="Khi có người thả cảm xúc về tin này, bạn sẽ thấy họ ở đây."
              title="Chưa có cảm xúc nào"
            />
          }
          ListHeaderComponent={
            <View style={styles.summary}>
              <ClayText style={tabularNums} variant="heading">
                {reactions.length} cảm xúc
              </ClayText>
              <ClayText variant="caption">
                Bạn chỉ thấy ai thả cảm xúc, không thấy ai đã xem tin.
              </ClayText>
            </View>
          }
          renderItem={renderItem}
          windowSize={9}
        />
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  // A reaction glyph is the row's data; it sits in the trailing slot.
  emoji: {
    lineHeight: 28,
  },
  // 40px avatar + 24px: a two-line row with media.
  row: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 64,
    paddingHorizontal: clayDimensions.gutter,
  },
  // Mouse only (the web build); UserRow uses the same tone.
  rowHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  rowText: {
    flex: 1,
  },
  skeletonTime: {
    marginTop: claySpacing.xs,
  },
  summary: {
    gap: claySpacing.xs,
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  time: {
    ...tabularNums,
  },
}));
