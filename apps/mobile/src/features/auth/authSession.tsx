import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { showToast } from '../../components/common/toast';
import { USE_MOCK_API } from '../../config/runtime';
import { ApiError } from '../../services/apiError';
import { followApi } from '../../services/followApi';
import { setUnauthorizedHandler } from '../../services/httpClient';
import { feedEvents } from '../feed/feedEvents';
import {
  notificationSocket,
  type PostModeratedPayload,
} from '../notifications/services/notificationSocket';
import { pushService } from '../notifications/services/pushService';
import { authService, type AuthUser } from './services/authService';
import { authTokenStorage } from './services/authTokenStorage';
import { googleSignIn } from './services/googleSignIn';
import type { LoginFormValues, RegisterFormValues } from './validation';

type AuthSession = {
  accessToken: string;
  user: AuthUser;
};

type AuthSessionContextValue = {
  /** The current access token, or null when signed out. */
  accessToken: string | null;
  /** Second step of a two-factor sign-in: the emailed code. Signs in on success. */
  completeTwoFactor: (challengeToken: string, code: string) => Promise<void>;
  /** Swap in the token the server issued after a password change (the old one is revoked). */
  replaceAccessToken: (accessToken: string) => Promise<void>;
  /** Whether the initial session restore has completed. */
  isBootstrapping: boolean;
  /** Convenience boolean – true when a valid session exists. */
  isAuthenticated: boolean;
  /**
   * Register a new account.
   * On success the user is NOT auto-signed-in; the caller should navigate to
   * the Login screen so the user confirms their credentials.
   */
  register: (values: RegisterFormValues) => Promise<AuthUser>;
  /**
   * Sign in with email + password. Persists the token in SecureStore.
   * Throws `TwoFactorRequiredError` when the account asks for an emailed code first.
   */
  signIn: (values: LoginFormValues) => Promise<void>;
  /** Sign in with Google idToken. Persists the token in SecureStore. */
  signInWithGoogle: () => Promise<void>;
  /** Sign out: calls the API, clears storage and resets state. */
  signOut: () => Promise<void>;
  /** Merge profile changes (name, avatar, onboarding...) into the signed-in user. */
  updateUser: (changes: Partial<AuthUser>) => void;
  /** The authenticated user profile, or null when signed out. */
  user: AuthUser | null;
};

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);
const SESSION_BOOTSTRAP_TIMEOUT_MS = 5_000;

// Mock mode bypasses login and jumps straight to MainTabNavigator for UI testing.
// EXPO_PUBLIC_MOCK_SIGNED_OUT=true keeps mock data but starts signed out, to see the auth screens.
export const BYPASS_AUTH_FOR_TESTING = USE_MOCK_API && process.env.EXPO_PUBLIC_MOCK_SIGNED_OUT !== 'true';

const MOCK_TEST_USER: AuthUser = {
  avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=160&h=160&fit=crop&crop=face',
  bio: 'Lập trình viên mobile, React Native và Expo',
  displayName: 'Nguyễn Nhật Luân',
  email: 'luan@mobilesocial.vn',
  id: 'user-001',
  username: 'nhatluan',
};

