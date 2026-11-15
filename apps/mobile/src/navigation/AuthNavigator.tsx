import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';

import { ForgotPasswordScreen } from '../features/auth/screens/ForgotPasswordScreen';
import { LoginScreen } from '../features/auth/screens/LoginScreen';
import { NewPasswordScreen } from '../features/auth/screens/NewPasswordScreen';
import { RegisterScreen } from '../features/auth/screens/RegisterScreen';
import { VerifyCodeScreen } from '../features/auth/screens/VerifyCodeScreen';
import { introStorage } from '../features/onboarding/introStorage';
import { IntroScreen } from '../features/onboarding/screens/IntroScreen';
import { LegalScreen } from '../features/settings/screens/LegalScreen';
import { useLayout } from '../theme/layout';
import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthNavigator() {
  // null while the "intro already seen" flag is being read from storage.
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);

  useEffect(() => {
    void introStorage.hasSeen().then(setIntroSeen);
  }, []);

  const { isDesktop } = useLayout();

  if (introSeen === null) {
    return null;
  }

  return (
    <Stack.Navigator
      // Desktop web skips the swipe-through intro: the sign-in page shows the product itself.
      initialRouteName={introSeen || isDesktop ? 'Login' : 'Intro'}
      screenOptions={{ animation: 'slide_from_right', headerShown: false }}
    >
      <Stack.Screen name="Intro" component={IntroScreen} options={{ title: 'Giới thiệu' }} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Đăng nhập' }} />
      <Stack.Screen name="Register" component={RegisterScreen} options={{ title: 'Tạo tài khoản' }} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ title: 'Quên mật khẩu' }} />
      <Stack.Screen name="VerifyCode" component={VerifyCodeScreen} options={{ title: 'Nhập mã xác thực' }} />
      <Stack.Screen name="NewPassword" component={NewPasswordScreen} options={{ title: 'Mật khẩu mới' }} />
      <Stack.Screen name="Legal" component={LegalScreen} options={{ title: 'Điều khoản và chính sách' }} />
    </Stack.Navigator>
  );
}
