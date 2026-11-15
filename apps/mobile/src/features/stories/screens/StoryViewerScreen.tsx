import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { showToast } from '../../../components/common/toast';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import type { MainStackParamList } from '../../../navigation/types';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { useIsScreenFocused } from '../../../navigation/useIsScreenFocused';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { useAuthSession } from '../../auth/authSession';
import { REACTIONS, type ReactionType } from '../../feed/reactions';
import { anonymousErrorText } from '../../messages/anonymousErrors';
import { storyService, type Story, type StoryReactionMark } from '../services/storyService';
import { themed } from '../../../theme/themed';

type StoryViewerScreenProps = NativeStackScreenProps<MainStackParamList, 'StoryViewer'>;

const IMAGE_DURATION_MS = 5_000;
const MAX_REPLY_LENGTH = 2000;
const FALLBACK_VIDEO_MS = 15_000;
// Media viewers keep a black ground with white text and controls (the rest of the app is light).
const MEDIA_GROUND = '#000000';
const MEDIA_INK = '#FFFFFF';
// Placeholder on the dark reply box: a solid grey, about 9:1 on black.
const MEDIA_PLACEHOLDER = '#BDBDBD';
const MEDIA_OUTLINE = 'rgba(255, 255, 255, 0.6)';
// Hover tone of a control on the dark ground (desktop web).
const MEDIA_HOVER = 'rgba(255, 255, 255, 0.16)';

// Desktop web: the story is a 9:16 card centred in the window, with a
// previous and a next button beside it and the close button in the corner.
const CARD_MAX_HEIGHT = 960;
const CARD_MARGIN = 24;
const CARD_SIDE_ROOM = clayDimensions.minTouchTarget + claySpacing.base * 2;
/** Elements that use Space themselves (a focused button is pressed by it). */
const SPACE_TARGETS = 'button, a, [role="button"], [role="switch"]';
/** Marks the tap zones over the picture: a click leaves the focus on one, and Space must still pause. */
const TAP_ZONE_ID = 'story-tap-zone';

/** A reaction: the emoji pops when it is chosen (not on first render, not under reduced motion). */
function ReactionButton({
  emoji,
  isChosen,
  isHoverable,
  label,
  onPress,
}: {
  emoji: string;
  isChosen: boolean;
  isHoverable: boolean;
  label: string;
  onPress: () => void;
}) {
  const pop = useRef(new Animated.Value(1)).current;
  const wasChosen = useRef(isChosen);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (isChosen && !wasChosen.current && !reduced) {
      Animated.sequence([
        Animated.timing(pop, { duration: clayMotion.fast, easing: clayMotion.easeOut, toValue: 1.3, useNativeDriver: true }),
        Animated.timing(pop, { duration: clayMotion.base, easing: clayMotion.easeOut, toValue: 1, useNativeDriver: true }),
      ]).start();
    }

    wasChosen.current = isChosen;
  }, [isChosen, pop, reduced]);

  return (
    <Pressable
      accessibilityLabel={`${label}${isChosen ? ', đã chọn' : ''}`}
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => [
        styles.reactionButton,
        isHoverable && isHovered(state) && styles.hover,
        isChosen && styles.reactionChosen,
      ]}
    >
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <ClayText style={styles.reactionEmoji} variant="title">
          {emoji}
        </ClayText>
      </Animated.View>
    </Pressable>
  );
}

function StoryVideo({ isPaused, url }: { isPaused: boolean; url: string }) {
  const player = useVideoPlayer(url, (instance) => {
    instance.play();
  });

  useEffect(() => {
    if (isPaused) {
      player.pause();
    } else {
      player.play();
    }
  }, [isPaused, player]);

  return (
    <VideoView contentFit="contain" nativeControls={false} player={player} style={styles.media} />
  );
}

/**
 * Full-screen story player. Tap the right side for the next story, the left
 * side for the previous one, hold to pause. Stories advance on their own and
 * move on to the next person when one person's stories are finished.
 *
 * Your own story shows how many people reacted (never who viewed it). Someone
 * else's story has reactions and a reply box; both can be anonymous when the
 * owner allowed it on that story.
 */
