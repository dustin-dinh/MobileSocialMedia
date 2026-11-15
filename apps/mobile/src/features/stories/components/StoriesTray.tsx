import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { ActionSheet } from '../../../components/common/ActionSheet';
import { showToast } from '../../../components/common/toast';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { BrandGradient } from '../../../components/ui/BrandGradient';
import { ClayText } from '../../../components/ui/ClayText';
import { PressableScale } from '../../../components/ui/PressableScale';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { useIsScreenFocused } from '../../../navigation/useIsScreenFocused';
import { ApiError } from '../../../services/apiError';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { validateVideo } from '../../reel/hooks/useVideoPicker';
import { storyService, type StoryGroup, type StoryMedia } from '../services/storyService';
import { themed } from '../../../theme/themed';

const AVATAR_SIZE = 62;
const RING_WIDTH = 2;
// The ring, then 3px of white, then the photo.
const RING_SIZE = AVATAR_SIZE + (RING_WIDTH + 3) * 2;
// A little wider than the ring, so more of a name fits under it.
const ITEM_WIDTH = RING_SIZE + 4;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
// Desktop web: each item gains a padded hover area, and the gap shrinks by as much.
const ITEM_HOVER_PAD = 4;
const ITEM_GAP = claySpacing.sm;
/** One click on a chevron moves the row by this many items. */
const ITEMS_PER_STEP = 4;
const STEP_BUTTON_SIZE = 32;
const ADD_BADGE_SIZE = 24;
const SKELETON_ITEMS = [0, 1, 2, 3];

/**
 * The circle around an avatar. Unseen stories get the brand gradient, seen ones
 * a quiet grey line, and an entry without a story only a faint outline.
 */
function StoryRing({ children, state }: { children: ReactNode; state: 'none' | 'seen' | 'unseen' }) {
  if (state === 'unseen') {
    return (
      <BrandGradient style={styles.ring}>
        <View style={styles.ringGap}>{children}</View>
      </BrandGradient>
    );
  }

  return (
    <View style={[styles.ring, state === 'seen' ? styles.ringSeen : styles.ringNone]}>{children}</View>
  );
}

/**
 * The row of stories above the home feed: the viewer's own entry first (with
 * a button to add one), then the people they follow, unseen ones first.
 */