export function AuthSessionProvider({ children }: PropsWithChildren) {
  const [isBootstrapping, setIsBootstrapping] = useState(!BYPASS_AUTH_FOR_TESTING);
  const [session, setSession] = useState<AuthSession | null>(
    BYPASS_AUTH_FOR_TESTING
      ? { accessToken: 'mock-test-access-token', user: MOCK_TEST_USER }
      : null,
  );

  const clearSession = useCallback(async () => {
    await authTokenStorage.clear();
    setSession(null);
  }, []);

  // An expired or rejected JWT sends the user back to Login instead of
  // leaving every screen failing silently.
  useEffect(() => {
    if (BYPASS_AUTH_FOR_TESTING) {
      return;
    }

    setUnauthorizedHandler(() => {
      setSession(null);
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  // Per-session resources: cached follow state and the realtime channel.
  const sessionAccessToken = session?.accessToken ?? null;

  useEffect(() => {
    if (BYPASS_AUTH_FOR_TESTING || !sessionAccessToken) {
      return;
    }

    followApi.clearCache();
    notificationSocket.connect(sessionAccessToken);
    const unsubscribeModerated = notificationSocket.on<PostModeratedPayload>(
      'post:moderated',
      (payload) => {
        if (
          !payload?.postId ||
          (payload.moderationStatus !== 'APPROVED' &&
            payload.moderationStatus !== 'PENDING' &&
            payload.moderationStatus !== 'REJECTED')
        ) {
          return;
        }

        feedEvents.emitPostModerated({
          moderationReason: payload.moderationReason ?? null,
          moderationStatus: payload.moderationStatus,
          postId: payload.postId,
        });

        if (payload.moderationStatus === 'REJECTED') {
          const reason = payload.moderationReason?.trim();
          showToast(
            reason
              ? `Bài viết không được phê duyệt: ${reason}`
              : 'Bài viết của bạn không được phê duyệt hiển thị.',
            'error',
          );
        }
      },
    );
    void pushService.register();

    return () => {
      unsubscribeModerated();
      notificationSocket.disconnect();
      followApi.clearCache();
    };
  }, [sessionAccessToken]);

  const finishSignIn = useCallback(async (accessToken: string) => {
    await authTokenStorage.save(accessToken);

    try {
      const user = await authService.getCurrentUser(accessToken);

      setSession({
        accessToken,
        user,
      });
    } catch (error) {
      try {
        await authTokenStorage.clear();
      } catch {
        // Keep the original API error for the form to display.
      }

      setSession(null);
      throw error;
    }
  }, []);

  const signIn = useCallback(
    async (values: LoginFormValues) => {
      const loginResult = await authService.login(values);
      await finishSignIn(loginResult.accessToken);
    },
    [finishSignIn],
  );

  const signInWithGoogle = useCallback(async () => {
    const { idToken } = await googleSignIn.signIn();
    const loginResult = await authService.loginWithGoogle(idToken);
    await finishSignIn(loginResult.accessToken);
  }, [finishSignIn]);

  const completeTwoFactor = useCallback(async (challengeToken: string, code: string) => {
    // The verify response carries the same user as /users/me, so no second request.
    const { accessToken, user } = await authService.verifyTwoFactor(challengeToken, code);

    await authTokenStorage.save(accessToken);
    setSession({ accessToken, user });
  }, []);

  const replaceAccessToken = useCallback(async (accessToken: string) => {
    await authTokenStorage.save(accessToken);
    setSession((current) => (current ? { ...current, accessToken } : current));
  }, []);

  const updateUser = useCallback((changes: Partial<AuthUser>) => {
    setSession((current) =>
      current ? { ...current, user: { ...current.user, ...changes } } : current,
    );
  }, []);

  const register = useCallback(async (values: RegisterFormValues): Promise<AuthUser> => {
    return authService.register(values);
  }, []);

  const signOut = useCallback(async () => {
    if (!session) {
      return;
    }

    // While the token is still valid: stop pushes to this device for this account.
    await pushService.unregister();

    try {
      await authService.logout(session.accessToken);
    } catch (error) {
      if (!(error instanceof ApiError && error.kind === 'unauthorized')) {
        throw error;
      }
    }

    try {
      await googleSignIn.signOut();
    } catch {
      // Best-effort cleanup, ignore error
    }

    await clearSession();
  }, [clearSession, session]);

  useEffect(() => {
    if (BYPASS_AUTH_FOR_TESTING) {
      setIsBootstrapping(false);
      return;
    }

    let isMounted = true;
    let didTimeout = false;
    const bootstrapController = new AbortController();
    const bootstrapTimeoutId = setTimeout(() => {
      didTimeout = true;
      bootstrapController.abort();

      if (isMounted) {
        setIsBootstrapping(false);
      }
    }, SESSION_BOOTSTRAP_TIMEOUT_MS);

    const restoreSession = async () => {
      try {
        const accessToken = await authTokenStorage.get();

        if (didTimeout || !accessToken) {
          return;
        }

        const user = await authService.getCurrentUser(accessToken, {
          signal: bootstrapController.signal,
          timeoutMs: SESSION_BOOTSTRAP_TIMEOUT_MS,
        });

        if (isMounted && !didTimeout) {
          setSession({ accessToken, user });
        }
      } catch (error) {
        if (error instanceof ApiError && error.kind === 'unauthorized') {
          try {
            await authTokenStorage.clear();
          } catch {
            // A future app launch can retry clearing an expired token.
          }
        }
      } finally {
        clearTimeout(bootstrapTimeoutId);

        if (isMounted && !didTimeout) {
          setIsBootstrapping(false);
        }
      }
    };

    void restoreSession();

    return () => {
      isMounted = false;
      didTimeout = true;
      clearTimeout(bootstrapTimeoutId);
      bootstrapController.abort();
    };
  }, []);

  const value = useMemo<AuthSessionContextValue>(
    () => ({
      accessToken: session?.accessToken ?? null,
      completeTwoFactor,
      isAuthenticated: session !== null,
      isBootstrapping,
      register,
      replaceAccessToken,
      signIn,
      signInWithGoogle,
      signOut,
      updateUser,
      user: session?.user ?? null,
    }),
    [
      completeTwoFactor,
      isBootstrapping,
      register,
      replaceAccessToken,
      session,
      signIn,
      signInWithGoogle,
      signOut,
      updateUser,
    ],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionContextValue {
  const context = useContext(AuthSessionContext);

  if (!context) {
    throw new Error('useAuthSession must be used inside AuthSessionProvider.');
  }

  return context;
}

/** Same as useAuthSession, but null outside the provider (screens rendered alone in tests). */
export function useOptionalAuthSession(): AuthSessionContextValue | null {
  return useContext(AuthSessionContext);
}
