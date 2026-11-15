import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { showToast, ToastHost } from '../../../components/common/toast';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClaySurface } from '../../../components/ui/ClaySurface';
import { ClayText } from '../../../components/ui/ClayText';
import { ApiError } from '../../../services/apiError';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { feedEvents } from '../../feed/feedEvents';
import type { Post, PostPrivacy } from '../../feed/types';
import { postService } from '../services/postService';
import { PostPrivacyModal, PrivacyPill } from './PostPrivacyModal';
import { SheetEntrance, SheetHandle } from './PostSheet';
import { themed } from '../../../theme/themed';

export type EditPostModalProps = {
  onClose: () => void;
  onSaveSuccess?: (updatedPost: Post) => void;
  post: Post;
  visible: boolean;
};

const MAX_CONTENT_LENGTH = 500;
const CHAR_WARNING_THRESHOLD = 450;

export function EditPostModal({
  onClose,
  onSaveSuccess,
  post,
  visible,
}: EditPostModalProps) {
  const [content, setContent] = useState(post.content);
  const [privacy, setPrivacy] = useState<PostPrivacy>(post.privacy ?? 'PUBLIC');
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDiscardVisible, setIsDiscardVisible] = useState(false);
  // Desktop web: a centred dialog instead of a bottom sheet.
  const { dialogOverlay, dialogSheet } = useLayout();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (visible) {
      setContent(post.content);
      setPrivacy(post.privacy ?? 'PUBLIC');
    }
  }, [post, visible]);

  const charCount = content.length;
  const isOverLimit = charCount > MAX_CONTENT_LENGTH;
  const hasChanged = content.trim() !== post.content.trim() || privacy !== (post.privacy ?? 'PUBLIC');
  const canSave = !isSaving && !isOverLimit && hasChanged;

  const charCountColor = isOverLimit
    ? clayColors.error
    : charCount >= CHAR_WARNING_THRESHOLD
      ? clayColors.text
      : clayColors.caption;

  const handleSave = async () => {
    if (!canSave) {
      return;
    }

    setIsSaving(true);
    try {
      const updated = await postService.updatePost(
        post.id,
        {
          content: content.trim(),
          privacy,
        },
        post,
      );

      feedEvents.emitPostUpdated(updated);
      onSaveSuccess?.(updated);
      onClose();
    } catch (error) {
      console.error('Update post failed:', error);
      showToast(
        error instanceof ApiError
          ? error.message
          : 'Không thể cập nhật bài viết. Vui lòng thử lại sau.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    if (hasChanged) {
      setIsDiscardVisible(true);
    } else {
      onClose();
    }
  };

  const displayName = post.author.displayName ?? post.author.username;

  return (
    <Modal
      animationType="fade"
      onRequestClose={isSaving ? undefined : handleCancel}
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardWrap}
      >
        <Pressable
          accessibilityLabel="Đóng chỉnh sửa bài viết"
          accessibilityRole="button"
          disabled={isSaving}
          onPress={handleCancel}
          style={[styles.overlay, dialogOverlay]}
        >
          <SheetEntrance
            isDialog={Boolean(dialogSheet)}
            style={[styles.sheetWrap, dialogSheet && styles.sheetWrapDialog]}
          >
            {/* A Pressable only so that taps inside do not reach the scrim. */}
            <Pressable
              accessibilityLabel="Giao diện chỉnh sửa bài viết"
              onPress={() => undefined}
              style={styles.sheetPressable}
            >
              <ClaySurface
                variant={dialogSheet ? 'dialog' : 'modal'}
                style={[styles.sheet, dialogSheet && styles.sheetDialog]}
              >
                {dialogSheet ? null : <SheetHandle />}

                {/* Close on the left, the title, the one primary action on the right. */}
                <View style={styles.header}>
                  <Pressable
                    accessibilityLabel="Huỷ chỉnh sửa"
                    accessibilityRole="button"
                    disabled={isSaving}
                    onPress={handleCancel}
                    style={(state) => [
                      styles.headerBtn,
                      (state.pressed || isHovered(state)) && styles.headerBtnPressed,
                    ]}
                  >
                    <ClayIcon color={clayColors.text} name="X" size={20} />
                  </Pressable>

                  <ClayText level={2} numberOfLines={1} style={styles.headerTitle} variant="heading">
                    Chỉnh sửa bài viết
                  </ClayText>

                  <ClayButton
                    accessibilityLabel="Lưu thay đổi bài viết"
                    disabled={!canSave}
                    isLoading={isSaving}
                    label="Lưu"
                    onPress={handleSave}
                    size="sm"
                  />
                </View>

                <ScrollView
                  bounces={false}
                  contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: Math.max(insets.bottom, claySpacing.base) },
                  ]}
                  keyboardShouldPersistTaps="handled"
                >
                  {/* Who is posting, and to whom. */}
                  <View style={styles.authorRow}>
                    <UserAvatar avatarUrl={post.author.avatarUrl} name={displayName} size={40} />
                    <View style={styles.authorMeta}>
                      <ClayText numberOfLines={1} style={styles.authorName} variant="heading">
                        {displayName}
                      </ClayText>
                      <View style={styles.privacyWrap}>
                        <PrivacyPill onPress={() => setIsPrivacyModalOpen(true)} privacy={privacy} />
                      </View>
                    </View>
                  </View>

                  {/* The writing area, as in the new-post form: the page itself, no box. */}
                  <TextInput
                    accessibilityLabel="Nội dung bài viết"
                    multiline
                    onChangeText={setContent}
                    placeholder="Bạn đang nghĩ gì?"
                    placeholderTextColor={clayColors.caption}
                    style={[styles.input, webNoFocusBox]}
                    textAlignVertical="top"
                    value={content}
                  />

                  <ClayText
                    accessibilityLabel={`${charCount} trên ${MAX_CONTENT_LENGTH} ký tự`}
                    style={[styles.charCount, { color: charCountColor }]}
                    variant="meta"
                  >
                    {charCount}/{MAX_CONTENT_LENGTH}
                  </ClayText>

                  {/* What is already attached: shown, not editable. */}
                  {post.media.length > 0 ? (
                    <View style={styles.mediaSection}>
                      <ClayText style={styles.mediaNote} variant="meta">
                        Hình ảnh đã đăng (không thể thay đổi)
                      </ClayText>
                      <ScrollView
                        contentContainerStyle={styles.mediaRow}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                      >
                        {post.media.map((item) => (
                          <Image
                            cachePolicy="memory-disk"
                            contentFit="cover"
                            key={item.id}
                            source={{
                              cacheKey: `post-media-${item.id}`,
                              uri: item.type === 'VIDEO' ? (item.thumbnailUrl ?? item.url) : item.url,
                            }}
                            style={styles.mediaThumb}
                          />
                        ))}
                      </ScrollView>
                    </View>
                  ) : null}
                </ScrollView>
              </ClaySurface>
            </Pressable>
          </SheetEntrance>
        </Pressable>
      </KeyboardAvoidingView>

      {/* Nested Privacy Selection Modal */}
      <PostPrivacyModal
        currentPrivacy={privacy}
        onClose={() => setIsPrivacyModalOpen(false)}
        onSelectPrivacy={(newPrivacy) => setPrivacy(newPrivacy)}
        visible={isPrivacyModalOpen}
      />

      {/* Rendered inside this Modal so it stacks above it on iOS as well. */}
      <ConfirmModal
        cancelLabel="Tiếp tục sửa"
        confirmLabel="Bỏ thay đổi"
        destructive
        message="Bạn có thay đổi chưa lưu. Bạn có chắc muốn thoát mà không lưu không?"
        onCancel={() => setIsDiscardVisible(false)}
        onConfirm={() => {
          setIsDiscardVisible(false);
          onClose();
        }}
        title="Bỏ thay đổi?"
        visible={isDiscardVisible}
      />
      <ToastHost bottomOffset={24} />
    </Modal>
  );
}

