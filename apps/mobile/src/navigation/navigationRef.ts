import {
  createNavigationContainerRef,
  getPathFromState,
  type LinkingOptions,
} from '@react-navigation/native';

import type { MainStackParamList } from './types';

/** Lets code outside the React tree (push notification taps) navigate. */
export const navigationRef = createNavigationContainerRef<MainStackParamList>();

/**
 * Links copied from the share sheet: `mobilesocial://p/<postId>` and
 * `mobilesocial://u/<userId>`. The scheme is declared in app.json.
 * The other paths give each screen its own address on the web build.
 */
export const linking: LinkingOptions<MainStackParamList> = {
  config: {
    // A page opened by its address (e.g. /settings/password) gets the tabs under it, so Back works.
    initialRouteName: 'Tabs',
    screens: {
      Tabs: {
        screens: { Home: '', Search: 'search', Create: 'create', Messages: 'messages', Profile: 'me' },
      },
      PostDetail: 'p/:postId',
      UserProfile: 'u/:userId',
      FollowList: 'u/:userId/:type',
      Notifications: 'notifications',
      SavedPosts: 'saved',
      Settings: 'settings',
      ChangePassword: 'settings/password',
      BlockedUsers: 'settings/blocked',
      MutedUsers: 'settings/muted',
      AnonymousMessages: 'settings/anonymous',
      DeleteAccount: 'settings/delete',
      TwoFactor: 'settings/2fa',
      Legal: 'legal/:doc',
      FollowRequests: 'follow-requests',
      NewMessage: 'messages/new',
    },
  },
  // A screen without a path above shows as its route name with every param in the query
  // (`/VerifyCode?email=…&challengeToken=…`, `/NewPassword?code=…`): keep those out of the
  // address bar and browser history. Such a URL never parses back, so nothing is lost.
  getPathFromState: (state, options) => stripUnlinkedQuery(getPathFromState(state, options)),
  prefixes: ['mobilesocial://'],
};

/** Configured paths are lowercase; an unconfigured route shows its PascalCase name. */
export function stripUnlinkedQuery(path: string): string {
  return /^\/[A-Z][^/?]*\?/.test(path) ? path.slice(0, path.indexOf('?')) : path;
}