export function StoryViewerScreen({ route }: StoryViewerScreenProps) {
  const { groups, startIndex } = route.params;
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  const { user } = useAuthSession();
  const { isDesktop } = useLayout();
  const isFocused = useIsScreenFocused();
  const windowSize = useWindowDimensions();

  // Start each person on the first story not seen yet.
  const firstUnseen = (index: number) =>
    Math.max(0, groups[index]?.stories.findIndex((story) => !story.isSeen) ?? 0);

  const [groupIndex, setGroupIndex] = useState(startIndex);
  const [storyIndex, setStoryIndex] = useState(() => firstUnseen(startIndex));
  const [isHeld, setIsHeld] = useState(false);
  // Desktop web: the pause button and the Space key (a mouse has no "hold to pause" habit).
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [isDeleteVisible, setIsDeleteVisible] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [asAnonymous, setAsAnonymous] = useState(false);
  // Reactions given while watching, by story id (the feed copy is not refreshed meanwhile).
  const [reactions, setReactions] = useState<Record<string, StoryReactionMark | null>>({});
  const progress = useRef(new Animated.Value(0)).current;
  const remainingRef = useRef(0);

  const group = groups[groupIndex];
  const story: Story | undefined = group?.stories[storyIndex];
  const isOwn = group?.author.id === user?.id;
  // Typing a reply pauses the story so it does not move on under the keyboard.
  const isPaused =
    isHeld || isUserPaused || isDeleteVisible || isTyping || replyText.length > 0;
  const canBeAnonymous = Boolean(story?.allowAnonymous);
  const myReaction = story ? (story.id in reactions ? reactions[story.id] : story.myReaction ?? null) : null;
  const duration =
    story?.type === 'VIDEO' ? story.durationMs || FALLBACK_VIDEO_MS : IMAGE_DURATION_MS;

  const goNext = useCallback(() => {
    if (storyIndex < group.stories.length - 1) {
      setStoryIndex(storyIndex + 1);
    } else if (groupIndex < groups.length - 1) {
      setGroupIndex(groupIndex + 1);
      setStoryIndex(0);
    } else {
      navigation.back();
    }
  }, [group, groupIndex, groups.length, navigation, storyIndex]);

  const goPrevious = useCallback(() => {
    if (storyIndex > 0) {
      setStoryIndex(storyIndex - 1);
    } else if (groupIndex > 0) {
      setGroupIndex(groupIndex - 1);
      setStoryIndex(groups[groupIndex - 1].stories.length - 1);
    } else {
      // Already at the very first story: start it again.
      progress.setValue(0);
      remainingRef.current = duration;
    }
  }, [duration, groupIndex, groups, progress, storyIndex]);

  // A new story: reset the bar and tell the server it was seen.
  useEffect(() => {
    progress.setValue(0);
    remainingRef.current = duration;
    setIsUserPaused(false);

    if (story && !story.isSeen && !isOwn) {
      storyService.markViewed(story.id).catch(() => undefined);
    }
    // `duration` and `isOwn` follow from the story.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  // The bar runs while nothing pauses it, and remembers where it stopped.
  useEffect(() => {
    if (isPaused || !story) {
      return;
    }

    const animation = Animated.timing(progress, {
      duration: remainingRef.current,
      easing: Easing.linear,
      toValue: 1,
      useNativeDriver: false,
    });

    animation.start(({ finished }) => {
      if (finished) {
        goNext();
      }
    });

    return () => {
      progress.stopAnimation((value) => {
        remainingRef.current = Math.max(0, (1 - value) * duration);
      });
    };
  }, [duration, goNext, isPaused, progress, story]);

  // Desktop web: Left / Right step, Space pauses, Escape closes.
  useEffect(() => {
    // `isDesktop` is only true in the web build, so `document` exists here.
    // The delete dialog handles its own Escape; a screen opened on top owns the keys.
    if (!isDesktop || !isFocused || isDeleteVisible) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const isTypingTarget = Boolean(target?.closest('input, textarea'));

      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      if (event.key === 'Escape') {
        // In the reply box the first Escape leaves the box; the next one closes the viewer.
        if (isTypingTarget) {
          target?.blur();
        } else {
          navigation.back();
        }
      } else if (isTypingTarget) {
        // The arrows move the caret and Space types a space.
      } else if (event.key === 'ArrowRight') {
        goNext();
      } else if (event.key === 'ArrowLeft') {
        goPrevious();
      } else if (
        event.key === ' ' &&
        (!target?.closest(SPACE_TARGETS) || target.closest(`[data-testid="${TAP_ZONE_ID}"]`))
      ) {
        event.preventDefault();
        event.stopPropagation();
        setIsUserPaused((paused) => !paused);
      }
    };

    // Capture: Space is decided here before the focused element's own handler runs.
    document.addEventListener('keydown', onKeyDown, true);

    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [goNext, goPrevious, isDeleteVisible, isDesktop, isFocused, navigation]);

  const handleDelete = async () => {
    if (!story) {
      return;
    }

    setIsDeleting(true);

    try {
      await storyService.remove(story.id);
      showToast('Đã xoá tin.');
      navigation.back();
    } catch {
      setIsDeleting(false);
      setIsDeleteVisible(false);
      showToast('Không xoá được tin. Vui lòng thử lại.', 'error');
    }
  };

  // Same reaction again removes it; another one (or switching anonymity) replaces it.
  const handleReact = (type: ReactionType) => {
    if (!story) {
      return;
    }

    const anonymous = canBeAnonymous && asAnonymous;
    const previous = myReaction;
    const isSame = previous?.type === type && previous.isAnonymous === anonymous;
    const next = isSame ? null : { isAnonymous: anonymous, type };

    setReactions((current) => ({ ...current, [story.id]: next }));

    (next ? storyService.react(story.id, type, anonymous) : storyService.removeReaction(story.id)).catch(
      (error) => {
        setReactions((current) => ({ ...current, [story.id]: previous }));
        showToast(anonymousErrorText(error, 'Không gửi được cảm xúc. Vui lòng thử lại.'), 'error');
      },
    );
  };

  const handleReply = async () => {
    const content = replyText.trim();

    if (!story || !content || isSending) {
      return;
    }

    const anonymous = canBeAnonymous && asAnonymous;

    setIsSending(true);

    try {
      await storyService.reply(story.id, content, anonymous);
      setReplyText('');
      showToast(anonymous ? 'Đã gửi trả lời ẩn danh.' : 'Đã gửi trả lời vào tin nhắn.');
    } catch (error) {
      showToast(anonymousErrorText(error, 'Không gửi được trả lời. Vui lòng thử lại.'), 'error');
    } finally {
      setIsSending(false);
    }
  };

  if (!group || !story) {
    return <View style={styles.container} />;
  }

  const name = group.author.displayName?.trim() || group.author.username;
  const cardHeight = Math.floor(
    Math.min(
      windowSize.height - CARD_MARGIN * 2,
      CARD_MAX_HEIGHT,
      ((windowSize.width - CARD_SIDE_ROOM * 2) * 16) / 9,
    ),
  );

  return (
    <View style={[styles.container, isDesktop && styles.containerDesktop]}>
      <StatusBar style="light" />

      {isDesktop ? (
        <Pressable
          accessibilityLabel="Tin trước"
          accessibilityRole="button"
          onPress={goPrevious}
          style={(state) => [styles.sideButton, isHovered(state) && styles.sideButtonHover]}
        >
          <ClayIcon color={MEDIA_INK} name="CaretLeft" size={22} />
        </Pressable>
      ) : null}

      {/* The same tree on phones (full screen) and desktop (a card), so resizing never restarts the story. */}
      <View
        style={
          isDesktop
            ? [styles.card, { height: cardHeight, width: Math.floor((cardHeight * 9) / 16) }]
            : styles.fill
        }
      >
      {story.type === 'VIDEO' ? (
        <StoryVideo isPaused={isPaused} key={story.id} url={story.url} />
      ) : (
        <Image
          accessibilityLabel={`Tin của ${name}`}
          cachePolicy="memory-disk"
          contentFit="contain"
          key={story.id}
          // Signed URL changes per load: cache by story id.
          source={{ cacheKey: `story-${story.id}`, uri: story.url }}
          style={styles.media}
        />
      )}

      {/* Tap zones sit under the header and the footer. On desktop the buttons beside the
          card are the labelled, focusable controls; the zones stay as a mouse shortcut. */}
      <View style={styles.zones}>
        <Pressable
          accessibilityLabel="Tin trước"
          accessibilityRole="button"
          aria-hidden={isDesktop || undefined}
          delayLongPress={200}
          onLongPress={() => setIsHeld(true)}
          onPress={goPrevious}
          onPressOut={() => setIsHeld(false)}
          style={styles.zoneLeft}
          tabIndex={isDesktop ? -1 : undefined}
          testID={TAP_ZONE_ID}
        />
        <Pressable
          accessibilityLabel="Tin tiếp theo"
          accessibilityRole="button"
          aria-hidden={isDesktop || undefined}
          delayLongPress={200}
          onLongPress={() => setIsHeld(true)}
          onPress={goNext}
          onPressOut={() => setIsHeld(false)}
          style={styles.zoneRight}
          tabIndex={isDesktop ? -1 : undefined}
          testID={TAP_ZONE_ID}
        />
      </View>

      {/* Darkens the edges so the white controls stay readable on a bright picture. */}
      <View pointerEvents="none" style={styles.scrimTop} />
      <View pointerEvents="none" style={styles.scrimBottom} />

      <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + claySpacing.sm }]}>
        <View style={styles.bars}>
          {group.stories.map((item, index) => (
            <View key={item.id} style={styles.bar}>
              <Animated.View
                style={[
                  styles.barFill,
                  {
                    width:
                      index < storyIndex
                        ? '100%'
                        : index > storyIndex
                          ? '0%'
                          : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                  },
                ]}
              />
            </View>
          ))}
        </View>

        <View style={styles.header}>
          <Pressable
            accessibilityLabel={`Xem trang cá nhân của ${name}`}
            accessibilityRole="button"
            onPress={() => navigation.openProfile(group.author.id)}
            style={styles.author}
          >
            <UserAvatar avatarUrl={group.author.avatarUrl} name={name} size={32} />
            <ClayText numberOfLines={1} style={styles.authorName} variant="body">
              {name}
            </ClayText>
            <ClayText style={styles.time} variant="meta">
              {formatTimeAgo(story.createdAt)}
            </ClayText>
          </Pressable>
          {isDesktop ? (
            // The close button is in the window's corner; its place here is the pause button's.
            <Pressable
              accessibilityLabel={isUserPaused ? 'Phát tiếp tin' : 'Tạm dừng tin'}
              accessibilityRole="button"
              onPress={() => setIsUserPaused((paused) => !paused)}
              style={(state) => [
                styles.iconButton,
                styles.edgeRight,
                isHovered(state) && styles.hover,
              ]}
            >
              <ClayIcon color={MEDIA_INK} name={isUserPaused ? 'Play' : 'Pause'} size={20} weight="fill" />
            </Pressable>
          ) : (
            <Pressable
              accessibilityLabel="Đóng"
              accessibilityRole="button"
              hitSlop={8}
              onPress={navigation.back}
              style={[styles.iconButton, styles.edgeRight]}
            >
              <ClayIcon color={MEDIA_INK} name="X" size={24} weight="bold" />
            </Pressable>
          )}
        </View>
      </View>

      {isOwn ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + claySpacing.md }]}>
          <Pressable
            accessibilityLabel={`${story.reactionsCount ?? 0} cảm xúc. Xem ai đã thả`}
            accessibilityRole="button"
            onPress={() => navigation.open('StoryReactions', { storyId: story.id })}
            style={(state) => [styles.footerButton, isDesktop && isHovered(state) && styles.hover]}
          >
            <ClayIcon color={MEDIA_INK} name="Heart" size={18} />
            <ClayText style={styles.footerText} variant="button">
              {story.reactionsCount ?? 0} cảm xúc
            </ClayText>
            <ClayIcon color={MEDIA_INK} name="CaretRight" size={16} />
          </Pressable>
          {story.allowAnonymous ? (
            <View style={styles.anonymousNote}>
              <ClayIcon color={MEDIA_INK} name="Mask" size={16} />
              <ClayText numberOfLines={1} style={styles.footerHint} variant="meta">
                Cho phép ẩn danh
              </ClayText>
            </View>
          ) : (
            <View style={styles.anonymousNote} />
          )}
          <Pressable
            accessibilityLabel="Xoá tin này"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setIsDeleteVisible(true)}
            style={(state) => [
              styles.iconButton,
              styles.edgeRight,
              isDesktop && isHovered(state) && styles.hover,
            ]}
          >
            <ClayIcon color={MEDIA_INK} name="Trash" size={22} />
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          pointerEvents="box-none"
          style={styles.replyArea}
        >
          <View style={[styles.replyFooter, { paddingBottom: insets.bottom + claySpacing.sm }]}>
            <View style={styles.reactionRow}>
              {REACTIONS.map((reaction) => (
                <ReactionButton
                  emoji={reaction.emoji}
                  isChosen={myReaction?.type === reaction.type}
                  isHoverable={isDesktop}
                  key={reaction.type}
                  label={reaction.label}
                  onPress={() => handleReact(reaction.type)}
                />
              ))}
            </View>
            {myReaction?.isAnonymous ? (
              <ClayText style={styles.footerHint} variant="meta">
                Bạn đã thả cảm xúc ẩn danh
              </ClayText>
            ) : null}
            <View style={styles.replyRow}>
              {canBeAnonymous ? (
                <Pressable
                  accessibilityHint="Chủ tin sẽ thấy bạn là Người ẩn danh"
                  accessibilityLabel="Ẩn danh"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: asAnonymous }}
                  onPress={() => setAsAnonymous((current) => !current)}
                  style={(state) => [
                    styles.anonymousChip,
                    isDesktop && isHovered(state) && styles.hover,
                    asAnonymous && styles.anonymousChipOn,
                  ]}
                >
                  <ClayIcon
                    color={asAnonymous ? MEDIA_GROUND : MEDIA_INK}
                    name="Mask"
                    size={18}
                  />
                </Pressable>
              ) : null}
              <TextInput
                accessibilityLabel={asAnonymous && canBeAnonymous ? 'Trả lời ẩn danh' : `Trả lời ${name}`}
                maxLength={MAX_REPLY_LENGTH}
                onBlur={() => setIsTyping(false)}
                onChangeText={setReplyText}
                onFocus={() => setIsTyping(true)}
                onSubmitEditing={() => void handleReply()}
                placeholder={asAnonymous && canBeAnonymous ? 'Trả lời ẩn danh…' : `Trả lời ${name}…`}
                placeholderTextColor={MEDIA_PLACEHOLDER}
                returnKeyType="send"
                // The web build has no focus ring on text fields: the border shows focus.
                style={[styles.replyInput, isDesktop && isTyping && styles.replyInputFocused]}
                value={replyText}
              />
              <Pressable
                accessibilityLabel="Gửi trả lời"
                accessibilityRole="button"
                accessibilityState={{ disabled: !replyText.trim() || isSending }}
                disabled={!replyText.trim() || isSending}
                hitSlop={6}
                onPress={() => void handleReply()}
                style={(state) => [
                  styles.iconButton,
                  isDesktop && isHovered(state) && styles.hover,
                  (!replyText.trim() || isSending) && styles.disabled,
                ]}
              >
                <ClayIcon color={MEDIA_INK} name="PaperPlaneTilt" size={22} />
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
      </View>

      {isDesktop ? (
        <Pressable
          accessibilityLabel="Tin tiếp theo"
          accessibilityRole="button"
          onPress={goNext}
          style={(state) => [styles.sideButton, isHovered(state) && styles.sideButtonHover]}
        >
          <ClayIcon color={MEDIA_INK} name="CaretRight" size={22} />
        </Pressable>
      ) : null}

      {isDesktop ? (
        <Pressable
          accessibilityLabel="Đóng"
          accessibilityRole="button"
          onPress={navigation.back}
          style={(state) => [styles.closeButton, isHovered(state) && styles.hover]}
        >
          <ClayIcon color={MEDIA_INK} name="X" size={24} />
        </Pressable>
      ) : null}

      <ConfirmModal
        confirmLabel="Xoá"
        destructive
        icon="Trash"
        isBusy={isDeleting}
        message="Tin này sẽ bị xoá ngay và không thể khôi phục."
        onCancel={() => setIsDeleteVisible(false)}
        onConfirm={handleDelete}
        title="Xoá tin này?"
        visible={isDeleteVisible}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  anonymousChip: {
    alignItems: 'center',
    borderColor: MEDIA_OUTLINE,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  // On: an inverted white disc, the media viewers' selected state (no brand colour here).
  anonymousChipOn: {
    backgroundColor: MEDIA_INK,
    borderColor: MEDIA_INK,
  },
  anonymousNote: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: claySpacing.xs,
    marginLeft: claySpacing.md,
  },
  author: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    minHeight: clayDimensions.minTouchTarget,
  },
  authorName: {
    color: MEDIA_INK,
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 20,
  },
  bar: {
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    borderRadius: clayRadii.pill,
    flex: 1,
    height: 2,
    overflow: 'hidden',
  },
  barFill: {
    backgroundColor: MEDIA_INK,
    height: '100%',
  },
  bars: {
    flexDirection: 'row',
    gap: claySpacing.xs,
  },
  card: {
    backgroundColor: MEDIA_GROUND,
    borderRadius: clayRadii.media,
    overflow: 'hidden',
  },
  closeButton: {
    alignItems: 'center',
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    position: 'absolute',
    right: claySpacing.base,
    top: claySpacing.base,
    width: clayDimensions.minTouchTarget,
  },
  container: {
    backgroundColor: MEDIA_GROUND,
    flex: 1,
  },
  // Desktop web: one step off the card's black, so the card's edge reads (same in both themes).
  containerDesktop: {
    alignItems: 'center',
    backgroundColor: '#17151C',
    flexDirection: 'row',
    gap: claySpacing.base,
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  fill: {
    flex: 1,
  },
  hover: {
    backgroundColor: MEDIA_HOVER,
    borderRadius: clayRadii.pill,
  },
  footer: {
    alignItems: 'center',
    bottom: 0,
    flexDirection: 'row',
    left: 0,
    paddingHorizontal: clayDimensions.gutter,
    position: 'absolute',
    right: 0,
  },
  footerButton: {
    alignItems: 'center',
    borderColor: MEDIA_OUTLINE,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    minHeight: clayDimensions.minTouchTarget,
    paddingLeft: claySpacing.base,
    paddingRight: claySpacing.md,
  },
  footerHint: {
    color: MEDIA_INK,
    flexShrink: 1,
  },
  footerText: {
    ...tabularNums,
    color: MEDIA_INK,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: claySpacing.sm,
  },
  // Pulls a 44px icon button at the right edge out so its glyph lines up with the 16px margin.
  edgeRight: {
    marginRight: -10,
  },
  iconButton: {
    alignItems: 'center',
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  // The size is spelled out as well as the insets: the web build's <video> keeps
  // its own pixel size otherwise (the same box on Android and iOS).
  media: {
    bottom: 0,
    height: '100%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    width: '100%',
  },
  reactionButton: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  reactionChosen: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  reactionEmoji: {
    lineHeight: 28,
  },
  reactionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  replyArea: {
    bottom: 0,
    justifyContent: 'flex-end',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  replyFooter: {
    gap: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
  },
  replyInput: {
    borderColor: MEDIA_OUTLINE,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
    color: MEDIA_INK,
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    minHeight: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.base,
    paddingVertical: 10,
  },
  replyInputFocused: {
    borderColor: MEDIA_INK,
  },
  replyRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm,
  },
  scrimBottom: {
    bottom: 0,
    experimental_backgroundImage: 'linear-gradient(to top, rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0))', // taste-skill-ignore: the media scrim, neutral black under white text over a photo or video
    height: 200,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  scrimTop: {
    experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0))', // taste-skill-ignore: the media scrim, neutral black under white text over a photo or video
    height: 160,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  // Previous / next beside the card: a quiet disc that brightens under the mouse.
  sideButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  sideButtonHover: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  time: {
    ...tabularNums,
    color: MEDIA_INK,
  },
  top: {
    left: 0,
    paddingHorizontal: clayDimensions.gutter,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  zoneLeft: {
    flex: 1,
  },
  zoneRight: {
    flex: 2,
  },
  zones: {
    bottom: 0,
    flexDirection: 'row',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
}));
