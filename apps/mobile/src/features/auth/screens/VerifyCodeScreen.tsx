import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';

import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import type { AuthStackParamList } from '../../../navigation/types';
import { clayColors } from '../../../theme/colors';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayRadii, claySpacing } from '../../../theme/spacing';
import { tabularNums } from '../../../theme/typography';
import { AuthLink } from '../components/AuthLink';
import { AuthScreenContainer } from '../components/AuthScreenContainer';
import { FormMessage } from '../components/FormMessage';
import { PrimaryButton } from '../components/PrimaryButton';
import { useOptionalAuthSession } from '../authSession';
import { useAuthSubmission } from '../hooks/useAuthSubmission';
import { authService } from '../services/authService';
import { passwordResetService } from '../services/passwordResetService';
import { validateVerificationCode } from '../validation';
import { themed } from '../../../theme/themed';

type VerifyCodeScreenProps = NativeStackScreenProps<AuthStackParamList, 'VerifyCode'>;

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) {
    return email;
  }
  const [local, domain] = parts;
  if (local.length <= 2) {
    return `${local[0] ?? ''}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyCodeScreen({ navigation, route }: VerifyCodeScreenProps) {
  const email = route.params?.email ?? '';
  const isEmailVerification = route.params?.mode === 'verifyEmail';
  // Second step of a two-factor sign-in: success swaps to the app by itself.
  const isTwoFactor = route.params?.mode === 'twoFactor';
  const challengeToken = route.params?.challengeToken ?? '';
  const backToLogin = isEmailVerification || isTwoFactor;
  const session = useOptionalAuthSession();
  const maskedEmail = maskEmail(email);

  const [code, setCode] = useState('');
  const codeRef = useRef('');
  const inputRef = useRef<TextInputInstance | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SECONDS);
  const [resendStatus, setResendStatus] = useState<string | null>(null);

  const { isSubmitting, reset, submit, submissionMessage, submissionTone } = useAuthSubmission();
  const hasError = Boolean(localError || submissionMessage);
  const shake = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  // A wrong or incomplete code nudges the boxes sideways once: the error is seen where the eyes are.
  useEffect(() => {
    if (!hasError || reducedMotion) {
      return;
    }

    Animated.sequence(
      [-6, 6, -4, 4, 0].map((toValue) =>
        Animated.timing(shake, { duration: 50, easing: clayMotion.easeOut, toValue, useNativeDriver: true }),
      ),
    ).start();
  }, [hasError, reducedMotion, shake]);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [countdown > 0]);

  // Arriving from Login with an unverified account: the old code has usually
  // expired, so request a fresh one right away.
  useEffect(() => {
    if (isEmailVerification && route.params?.resend) {
      void submit(() => authService.resendVerification(email));
    }
  }, []);

  const handleCodeChange = (text: string) => {
    const digitsOnly = text.replace(/\D/g, '').slice(0, 6);
    codeRef.current = digitsOnly;
    setCode(digitsOnly);
    if (localError) {
      setLocalError(null);
    }
    reset();
  };

  const handleVerify = async () => {
    const currentCode = codeRef.current;
    const validationError = validateVerificationCode(currentCode);
    if (validationError) {
      setLocalError(validationError);
      return;
    }

    setLocalError(null);
    reset();

    if (isTwoFactor && session) {
      await submit(() => session.completeTwoFactor(challengeToken, currentCode));
      return;
    }

    if (isEmailVerification) {
      const verified = await submit(async () => {
        await authService.verifyEmail(email, currentCode);
        return true;
      });

      if (verified) {
        navigation.navigate('Login', {
          email,
          message: 'Email đã được xác minh. Hãy đăng nhập để tiếp tục.',
        });
      }

      return;
    }

    const result = await submit(() => passwordResetService.verifyResetCode(email, currentCode));
    if (result?.success) {
      navigation.navigate('NewPassword', { code: currentCode, email });
    }
  };

  const handleResend = async () => {
    if (countdown > 0 || isSubmitting) {
      return;
    }

    setLocalError(null);
    setResendStatus(null);
    reset();

    const result = await submit(async () => {
      if (isTwoFactor) {
        await authService.resendTwoFactor(challengeToken);
        return { success: true };
      }

      if (isEmailVerification) {
        await authService.resendVerification(email);
        return { success: true };
      }

      return passwordResetService.requestResetCode(email);
    });
    if (result?.success) {
      setCountdown(RESEND_COOLDOWN_SECONDS);
      setResendStatus('Đã gửi mã mới tới email của bạn.');
    }
  };

  const isVerifyDisabled = code.length < 6 || isSubmitting;

  return (
    <AuthScreenContainer
      back={{
        label: backToLogin ? 'Đăng nhập' : 'Quên mật khẩu',
        onPress: () => navigation.navigate(backToLogin ? 'Login' : 'ForgotPassword'),
      }}
      footerActionLabel="Đăng nhập"
      icon={isTwoFactor ? 'ShieldCheck' : 'PaperPlaneTilt'}
      footerPrompt={
        isTwoFactor ? 'Dùng tài khoản khác?' : isEmailVerification ? 'Đã xác minh rồi?' : 'Đã nhớ mật khẩu?'
      }
      onFooterAction={() => navigation.navigate('Login')}
      step={backToLogin ? undefined : { current: 2, total: 3 }}
      subtitle={
        isTwoFactor
          ? `Tài khoản này bật xác thực hai lớp. Nhập mã gồm 6 chữ số vừa gửi tới ${maskedEmail} để hoàn tất đăng nhập.`
          : `Nhập mã gồm 6 chữ số vừa gửi tới ${maskedEmail}.`
      }
      title={isTwoFactor ? 'Xác thực hai lớp' : isEmailVerification ? 'Xác minh email' : 'Nhập mã xác minh'}
    >
      <Pressable
        accessibilityLabel="Verification code"
        accessibilityRole="none"
        onPress={() => inputRef.current?.focus()}
        style={styles.codeContainer}
      >
        <TextInput
          accessibilityLabel="Verification code input"
          autoFocus
          caretHidden
          autoComplete="one-time-code"
          keyboardType="number-pad"
          onBlur={() => setIsFocused(false)}
          onChangeText={handleCodeChange}
          onFocus={() => setIsFocused(true)}
          onSubmitEditing={handleVerify}
          ref={inputRef}
          returnKeyType="done"
          style={styles.hiddenInput}
          textContentType="oneTimeCode"
          value={code}
        />
        <Animated.View pointerEvents="none" style={[styles.boxesRow, { transform: [{ translateX: shake }] }]}>
          {[0, 1, 2, 3, 4, 5].map((index) => {
            const digit = code[index] ?? '';
            const isActive = isFocused && index === code.length;

            return (
              <View
                key={index}
                style={[
                  styles.digitBox,
                  isActive ? styles.digitBoxActive : undefined,
                  hasError ? styles.digitBoxError : undefined,
                ]}
              >
                <ClayText style={styles.digitText} variant="title">
                  {digit}
                </ClayText>
              </View>
            );
          })}
        </Animated.View>
      </Pressable>

      {localError ? (
        // An icon beside the words, as in every field: colour is not the only sign of an error.
        <View style={styles.errorRow}>
          <ClayIcon color={clayColors.error} name="WarningCircle" size={16} />
          <ClayText accessibilityLiveRegion="polite" style={styles.errorText} variant="caption">
            {localError}
          </ClayText>
        </View>
      ) : null}

      <FormMessage
        message={submissionMessage ?? resendStatus}
        tone={submissionMessage ? submissionTone : 'info'}
      />

      <PrimaryButton
        accessibilityLabel="Verify code"
        disabled={isVerifyDisabled}
        isLoading={isSubmitting}
        label="Xác minh"
        onPress={handleVerify}
      />

      <View style={styles.resendRow}>
        <ClayText style={styles.resendPrompt} variant="body">
          Không nhận được mã?
        </ClayText>
        <AuthLink
          accessibilityLabel="Resend code"
          color={countdown > 0 ? clayColors.caption : clayColors.primaryInk}
          disabled={countdown > 0 || isSubmitting}
          label={countdown > 0 ? `Gửi lại mã sau ${countdown} giây` : 'Gửi lại mã'}
          onPress={handleResend}
          textStyle={tabularNums}
        />
      </View>
    </AuthScreenContainer>
  );
}

const styles = themed(() => StyleSheet.create({
  boxesRow: {
    flexDirection: 'row',
    gap: claySpacing.sm,
    width: '100%',
  },
  codeContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: claySpacing.base,
    position: 'relative',
    width: '100%',
  },
  // Six boxes share the width with one gap; the box with the caret takes the selected edge.
  digitBox: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderColor: clayColors.control,
    borderRadius: clayRadii.control,
    borderWidth: 1,
    flex: 1,
    height: 56,
    justifyContent: 'center',
  },
  // The same focus as a text field: the brand edge and a soft ring of its tint.
  digitBoxActive: {
    borderColor: clayColors.primary,
    boxShadow: `0px 0px 0px 3px ${clayColors.primaryTrack}`,
  },
  digitBoxError: {
    borderColor: clayColors.error,
  },
  digitText: {
    ...tabularNums,
    textAlign: 'center',
  },
  errorRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 6,
    marginBottom: claySpacing.base,
    marginTop: -claySpacing.sm,
  },
  errorText: {
    color: clayColors.error,
    flex: 1,
  },
  hiddenInput: {
    height: '100%',
    opacity: 0.01,
    position: 'absolute',
    width: '100%',
    zIndex: 1,
  },
  resendPrompt: {
    color: clayColors.textSecondary,
  },
  resendRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    justifyContent: 'center',
    marginTop: claySpacing.sm,
  },

}));
