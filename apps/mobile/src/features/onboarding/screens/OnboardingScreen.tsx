import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import { EmptyState } from '../../../components/common/EmptyState';
import { LoadError } from '../../../components/common/LoadError';
import { showToast } from '../../../components/common/toast';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { UserRow } from '../../../components/common/UserRow';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayInput } from '../../../components/ui/ClayInput';
import { ClayText } from '../../../components/ui/ClayText';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ApiError } from '../../../services/apiError';
import { followApi } from '../../../services/followApi';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayDimensions, claySpacing } from '../../../theme/spacing';
import { tabularNums } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { AuthBrand } from '../../auth/components/AuthBrand';
import { AuthLink } from '../../auth/components/AuthLink';
import { profileService } from '../../profile/services/profileService';
import { suggestionReason } from '../../profile/suggestionReason';
import type { SuggestedUser, UpdateProfilePayload } from '../../profile/types';
import { accountService } from '../../settings/accountService';
import { themed } from '../../../theme/themed';

const STEP_COUNT = 3;
const SKELETON_ROWS = [0, 1, 2, 3, 4];

/** A step's content fades in as it arrives; still under reduced motion. */
function StepFade({ children, step }: { children: ReactNode; step: number }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      return;
    }

    opacity.setValue(0);
    Animated.timing(opacity, { duration: clayMotion.base, easing: clayMotion.easeOut, toValue: 1, useNativeDriver: true }).start();
  }, [opacity, reduced, step]);

  return <Animated.View style={[styles.flex, { opacity }]}>{children}</Animated.View>;
}
const USERNAME_PATTERN = /^[a-zA-Z0-9._]{3,30}$/;

/**
 * First-run setup after the first sign-in: profile picture and names, a short
 * bio, then people to follow. Every step can be skipped; finishing (or
 * skipping to the end) marks the account as onboarded on the server so the
 * setup is not shown again on any device.
 */
