import { secureKeyValue } from '../../../services/secureKeyValue';

const ACCESS_TOKEN_KEY = 'mobile-social-network.auth.access-token';

export const authTokenStorage = {
  clear(): Promise<void> {
    return secureKeyValue.delete(ACCESS_TOKEN_KEY);
  },
  get(): Promise<string | null> {
    return secureKeyValue.get(ACCESS_TOKEN_KEY);
  },
  save(accessToken: string): Promise<void> {
    return secureKeyValue.set(ACCESS_TOKEN_KEY, accessToken);
  },
} as const;
