import { useCallback, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  TextStyle,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import type { MainTabParamList } from '../../../navigation/types';
import { useAuthSession } from '../../auth/authSession';
import { feedEvents } from '../../feed/feedEvents';
import { useVideoPicker } from '../../reel/hooks/useVideoPicker';
import { reelService } from '../../reel/services/reelService';
import { useImagePicker } from '../hooks/useImagePicker';
import { postService } from '../services/postService';
import { ApiError } from '../../../services/apiError';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayRadii, clayDimensions, claySpacing } from '../../../theme/spacing';
import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { showToast } from '../../../components/common/toast';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import type { PostPrivacy } from '../../feed/types';
import { PostPrivacyModal, PrivacyPill } from '../components/PostPrivacyModal';
import { themed } from '../../../theme/themed';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_CONTENT_LENGTH = 500;
const CHAR_WARNING_THRESHOLD = 450;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MediaPreview({ images, onRemove }: {
  images: Array<{ uri: string }>;
  onRemove: (uri: string) => void;
}) {
  if (images.length === 0) {
    return null;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.mediaRow}
      style={styles.mediaScroll}
    >
      {images.map((img) => (
        <View key={img.uri} style={styles.mediaThumbnailWrap}>
          <Image source={{ uri: img.uri }} style={styles.mediaThumbnail} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove photo"
            onPress={() => onRemove(img.uri)}
            style={styles.mediaRemoveBtn}
            hitSlop={8}
          >
            <ClayIcon name="X" size={16} weight="bold" color={clayColors.onPrimary} />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// CreateScreen
// ---------------------------------------------------------------------------

type CreateScreenProps = BottomTabScreenProps<MainTabParamList, 'Create'>;

/** The Create tab on phones, and the `/create` page of the web build. */
export function CreateScreen({ navigation }: CreateScreenProps) {
  const { feedColumn, isDesktop } = useLayout();

  // One tree shape at every width, so a draft survives a resize across the breakpoint.
  return (
    <View style={[styles.page, isDesktop && styles.pageDesktop]}>
      <View style={[isDesktop ? styles.pageBlockDesktop : styles.page, feedColumn]}>
        <PostComposer onDone={() => navigation.navigate('Home')} />
      </View>
    </View>
  );
}

export type PostComposerHandle = {
  /** Leaves the composer, asking first when there is a draft to lose. */
  cancel: () => void;
};

type PostComposerProps = {
  /** Called after posting, and after cancelling (once a draft is discarded). */
  onDone: () => void;
  ref?: Ref<PostComposerHandle>;
};

/**
 * The new-post form. Phones: a header with Huỷ / Đăng and the tools above the
 * keyboard. Desktop web (the `/create` page and the new-post dialog): a title
 * row with a close button, and a footer row with the tools, the audience, the
 * counter and Đăng.
 */
export function PostComposer({ onDone, ref }: PostComposerProps) {
  const { user } = useAuthSession();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const inputRef = useRef<TextInputInstance | null>(null);

  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDiscardVisible, setIsDiscardVisible] = useState(false);
  const [privacy, setPrivacy] = useState<PostPrivacy>('PUBLIC');
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);

  const {
    images,
    isPicking,
    pickImages,
    removeImage,
    clearImages,
    remainingSlots,
  } = useImagePicker();
  const { clearVideo, error: videoError, isPicking: isPickingVideo, pickVideo, video } =
    useVideoPicker();
  const [uploadProgress, setUploadProgress] = useState(0);

  // ── Derived state ───────────────────────────────────────────────────
  const charCount = content.length;
  const hasContent = content.trim().length > 0 || images.length > 0 || video !== null;
  const canSubmit = hasContent && !isSubmitting && charCount <= MAX_CONTENT_LENGTH;

  const charCountColor =
    charCount > MAX_CONTENT_LENGTH
      ? clayColors.error
      : charCount >= CHAR_WARNING_THRESHOLD
        ? clayColors.text
        : clayColors.caption;

  // ── Handlers ────────────────────────────────────────────────────────
  const handleCancel = useCallback(() => {
    if (hasContent) {
      setIsDiscardVisible(true);
    } else {
      onDone();
    }
  }, [hasContent, onDone]);

  useImperativeHandle(ref, () => ({ cancel: handleCancel }), [handleCancel]);

  const handleDiscard = useCallback(() => {
    setIsDiscardVisible(false);
    setContent('');
    clearImages();
    clearVideo();
    onDone();
  }, [clearImages, clearVideo, onDone]);

  const handleSubmit = useCallback(async () => {
    if (!canSubmit || !user) {
      return;
    }

    setIsSubmitting(true);

    setUploadProgress(0);

    try {
      const newPost = video
        ? await reelService.uploadReel(
            { content: content.trim(), privacy, video },
            user,
            setUploadProgress,
          )
        : await postService.createPost(
            {
              content: content.trim(),
              mediaFiles: images,
              mediaUris: images.map((img) => img.uri),
              privacy,
            },
            user,
          );

      // Notify HomeScreen to prepend the new post
      feedEvents.emit('postCreated', newPost);

      // Reset form
      setContent('');
      clearImages();
      clearVideo();

      // Back to the feed (Home tab), or close the dialog
      onDone();
    } catch (error) {
      console.error('Failed to create post:', error);
      showToast(
        error instanceof ApiError ? error.message : 'Không đăng được bài viết. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [canSubmit, clearImages, clearVideo, content, images, onDone, privacy, user, video]);

  // ── Render ──────────────────────────────────────────────────────────
  const displayName = user?.displayName ?? user?.username ?? 'Bạn';
  const privacyPill = <PrivacyPill privacy={privacy} onPress={() => setIsPrivacyModalOpen(true)} />;
  const publishButton = (
    <ClayButton
      accessibilityLabel="Publish post"
      variant="primary"
      label="Đăng"
      disabled={!canSubmit}
      isLoading={isSubmitting}
      onPress={handleSubmit}
      size="sm"
    />
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      {/* ── Header ────────────────────────────────────────── */}
      <View
        style={[
          styles.header,
          isDesktop ? styles.headerDesktop : { paddingTop: Math.max(insets.top, 8) },
        ]}
      >
        <ClayText
          level={1}
          numberOfLines={1}
          variant="title"
          style={[styles.headerTitle, isDesktop && styles.headerTitleDesktop]}
        >
          Bài viết mới
        </ClayText>

        {isDesktop ? (
          // Desktop web: a close button here; Đăng sits in the footer row.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel post"
            onPress={handleCancel}
            style={(state) => [
              styles.closeBtn,
              (state.pressed || isHovered(state)) && styles.headerSidePressed,
            ]}
          >
            <ClayIcon name="X" size={20} color={clayColors.text} />
          </Pressable>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel post"
              onPress={handleCancel}
              hitSlop={8}
              style={({ pressed }) => [styles.headerSideBtn, pressed && styles.headerSidePressed]}
            >
              <ClayText variant="button" style={styles.cancelText}>
                Huỷ
              </ClayText>
            </Pressable>

            {publishButton}
          </>
        )}
      </View>

      {/* ── Body ──────────────────────────────────────────── */}
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Author bar */}
        <View style={styles.authorBar}>
          {user && (
            <UserAvatar
              avatarUrl={user.avatarUrl}
              name={user.displayName?.trim() || user.username}
              size={AVATAR_SIZE}
            />
          )}
          <View style={styles.authorInfo}>
            <View style={styles.authorText}>
              <ClayText variant="heading" style={styles.authorName} numberOfLines={1}>
                {displayName}
              </ClayText>
              {user && (
                <ClayText variant="caption" style={styles.authorUsername} numberOfLines={1}>
                  @{user.username}
                </ClayText>
              )}
            </View>
            {isDesktop ? null : <View style={styles.privacyPillWrap}>{privacyPill}</View>}
          </View>
        </View>

        {/* The writing area: the page itself, no box around it. */}
        <TextInput
          accessibilityLabel="Nội dung bài viết"
          ref={inputRef}
          style={[styles.textInput, webNoFocusBox]}
          placeholder="Bạn đang nghĩ gì?"
          placeholderTextColor={clayColors.caption}
          multiline
          maxLength={MAX_CONTENT_LENGTH + 50}
          value={content}
          onChangeText={setContent}
          editable={!isSubmitting}
          autoFocus
          // Desktop web: Ctrl/Cmd+Enter posts (plain Enter stays a new line in a post).
          onKeyPress={
            isDesktop
              ? (event) => {
                  const key = event.nativeEvent as typeof event.nativeEvent & {
                    ctrlKey?: boolean;
                    metaKey?: boolean;
                  };

                  if (key.key === 'Enter' && (key.ctrlKey || key.metaKey)) {
                    event.preventDefault();
                    void handleSubmit();
                  }
                }
              : undefined
          }
          textAlignVertical="top"
        />

        {/* Media preview */}
        <MediaPreview images={images} onRemove={removeImage} />

        {video ? (
          <View style={styles.videoChip}>
            <ClayIcon name="VideoCamera" size={20} weight="regular" color={clayColors.text} />
            <View style={styles.videoChipText}>
              <ClayText variant="caption" numberOfLines={1}>
                {video.fileName ?? 'Video đã chọn'}
              </ClayText>
              <ClayText variant="meta" style={tabularNums}>
                {Math.round(video.durationMs / 1000)} giây
                {video.sizeBytes ? ` · ${(video.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : ''}
              </ClayText>
              {isSubmitting ? (
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${uploadProgress * 100}%` }]} />
                </View>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove video"
              disabled={isSubmitting}
              hitSlop={8}
              onPress={clearVideo}
              style={styles.toolbarButton}
            >
              <ClayIcon name="X" size={20} weight="bold" color={clayColors.textSecondary} />
            </Pressable>
          </View>
        ) : null}
        {videoError ? (
          <ClayText variant="caption" style={styles.videoError} accessibilityLiveRegion="polite">
            {videoError}
          </ClayText>
        ) : null}
      </ScrollView>

      {/* ── Bottom toolbar ────────────────────────────────── */}
      <View style={[styles.toolbar, { paddingBottom: 12 }, isDesktop && styles.toolbarDesktop]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photo"
          onPress={pickImages}
          disabled={remainingSlots <= 0 || isPicking || isSubmitting || video !== null}
          style={(state) => [
            styles.toolbarButton,
            isDesktop && styles.toolbarButtonDesktop,
            isHovered(state) && styles.headerSidePressed,
            (remainingSlots <= 0 || isSubmitting || video !== null) &&
              styles.toolbarButtonDisabled,
          ]}
          hitSlop={8}
        >
          <ClayIcon name="Image" size={20} weight="regular" color={clayColors.text} />
          <ClayText variant="button" style={[styles.toolbarLabel, tabularNums]}>
            {images.length > 0 ? `Ảnh ${images.length}/4` : 'Ảnh'}
          </ClayText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add video"
          onPress={pickVideo}
          disabled={images.length > 0 || isPickingVideo || isSubmitting}
          style={(state) => [
            styles.toolbarButton,
            isDesktop && styles.toolbarButtonDesktop,
            isHovered(state) && styles.headerSidePressed,
            (images.length > 0 || isSubmitting) && styles.toolbarButtonDisabled,
          ]}
          hitSlop={8}
        >
          <ClayIcon name="VideoCamera" size={20} weight="regular" color={clayColors.text} />
          <ClayText variant="button" style={styles.toolbarLabel}>
            Video
          </ClayText>
        </Pressable>

        <View style={styles.toolbarEnd}>
          {isDesktop ? privacyPill : null}
          <ClayText variant="caption" style={[tabularNums, { color: charCountColor }]}>
            {charCount}/{MAX_CONTENT_LENGTH}
          </ClayText>
          {isDesktop ? publishButton : null}
        </View>
      </View>

      <PostPrivacyModal
        currentPrivacy={privacy}
        onClose={() => setIsPrivacyModalOpen(false)}
        onSelectPrivacy={(newPrivacy) => setPrivacy(newPrivacy)}
        visible={isPrivacyModalOpen}
      />

      <ConfirmModal
        cancelLabel="Viết tiếp"
        confirmLabel="Bỏ bài viết"
        destructive
        message="Nội dung bạn đang soạn sẽ không được lưu."
        onCancel={() => setIsDiscardVisible(false)}
        onConfirm={handleDiscard}
        title="Bỏ bài viết này?"
        visible={isDiscardVisible}
      />
    </KeyboardAvoidingView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const AVATAR_SIZE = 40;
const THUMB_SIZE = 112;

// Web only: the browser draws its focus box with `outline-style: auto` whatever the width,
// and React Native's style types have no `none`. The caret already marks focus here.
const webNoFocusBox = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = themed(() => StyleSheet.create({
  authorBar: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  authorInfo: {
    alignItems: 'flex-start',
    flex: 1,
    flexDirection: 'row',
    gap: claySpacing.sm,
    justifyContent: 'space-between',
    marginLeft: claySpacing.md,
  },
  authorName: {
    fontSize: 15,
    lineHeight: 20,
  },
  authorText: {
    flexShrink: 1,
  },
  authorUsername: {
    marginTop: 2,
  },
  privacyPillWrap: {
    flexShrink: 0,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    flexGrow: 1,
  },
  cancelText: {
    color: clayColors.text,
  },
  closeBtn: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    // The glyph, not its touch area, lines up with the right margin.
    marginRight: -12,
    width: clayDimensions.minTouchTarget,
  },
  container: {
    backgroundColor: clayColors.surface,
    flex: 1,
  },
  header: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.xs,
    paddingBottom: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
  },
  headerDesktop: {
    paddingBottom: claySpacing.xs,
    paddingTop: claySpacing.xs,
  },
  headerSideBtn: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.md,
  },
  headerSidePressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  headerTitle: {
    flex: 1,
  },
  headerTitleDesktop: {
    fontSize: 17,
    lineHeight: 24,
  },
  mediaRemoveBtn: {
    alignItems: 'center',
    // Neutral scrim so the white cross reads on any photo.
    backgroundColor: 'rgba(20, 20, 20, 0.6)',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    position: 'absolute',
    right: claySpacing.sm - 2,
    top: claySpacing.sm - 2,
    width: 28,
  },
  mediaRow: {
    gap: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.md,
  },
  mediaScroll: {
    flexGrow: 0,
  },
  mediaThumbnail: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.media,
    height: THUMB_SIZE,
    width: THUMB_SIZE,
  },
  mediaThumbnailWrap: {
    borderRadius: clayRadii.media,
    overflow: 'hidden',
  },
  page: {
    flex: 1,
  },
  // Desktop web `/create`: the form is a white block in the feed column, on the page's ground.
  pageBlockDesktop: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.card,
    borderWidth: 1,
    height: 520,
    maxHeight: '100%',
    overflow: 'hidden',
  },
  pageDesktop: {
    backgroundColor: clayColors.canvas,
    padding: claySpacing.xl,
  },
  textInput: {
    color: clayColors.text,
    flexGrow: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 17,
    lineHeight: 26,
    minHeight: 160,
    // The caret marks focus in this borderless writing area; no web focus box.
    outlineWidth: 0,
    paddingHorizontal: clayDimensions.gutter,
    paddingVertical: claySpacing.xs,
  },
  toolbar: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.base,
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.xs,
  },
  toolbarButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.sm,
    minHeight: clayDimensions.minTouchTarget,
  },
  // Desktop web: room for the hover tone around the icon and its label.
  toolbarButtonDesktop: {
    borderRadius: clayRadii.control,
    paddingHorizontal: claySpacing.sm,
  },
  toolbarButtonDisabled: {
    opacity: 0.4,
  },
  toolbarDesktop: {
    gap: claySpacing.sm,
    paddingLeft: clayDimensions.gutter - claySpacing.sm,
    paddingTop: 12,
  },
  // The counter (and on desktop web the audience and Đăng) at the row's far end.
  toolbarEnd: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    marginLeft: 'auto',
  },
  toolbarLabel: {
    color: clayColors.text,
  },
  progressFill: {
    backgroundColor: clayColors.primary,
    borderRadius: 2,
    height: 4,
  },
  progressTrack: {
    backgroundColor: clayColors.primaryTrack,
    borderRadius: 2,
    height: 4,
    marginTop: claySpacing.sm - 2,
    overflow: 'hidden',
  },
  videoChip: {
    alignItems: 'center',
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.media,
    flexDirection: 'row',
    gap: claySpacing.md,
    marginHorizontal: clayDimensions.gutter,
    marginTop: claySpacing.md,
    paddingLeft: claySpacing.md,
    paddingVertical: claySpacing.xs,
  },
  videoChipText: {
    flex: 1,
  },
  videoError: {
    color: clayColors.errorInk,
    marginTop: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
  },
}));
