import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { ScreenHeader } from '../../../components/common/ScreenHeader';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { useAuthSession } from '../../auth/authSession';
import { AuthTextInput } from '../../auth/components/AuthTextInput';
import { FormMessage } from '../../auth/components/FormMessage';
import { useAuthSubmission } from '../../auth/hooks/useAuthSubmission';
import { accountService } from '../accountService';
import { SettingsCard } from '../components/SettingsBits';
import { SettingsLayout } from '../components/SettingsLayout';
import { themed } from '../../../theme/themed';

// Matches the server (users.service deleteAccount): the account row is kept, emptied, so other people's chats and reports stay intact.
const CONSEQUENCES = [
  'Hồ sơ, ảnh đại diện, ảnh bìa, bài viết, tin và bình luận của bạn sẽ bị xoá.',
  'Lượt thích, cảm xúc, bài đăng lại, mục đã lưu và danh sách theo dõi của bạn sẽ bị xoá.',
  'Người đã nhắn với bạn vẫn giữ cuộc trò chuyện: tin bạn gửi hiện là "Tin nhắn đã bị xóa", tên bạn hiện là "Người dùng đã xóa".',
  'Báo cáo vi phạm liên quan đến tài khoản được giữ lại để đội kiểm duyệt xử lý.',
  'Không thể khôi phục tài khoản. Bạn có thể dùng lại email này để đăng ký tài khoản mới.',
];

/** Permanently delete the signed-in account, after re-confirming who is asking. */
export function DeleteAccountScreen() {
  const navigation = useAppNavigation();
  const { isDesktop } = useLayout();
  const { signOut, user } = useAuthSession();
  // Google-only accounts have no password, so they confirm by typing their username.
  const hasPassword = user?.hasPassword !== false;
  const [confirmation, setConfirmation] = useState('');
  const [isConfirmVisible, setIsConfirmVisible] = useState(false);
  const { isSubmitting, reset, submit, submissionMessage, submissionTone } = useAuthSubmission();

  const canContinue = hasPassword
    ? confirmation.length > 0
    : confirmation.trim() === user?.username;

  const handleDelete = async () => {
    setIsConfirmVisible(false);

    const deleted = await submit(async () => {
      await accountService.deleteAccount(
        hasPassword ? { password: confirmation } : { confirm: confirmation.trim() },
      );

      return true;
    });

    if (deleted) {
      // The token no longer belongs to anyone: the logout call answers 401,
      // which `signOut` already treats as "signed out".
      await signOut().catch(() => undefined);
    }
  };

  return (
    <SettingsLayout active="delete">
      <View style={styles.container}>
        <ScreenHeader onBack={navigation.back} title="Xoá tài khoản" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.warning}>
              <View style={styles.warningBadge}>
                <ClayIcon color={clayColors.error} name="Trash" size={24} />
              </View>
              <ClayText level={2} style={styles.warningTitle} variant="title">
                Hành động này không thể hoàn tác
              </ClayText>
              <ClayText style={styles.warningIntro} variant="body">
                Khi xoá tài khoản, những điều sau sẽ xảy ra:
              </ClayText>
              {CONSEQUENCES.map((line) => (
                <View key={line} style={styles.warningItem}>
                  <View style={styles.warningMark} />
                  <ClayText style={styles.warningLine} variant="body">
                    {line}
                  </ClayText>
                </View>
              ))}
            </View>

            <SettingsCard>
              <AuthTextInput
                accessibilityLabel={hasPassword ? 'Mật khẩu để xác nhận' : 'Tên người dùng để xác nhận'}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSubmitting}
                label={
                  hasPassword
                    ? 'Nhập mật khẩu để xác nhận'
                    : `Nhập tên người dùng "${user?.username ?? ''}" để xác nhận`
                }
                onChangeText={(value) => {
                  setConfirmation(value);
                  reset();
                }}
                // Desktop web: Enter asks for the final confirmation, like the button.
                onSubmitEditing={isDesktop && canContinue ? () => setIsConfirmVisible(true) : undefined}
                password={hasPassword}
                value={confirmation}
              />
              <FormMessage message={submissionMessage} tone={submissionTone} />
              <ClayButton
                accessibilityLabel="Xoá tài khoản vĩnh viễn"
                disabled={!canContinue || isSubmitting}
                loading={isSubmitting}
                onPress={() => setIsConfirmVisible(true)}
                style={styles.deleteButton}
                title="Xoá tài khoản"
                variant="destructive"
              />
            </SettingsCard>
          </ScrollView>
        </KeyboardAvoidingView>

        <ConfirmModal
          confirmLabel="Xoá vĩnh viễn"
          destructive
          icon="Trash"
          message="Hồ sơ và nội dung của bạn sẽ bị xoá ngay và không thể khôi phục."
          onCancel={() => setIsConfirmVisible(false)}
          onConfirm={handleDelete}
          title="Xoá tài khoản này?"
          visible={isConfirmVisible}
        />
      </View>
    </SettingsLayout>
  );
}

const styles = themed(() => StyleSheet.create({
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  content: {
    gap: claySpacing.base,
    paddingBottom: claySpacing.xxl,
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.base,
  },
  deleteButton: {
    minHeight: 52,
  },
  flex: {
    flex: 1,
  },
  // Serious, not loud: the negative tint holds the consequences; ink stays dark for reading.
  warning: {
    backgroundColor: clayColors.errorBg,
    borderRadius: clayRadii.card,
    gap: claySpacing.sm,
    padding: claySpacing.base,
  },
  // White on the tint, so the icon does not melt into its ground.
  warningBadge: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderRadius: clayRadii.pill,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  warningIntro: {
    color: clayColors.text,
  },
  warningItem: {
    flexDirection: 'row',
    gap: claySpacing.md,
  },
  warningLine: {
    color: clayColors.text,
    flex: 1,
    lineHeight: 24,
  },
  warningMark: {
    backgroundColor: clayColors.error,
    borderRadius: 3,
    height: 6,
    marginTop: 9,
    width: 6,
  },
  warningTitle: {
    color: clayColors.errorInk,
    marginTop: claySpacing.xs,
  },
}));
