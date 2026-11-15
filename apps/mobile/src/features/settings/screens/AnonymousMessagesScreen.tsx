import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHeader } from '../../../components/common/ScreenHeader';
import { showToast } from '../../../components/common/toast';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { useAuthSession } from '../../auth/authSession';
import { PrimaryButton } from '../../auth/components/PrimaryButton';
import { accountService } from '../accountService';
import { SettingsCard, StatusCard } from '../components/SettingsBits';
import { SettingsLayout } from '../components/SettingsLayout';
import { themed } from '../../../theme/themed';

const RISKS = [
  'Người lạ có thể giả làm người quen để lừa tiền, đòi mã OTP hoặc hỏi thông tin cá nhân.',
  'Bạn có thể nhận lời lẽ khó chịu, quấy rối hoặc xúc phạm mà không biết ai gửi.',
  'Bạn không biết người gửi là ai, nên đừng tin những gì họ tự giới thiệu về mình.',
];

const SAFEGUARDS = [
  'Chỉ người đang theo dõi bạn, tài khoản đã xác thực email và có từ 7 ngày tuổi mới nhắn ẩn danh được.',
  'Tin ẩn danh chỉ có chữ: không ảnh, không đường link, không số điện thoại hay số tài khoản ngân hàng.',
  'Tin ẩn danh nằm trong "Tin nhắn chờ"; người gửi chỉ gửi được 3 tin cho tới khi bạn trả lời.',
  'Tin có dấu hiệu lừa đảo được đánh dấu cảnh báo.',
  'Bạn có thể chặn hoặc báo cáo ngay trong cuộc trò chuyện. Báo cáo sẽ đóng cuộc trò chuyện và tạm khoá quyền nhắn ẩn danh của người đó.',
  'Ẩn danh chỉ với bạn: đội ngũ quản trị vẫn biết người gửi là ai khi xử lý báo cáo.',
];

/** A list where each sentence has a small icon in a tinted square. */
function Points({
  icon,
  inkColor,
  items,
  tint,
}: {
  icon: string;
  inkColor: string;
  items: string[];
  tint: string;
}) {
  return (
    <View style={styles.list}>
      {items.map((item) => (
        <View key={item} style={styles.item}>
          <View style={[styles.mark, { backgroundColor: tint }]}>
            <ClayIcon color={inkColor} name={icon} size={16} />
          </View>
          <ClayText style={styles.itemText} variant="body">
            {item}
          </ClayText>
        </View>
      ))}
    </View>
  );
}

/**
 * Turning anonymous messages on goes through this screen: the risks and the
 * safeguards are spelled out before the user confirms. Turning them off is
 * one tap, here or in Settings.
 */
export function AnonymousMessagesScreen() {
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const { updateUser, user } = useAuthSession();
  const isOn = user?.allowAnonymousMessages ?? false;
  const [isSaving, setIsSaving] = useState(false);

  const save = async (allow: boolean) => {
    setIsSaving(true);

    try {
      await accountService.setAllowAnonymousMessages(allow);
      updateUser({ allowAnonymousMessages: allow });
      showToast(allow ? 'Đã bật nhận tin nhắn ẩn danh.' : 'Đã tắt nhận tin nhắn ẩn danh.');
      navigation.back();
    } catch {
      showToast('Không lưu được thay đổi. Vui lòng thử lại.', 'error');
      setIsSaving(false);
    }
  };

  return (
    <SettingsLayout active="anonymous">
      <View style={styles.container}>
        <ScreenHeader onBack={navigation.back} title="Tin nhắn ẩn danh" />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + claySpacing.xl }]}
        >
          <StatusCard
            icon="Mask"
            on={isOn}
            text={
              'Khi bật, người theo dõi bạn có thể bấm "Nhắn ẩn danh" trên trang cá nhân của bạn. Bạn sẽ thấy họ là "Người ẩn danh" cho tới khi họ tự tiết lộ. Việc cho phép trả lời ẩn danh story được chọn riêng cho từng story khi đăng.'
            }
            title="Nhận tin nhắn ẩn danh"
            tone={isOn ? 'primary' : 'neutral'}
          />

          <View style={styles.risks}>
            <ClayText level={2} style={styles.risksTitle} variant="heading">
              Rủi ro bạn cần biết
            </ClayText>
            <Points
              icon="WarningCircle"
              inkColor={clayColors.warningInk}
              items={RISKS}
              tint={clayColors.surface}
            />
          </View>

          <SettingsCard>
            <ClayText level={2} variant="heading">
              Cách ứng dụng bảo vệ bạn
            </ClayText>
            <Points
              icon="ShieldCheck"
              inkColor={clayColors.accent}
              items={SAFEGUARDS}
              tint={clayColors.accentSoft}
            />
          </SettingsCard>

          <View style={styles.actions}>
            {isOn ? (
              <PrimaryButton
                accessibilityLabel="Tắt nhận tin nhắn ẩn danh"
                disabled={isSaving}
                isLoading={isSaving}
                label="Tắt tin nhắn ẩn danh"
                onPress={() => void save(false)}
              />
            ) : (
              <>
                <PrimaryButton
                  accessibilityLabel="Tôi đã hiểu rủi ro, bật nhận tin nhắn ẩn danh"
                  disabled={isSaving}
                  isLoading={isSaving}
                  label="Tôi đã hiểu, bật tin nhắn ẩn danh"
                  onPress={() => void save(true)}
                />
                <ClayButton
                  accessibilityLabel="Để sau"
                  disabled={isSaving}
                  onPress={navigation.back}
                  style={styles.cancel}
                  title="Để sau"
                  variant="secondary"
                />
              </>
            )}
          </View>
        </ScrollView>
      </View>
    </SettingsLayout>
  );
}

const styles = themed(() => StyleSheet.create({
  actions: {
    marginTop: claySpacing.sm,
  },
  cancel: {
    marginTop: claySpacing.sm,
    minHeight: 52,
  },
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  content: {
    gap: claySpacing.base,
    paddingHorizontal: clayDimensions.gutter,
    paddingTop: claySpacing.base,
  },
  item: {
    flexDirection: 'row',
    gap: claySpacing.md,
  },
  itemText: {
    color: clayColors.text,
    flex: 1,
    lineHeight: 24,
  },
  list: {
    gap: claySpacing.md,
    marginTop: claySpacing.base,
  },
  mark: {
    alignItems: 'center',
    borderRadius: clayRadii.small + 2,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  risks: {
    backgroundColor: clayColors.warningBg,
    borderColor: clayColors.warningBorder,
    borderRadius: clayRadii.card,
    borderWidth: 1,
    padding: claySpacing.base,
  },
  risksTitle: {
    color: clayColors.warningInk,
  },
}));
