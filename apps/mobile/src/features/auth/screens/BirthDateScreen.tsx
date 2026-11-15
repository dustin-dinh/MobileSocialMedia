import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { showToast } from '../../../components/common/toast';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { ApiError } from '../../../services/apiError';
import { clayColors } from '../../../theme/colors';
import { clayRadii } from '../../../theme/spacing';
import { accountService } from '../../settings/accountService';
import { LegalScreen } from '../../settings/screens/LegalScreen';
import { useAuthSession } from '../authSession';
import { birthDateProblem, formatBirthDateInput, parseBirthDateInput } from '../birthDate';
import { AuthLink } from '../components/AuthLink';
import { AuthScreenContainer } from '../components/AuthScreenContainer';
import { AuthTextInput } from '../components/AuthTextInput';
import { LegalConsent, type LegalDoc } from '../components/LegalConsent';
import { PrimaryButton } from '../components/PrimaryButton';
import { themed } from '../../../theme/themed';

const PROBLEMS = {
  future: 'Ngày sinh không thể ở tương lai.',
  invalid: 'Nhập ngày sinh theo dạng NN/TT/NNNN, ví dụ 05/09/1998.',
  missing: 'Nhập ngày sinh của bạn.',
  underage: null,
} as const;

/**
 * One-time date of birth for accounts that have none (accounts created before
 * the 18+ rule, Google sign-ups). Shown before anything else in the app. The
 * date cannot be changed afterwards; under 18 locks the account.
 */
export function BirthDateScreen() {
  const { signOut, updateUser } = useAuthSession();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isConfirmVisible, setIsConfirmVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  // First Google sign-in lands here without having seen the Register checkbox.
  const [hasAgreed, setHasAgreed] = useState(false);
  const [openDoc, setOpenDoc] = useState<LegalDoc | null>(null);

  const handleContinue = () => {
    // Enter in the field must not get past the consent box the button waits for.
    if (isSaving || !hasAgreed) {
      return;
    }

    const problem = birthDateProblem(value);

    // Under 18 still goes to the server: the account must be locked there, not only here.
    if (problem && problem !== 'underage') {
      setError(PROBLEMS[problem]);
      return;
    }

    setIsConfirmVisible(true);
  };

  const handleConfirm = async () => {
    const birthDate = parseBirthDateInput(value);

    if (!birthDate) {
      return;
    }

    setIsSaving(true);

    try {
      const result = await accountService.setBirthDate(birthDate);

      setIsConfirmVisible(false);

      if (result.ageLocked) {
        setIsLocked(true);
      } else {
        updateUser({ birthDate });
      }
    } catch (caught) {
      setIsConfirmVisible(false);
      showToast(
        caught instanceof ApiError ? caught.message : 'Không lưu được ngày sinh. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const signOutAndForget = () => void signOut().catch(() => undefined);

  if (isLocked) {
    return (
      <AuthScreenContainer
        icon="LockKey"
        subtitle="Clover chỉ dành cho người từ 18 tuổi trở lên. Theo ngày sinh bạn vừa khai, bạn chưa đủ 18 tuổi nên tài khoản này đã bị khoá."
        title="Tài khoản đang bị khoá"
      >
        <View style={styles.notice}>
          <ClayIcon color={clayColors.warningInk} name="TriangleWarning" size={16} />
          <ClayText style={styles.noticeText} variant="caption">
            Dữ liệu của bạn không bị xoá. Nếu bạn khai nhầm ngày sinh, hãy liên hệ bộ phận hỗ trợ.
          </ClayText>
        </View>
        <PrimaryButton label="Đăng xuất" onPress={signOutAndForget} />
      </AuthScreenContainer>
    );
  }

  return (
    <>
      <AuthScreenContainer
        icon="Cake"
        subtitle="Clover chỉ dành cho người từ 18 tuổi trở lên."
        title="Ngày sinh của bạn"
      >
        <AuthTextInput
          accessibilityLabel="Ngày sinh, dạng ngày tháng năm"
          editable={!isSaving}
          error={error ?? undefined}
          keyboardType="number-pad"
          label="Ngày sinh"
          maxLength={10}
          onChangeText={(text) => {
            setValue(formatBirthDateInput(text));
            setError(null);
          }}
          onSubmitEditing={handleContinue}
          placeholder="NN/TT/NNNN"
          value={value}
        />
        <View style={styles.facts}>
          <View style={styles.fact}>
            <ClayIcon color={clayColors.textSecondary} name="EyeSlash" size={16} />
            <ClayText style={styles.factText} variant="caption">
              Ngày sinh không hiện với người khác.
            </ClayText>
          </View>
          <View style={styles.fact}>
            <ClayIcon color={clayColors.textSecondary} name="LockKey" size={16} />
            <ClayText style={styles.factText} variant="caption">
              Chỉ khai một lần, không đổi được sau này.
            </ClayText>
          </View>
        </View>
        <LegalConsent checked={hasAgreed} onChange={setHasAgreed} onOpenDoc={setOpenDoc} />
        <PrimaryButton
          accessibilityLabel="Tiếp tục với ngày sinh này"
          disabled={isSaving || !hasAgreed}
          isLoading={isSaving}
          label="Tiếp tục"
          onPress={handleContinue}
        />
        <AuthLink
          color={clayColors.textSecondary}
          label="Đăng xuất"
          onPress={signOutAndForget}
          style={styles.signOut}
        />
      </AuthScreenContainer>

      <ConfirmModal
        confirmLabel="Xác nhận"
        icon="Cake"
        isBusy={isSaving}
        message={`Ngày sinh ${value} sẽ được lưu và không thể sửa lại.`}
        onCancel={() => setIsConfirmVisible(false)}
        onConfirm={handleConfirm}
        title="Xác nhận ngày sinh?"
        visible={isConfirmVisible}
      />

      {/* This screen sits outside the navigators, so the legal text opens in a modal. */}
      <Modal animationType="slide" onRequestClose={() => setOpenDoc(null)} visible={openDoc !== null}>
        {openDoc ? (
          <LegalScreen
            navigation={{ goBack: () => setOpenDoc(null) } as never}
            route={{ key: 'Legal', name: 'Legal', params: { doc: openDoc } } as never}
          />
        ) : null}
      </Modal>
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  fact: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  factText: {
    color: clayColors.textSecondary,
    flex: 1,
  },
  facts: {
    gap: 8,
    marginBottom: 20,
    marginTop: -4,
  },
  notice: {
    alignItems: 'flex-start',
    backgroundColor: clayColors.warningBg,
    borderColor: clayColors.warningBorder,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 24,
    padding: 12,
  },
  noticeText: {
    color: clayColors.warningInk,
    flex: 1,
  },
  signOut: {
    alignSelf: 'center',
    marginTop: 8,
  },
}));