export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const { updateUser, user } = useAuthSession();
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatar, setAvatar] = useState<UpdateProfilePayload['avatar']>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestedUser[] | null>(null);
  const [isFollowingAll, setIsFollowingAll] = useState(false);
  const [suggestionsFailed, setSuggestionsFailed] = useState(false);

  const isSuggestionStep = step === STEP_COUNT - 1;

  useEffect(() => {
    if (isSuggestionStep && suggestions === null && !suggestionsFailed) {
      profileService
        .getSuggestions(15)
        .then(setSuggestions)
        .catch(() => setSuggestionsFailed(true));
    }
  }, [isSuggestionStep, suggestions, suggestionsFailed]);

  const finish = useCallback(async () => {
    setIsSaving(true);

    try {
      await accountService.completeOnboarding();
    } catch {
      // Still let the user in; the setup will simply be offered again next time.
    }

    // Leaving `null` is what moves the root navigator on to the main app.
    updateUser?.({ onboardedAt: new Date().toISOString() });
  }, [updateUser]);

  const pickAvatar = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== 'granted') {
      showToast('Cần quyền truy cập thư viện ảnh để chọn ảnh đại diện.', 'error');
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
  };

  /** Saves what the current step changed, then moves on. */
  const handleNext = async () => {
    if (!user) {
      return;
    }

    setError(null);

    const trimmedName = displayName.trim();
    const trimmedUsername = username.trim();
    const changes: UpdateProfilePayload =
      step === 0
        ? {
            ...(avatar ? { avatar } : {}),
            ...(trimmedName && trimmedName !== user.displayName ? { displayName: trimmedName } : {}),
            ...(trimmedUsername !== user.username ? { username: trimmedUsername } : {}),
          }
        : bio.trim() !== (user.bio ?? '')
          ? { bio: bio.trim() }
          : {};

    if (step === 0 && !USERNAME_PATTERN.test(trimmedUsername)) {
      setError('Tên người dùng dài 3–30 ký tự, chỉ gồm chữ, số, dấu chấm và gạch dưới.');
      return;
    }

    if (Object.keys(changes).length > 0) {
      setIsSaving(true);

      try {
        const updated = await profileService.updateProfile(user, changes);

        // `onboardedAt` stays null here, so the setup keeps showing.
        updateUser?.({
          avatarUrl: updated.avatarUrl,
          bio: updated.bio,
          displayName: updated.displayName,
          username: updated.username,
        });
        setAvatar(undefined);
      } catch (saveError) {
        setError(
          saveError instanceof ApiError && saveError.status === 409
            ? 'Tên người dùng này đã có người dùng. Hãy chọn tên khác.'
            : 'Không lưu được. Kiểm tra kết nối rồi thử lại.',
        );
        return;
      } finally {
        setIsSaving(false);
      }
    }

    setStep(step + 1);
  };

  const handleFollowAll = async () => {
    if (!suggestions) {
      return;
    }

    setIsFollowingAll(true);
    // `followApi` publishes each follow, which flips the buttons in the rows.
    await Promise.allSettled(suggestions.map((item) => followApi.follow(item.id)));
    setIsFollowingAll(false);
  };

  const previewUrl = avatar ? avatar.uri : (user?.avatarUrl ?? null);

  const steps = (
    <>
      {/* Step track and skip */}
      <View style={styles.topBar}>
        <View style={styles.progress}>
          <ClayText style={tabularNums} variant="caption">
            Bước {step + 1}/{STEP_COUNT}
          </ClayText>
          <View style={styles.progressTrack}>
            {Array.from({ length: STEP_COUNT }, (_, index) => (
              <View key={index} style={[styles.progressStep, index <= step && styles.progressStepDone]} />
            ))}
          </View>
        </View>
        <AuthLink
          accessibilityLabel="Bỏ qua phần thiết lập"
          color={clayColors.textSecondary}
          disabled={isSaving}
          label="Bỏ qua"
          onPress={finish}
          style={styles.skip}
        />
      </View>

      <StepFade step={step}>
      {step === 0 ? (
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <ClayText level={1} variant="title">
            Hồ sơ của bạn
          </ClayText>
          <ClayText style={styles.subtitle} variant="body">
            Thêm ảnh và tên để bạn bè nhận ra bạn.
          </ClayText>

          <View style={styles.avatarBlock}>
            {/* The picture itself is the big target; the button under it says what it does. */}
            <Pressable
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onPress={pickAvatar}
              style={styles.avatarPicker}
            >
              {previewUrl || displayName.trim() || username ? (
                <UserAvatar avatarUrl={previewUrl} name={displayName.trim() || username} size={96} />
              ) : (
                <View style={styles.avatarEmpty}>
                  <ClayIcon color={clayColors.primary} name="User" size={40} />
                </View>
              )}
              <View style={styles.avatarBadge}>
                <ClayIcon color={clayColors.text} name="Camera" size={16} />
              </View>
            </Pressable>
            <ClayButton
              accessibilityLabel="Chọn ảnh đại diện"
              onPress={pickAvatar}
              size="sm"
              title={previewUrl ? 'Đổi ảnh đại diện' : 'Thêm ảnh đại diện'}
              variant="tonal"
            />
          </View>

          <ClayInput
            accessibilityLabel="Tên hiển thị"
            label="Tên hiển thị"
            maxLength={50}
            onChangeText={setDisplayName}
            // Desktop: Enter in a field moves on, as the button does.
            onSubmitEditing={isDesktop ? handleNext : undefined}
            placeholder="vd. Minh Anh"
            value={displayName}
          />
          <ClayInput
            accessibilityLabel="Tên người dùng"
            autoCapitalize="none"
            autoCorrect={false}
            label="Tên người dùng"
            maxLength={30}
            onChangeText={setUsername}
            onSubmitEditing={isDesktop ? handleNext : undefined}
            placeholder="vd. minh.anh"
            value={username}
          />
        </ScrollView>
      ) : step === 1 ? (
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <ClayText level={1} variant="title">
            Giới thiệu bản thân
          </ClayText>
          <ClayText style={styles.subtitle} variant="body">
            Một hai câu về bạn, hiện dưới tên trên trang cá nhân.
          </ClayText>
          <ClayInput
            accessibilityLabel="Tiểu sử"
            containerStyle={styles.bioField}
            label="Tiểu sử"
            maxLength={160}
            multiline
            onChangeText={setBio}
            placeholder="Bạn thích gì, đang làm gì"
            style={styles.bioInput}
            textAlignVertical="top"
            value={bio}
          />
          <ClayText style={[styles.counter, tabularNums]} variant="meta">
            {bio.length}/160
          </ClayText>
        </ScrollView>
      ) : (
        <View style={styles.suggestions}>
          <View style={styles.suggestionsHeader}>
            <ClayText level={1} variant="title">
              Gợi ý theo dõi
            </ClayText>
            <ClayText style={styles.subtitle} variant="body">
              Theo dõi vài người để bảng tin có nội dung ngay.
            </ClayText>
          </View>
          {suggestionsFailed ? (
            <LoadError
              message="Kiểm tra kết nối rồi thử lại."
              onRetry={() => {
                setSuggestions(null);
                setSuggestionsFailed(false);
              }}
              title="Không tải được gợi ý"
            />
          ) : suggestions === null ? (
            // The rows' own shape (avatar, two lines, a button), so nothing jumps when they arrive.
            <View accessibilityLabel="Đang tải gợi ý" style={styles.skeletons}>
              {SKELETON_ROWS.map((row) => (
                <View key={row} style={styles.skeletonRow}>
                  <Skeleton circle width={44} />
                  <View style={styles.skeletonText}>
                    <Skeleton width="55%" />
                    <Skeleton height={12} width="35%" />
                  </View>
                  <Skeleton height={36} radius={12} width={80} />
                </View>
              ))}
            </View>
          ) : (
            <FlatList
              data={suggestions}
              initialNumToRender={10}
              windowSize={7}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={
                <EmptyState
                  icon="Users"
                  text="Bạn có thể tìm bạn bè ở tab Tìm kiếm."
                  title="Chưa có gợi ý nào"
                />
              }
              renderItem={({ item }) => <UserRow subtitle={suggestionReason(item)} user={item} />}
              style={styles.flex}
            />
          )}
          {suggestions && suggestions.length > 1 ? (
            <ClayButton
              accessibilityLabel="Theo dõi tất cả người được gợi ý"
              disabled={isFollowingAll}
              loading={isFollowingAll}
              onPress={handleFollowAll}
              style={styles.followAll}
              title={`Theo dõi cả ${suggestions.length} người`}
              variant="tonal"
            />
          ) : null}
        </View>
      )}
      </StepFade>

      {error ? (
        <ClayText accessibilityLiveRegion="polite" style={styles.error} variant="caption">
          {error}
        </ClayText>
      ) : null}

      <ClayButton
        accessibilityLabel={isSuggestionStep ? 'Hoàn tất thiết lập' : 'Sang bước tiếp theo'}
        disabled={isSaving}
        loading={isSaving}
        onPress={isSuggestionStep ? finish : handleNext}
        size="lg"
        style={styles.next}
        title={isSuggestionStep ? 'Vào bảng tin' : 'Tiếp tục'}
        variant="primary"
      />
    </>
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[
        styles.container,
        isDesktop ? styles.desktopPage : { paddingBottom: insets.bottom + 16, paddingTop: insets.top + 8 },
      ]}
    >
      {isDesktop ? (
        // Desktop: the phone's column inside a white block of one size for all three steps,
        // so the step line and the button stay put and the suggestions scroll inside it.
        <>
          <View style={styles.brandAbove}>
            <AuthBrand />
          </View>
          <View style={[clayStyles.raisedCard, styles.block]}>{steps}</View>
        </>
      ) : (
        steps
      )}
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => StyleSheet.create({
  avatarBadge: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: 16,
    borderWidth: 1,
    bottom: 0,
    height: 32,
    justifyContent: 'center',
    position: 'absolute',
    right: 0,
    width: 32,
  },
  avatarBlock: {
    alignItems: 'center',
    gap: claySpacing.md,
    marginBottom: claySpacing.xl,
  },
  avatarEmpty: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    borderRadius: 48,
    height: 96,
    justifyContent: 'center',
    width: 96,
  },
  avatarPicker: {
    height: 96,
    width: 96,
  },
  bioField: {
    marginBottom: claySpacing.xs,
  },
  bioInput: {
    minHeight: 96,
    paddingTop: claySpacing.md,
  },
  block: {
    flex: 1,
    maxHeight: 720,
    maxWidth: 480,
    paddingBottom: claySpacing.xxl,
    // With the 16 the rows carry themselves, text starts 32 from the block's edge.
    paddingHorizontal: claySpacing.base,
    paddingTop: claySpacing.lg,
    width: '100%',
  },
  body: {
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.xl,
  },
  brandAbove: {
    marginBottom: claySpacing.xl,
  },
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  desktopPage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: claySpacing.xl,
    paddingVertical: claySpacing.xxl,
  },
  counter: {
    alignSelf: 'flex-end',
  },
  error: {
    color: clayColors.error,
    marginBottom: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter,
  },
  flex: {
    flex: 1,
  },
  followAll: {
    marginBottom: claySpacing.md,
    marginHorizontal: clayDimensions.gutter,
  },
  next: {
    marginHorizontal: clayDimensions.gutter,
  },
  progress: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
  },
  progressStep: {
    backgroundColor: clayColors.primaryTrack,
    borderRadius: 2,
    height: 4,
    width: 24,
  },
  progressStepDone: {
    backgroundColor: clayColors.primary,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: claySpacing.xs,
  },
  skip: {
    marginRight: -claySpacing.sm,
    minWidth: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.sm,
  },
  subtitle: {
    color: clayColors.textSecondary,
    marginBottom: claySpacing.xl,
    marginTop: claySpacing.sm,
  },
  skeletonRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    paddingHorizontal: clayDimensions.gutter,
  },
  skeletonText: {
    flex: 1,
    gap: claySpacing.sm,
  },
  skeletons: {
    gap: claySpacing.xl,
    paddingTop: claySpacing.base,
  },
  suggestions: {
    flex: 1,
  },
  suggestionsHeader: {
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.xl,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: clayDimensions.minTouchTarget,
    paddingHorizontal: clayDimensions.gutter,
  },
}));