const THUMB_SIZE = 72;

// Web only: the browser draws its focus box with `outline-style: auto` whatever the width,
// and React Native's style types have no `none`. The caret already marks focus here.
const webNoFocusBox = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = themed(() => StyleSheet.create({
  authorMeta: {
    flex: 1,
  },
  authorName: {
    fontSize: 15,
    lineHeight: 20,
  },
  authorRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
  },
  charCount: {
    ...tabularNums,
    alignSelf: 'flex-end',
  },
  header: {
    alignItems: 'center',
    borderBottomColor: clayColors.rule,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: claySpacing.xs,
    paddingBottom: claySpacing.sm,
    // The close glyph, not its touch area, lines up with the page margin.
    paddingLeft: claySpacing.xs,
    paddingRight: clayDimensions.gutter,
  },
  headerBtn: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  headerBtnPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  headerTitle: {
    flex: 1,
  },
  input: {
    color: clayColors.text,
    fontFamily: fontFamilies.regular,
    fontSize: 17,
    lineHeight: 26,
    marginTop: claySpacing.md,
    minHeight: 130,
    // The caret marks focus in this borderless writing area; no web focus box.
    outlineWidth: 0,
    padding: 0,
  },
  keyboardWrap: {
    flex: 1,
  },
  mediaNote: {
    marginBottom: claySpacing.sm,
  },
  mediaRow: {
    gap: claySpacing.sm,
  },
  mediaSection: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
    marginTop: claySpacing.md,
    paddingTop: claySpacing.md,
  },
  mediaThumb: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.small,
    height: THUMB_SIZE,
    width: THUMB_SIZE,
  },
  overlay: {
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'flex-end',
  },
  privacyWrap: {
    alignItems: 'flex-start',
    marginTop: claySpacing.xs,
  },
  scrollContent: {
    padding: clayDimensions.gutter,
  },
  sheet: {
    borderBottomWidth: 0,
    maxHeight: '100%',
  },
  sheetDialog: {
    borderBottomWidth: 1,
    paddingTop: claySpacing.sm,
  },
  // No hand cursor over the sheet (web): only its controls are buttons.
  sheetPressable: {
    cursor: 'auto',
    maxHeight: '100%',
  },
  // A sheet stops short of the top of the screen; its body scrolls beyond that.
  sheetWrap: {
    maxHeight: '88%',
    width: '100%',
  },
  // The dialog is as tall as its content, up to the window (then its body scrolls).
  sheetWrapDialog: {
    maxHeight: '100%',
    maxWidth: 480,
  },
}));