export function StoriesTray({ refreshKey = 0 }: { refreshKey?: number }) {
  const navigation = useAppNavigation();
  const { user } = useAuthSession();
  const isFocused = useIsScreenFocused();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  // The first answer (or failure) ends the placeholders; later refreshes swap the rings quietly.
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  // Picked and checked, waiting for the "allow anonymous interactions?" choice.
  const [pendingMedia, setPendingMedia] = useState<StoryMedia | null>(null);
  // Desktop web: a mouse cannot swipe the row, so chevrons at its edges scroll it.
  const { isDesktop } = useLayout();
  const listRef = useRef<FlatList<StoryGroup>>(null);
  const [scroll, setScroll] = useState({ content: 0, offset: 0, visible: 0 });
  const [isOwnHovered, setIsOwnHovered] = useState(false);
  const canScrollBack = isDesktop && scroll.offset > 1;
  const canScrollOn = isDesktop && scroll.offset + scroll.visible < scroll.content - 1;

  const scrollBy = (direction: 1 | -1) => {
    listRef.current?.scrollToOffset({
      offset: Math.max(0, scroll.offset + direction * ITEMS_PER_STEP * (ITEM_WIDTH + ITEM_GAP)),
    });
  };

  const load = useCallback(() => {
    // Best effort: the feed below works the same without the tray.
    storyService
      .getFeed()
      .then(setGroups)
      .catch(() => undefined)
      .finally(() => setHasLoaded(true));
  }, []);

  // Coming back from the viewer: the rings of what was just watched change.
  useEffect(() => {
    if (isFocused) {
      load();
    }
  }, [isFocused, load, refreshKey]);

  const handleAdd = useCallback(async () => {
    if (!user || isPosting) {
      return;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== 'granted') {
      showToast('Hãy cho phép ứng dụng truy cập thư viện để đăng tin.', 'error');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.8,
      videoMaxDuration: 60,
    });
    const asset = result.canceled ? null : result.assets[0];

    if (!asset) {
      return;
    }

    const isVideo = asset.type === 'video';
    const problem = isVideo
      ? validateVideo(asset)
      : (asset.fileSize ?? 0) > MAX_IMAGE_BYTES
        ? 'Ảnh nặng tối đa 10 MB.'
        : null;

    if (problem) {
      showToast(problem, 'error');
      return;
    }

    setPendingMedia({
      durationMs: asset.duration ?? undefined,
      isVideo,
      mimeType: asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
      sizeBytes: asset.fileSize,
      uri: asset.uri,
    });
  }, [isPosting, user]);

  const publish = useCallback(async (media: StoryMedia, allowAnonymous: boolean) => {
    if (!user) {
      return;
    }

    setIsPosting(true);

    try {
      await storyService.create(media, user, allowAnonymous);
      showToast('Đã đăng tin. Tin sẽ hiển thị trong 24 giờ.');
      load();
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : 'Không đăng được tin. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setIsPosting(false);
    }
  }, [load, user]);

  const openViewer = (index: number) => navigation.open('StoryViewer', { groups, startIndex: index });

  const ownIndex = groups.findIndex((group) => group.author.id === user?.id);
  const others = groups.filter((group) => group.author.id !== user?.id);
  const ownName = user?.displayName?.trim() || user?.username || '';

  return (
    <>
      {/* The wrapper only anchors the desktop chevrons; on phones it changes nothing. */}
      <View>
      <FlatList
        contentContainerStyle={[styles.content, isDesktop && styles.contentDesktop]}
        data={others}
        horizontal
        keyExtractor={(item) => item.author.id}
        ListFooterComponent={
          hasLoaded ? undefined : (
            <View style={[styles.placeholders, isDesktop && styles.placeholdersDesktop]}>
              {SKELETON_ITEMS.map((item) => (
                <View key={item} style={[styles.item, isDesktop && styles.itemDesktop]}>
                  <Skeleton circle width={RING_SIZE} />
                  <Skeleton height={10} style={styles.placeholderName} width={48} />
                </View>
              ))}
            </View>
          )
        }
        ListHeaderComponent={
          <View
            style={[
              styles.item,
              isDesktop && styles.itemDesktop,
              isDesktop && isOwnHovered && styles.itemHover,
            ]}
          >
            <View style={styles.ringBox}>
              <PressableScale
                accessibilityLabel={ownIndex >= 0 ? 'Xem tin của bạn' : 'Đăng tin mới'}
                accessibilityRole="button"
                onHoverIn={() => setIsOwnHovered(true)}
                onHoverOut={() => setIsOwnHovered(false)}
                onPress={() => (ownIndex >= 0 ? openViewer(ownIndex) : void handleAdd())}
              >
                <StoryRing state={ownIndex >= 0 ? 'seen' : 'none'}>
                  <UserAvatar avatarUrl={user?.avatarUrl ?? null} name={ownName} size={AVATAR_SIZE} />
                  {isPosting ? (
                    <View style={styles.posting}>
                      <ActivityIndicator color={clayColors.onPrimary} />
                    </View>
                  ) : null}
                </StoryRing>
              </PressableScale>
              <Pressable
                accessibilityLabel="Đăng tin mới"
                accessibilityRole="button"
                disabled={isPosting}
                hitSlop={10}
                onPress={() => void handleAdd()}
                style={styles.addBadge}
              >
                <ClayIcon color={clayColors.onPrimary} name="Plus" size={16} weight="bold" />
              </Pressable>
            </View>
            <ClayText numberOfLines={1} style={styles.name} variant="meta">
              Tin của bạn
            </ClayText>
          </View>
        }
        renderItem={({ item }) => {
          const name = item.author.displayName?.trim() || item.author.username;

          return (
            <PressableScale
              accessibilityLabel={`Xem tin của ${name}${item.hasUnseen ? ', có tin mới' : ''}`}
              accessibilityRole="button"
              onPress={() => openViewer(groups.indexOf(item))}
              style={(state) => [
                styles.item,
                isDesktop && styles.itemDesktop,
                isDesktop && isHovered(state) && styles.itemHover,
              ]}
            >
              <StoryRing state={item.hasUnseen ? 'unseen' : 'seen'}>
                <UserAvatar avatarUrl={item.author.avatarUrl} name={name} size={AVATAR_SIZE} />
              </StoryRing>
              {/* Not colour alone: a new story also sets the name in ink and heavier. */}
              <ClayText
                numberOfLines={1}
                style={[styles.name, item.hasUnseen && styles.nameUnseen]}
                variant="meta"
              >
                {name}
              </ClayText>
            </PressableScale>
          );
        }}
        onContentSizeChange={
          isDesktop ? (content) => setScroll((current) => ({ ...current, content })) : undefined
        }
        onLayout={
          isDesktop
            ? (event) => {
                const visible = event.nativeEvent.layout.width;

                setScroll((current) => ({ ...current, visible }));
              }
            : undefined
        }
        onScroll={
          isDesktop
            ? (event) => {
                const offset = event.nativeEvent.contentOffset.x;

                setScroll((current) => ({ ...current, offset }));
              }
            : undefined
        }
        ref={listRef}
        scrollEventThrottle={isDesktop ? 32 : undefined}
        showsHorizontalScrollIndicator={false}
        style={styles.tray}
      />
      {canScrollBack ? (
        <Pressable
          accessibilityLabel="Xem các tin trước"
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => scrollBy(-1)}
          style={(state) => [
            styles.stepButton,
            styles.stepBack,
            isHovered(state) && styles.stepButtonHover,
          ]}
        >
          <ClayIcon name="CaretLeft" size={20} />
        </Pressable>
      ) : null}
      {canScrollOn ? (
        <Pressable
          accessibilityLabel="Xem các tin tiếp theo"
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => scrollBy(1)}
          style={(state) => [
            styles.stepButton,
            styles.stepOn,
            isHovered(state) && styles.stepButtonHover,
          ]}
        >
          <ClayIcon name="CaretRight" size={20} />
        </Pressable>
      ) : null}
      </View>
      <ActionSheet
        onClose={() => setPendingMedia(null)}
        options={[
          {
            description: 'Người xem thả cảm xúc và trả lời bằng tên của họ.',
            icon: 'User',
            key: 'normal',
            label: 'Đăng tin',
            onPress: () => pendingMedia && void publish(pendingMedia, false),
          },
          {
            description: 'Người xem có thể thả cảm xúc và trả lời mà bạn không biết họ là ai.',
            icon: 'Mask',
            key: 'anonymous',
            label: 'Đăng, cho phép tương tác ẩn danh',
            onPress: () => pendingMedia && void publish(pendingMedia, true),
          },
        ]}
        title="Đăng tin trong 24 giờ"
        visible={pendingMedia !== null}
      />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  // The one action of the tray: the brand hue, cut out of the avatar by a white edge.
  addBadge: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    borderColor: clayColors.surface,
    borderRadius: clayRadii.pill,
    borderWidth: 2,
    bottom: -2,
    height: ADD_BADGE_SIZE,
    justifyContent: 'center',
    position: 'absolute',
    right: -2,
    width: ADD_BADGE_SIZE,
  },
  // The first ring starts on the page gutter (the item is 2px wider on each side).
  content: {
    gap: ITEM_GAP,
    paddingHorizontal: clayDimensions.gutter - (ITEM_WIDTH - RING_SIZE) / 2,
    paddingVertical: claySpacing.md,
  },
  // The avatars stay where they are on phones: the hover padding comes out of the gaps.
  contentDesktop: {
    gap: ITEM_GAP - ITEM_HOVER_PAD * 2,
    paddingHorizontal: clayDimensions.gutter - (ITEM_WIDTH - RING_SIZE) / 2 - ITEM_HOVER_PAD,
    paddingVertical: claySpacing.md - ITEM_HOVER_PAD,
  },
  item: {
    alignItems: 'center',
    width: ITEM_WIDTH,
  },
  itemDesktop: {
    borderRadius: clayRadii.control,
    padding: ITEM_HOVER_PAD,
    width: ITEM_WIDTH + ITEM_HOVER_PAD * 2,
  },
  itemHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  // Seen and own entries: quieter than the ink names of new stories.
  name: {
    color: clayColors.textSecondary,
    marginTop: claySpacing.xs,
    maxWidth: ITEM_WIDTH,
    textAlign: 'center',
  },
  nameUnseen: {
    color: clayColors.text,
    fontFamily: fontFamilies.medium,
  },
  // A 10px bar in the name's 16px line: 3px above and below keeps the row's height.
  placeholderName: {
    marginBottom: 3,
    marginTop: claySpacing.xs + 3,
  },
  placeholders: {
    flexDirection: 'row',
    gap: ITEM_GAP,
    marginLeft: ITEM_GAP,
  },
  placeholdersDesktop: {
    gap: ITEM_GAP - ITEM_HOVER_PAD * 2,
    marginLeft: ITEM_GAP - ITEM_HOVER_PAD * 2,
  },
  posting: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)', // taste-skill-ignore: the media scrim, neutral black under the white spinner over a photo
    borderRadius: AVATAR_SIZE / 2,
    height: AVATAR_SIZE,
    justifyContent: 'center',
    position: 'absolute',
    width: AVATAR_SIZE,
  },
  ring: {
    alignItems: 'center',
    borderRadius: RING_SIZE / 2,
    height: RING_SIZE,
    justifyContent: 'center',
    width: RING_SIZE,
  },
  // Anchors the add badge on the ring, whatever padding the item has.
  ringBox: {
    height: RING_SIZE,
    width: RING_SIZE,
  },
  // The white between the gradient and the photo.
  ringGap: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderRadius: RING_SIZE / 2,
    height: RING_SIZE - RING_WIDTH * 2,
    justifyContent: 'center',
    width: RING_SIZE - RING_WIDTH * 2,
  },
  ringNone: {
    borderColor: clayColors.border,
    borderWidth: 1,
  },
  ringSeen: {
    borderColor: clayColors.control,
    borderWidth: 1.5,
  },
  stepBack: {
    left: claySpacing.sm,
  },
  // Floats over the row's edge, centred on the avatars; 32px plus hitSlop 6: a 44px target.
  stepButton: {
    ...clayStyles.floating,
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: STEP_BUTTON_SIZE,
    justifyContent: 'center',
    position: 'absolute',
    top: claySpacing.md + (RING_SIZE - STEP_BUTTON_SIZE) / 2,
    width: STEP_BUTTON_SIZE,
  },
  stepButtonHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  stepOn: {
    right: claySpacing.sm,
  },
  tray: {
    flexGrow: 0,
  },
}));
