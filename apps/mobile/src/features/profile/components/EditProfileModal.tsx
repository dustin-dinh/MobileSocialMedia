import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';

import { showToast, ToastHost } from '../../../components/common/toast';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { BrandGradient } from '../../../components/ui/BrandGradient';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayInput } from '../../../components/ui/ClayInput';
import { ClaySurface } from '../../../components/ui/ClaySurface';
import { ClayText } from '../../../components/ui/ClayText';
import { ApiError } from '../../../services/apiError';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { profileColors, profileRadii } from '../profileTheme';
import type { UpdateProfilePayload, UserProfile } from '../types';
import { themed } from '../../../theme/themed';

type AvatarChange = UpdateProfilePayload['avatar'];

type EditProfileModalProps = {
  onClose: () => void;
  /** `avatar` is only present when the picture changed (`null` = removed). */
  onSave: (data: {
    avatar?: AvatarChange;
    bio: string;
    cover?: AvatarChange;
    displayName: string;
  }) => Promise<void>;
  profile: UserProfile;
  visible: boolean;
};

const MAX_BIO_LENGTH = 160;
const MAX_NAME_LENGTH = 50;
const AVATAR_SIZE = 72;
const RING = 4;

export function EditProfileModal({
  onClose,
  onSave,
  profile,
  visible,
}: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  // undefined = keep the current picture, null = remove it, object = new picture.
  const [avatar, setAvatar] = useState<AvatarChange>(undefined);
  const [cover, setCover] = useState<AvatarChange>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const insets = useSafeAreaInsets();
  // Desktop web: a centred dialog instead of a bottom sheet.
  const { dialogOverlay, dialogSheet } = useLayout();

  // Sync form when profile changes or modal opens
  useEffect(() => {
    if (visible) {
      setDisplayName(profile.displayName ?? '');
      setBio(profile.bio ?? '');
      setAvatar(undefined);
      setCover(undefined);
    }
  }, [profile, visible]);

  const previewUrl = avatar === undefined ? profile.avatarUrl : (avatar?.uri ?? null);
  const coverPreviewUrl = cover === undefined ? (profile.coverUrl ?? null) : (cover?.uri ?? null);

  const handlePickAvatar = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== 'granted') {
      showToast('Hãy cho phép ứng dụng truy cập thư viện ảnh để đổi ảnh đại diện.', 'error');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: true,
      aspect: [1, 1],
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];

      setAvatar({ fileName: asset.fileName, mimeType: asset.mimeType, uri: asset.uri });
    }
  }, []);

  const handlePickCover = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== 'granted') {
      showToast('Hãy cho phép ứng dụng truy cập thư viện ảnh để đổi ảnh bìa.', 'error');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: true,
      aspect: [3, 1],
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];

      setCover({ fileName: asset.fileName, mimeType: asset.mimeType, uri: asset.uri });
    }
  }, []);

  const canSave =
    !isSaving &&
    displayName.trim().length > 0 &&
    displayName.length <= MAX_NAME_LENGTH &&
    bio.length <= MAX_BIO_LENGTH;

  const handleSave = useCallback(async () => {
    if (!canSave) {
      return;
    }

    setIsSaving(true);

    try {
      await onSave({
        bio: bio.trim(),
        displayName: displayName.trim(),
        ...(avatar === undefined ? {} : { avatar }),
        ...(cover === undefined ? {} : { cover }),
      });
      onClose();
    } catch (error) {
      console.error('Failed to update profile:', error);
      showToast(
        error instanceof ApiError ? error.message : 'Không thể cập nhật hồ sơ. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  }, [avatar, bio, canSave, cover, displayName, onClose, onSave]);

  return (
    <Modal
      animationType={dialogSheet ? 'fade' : 'slide'}
      onRequestClose={isSaving ? undefined : onClose}
      transparent
      visible={visible}
    >
      <Pressable
        accessibilityLabel="Đóng modal chỉnh sửa hồ sơ"
        accessibilityRole="button"
        disabled={isSaving}
        style={[styles.overlay, dialogOverlay]}
        onPress={onClose}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.keyboardWrap, dialogSheet && styles.keyboardWrapDialog]}
        >
          <Pressable
            accessibilityLabel="Nội dung chỉnh sửa hồ sơ"
            style={[styles.sheetWrap, dialogSheet, dialogSheet && styles.sheetWrapDialog]}
            onPress={() => { /* prevent close */ }}
          >
            <ClaySurface
              variant="modal"
              style={[
                styles.sheet,
                { paddingBottom: insets.bottom + claySpacing.base },
                dialogSheet && styles.sheetDialog,
              ]}
            >
              {/* The drag handle belongs to the phone's bottom sheet. */}
              {dialogSheet ? null : (
                <View style={styles.handleWrap}>
                  <View style={styles.handle} />
                </View>
              )}

              <View style={styles.header}>
                <View style={styles.headerSide}>
                  <Pressable
                    accessibilityLabel="Hủy chỉnh sửa"
                    accessibilityRole="button"
                    hitSlop={12}
                    onPress={onClose}
                    style={styles.cancel}
                  >
                    {(state) => (
                      <ClayText
                        style={[styles.cancelText, (state.pressed || isHovered(state)) && styles.cancelTextHover]}
                        variant="body"
                      >
                        Hủy
                      </ClayText>
                    )}
                  </Pressable>
                </View>

                <ClayText level={2} variant="heading">
                  Chỉnh sửa hồ sơ
                </ClayText>

                <View style={[styles.headerSide, styles.headerSideEnd]}>
                  <ClayButton
                    accessibilityLabel="Lưu thông tin hồ sơ"
                    disabled={!canSave && !isSaving}
                    loading={isSaving}
                    onPress={handleSave}
                    size="sm"
                    title="Lưu"
                  />
                </View>
              </View>

              <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                {/* The two pictures as the profile shows them; each is its own button. */}
                <View>
                  <Pressable
                    accessibilityLabel="Chọn ảnh bìa mới"
                    accessibilityRole="button"
                    disabled={isSaving}
                    onPress={handlePickCover}
                    style={(state) => [styles.cover, (state.pressed || isHovered(state)) && styles.pictureHover]}
                  >
                    {coverPreviewUrl ? (
                      <ExpoImage contentFit="cover" source={{ uri: coverPreviewUrl }} style={styles.coverFill} />
                    ) : (
                      <BrandGradient direction="horizontal" style={styles.coverFill} />
                    )}
                    <View style={[styles.badge, styles.badgeCover]}>
                      <ClayIcon color={clayColors.onPrimary} name="Camera" size={16} />
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityLabel="Chọn ảnh đại diện mới"
                    accessibilityRole="button"
                    disabled={isSaving}
                    onPress={handlePickAvatar}
                    style={(state) => [styles.avatar, (state.pressed || isHovered(state)) && styles.pictureHover]}
                  >
                    <UserAvatar
                      avatarUrl={previewUrl}
                      name={displayName.trim() || profile.username}
                      size={AVATAR_SIZE}
                    />
                    <View style={[styles.badge, styles.badgeAvatar]}>
                      <ClayIcon color={clayColors.text} name="Camera" size={16} />
                    </View>
                  </Pressable>
                </View>

                <View style={styles.pictureActions}>
                  <ClayText style={styles.pictureHint} variant="caption">
                    Chạm vào ảnh để đổi.
                  </ClayText>
                  {previewUrl ? (
                    <Pressable
                      accessibilityLabel="Gỡ ảnh đại diện"
                      accessibilityRole="button"
                      disabled={isSaving}
                      hitSlop={8}
                      onPress={() => setAvatar(null)}
                      style={(state) => [styles.textAction, isHovered(state) && styles.pictureHover]}
                    >
                      <ClayText style={styles.removeText} variant="caption">
                        Gỡ ảnh đại diện
                      </ClayText>
                    </Pressable>
                  ) : null}
                  {coverPreviewUrl ? (
                    <Pressable
                      accessibilityLabel="Gỡ ảnh bìa"
                      accessibilityRole="button"
                      disabled={isSaving}
                      hitSlop={8}
                      onPress={() => setCover(null)}
                      style={(state) => [styles.textAction, isHovered(state) && styles.pictureHover]}
                    >
                      <ClayText style={styles.removeText} variant="caption">
                        Gỡ ảnh bìa
                      </ClayText>
                    </Pressable>
                  ) : null}
                </View>

                {/* Fields: label above, the length limit under each field */}
                <ClayInput
                  autoCapitalize="words"
                  containerStyle={styles.field}
                  editable={!isSaving}
                  label="Tên hiển thị"
                  maxLength={MAX_NAME_LENGTH}
                  onChangeText={setDisplayName}
                  // Desktop web: Enter in the name field saves, as in any form.
                  onSubmitEditing={dialogSheet ? handleSave : undefined}
                  placeholder="Tên hiển thị của bạn"
                  returnKeyType="next"
                  value={displayName}
                />
                <ClayText variant="meta" style={styles.charHint}>
                  {displayName.length}/{MAX_NAME_LENGTH}
                </ClayText>

                <ClayInput
                  containerStyle={styles.field}
                  editable={!isSaving}
                  label="Tiểu sử"
                  maxLength={MAX_BIO_LENGTH}
                  multiline
                  numberOfLines={3}
                  onChangeText={setBio}
                  placeholder="Giới thiệu đôi nét về bản thân"
                  returnKeyType="done"
                  style={styles.bioInput}
                  textAlignVertical="top"
                  value={bio}
                />
                <ClayText variant="meta" style={styles.charHint}>
                  {bio.length}/{MAX_BIO_LENGTH}
                </ClayText>
              </ScrollView>
            </ClaySurface>
          </Pressable>
        </KeyboardAvoidingView>
        <ToastHost bottomOffset={24} />
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  // Over the cover's lower edge, in a ring of the sheet's white, as on the profile.
  avatar: {
    alignSelf: 'flex-start',
    backgroundColor: profileColors.surface,
    borderRadius: clayRadii.avatar,
    marginLeft: claySpacing.md,
    marginTop: -(AVATAR_SIZE / 2 + RING),
    padding: RING,
  },
  badge: {
    alignItems: 'center',
    borderRadius: clayRadii.pill,
    height: 32,
    justifyContent: 'center',
    position: 'absolute',
    width: 32,
  },
  badgeAvatar: {
    backgroundColor: profileColors.surface,
    borderColor: profileColors.border,
    borderWidth: 1,
    bottom: 0,
    right: -claySpacing.xs,
  },
  // The neutral scrim keeps the white camera legible on any photograph.
  badgeCover: {
    backgroundColor: clayColors.scrim,
    bottom: claySpacing.sm,
    right: claySpacing.sm,
  },
  bioInput: {
    minHeight: 88,
    paddingTop: claySpacing.md,
  },
  body: {
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.base,
  },
  cancel: {
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    minWidth: clayDimensions.minTouchTarget,
  },
  cancelText: {
    color: profileColors.textSecondary,
    fontFamily: fontFamilies.medium,
  },
  cancelTextHover: {
    color: profileColors.text,
  },
  charHint: {
    ...tabularNums,
    marginBottom: claySpacing.base,
    marginTop: claySpacing.xs,
    textAlign: 'right',
  },
  cover: {
    backgroundColor: profileColors.surfaceWell,
    borderRadius: clayRadii.media,
    height: 112,
    overflow: 'hidden',
  },
  coverFill: {
    height: '100%',
    width: '100%',
  },
  field: {
    marginBottom: 0,
  },
  handle: {
    backgroundColor: profileColors.border,
    borderRadius: clayRadii.pill,
    height: 4,
    width: 36,
  },
  handleWrap: {
    alignItems: 'center',
    paddingVertical: claySpacing.sm,
  },
  header: {
    alignItems: 'center',
    borderBottomColor: profileColors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingBottom: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
  },
  // Equal sides keep the title on the sheet's centre line.
  headerSide: {
    alignItems: 'flex-start',
    flex: 1,
  },
  headerSideEnd: {
    alignItems: 'flex-end',
  },
  keyboardWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  keyboardWrapDialog: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  overlay: {
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'flex-end',
  },
  pictureActions: {
    alignItems: 'center',
    columnGap: claySpacing.base,
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: claySpacing.sm,
  },
  pictureHint: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    minWidth: 120,
  },
  pictureHover: {
    opacity: 0.85,
  },
  removeText: {
    color: profileColors.danger,
  },
  sheet: {
    borderTopLeftRadius: profileRadii.modal,
    borderTopRightRadius: profileRadii.modal,
  },
  // The dialog never grows past the window: its form scrolls inside it.
  sheetDialog: {
    borderRadius: clayRadii.dialog,
    flexShrink: 1,
    paddingTop: claySpacing.md,
  },
  sheetWrap: {
    maxHeight: '85%',
  },
  sheetWrapDialog: {
    maxWidth: 520,
  },
  textAction: {
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
  },
}));
