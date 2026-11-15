import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  BeVietnamPro_400Regular,
  BeVietnamPro_400Regular_Italic,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
} from '@expo-google-fonts/be-vietnam-pro';

import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastHost } from './components/common/toast';
import { AuthSessionProvider, useAuthSession } from './features/auth/authSession';
import { SplashScreen } from './features/auth/screens/SplashScreen';
import { linking, navigationRef } from './navigation/navigationRef';
import { RootNavigator } from './navigation/RootNavigator';
import { publishActiveRoute } from './navigation/routeStore';
import { clayColors } from './theme/colors';
import { installWebGlobalStyles } from './theme/webGlobalStyles';
import { themed } from './theme/themed';
import { useThemeName } from './theme/themeStore';

installWebGlobalStyles();

function AppContent() {
  const [fontsLoaded] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_400Regular_Italic,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
  });
  const { isBootstrapping } = useAuthSession();
  const theme = useThemeName();
  // A theme change remounts the tree below (style sheets are per theme and memoised rows would
  // keep the old colours). The navigation state is handed to the new container, so the user
  // stays on the same screen; the session lives above and is untouched.
  const initialState = useMemo(
    () => (navigationRef.isReady() ? navigationRef.getRootState() : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme],
  );
  // Screens sit on the app canvas while they animate; the default white flashes between them.
  const navigationTheme = useMemo(() => {
    const base = theme === 'dark' ? DarkTheme : DefaultTheme;

    return {
      ...base,
      colors: {
        ...base.colors,
        background: clayColors.canvas,
        border: clayColors.border,
        card: clayColors.surface,
        text: clayColors.text,
      },
    };
  }, [theme]);

  useEffect(installWebGlobalStyles, [theme]);

  if (isBootstrapping || !fontsLoaded) {
    return <SplashScreen key={theme} />;
  }

  return (
    <View key={theme} style={styles.frame}>
      <NavigationContainer
        documentTitle={documentTitle}
        initialState={initialState}
        linking={linking}
        onReady={publishActiveRoute}
        onStateChange={publishActiveRoute}
        ref={navigationRef}
        theme={navigationTheme}
      >
        <RootNavigator />
      </NavigationContainer>
    </View>
  );
}

// Browser tab title on the web build: the screen's title, then the product.
const documentTitle = {
  formatter: (options?: { title?: string }) =>
    options?.title ? `${options.title} · Clover` : 'Clover',
};

export default function App() {
  const theme = useThemeName();

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AuthSessionProvider>
          <AppContent />
        </AuthSessionProvider>
        <ToastHost key={theme} />
      </ErrorBoundary>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
    </SafeAreaProvider>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    frame: { backgroundColor: clayColors.canvas, flex: 1 },
  }),
);
