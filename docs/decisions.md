# Technical Decisions

## DEC-001 - Use feature-based organization for Mobile source

Date: 2026-09-13

Status: Accepted

### Context

The Mobile MVP contains several domains, including authentication, feed, posts, profile, search, and notifications. The project needs a structure that lets Dev A add each domain without concentrating all logic in one screen or file.

### Decision

Organize Mobile source under `apps/mobile/src/features/` by product feature, while keeping reusable UI, services, navigation, and shared types in application-wide directories.

### Reason

This matches the requested Mobile ownership boundaries and keeps feature-specific UI close to its feature while avoiding duplicated shared code.

### Consequences

- New feature behavior should be added to the relevant feature directory.
- Reusable components should not be placed inside an unrelated feature.
- The structure does not prescribe a framework or dependency until the Mobile toolchain is confirmed.

### Related Files

- `apps/mobile/src/`
- `apps/mobile/README.md`
- `docs/summary.md`

## DEC-002 - Use React Native + Expo + TypeScript for Mobile

Date: 2026-09-13

Status: Accepted

### Context

Phase 1 confirmed that the repository had no runnable Mobile application. The MVP has a four-week delivery window, targets Android, and needs a maintainable Mobile structure without custom native requirements or navigation work during bootstrap.

### Decision

Use a managed React Native application with Expo SDK 57 and TypeScript in `apps/mobile/`. Use pnpm 12.4.1 through Corepack for Mobile dependencies. Start from Expo's blank TypeScript shape with a thin `index.ts` entry point and a foundation component in `src/App.tsx`.

### Reason

Expo reduces initial Android setup work while retaining React Native and TypeScript for the planned Mobile architecture. The blank template avoids introducing navigation before Phase 2.

### Consequences

- Native Android and iOS folders are not committed during this managed Expo bootstrap.
- The application can be started with Expo and validated through TypeScript and Android JavaScript bundle export.
- Future non-secret API configuration will use Expo's `EXPO_PUBLIC_` environment-variable convention only after an API contract is agreed.
- Authentication, navigation, and API integration remain out of scope for this phase.

### Related Files

- `apps/mobile/package.json`
- `apps/mobile/app.json`
- `apps/mobile/index.ts`
- `apps/mobile/src/App.tsx`
- `apps/mobile/tsconfig.json`
- `apps/mobile/pnpm-lock.yaml`

## DEC-003 - Use React Navigation for Mobile navigation

Date: 2026-09-13

Status: Accepted

### Context

Phase 2 needs a typed Mobile navigation foundation that supports future authentication state switching and the five MVP top-level destinations without building product behavior or introducing a routing framework beyond the application's needs.

### Decision

Use React Navigation 7 in `apps/mobile/`: `@react-navigation/native` for the navigation container, `@react-navigation/native-stack` for Splash/Login/Register, and `@react-navigation/bottom-tabs` for Home/Search/Create/Notifications/Profile. Keep route parameter lists centralized in `src/navigation/types.ts`.

### Reason

React Navigation supports the managed Expo application and provides the native stack and bottom-tab primitives required by the agreed navigation hierarchy. It avoids an unnecessary filesystem router, global state library, icon dependency, or UI framework.

### Consequences

- `App.tsx` remains a small composition root rather than holding route configuration.
- The temporary root navigation mode is isolated in `RootNavigator` and must be replaced by real session bootstrap in Phase 5.
- Placeholder screens remain feature-owned until their relevant product phases add behavior.
- Navigation routes without parameters use `undefined`; future parameters should be added only when a confirmed feature requires them.

### Related Files

- `apps/mobile/src/App.tsx`
- `apps/mobile/src/navigation/`
- `apps/mobile/src/features/*/screens/`
- `apps/mobile/package.json`

## DEC-004 - Use a minimal fetch-based Mobile HTTP boundary until Auth contracts are confirmed

Date: 2026-09-14

Status: Accepted

### Context

Phase 4 needs a reusable Mobile networking foundation, but this repository contains no confirmed Register, Login, or Logout method, URL, request/response shape, error contract, or token/session field. The application must be ready for integration without teaching screens speculative backend details.

### Decision

Use Expo's public `EXPO_PUBLIC_API_BASE_URL` convention through `src/config/api.ts`, a small shared JSON client built on the platform `fetch`, and normalized Mobile transport error categories. Keep Register, Login, and Logout behind a feature-owned Auth service that performs no request until Dev B confirms the contract.

### Reason

This avoids an unnecessary HTTP dependency while giving future Auth integration one place for base-URL, JSON, and basic transport-error handling. It keeps raw requests and backend shapes out of screens without inventing endpoints, response fields, or token behavior.

### Consequences

- Screens retain local validation and delegate valid submissions to the Auth service boundary.
- The service must map only confirmed API fields and call the shared client when a contract exists.
- Missing configuration, network failures, HTTP 401 responses, server responses, and unknown failures can be represented consistently on Mobile.
- Session persistence and authenticated navigation remain Phase 5 responsibilities.

### Related Files

- `apps/mobile/src/config/api.ts`
- `apps/mobile/src/services/apiError.ts`
- `apps/mobile/src/services/httpClient.ts`
- `apps/mobile/src/features/auth/services/authService.ts`

## DEC-005 - Prefer Expo LAN development with a documented tunnel fallback

Date: 2026-09-14

Status: Accepted

### Context

The Mobile app is developed and manually tested with BlueStacks and Expo Go SDK 57. LAN has worked reliably for local testing, while Expo tunnel has also worked but can disconnect intermittently. The project already has the Expo-compatible `@expo/ngrok` package installed locally to support tunnel transport.

### Decision

Use `expo start --lan` as the documented default development workflow. Keep `expo start --tunnel` as a fallback through the development-only `@expo/ngrok` dependency, exposed by simple `start:lan` and `start:tunnel` package scripts.

### Reason

LAN is the preferred local transport. Retaining the verified tunnel fallback gives developers a documented option when LAN discovery or routing is unavailable, without adding an application runtime dependency or platform automation.

### Consequences

- `@expo/ngrok` is intentionally tracked as a Mobile dev dependency and lockfile entry.
- Developers should use tunnel only when LAN is unavailable and should expect intermittent tunnel disconnects.
- BlueStacks-specific environment workarounds are documented as machine-local troubleshooting rather than committed system configuration.
- Expo Go APK downloads remain ignored local artifacts.

### Related Files

- `apps/mobile/package.json`
- `apps/mobile/pnpm-lock.yaml`
- `apps/mobile/README.md`
- `.gitignore`

## DEC-006 - Configure the Backend with NestJS, Prisma 7, and Supabase connection roles

Date: 2026-09-16

Status: Accepted

### Context

The shared Backend/Supabase guide requires a NestJS backend using Prisma with one Supabase development database. The repository had no Backend package or connection configuration.

### Decision

Create `apps/api/` as an independent pnpm package. Use NestJS configuration to read an untracked `.env`; use `DATABASE_URL` through one global `PrismaService` at runtime and `DIRECT_URL` only through `prisma.config.ts` for Prisma CLI commands. Start with no models or migrations.

### Consequences

- Secrets remain local and `.env.example` contains placeholders only.
- Database schema work requires Dev B approval and a new Prisma migration; direct Dashboard edits and `prisma db push` remain prohibited for the shared database.
- API contracts, Auth behavior, and Mobile integration remain pending; this configuration adds none of them.

### Related Files

- `apps/api/`
- `BACKEND_SUPABASE_COLLAB_GUIDE.md`
- `docs/api-contract.md`

## DEC-007 - Establish the initial User schema without a database migration

Date: 2026-09-16

Status: Accepted

### Context

The MVP needs a stable identity model before Auth and social-feature models can be designed. The repository has a confirmed Prisma/Supabase connection but no database model.

### Decision

Define the initial Prisma `User` model with a UUID primary key, unique `username` and `email`, required `passwordHash`, optional profile fields (`displayName`, `avatarUrl`, `bio`), and creation/update timestamps. Do not create or apply a migration in this change.

### Consequences

- The model is only local schema source until Dev B creates a new migration.
- Later Auth endpoints must never return `passwordHash`.
- Future `Post`, `Follow`, `Like`, `Comment`, and `Notification` models will reference `User` in later, separately reviewed schema changes.

### Related Files

- `apps/api/prisma/schema.prisma`
- `docs/api-contract.md`

## DEC-008 - Persist the Mobile Auth session with Expo SecureStore

Date: 2026-09-21

Status: Accepted

### Context

The confirmed Week 1 Backend contract returns a JWT access token from Login and requires that token for Current User and Logout. Mobile needs to restore a valid session after an app restart without exposing the token to screens or adding a state-management library.

### Decision

Use the Expo-compatible `expo-secure-store` package to store only the access token. Keep session bootstrap, Login verification through `/users/me`, and Logout cleanup in the feature-owned `AuthSessionProvider` built with React Context. Retain the existing fetch-based HTTP client.

### Consequences

- The token is not hardcoded, committed, logged, or placed in React Navigation parameters.
- `App` renders `SplashScreen` before mounting a navigator while token validation is pending; `RootNavigator` chooses the authenticated or unauthenticated branch only after that work completes.
- Screens receive the authenticated user and actions through the Auth feature context; no new global state-management library is required.
- A future refresh-token or server-side revocation contract needs a reviewed update to this decision and the Auth service.

### Related Files

- `apps/mobile/package.json`
- `apps/mobile/src/features/auth/authSession.tsx`
- `apps/mobile/src/features/auth/services/authTokenStorage.ts`
- `apps/mobile/src/features/auth/services/authService.ts`

## DEC-009 - Render session Splash outside Mobile navigators

Date: 2026-09-21

Status: Accepted

### Context

The first session-bootstrap implementation reused `AuthNavigator` while changing its `initialRouteName` from Splash to Login. React Navigation treats `initialRouteName` as the route for the navigator's first load, so completing bootstrap did not replace the navigator's already-active Splash route.

### Decision

Render `SplashScreen` directly from `App` while `AuthSessionProvider` is bootstrapping. Mount `NavigationContainer` and `RootNavigator` only after bootstrap finishes. Keep `AuthNavigator` focused on Login and Register with a static Login initial route.

### Reason

This follows the React Navigation authentication-flow guidance to render Splash before navigators and avoids using an initialization-only navigator prop as mutable application state.

### Consequences

- A completed or timed-out session bootstrap always mounts the unauthenticated navigator at Login when no user is available.
- Splash is not a navigable Auth stack route and does not retain stale navigation state.
- Login, Logout, and authenticated tab transitions continue to switch complete navigator branches based on session state.

### Related Files

- `apps/mobile/src/App.tsx`
- `apps/mobile/src/navigation/RootNavigator.tsx`
- `apps/mobile/src/navigation/AuthNavigator.tsx`
- `apps/mobile/src/navigation/types.ts`

## DEC-010 - Establish Claymorphism Foundation (Deep Pink & Vanilla)

Date: 2026-09-30

Status: Accepted

### Context

The mobile application interface is being restyled to a soft, tactile Claymorphism aesthetic (deep pink brand accents + soothing vanilla backgrounds). The design requires strict WCAG AA contrast compliance, zero usage of pure `#FFFFFF` / `#000000` for background/text, reliable 3D shadows on React Native 0.86 with Android fallbacks, Nunito typography, and unified icon/emoji systems.

### Decision

1. Established centralized theme tokens under `src/theme/`:
   - `colors.ts`: canvas `#F5E8D5`, surface `#FBEFDD`, surfaceHigh `#FFF5E6`, surfaceWell `#EFDFC9`, primary `#CC2F6E`, primaryPressed `#A82459`, primarySoft `#F6CADB`, onPrimary `#FFF5E6`, text `#4A2A35`, textSecondary `#6E4B57`, border `#E6D2BA`, liked `#E0457B`, saved `#E3A02E`, success `#4E9F7D`, error `#C8413B`, errorBg `#F8D9D3`.
   - Tuned caption token from `#85606C` to `#7E5763` to ensure WCAG AA >= 4.5:1 on canvas `#F5E8D5` (measured 4.72:1).
2. Provided dual-layer `boxShadow` with multi-platform fallback in `clay.ts`: outer soft dark shadow + top-left light shadow, with inner highlight simulated via top-lip border for consistent appearance on Android and BlueStacks.
3. Created presentation primitives in `src/components/ui/`: `ClaySurface`, `ClayButton`, `ClayInput`, and `ClayText`. All buttons enforce `minTouchTarget >= 44px` and mandatory `accessibilityLabel`.
4. Centralized icons in `ClayIcon` (wrapping `phosphor-react-native`) and 3D emojis in `ClayEmoji` with PNG assets sourced from Microsoft Fluent UI Emoji repository (MIT License, https://github.com/microsoft/fluentui-emoji).
5. Retargeted all six feature theme files (`authTheme.ts`, `commentTheme.ts`, `feedTheme.ts`, `notificationsTheme.ts`, `profileTheme.ts`, `searchTheme.ts`) to central theme tokens while strictly preserving all existing exported identifiers.

### Consequences

- All UI components inherit consistent clay elevation, colors, and typography.
- Existing business logic and services remain 100% untouched.
- Screen imports of existing theme files continue to function without breakage.

### Related Files

- `apps/mobile/src/theme/*`
- `apps/mobile/src/components/ui/*`
- `apps/mobile/src/components/icons/*`
- `apps/mobile/src/features/*/`
- `apps/mobile/src/App.tsx`

## DEC-011 - Floating Clay Pill Tab Bar & Synchronized Screen Headers

Date: 2026-09-30

Status: Accepted

### Context

The application navigation chrome previously used default React Navigation styling: a native unstyled bottom tab bar without icons, and a default native header on Home while all other screens hid the header. The Claymorphism restyle requires an organic, floating pill tab bar with Phosphor icons, a raised center action button, and cohesive screen headers.

### Decision

1. Created `ClayTabBar.tsx` implementing a floating `ClaySurface` pill (`borderRadius: 999`, bottom inset via `useSafeAreaInsets()`).
2. Configured Phosphor icons for each tab: `House` (Home), `MagnifyingGlass` (Search), `Plus` (Create), `Bell` (Notifications), and `User` (Profile). Inactive tabs use `duotone` weight with caption color; active tabs use `fill` weight with primary pink color.
3. Designed the center Create tab as an elevated circular button (`54x54`, `ClaySurface` raisedPrimary with `Plus` icon) for clear visual hierarchy.
4. Set `headerShown: false` globally on `MainTabNavigator` and integrated a synchronized custom Clay header in `HomeScreen` with `ClayText` title, safe-area top inset, and vanilla background matching Search and Notifications.

### Consequences

- Tab bar floats gracefully across different screen aspect ratios and gesture navigation bars.
- Home header layout is visually unified with all other tabs.

### Related Files

- `apps/mobile/src/navigation/ClayTabBar.tsx`
- `apps/mobile/src/navigation/MainTabNavigator.tsx`
- `apps/mobile/src/features/feed/screens/HomeScreen.tsx`

## DEC-012 - Claymorphism Feed & Post Presentation

Date: 2026-09-30

Status: Accepted

### Context

Feed posts in `PostCard` previously used standard card styling with hardcoded black drop shadows, Unicode characters (`♥`, `♡`, `💬`, `↗`, `★`, `☆`, `•••`) for interactive actions, and system fonts. The feed empty state rendered an unstyled Unicode emoji `📭`.

### Decision

1. Converted `PostCard` to use a `ClaySurface` card container (`borderRadius: 28`) on a soft vanilla background.
2. Sourced action icons exclusively from `ClayIcon` with Phosphor primitives (`Heart`, `ChatCircle`, `ShareNetwork`, `BookmarkSimple`, `DotsThree`). Active like/bookmark states toggle between `fill` and `duotone` weights with custom semantic tokens (`liked` `#E0457B`, `saved` `#E3A02E`).
3. Replaced raw Unicode `📭` in `FeedEmptyState` with `ClayEmoji` rendering the 3D Fluent `sparkles_3d.png` asset.
4. Enforced >= 44px accessible touch areas and explicit accessibility labels on all post action buttons.

### Consequences

- Eliminates all Unicode/emoji character icons from the feed.
- Action row provides tactile spring feedback while keeping feed data logic, like toggling, and comment navigation intact.

### Related Files

- `apps/mobile/src/features/feed/components/PostCard.tsx`
- `apps/mobile/src/features/feed/components/FeedEmptyState.tsx`
- `apps/mobile/src/features/feed/screens/HomeScreen.tsx`

## DEC-013 - Claymorphism Create Post & Comment System Presentation

Date: 2026-09-30

Status: Accepted

### Context

Creating posts and viewing/adding comments previously used unstyled text inputs, raw Unicode characters (`✕`, `🖼`, `↑`, `💬`, `♥`, `♡`), and generic modal backgrounds. They required restyling into inset clay wells and raised clay sheets with Phosphor iconography.

### Decision

1. In `CreateScreen`, wrapped the text input in an inset `ClaySurface` (`surfaceWell` background with reversed inner shadows), replaced toolbar icons with Phosphor `Image` and `X`, and modernized the submit button with `ClayButton`.
2. In `CommentModal`, styled the bottom sheet with `ClaySurface` modal variant, applied a warm dark berry backdrop (`rgba(74,42,53,0.45)`), restyled empty comments with 3D `speech_balloon_3d.png` via `ClayEmoji`, and used Phosphor `ArrowUp` for submission.
3. In `CommentItem`, replaced Unicode `♥`/`♡` with `ClayIcon name="Heart"`, integrated clay avatar halos, and set touch targets >= 44px.

### Consequences

- All interactive controls now provide tactile inset/raised depth while keeping event dispatching (`feedEvents.emit`), image picking, and comment mutations unchanged.

### Related Files

- `apps/mobile/src/features/post/screens/CreateScreen.tsx`
- `apps/mobile/src/features/comment/components/CommentModal.tsx`
- `apps/mobile/src/features/comment/components/CommentItem.tsx`

## DEC-014 - Claymorphism Search & Notifications System Presentation

Date: 2026-09-30

Status: Accepted

### Context

Search and Notifications screens featured generic flat gray styling, hardcoded hex values (`#EEF2F6`, `#E2E8F0`, `#3B82F6`, `#FFFFFF`), and raw Unicode characters for icons and states (`🔍`, `♥`, `💬`, `👤`, `✨`, `🔔`).

### Decision

1. In `SearchScreen`, upgraded the search field to an inset `ClaySurface` with Phosphor `MagnifyingGlass` and clear button `X`.
2. In `UserSearchCard`, converted avatar halos and follow buttons to `ClayButton` with >= 44px touch targets.
3. In `SearchSkeleton` and `NotificationSkeleton`, unified bone placeholders into warm vanilla/pink tokens (`surfaceWell` and `border`) with zero raw gray hexes.
4. In `SearchEmptyState` and `NotificationEmptyState`, replaced Unicode emojis with 3D Fluent `magnifying_glass`, `sparkles`, and `bell` assets via `ClayEmoji`.
5. In `NotificationItem`, replaced Unicode badges with Phosphor `Heart`, `ChatCircle`, and `User` through `ClayIcon`, converted unread rows to `surfaceUnread` (`surfaceHigh`), and styled the follow back button with >= 44px touch area.
6. In `NotificationsScreen`, added safe-area padding and 100px bottom clearance to prevent floating tab bar occlusion.

### Consequences

- Completely eliminates legacy hexes and Unicode icons across Search and Notifications.
- All touch targets comply with WCAG accessibility guidelines.

### Related Files

- `apps/mobile/src/features/search/screens/SearchScreen.tsx`
- `apps/mobile/src/features/search/components/UserSearchCard.tsx`
- `apps/mobile/src/features/search/components/SearchSkeleton.tsx`
- `apps/mobile/src/features/search/components/SearchEmptyState.tsx`
- `apps/mobile/src/features/notifications/screens/NotificationsScreen.tsx`
- `apps/mobile/src/features/notifications/components/NotificationItem.tsx`
- `apps/mobile/src/features/notifications/components/NotificationSkeleton.tsx`
- `apps/mobile/src/features/notifications/components/NotificationEmptyState.tsx`

## DEC-015 - Claymorphism Profile & Modals Presentation

Date: 2026-09-30

Status: Accepted

### Context

The Profile experience (`ProfileScreen`, `ProfileHeader`, `EditProfileModal`, `ProfileEmptyPosts`) utilized flat standard controls, unstyled inputs, raw Unicode emojis (`✍️`), and lacked proper clearance for the floating pill tab bar.

### Decision

1. In `ProfileHeader`, enclosed the 96px avatar with a 3-layer clay halo, converted the stats bar into a raised `ClaySurface`, and replaced buttons with `ClayButton` ensuring >= 44px hit areas.
2. In `EditProfileModal`, styled the bottom sheet with `ClaySurface` modal variant, applied a warm berry backdrop (`rgba(74,42,53,0.45)`), and converted text inputs to inset `ClaySurface` wells with Nunito typography.
3. In `ProfileEmptyPosts`, replaced raw Unicode `✍️` with 3D `memo_3d.png` via `ClayEmoji` and action trigger with `ClayButton`.
4. In `ProfileScreen`, integrated safe-area top insets and 100px bottom list clearance to prevent floating tab bar occlusion.

### Consequences

- All Profile surfaces now share the consistent Claymorphism aesthetic without hardcoded gray/white hexes.
- All interactive controls adhere to WCAG >= 44px touch targets and full accessibility labels.

### Related Files

- `apps/mobile/src/features/profile/screens/ProfileScreen.tsx`
- `apps/mobile/src/features/profile/components/ProfileHeader.tsx`
- `apps/mobile/src/features/profile/components/EditProfileModal.tsx`
- `apps/mobile/src/features/profile/components/ProfileEmptyPosts.tsx`

## DEC-016 - Multi-Palette Architecture, Tab Bar Clipping, and Render Performance Optimization

Date: 2026-09-30

Status: Accepted

### Context

Following the initial Claymorphism restyle, three visual issues and potential performance bottlenecks required resolution:
1. Need for multiple swappable palettes (`blush`, `paper`, `ink`) with a single switchable constant.
2. A subtle, flat horizontal white streak appeared above the floating pill tab bar.
3. Custom fonts (`Nunito`) silently fell back to system Roboto on Android when coupled with `fontWeight`.
4. Render performance in deep FlatLists needed optimization through shadow tier reduction (`full` vs `lite`), component memoization, and batching.

### Decision

1. **Multi-Palette Structure:**
   - Consolidated palettes in `src/theme/palettes.ts` with identical token schemas across `blush`, `paper`, and `ink`.
   - Used a runtime `Proxy` in `src/theme/colors.ts` accessing `ACTIVE_PALETTE` to eliminate circular dependency deadlocks with typography.
   - For paper and ink palettes, permitted `#FFFFFF` exclusively for `surface`, `surfaceHigh`, `onPrimary`, and `tabBarBg`. Pure `#000000` remains forbidden across all palettes.
2. **Tab Bar White Streak Elimination:**
   - Identified that the 2px fallback top-highlight lip in `ClaySurface.tsx` lacked container border-radius clipping and projected past the 32px pill radius.
   - Disabled the highlight lip entirely on `pill` and `lite` variants; enclosed it inside an inner container with `overflow: 'hidden'` and `borderRadius: radius` for standard cards/modals.
3. **Android Font Resolution:**
   - Removed all `fontWeight` pairings with custom font families.
   - Extended `ClayText` with a `weight` prop directly resolving specific family variants (`Nunito_400Regular`, `Nunito_600SemiBold`, `Nunito_700Bold`, `Nunito_800ExtraBold`).
4. **Render Performance:**
   - Established `full` (up to 4 shadow layers) for primary landmarks and `lite` (<= 2 layers with Android elevation 2) for all FlatList items (`PostCard`, `CommentItem`, `NotificationItem`, `UserSearchCard`, skeletons).
   - Wrapped list items in `React.memo` with stable callbacks (`useCallback`) and static stylesheets.
   - Adopted `expo-image` with `cachePolicy="memory-disk"` and constrained dimensions.
   - Added batching controls (`initialNumToRender={6}`, `maxToRenderPerBatch={6}`, `windowSize={7}`) across all FlatLists.
   - Added `apps/mobile/__tests__/perf.test.tsx` using `React.Profiler` to verify zero re-renders of memoized items during unrelated parent updates.

### Consequences

- Developers can toggle between 3 polished palettes by editing a single line in `src/theme/index.ts`.
- Tab bar pill renders an organic curved outline with zero white artifact bleed.
- Android devices resolve Nunito bold weights natively without font fallback.
- FlatList scrolling overhead and GPU layer pressure are significantly curtailed.

### Related Files

- `apps/mobile/src/theme/palettes.ts`
- `apps/mobile/src/theme/index.ts`
- `apps/mobile/src/theme/colors.ts`
- `apps/mobile/src/components/ui/ClaySurface.tsx`
- `apps/mobile/src/components/ui/ClayText.tsx`
- `apps/mobile/src/features/feed/components/PostCard.tsx`
- `apps/mobile/scripts/verify-ui.mjs`
- `apps/mobile/__tests__/perf.test.tsx`
- `docs/perf-notes.md`
- `docs/change.md`
- `docs/decisions.md`

## DEC-017 - One runtime switch between the live API and mock data

Date: 2026-10-03

Status: Accepted

### Context

Each Mobile service carried its own hard-coded `USE_MOCK = true` flag and the auth session had `BYPASS_AUTH_FOR_TESTING = true`. The backend on `main` now serves the Week 2-3 endpoints, but the Jest suite and the adb QA scripts depend on mock mode.

### Decision

`src/config/runtime.ts` exports `USE_MOCK_API`, read from `EXPO_PUBLIC_USE_MOCK`. It defaults to the live API. All service flags and `BYPASS_AUTH_FOR_TESTING` derive from it. `jest.config.js` forces mock mode unless `LIVE_API=1`. Live code paths no longer fall back to mock data when a request fails.

### Consequences

- Running the app needs a reachable backend and a real account; set `EXPO_PUBLIC_USE_MOCK=true` in `.env.local` (and restart Expo) to get the previous offline behaviour, e.g. for `scripts/qa/*.ps1`.
- Features without a backend endpoint (bookmark, comment like) are session-local; edit profile reports an error.
- `verify-ui.mjs` Rule H compares logic files with a pre-integration snapshot and will keep failing until that baseline is refreshed.

### Related Files

- `apps/mobile/src/config/runtime.ts`
- `apps/mobile/src/features/*/services/*.ts`
- `apps/mobile/src/features/auth/authSession.tsx`
- `apps/mobile/jest.config.js`

## DEC-018 - Register SearchModule before UsersModule in the API

Date: 2026-10-03

Status: Proposed (changed by Dev A's agent, pending Dev B review)

### Context

`SearchController` (`GET users/search`) and `UsersController` (`GET users/:id`) share the `users` prefix. With `UsersModule` imported first, Express matched `users/:id` for the path `users/search`, so search always answered `404 User not found`.

### Decision

Import `SearchModule` ahead of `UsersModule` in `apps/api/src/app.module.ts`. No route, DTO, schema or response shape changed.

### Consequences

- `GET /api/users/search?q=...` returns results; `GET /api/users/:id` is unaffected.
- Module import order is now significant for these two modules. Moving the search handler into `UsersController` above `:id` would remove that dependency; left for Dev B to decide.

### Related Files

- `apps/api/src/app.module.ts`

## DEC-019 - Google Sign-In via Native Dev Client, Schema Nullable PasswordHash, and Account Linking Policy

Date: 2026-10-06

Status: Accepted

### Context

To support Google Sign-In with standard mobile user experience, the mobile application authenticates via Google ID token verified on the NestJS backend.
Native Google Sign-In requires native code from `@react-native-google-signin/google-signin`, which cannot run inside vanilla Expo Go.
Additionally, Google-authenticated accounts do not possess a password upon creation, and email registration currently does not verify email ownership.

### Decision

1. **Development Build (expo-dev-client)**: Transition the development runtime from Expo Go to an Expo development build (expo-dev-client) on Android/BlueStacks with Google Play Services. Native Google Sign-In is isolated behind a lazy-loaded service wrapper (googleSignIn.ts) so mock test runs and Jest continue to pass without native bridge crashes.
2. **Database Schema**: Make User.passwordHash nullable in Prisma and add googleId String? @unique. Traditional password login strictly checks for non-null passwordHash before crypt.compare, preventing null dereference and rejecting blank password logins.
3. **Account Linking Policy (D2)**: When a Google account email matches an existing local user with email_verified = true, link googleId and set passwordHash = null. This eliminates pre-hijacking attacks where an attacker pre-registers an unverified email to intercept a future Google sign-in. The legitimate user logs in via Google and can re-establish a password via Forgot Password.

### Consequences

- POST /api/auth/google accepts { idToken } and returns { data: { accessToken, user } }.
- Running on device/emulator requires a development build (
px expo run:android or EAS build) with configured GOOGLE_WEB_CLIENT_ID and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.
- Mock mode (EXPO_PUBLIC_USE_MOCK=true) hides the Google button and bypasses authentication seamlessly.

### Related Files

- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/migrations/20261006111500_add_google_login/migration.sql`
- `apps/api/src/modules/auth/google-verifier.service.ts`
- `apps/api/src/modules/auth/auth.service.ts`
- `apps/api/src/modules/auth/auth.controller.ts`
- `apps/mobile/src/features/auth/services/googleSignIn.ts`
- `apps/mobile/src/features/auth/components/GoogleButton.tsx`
- `apps/mobile/src/features/auth/screens/LoginScreen.tsx`
- `apps/mobile/src/features/auth/screens/RegisterScreen.tsx`
- `docs/api-contract.md`
- `docs/decisions.md`


## DEC-020 - Feature-gap batch: shared post visibility, stack navigation, and the shortcuts taken

### Context

`docs/FEATURE_GAP_CHECKLIST.md` listed flows that had a UI but did not work against the live API (registration without email verification, mock-only password reset, a feed mapper that crashed on reposts), a privacy leak (`GET /users/:id/posts` ignored post privacy), and the small features every social app needs (other users' profiles, block, report, account deletion, settings). They were implemented together on 2026-10-12 on branch `feat/gap-checklist`.

### Decision

1. **One visibility rule for posts.** `apps/api/src/modules/posts/post-view.ts` holds `visiblePostWhere()` (not deleted, no block either way, and PUBLIC / own / FRIENDS-with-mutual-follow), the shared post `select` and the DTO mapper. Feed, post detail, profile posts, comments, likes, save, repost and search all use it, so a privacy fix is made in one place.
2. **Additive migration only.** `20261012090000_add_gap_features` adds `Block`, `Report`, `Save`, `CommentLike`, `HiddenPost`, `DeviceToken`, `User.onboardedAt`, `Comment.editedAt`. Existing users are back-filled with `onboardedAt = createdAt` so they are not sent through first-run setup.
3. **Errors Mobile must tell apart carry a `code`** (`EMAIL_NOT_VERIFIED`). A wrong password on a signed-in action (change password, delete account) answers `400`, never `401`, because the Mobile HTTP client signs the user out on any `401`.
4. **A stack navigator wraps the tabs on Mobile** (`MainStackNavigator`). The tab bar is its first screen and is unchanged; other profiles, post detail, settings and the lists are pushed on top. `useAppNavigation()` reads navigation from context so components still render without a navigator (unit tests).
5. **Shared Mobile building blocks** replace per-screen copies: `usePostList` (paging, refresh, optimistic like/save, cross-screen sync through `feedEvents`), `CommentThread` + `useCommentThread`, `ConfirmModal`, `ActionSheet`, `UserListScreen`, `showToast`.
6. **Reels UI is built against a sample service.** The Reel backend belongs to another developer and does not exist yet; `reelService` serves sample videos until `EXPO_PUBLIC_REELS_API=true`. The endpoints it will call are the proposed ones in `docs/reel/REEL_FINAL_SPEC_AND_PLAN.md` and are not confirmed.

### Shortcuts taken on purpose (each is marked `shortcut:` in the code)

- **No refresh token.** The JWT lifetime was raised from 1 day to 30 days instead. A stolen token is valid for 30 days and cannot be revoked; changing the password does not sign other devices out. Build rotating refresh tokens before a public release.
- **Reports have no moderation UI.** They are stored and read with Prisma Studio / SQL.
- **Feed pagination still merges two sources by offset**, so deep pages get slower; switch to a time cursor when the feed grows.
- **Post search is `ILIKE`** without an index; hashtags are found through it rather than a hashtag table.
- **Push does not prune dead device tokens.**
- **The legal texts are drafts**, not reviewed by a lawyer.
- **Crash reporting is only the device log** (`ErrorBoundary` shows a fallback screen).

### Consequences

- New dependencies: `@nestjs/throttler` (API); `expo-video`, `expo-clipboard`, `expo-notifications` (Mobile). `expo-notifications` is loaded lazily and skipped in Expo Go and in mock mode.
- Push notifications and Google Sign-In need a development build plus project configuration (EAS project id and FCM credentials; Google OAuth client ids). The code paths exist; they were not exercised on a device.
- Sign-out moved from the profile header into Settings (with confirmation). `scripts/qa/e2e.ps1` step 10 taps the old button position, which is now "Cài đặt"; the script needs one more tap sequence.
- The live suites now sign in to seeded accounts (`apps/api/scripts/seed-test-users.cjs`) instead of registering, because unverified accounts cannot log in.
- **Open question for Dev B:** since the post-privacy change, `GET /posts/feed` returns every PUBLIC post, followed or not. Two `it.failing` tests in `apps/mobile/__tests__/live/liveApi.test.ts` record the mismatch with the earlier "people I follow" behaviour. This batch did not change that.

### Related Files

- `apps/api/src/modules/posts/post-view.ts`
- `apps/api/prisma/migrations/20261012090000_add_gap_features/migration.sql`
- `apps/api/scripts/seed-test-users.cjs`, `apps/api/scripts/api-smoke.cjs`
- `apps/mobile/src/navigation/MainStackNavigator.tsx`, `apps/mobile/src/navigation/useAppNavigation.ts`
- `apps/mobile/src/features/feed/hooks/usePostList.ts`
- `apps/mobile/src/features/comment/components/CommentThread.tsx`
- `apps/mobile/src/features/reel/`
- `docs/api-contract.md`, `docs/FEATURE_GAP_CHECKLIST.md`

---

## DEC-021 - Mobile visual language: flat screens, card feed, floating layers only for overlays

### Context

The claymorphism look (puffy shadows, large radii, floating tab bar, heavy font weights) competed with the content. The owner asked for a professional, content-first layout in the style of Threads, with the current colours kept, rounded cards only for feed posts (not too round), and no operating-system pop-ups. Implemented on 2026-10-12 on branch `feat/gap-checklist`.

### Decision

1. **Three surface levels, nothing else.** Flat (screens, rows, lists: hairline dividers, no shadow), card (feed posts only: radius 12, 1px border, no shadow), floating (dialogs, bottom sheets, toast: the single shadow `getClayBoxShadow('floating')`, radius 16 for dialogs and 20 for sheet tops). New UI picks one of these through `ClaySurface` variants; it does not define its own shadow or radius.
2. **Pink is an accent, not a background.** Primary button, active tab, liked/reposted state, links and hashtags. Everything else is text colour on the blush canvas.
3. **Type**: Nunito stays; bold is the heaviest weight used. Icons are `regular`, `fill` only for an active state.
4. **The tab bar is part of the layout** (attached, hairline on top, absorbs the bottom inset). Screens add no padding for it.
5. **No operating-system pop-ups.** `Alert.alert` is not used. Short feedback is `showToast`; a decision is `ConfirmModal`; a list of choices is `ActionSheet`. A full-screen `Modal` that can raise a toast mounts its own `<ToastHost />`, because a native modal covers the root one; `showToast` broadcasts to every mounted host. A confirmation opened from inside a modal is rendered inside that modal so it stacks correctly on iOS.
6. **Component names are unchanged** (`Clay*`, `clayColors`, `clayRadii`) although the look is no longer clay: renaming would touch every file for no user-visible gain.

### Consequences

- Save is no longer a button on the post card; it is in the "..." menu and in Settings > Saved posts.
- Reposting is a single tap with a toast and no confirmation.
- The system share sheet and permission prompts remain operating-system UI.
- `scripts/verify-ui.mjs` rule I still requires `overflow: 'hidden'` in `ClaySurface` although the highlight lip it protected is gone; the rule passes and was left as is.
- `scripts/qa/e2e.ps1` coordinates are stale.
- Verified on an Android emulator only; iPhone was not run (see the `docs/change.md` entry of the same date).

---

## DEC-022 - Reel backend v1, direct video upload, and S3 storage (MinIO locally)

### Context

On 2026-10-12 the Reel backend, video upload for posts (UI and backend) and screen transitions were assigned to Luân (previously the Reel backend belonged to another developer, see DEC-020 item 6). While the work was in progress the owner asked to store images and videos in S3-compatible storage, MinIO in Docker for now, with the production choice left open.

### Decision

1. **A reel is a post with a video.** No Reel table. `PostMedia` gained `thumbnailUrl`, `width`, `height`, `durationMs`, `sizeBytes`; `Post` gained `reelEligible` (vertical or square, at most 60 s); new table `ContentInteraction` holds the view log. Migration `20261012150000_add_reels` is additive.
2. **Videos go from the phone straight to storage** with a presigned `PUT` (`POST /media/upload-url`), then `POST /posts/media` creates the post. The server trusts nothing about the file: it reads the stored object's real type and size and deletes invalid uploads.
3. **Storage is the S3 API** (`StorageService`, AWS SDK v3). Local development uses MinIO from `docker-compose.yml`; a deployment points `S3_ENDPOINT` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` / `S3_BUCKET` at AWS S3, Cloudflare R2 or any compatible service, and sets `S3_PUBLIC_URL` to the public base URL. No code change is needed to switch.
4. **The database stores `s3:<key>`, not a full URL.** The storage address differs per environment and per device (LAN IP changes, emulators use `10.0.2.2`). A global interceptor (`MediaUrlInterceptor`) turns every `...Url` field that starts with `s3:` into an absolute URL for the host the request came in on; the notifications socket does the same per connection. Presigned upload URLs are signed for that same host. With `S3_PUBLIC_URL` set, that fixed base is used instead.
5. **Reel ranking v1 is deliberately simple**: freshness + engagement + a boost for followed authors, with videos watched in the last 7 days ranked last. The personalised engine (topics, interests, recommendation log) from `docs/reel/REEL_FINAL_SPEC_AND_PLAN.md` is the next round; it needs real videos and view data first.
6. **A video in a post opens the full-screen reel viewer** (`ReelViewer` stack screen) on that video; recommended reels follow. The feed shows a poster and creates no video player.
7. **Transitions**: tabs cross-fade, pushed screens slide from the right on both platforms, the navigation background is the app canvas.

### Shortcuts taken on purpose (each is marked `shortcut:` in the code)

- Video duration is reported by the client; the server does not decode the file. Use ffprobe if this must be enforced.
- Ranking scores the 200 newest eligible videos in memory.
- No transcoding or compression: a 30 MB video is uploaded and streamed as is.

### Consequences

- **Docker is now needed to run the project locally** (`docker compose up -d`), and phones need port 9000 reachable on the development machine.
- **Old media stays on Supabase Storage** as absolute URLs and keeps working. Editing or deleting such a post no longer removes the old file from Supabase (the Supabase storage client was removed). `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_STORAGE_BUCKET` are no longer read. The database is still Supabase Postgres.
- **Local media is tied to the machine**: files live in the `minio-data` Docker volume, while the rows live in the shared Supabase database. Another developer, or this machine after the volume is deleted, sees posts whose images and videos do not load. This is acceptable only while storage is "temporary"; a shared bucket (or `S3_PUBLIC_URL`) is needed before more than one machine uses the same database.
- The MinIO image is `bitnamilegacy/minio` (MinIO no longer publishes official images on Docker Hub): a frozen build without updates, for local development only.
- New dependencies: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` (API, replacing `@supabase/supabase-js`); `expo-video-thumbnails` (Mobile, poster frame; supported on Android and iOS, loaded on demand).
- Deleting a post is a soft delete, so its files stay in storage.
- Production must serve media over HTTPS (iOS blocks plain HTTP outside development).

---

## DEC-023 - Social feature batch: followed-only feed, reactions, private accounts, messages, stories, admin

### Context

On 2026-10-13 the owner asked for the missing "small" and "medium" features from the comparison against a standard social-app checklist, done to the level of existing apps, with messages in their own tab. One additive migration (`20261013090000_add_social_features`) covers all of it.

### Decision

1. **The home feed is "me + people I follow"** again. A new account sees an empty feed with a button to the Search tab (suggestions and trending hashtags).
2. **Reactions reuse the `Like` table** (`type` column, default `LIKE`): one reaction per user per post, `likeCount` is the total. Lists carry only the viewer's own reaction; the breakdown per type is on the likes screen. A tap is still a plain like, a long press opens the reaction bar.
3. **Private accounts use a separate `FollowRequest` table**, so no existing follow query changed. Visibility is decided in one place (`visiblePostWhere`): a `PUBLIC` post of a private account is visible to followers only.
4. **Direct messages are one row per pair** (`Conversation` with `userAId < userBId`) plus `Message`. Read state is a timestamp per side, which gives both the unread count and "seen". Message ids come from the device so a retry is idempotent. Realtime reuses the notifications socket (`message:new`, `message:read`).
5. **The tab bar stays at five tabs: Messages replaces Notifications**, and notifications open from a bell in the home header (the pattern of Instagram and Facebook). Six tabs would have been too narrow to tap comfortably.
6. **Stories expire by filter** (`expiresAt > now`); files are uploaded with the same presigned flow as videos. A story is visible to its author and to followers.
7. **The admin console is one static HTML page served by the API** (`GET /api/admin`) on top of role-guarded JSON routes. No extra project or framework. The role is granted with `scripts/make-admin.cjs`.
8. **Suspended accounts are refused in `JwtStrategy`** from an in-memory set loaded at start-up and updated by admin actions, so no database query is added to every request.

### Shortcuts taken on purpose (each is marked `shortcut:` in the code)

- Trending hashtags are counted in memory over the 500 newest public posts with a `#`; there is no hashtag table.
- The ban list lives in one API process. Running several API instances needs Redis or a database check.
- Expired stories and their files are not deleted (no cleanup job).
- Messages have no typing indicator, no delete, no group chat; an image opens only inside the bubble.
- Anyone who is not blocked can message anyone (no message requests).
- The admin page uses the browser's own confirmation dialog and keeps the token in `sessionStorage`.

### Consequences

- `scripts/qa/e2e.ps1` is further out of date (tab order changed).
- Push for new messages is sent through the existing Expo push path, which still needs a development build and credentials to be exercised.
- New notification types `FOLLOW_REQUEST` and `FOLLOW_ACCEPT`.
- The two live tests that documented the old feed behaviour as expected failures are normal tests again. The two live suites share the seeded accounts and must be run one at a time.

## DEC-024 - Chat images live in a private bucket behind signed URLs; share links hidden behind a flag

Date: 2026-10-17

Status: Accepted (owner decision, 2026-10-17)

### Context

Chat images were uploaded to the same bucket as post media, which has a public-read policy (`Principal: '*'`). Anyone holding an image link could open it without signing in, for as long as the file existed. Deleting an account also left its chat images, story files and cover photo in storage.

Separately, the owner asked to hide "copy link": the app has no web domain, so a `mobilesocial://` link opens only on a phone that already has the app. The feature must stay usable later.

### Decision

1. A second bucket, `S3_PRIVATE_BUCKET` (default `<S3_BUCKET>-private`), created on startup without any policy. Chat images are uploaded there and stored as `s3p:<key>` (public media stays `s3:<key>`).
2. `resolveMediaUrls` (now async) turns `s3p:` values into signed GET URLs valid for 1 hour, in HTTP responses and socket events alike. Who may see an image is decided where the message is selected (conversation membership); signing adds no new access path.
3. Account deletion removes post media and thumbnails, story files, the cover photo and every chat image of the user's conversations.
4. Mobile: `SHARE_LINKS_ENABLED` (`EXPO_PUBLIC_SHARE_LINKS_ENABLED`, default off) hides "copy link" on posts and profiles and the link inside the system share sheet. Opening `mobilesocial://` links still works.

### Consequences

- Chat image URLs differ on every load: the chat caches images by message id.
- A deployment needs credentials allowed to sign GET on the private bucket; nothing else changes for S3/R2.
- No existing chat image was in the public bucket when this shipped (checked on the shared database), so nothing was migrated.

### Related Files

- `apps/api/src/modules/storage/{media-url.ts,media-url.interceptor.ts,storage.service.ts}`
- `apps/api/src/modules/notifications/notifications.gateway.ts`
- `apps/api/src/modules/messages/messages.service.ts`
- `apps/api/src/modules/users/users.service.ts`
- `apps/mobile/src/config/links.ts`, `apps/mobile/src/features/post/components/SharePostModal.tsx`, `apps/mobile/src/features/profile/components/ProfileView.tsx`, `apps/mobile/src/features/messages/screens/ChatScreen.tsx`

## DEC-025 - Safety batch: 18+, message requests, anonymous conversations, blurred chat images, anonymous story reactions

Date: 2026-10-17

Status: Accepted (plan approved by the owner on 2026-10-17, including the four defaults below)

### Context

The owner wants a differentiating 1:1 messaging feature (anonymous conversations that can be revealed), anonymous reactions and replies on stories, an 18+ app, and blurring of sensitive images in chats, with explicit protection against scams, while selling the source code rather than publishing the app.

### Decision

1. **18+ by declared birth date.** Required at registration; accounts without one declare it once before using the app; under 18 sets `ageLockedAt` (separate from admin bans) and every token is refused with `AGE_RESTRICTED`. Admin can unlock and clear the date. Owner default: lock, do not delete.
2. **Message requests.** A conversation opened by someone the recipient does not follow is `PENDING`: text only, 3 messages, no read receipt, decline is silent. Existing conversations stay `ACCEPTED`.
3. **Anonymous conversations** are separate rows (`Conversation.kind` `ANON_A` / `ANON_B`, unique per pair and kind), always text only, start as requests, and are masked on the server (API, socket, push) until the sender reveals. Entry points (owner default): the story reply when the story allows it, and "Nhắn ẩn danh" on the profile of someone who enabled `allowAnonymousMessages` and whom the sender follows. Eligibility: verified email or Google, account ≥ 7 days, not suspended, 10 new anonymous conversations per day.
4. **Scam controls** in `moderation/text-safety.ts`: links, Vietnamese phone numbers and bank-account-like digit runs are refused for anonymous senders and request openers; scam wording is flagged to the recipient. Reporting a conversation stores a 50-message snapshot; reporting an anonymous one closes it and suspends the sender's anonymous messaging at once; dismissal restores it unless 3 different reporters in 30 days.
5. **Sensitive chat images** are classified on the server with `AdamCodd/vit-base-nsfw-detector` (Apache-2.0, ONNX, `onnxruntime-node` + `sharp`), never sent to a third party; only a `sensitive` flag is stored; the recipient sees a blur and decides. Missing model: images go through unblurred and admin is warned, unless `IMAGE_MODERATION_REQUIRED=true`. The model file is downloaded by a script, not committed.
6. **Stories:** owners see reactions, never viewers (`GET /stories/:id/viewers` removed); anonymous reactions show as "Người ẩn danh"; anonymity is chosen per story when posting, off by default.
7. **Migration** `20261017090000_add_safety_features` applied to the shared Supabase database (owner default): additive columns and `StoryReaction`, plus the `Conversation` unique index swapped from `(userAId, userBId)` to `(userAId, userBId, kind)`; the new index is created before the old one is dropped.

### Consequences

- Every existing account (including real users of the shared database) sees the birth-date screen once on next launch.
- Clients must handle the new conversation fields and refusal codes (see `docs/api-contract.md`, section "Safety features added on 2026-10-17").
- New backend dependencies `onnxruntime-node` and `sharp`; `onnxruntime-node`'s install script (GPU binaries only) is not run (`pnpm-workspace.yaml`).
- Ban and age-lock lists, and the story-reaction push throttle, are per-process memory: multiple API instances need Redis or database checks.

### Related Files

- `apps/api/prisma/migrations/20261017090000_add_safety_features/`, `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/{moderation,messages,stories,reports,admin,auth,users}/`
- `apps/api/scripts/{download-moderation-model,safety-smoke}.cjs`
- `apps/mobile/src/features/{auth,messages,stories,settings,profile,report}/`, `apps/mobile/src/navigation/`
- `docs/moderation/MODERATION_PLAN.md`, `docs/api-contract.md`

## DEC-026 - Reduced scope for a sale: about 30% of Facebook, stable and handed over

Date: 2026-11-01

Status: Accepted (owner, 2026-11-01)

### Context

The full integration plan (`docs/plan/ke-hoach-tinh-nang.pdf`, about 364 working days) is beyond one person. The goal is to sell the product to a company that develops it further, so it must be complete and stable rather than feature-rich.

### Decision

1. Keep the existing feature set (about 30% of Facebook) and do three parts, about 42 working days: (1) stability: fix the 12 bugs found while planning, real logout and session revocation on password change, lockout after repeated wrong passwords, paging and Vietnamese copy, run on Android and iPhone, push notifications; (2) safety as the selling point, kept small: email-code 2FA, "who can message me" with a daily request cap, blur on post images, tappable links with a suspicious-link warning, mute, an admin report queue with an audit log for viewing anonymous identities, account deletion that keeps other people's data; (3) handover: Docker/EAS/deploy guide, handover documents.
2. Before parts 1 and 2, the existing frontend is rebuilt with taste-skill and approved by the owner (DEC-027).
3. The full plan stays as the buyer's roadmap.

### Consequences

- Group chat, communities, calls, feed ranking, polls, tags, close friends, data export, verification badges, phone verification and the web version are left to the buyer.
- On iOS the Google button is hidden instead of adding Sign in with Apple (App Store 4.8), unless the owner decides otherwise.
- Owner, 2026-11-01: iOS / App Store is out of scope for now; the Google button stays and anonymous messaging stays.

### Related Files

- `docs/plan/`, `docs/deploy.md`, `docs/legal/`

## DEC-027 - Mobile UI system: taste-skill "accent ladder", Be Vietnam Pro

Date: 2026-11-01

Status: Proposed (waiting for the owner's review of the rebuilt screens)

### Context

The owner asked to rebuild the frontend with taste-skill (installed at `~/.claude/skills/design-taste-frontend`). The app is an app screen in its terms; its "community" kind dealt two styles.

### Decision

1. Style `accent-ladder` (light): one brand hue, the existing raspberry `#CC2F6E`, at full strength only on small marks (one primary button per screen, active tab, like, unread dot); its tints `primarySoft` / `primaryTrack` / `primaryInk` for areas. Ground `#F6F1F3`, white surfaces, one tone step between them; no resting shadows, gradients (except the neutral scrim over video), icons in tinted shapes, emoji pictures or tracked capitals. Media viewers (Reels, stories) stay black.
2. Type: Be Vietnam Pro, 400/500/600/700 (the dealt DM Sans has no Vietnamese glyphs); Nunito removed.
3. One palette instead of three switchable ones; `ClayEmoji` and its 3D emoji images removed; `ClayText` gets `level` for headings; `ClayButton` gets `tonal`; `FolderTabs` is shared; bottom tabs carry Vietnamese labels.
4. Web build: the app sits in a centred 640px column; screens have URLs (`navigationRef.ts`) so they can be inspected and deep-linked.
5. `EXPO_PUBLIC_MOCK_SIGNED_OUT=true` runs mock data signed out, to see the auth screens.

### Consequences

- Component names (`clay*`) are kept to avoid churn; their look changed.
- `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app apps/mobile/src` is the UI gate (0 FAIL at this point).

### Related Files

- `apps/mobile/src/theme/`, `apps/mobile/src/components/`, `apps/mobile/src/navigation/`, `apps/mobile/src/App.tsx`, `apps/mobile/src/features/**`

## DEC-028 - Legal texts have one source: docs/legal, generated into the app

Date: 2026-11-01

Status: Accepted (texts are drafts until a lawyer confirms the list in `docs/legal/README.md`)

### Decision

The privacy policy, terms of use and community guidelines are written in `docs/legal/*.md`. `apps/mobile/scripts/build-legal-content.mjs` turns them into `src/features/settings/legalContent.ts`, which `LegalScreen` renders (Settings > Giới thiệu, and from Register). Edit the Markdown and rerun the script; never edit the generated file.

### Consequences

- Placeholders such as `[TÊN DOANH NGHIỆP]` show in the app until the buyer fills them in.
- The stores also need the same texts at a public HTTPS address (open work, see `docs/deploy.md`).

### Related Files

- `docs/legal/`, `apps/mobile/scripts/build-legal-content.mjs`, `apps/mobile/src/features/settings/legalContent.ts`, `apps/mobile/src/features/settings/screens/LegalScreen.tsx`

## DEC-029 - Parts 1-2: sessions, 2FA, messaging limits, private media, moderation, deletion

Date: 2026-11-09

Status: Accepted (built under DEC-026; owner said "ổn rồi" on 2026-11-08 and asked to push to main)

### Decision

1. **Sessions:** the JWT carries `ver` = `User.tokenVersion` (missing = 0). Logout increments it (signs out every device); password change increments it and returns a new token for the current device; reset and account deletion increment it. Still no refresh token.
2. **Lockout:** 5 wrong passwords in a row lock login for 15 minutes (HTTP 423 `LOGIN_LOCKED`); unknown emails still run bcrypt (no timing leak).
3. **2FA by email code**, opt-in; login returns a separately signed `challengeToken` (10 min) and emails a 6-digit code (5 min, 5 attempts, 5 codes per hour). Google-only accounts must set a password first.
4. **Messaging:** `messagePermission` EVERYONE | FOLLOWING; 20 new message requests per 24 h (5 for accounts under 7 days); pushes for requests and anonymous chats never carry the text; anonymous story replies stay governed by the story's own `allowAnonymous` (DEC-025), the global switch governs profile-started anonymous chats only.
5. **Private media:** new post images/videos/thumbnails and stories go to the private bucket and are served as 1-hour signed URLs; avatars and covers stay public; old files stay public until migrated.
6. **Visibility:** posts, stories and profiles of banned, age-locked or deleted users are hidden everywhere through `activeUserWhere`; mute hides an author from the muter's feed, Reels and story tray only.
7. **Moderation:** report reason `CHILD_SAFETY` added and handled first; the admin queue groups by target and orders by severity, reporters, age; every admin action writes `AuditLog`; seeing an anonymous sender requires a reason and is logged; admin comment removal sets `removedAt` (restorable).
8. **Account deletion is a tombstone:** the user row stays with personal data cleared ("Người dùng đã xóa"), own posts/stories/comments are deleted, the other side of conversations keeps them with "Tin nhắn đã bị xóa", reports and evidence stay.
9. **Local development database:** `docker compose --profile localdb up -d postgres` (port 5433) while the shared Supabase project is paused.

### Consequences

- Migration `20261101090000_stability_and_safety` (additive) must be applied to the shared database before this API runs against it.
- One extra DB read per authenticated request (tokenVersion/deletedAt).
- The security audit of this code was stopped part-way (22 preliminary findings, 7 medium, none critical/high, not fixed): see docs/change.md and docs/handover/van-de-da-biet.md.

### Related Files

- `apps/api/prisma/migrations/20261101090000_stability_and_safety/`, `apps/api/src/modules/{auth,messages,posts,reels,stories,search,storage,notifications,admin,reports,comments,users}/`, `apps/mobile/src/features/**`, `docs/api-contract.md` ("Changes 2026-11-01 (parts 1-2)")

## DEC-030 - Desktop web layout in the same codebase

Date: 2026-11-10

Status: Accepted (owner asked for a real web interface on 2026-11-10; branch feat/web-layout, not merged)

### Decision

1. The web build gets a desktop layout from a 768px window; below that, and on Android and iOS, the phone layout is used unchanged. Components branch only on `useLayout()` (`src/theme/layout.ts`), never on their own width checks or `Platform.OS`.
2. Structure follows Instagram web (side navigation, centred columns, two-pane messages, dialogs for sheets and for creating a post); branding, wording, icons and colours stay ours (DEC-027).
3. Widths: side navigation 244 (72 as an icon rail below 1264), feed column 630, right column 320 with a 64 gap from 1160, wide pages 935.
4. Scrollers keep the full window width and centre their content, so the page scrolls from anywhere.
5. Screens without a configured web path keep their params out of the URL (`stripUnlinkedQuery`): codes and tokens never reach the address bar.

### Consequences

- New screens must use `useLayout()` columns and test at 1440, 1024, 768 and 390.
- Hover and keyboard behaviour exist only on the web; native gestures are untouched.

### Related Files

- `apps/mobile/src/theme/layout.ts`, `apps/mobile/src/navigation/desktop/`, `apps/mobile/src/navigation/navigationRef.ts`, `docs/change.md`

## DEC-031 - Design v2 ("Bloom") and the rebuilt admin console

Date: 2026-11-14

Status: Accepted (owner asked for the rebuild on 2026-11-14; branch feat/web-layout, not merged). Supersedes the palette and shape rules of DEC-027; the layout rules of DEC-030 stay.

### Decision

1. **Colour:** cool neutral ground, white blocks; rose `#E0245E` for actions, active states and likes; indigo `#4F46E5` for links, hashtags and mentions; a rose-to-violet gradient only through `BrandGradient` (brand mark, unseen-story ring, one hero moment per feature). No raw hex in components.
2. **Shape and depth:** radii control 12, card 16, media 14, dialog 20; content blocks carry one soft shadow, floating layers a deeper one. Type scale 12/13/14/15/17/22/28 in Be Vietnam Pro. (DEC-027 had radius 8, no resting shadows, scale to 22.)
3. **Motion:** short, transform and opacity only, from `theme/motion.ts`, and skipped when the system asks for reduced motion.
4. **Shared building blocks:** every empty state uses `EmptyState`, every loading list a `Skeleton` in the shape of its content, every press `PressableScale` or the button's own feedback.
5. **Admin console:** one static, self-contained `admin.html` (no build step, no external resource), hash-routed, Vietnamese, light theme; the page renders data as text only; identity reveal keeps its mandatory reason and audit row; the page never calls `/auth/logout` (it signs out every device).

### Consequences

- New screens use the tokens and shared components above; contrast is checked per token pair (text 4.5:1; white on the gradient only for large bold text).
- The admin page is served from `dist`, which is copied only when `nest start` starts: restart the API after changing it.
- The tone and shape live in four theme files, so a different look is a token change, not a rewrite of screens.

### Related Files

- `apps/mobile/src/theme/`, `apps/mobile/src/components/ui/`, `apps/api/src/modules/admin/admin.html`, `docs/change.md`

## DEC-032 - Product name Clover and its mark

Date: 2026-11-14

Status: Accepted (owner asked on 2026-11-14; branch feat/web-layout, not merged).

### Decision

1. The product's display name is **Clover**. Only user-visible text changes; technical identifiers keep their values (`slug`, `scheme` `mobilesocial`, `com.mobilesocial.app`, database, bucket and container names) so deep links, stored data and store identity do not break. Renaming those is a separate decision to take before the first store release, because they cannot change afterwards.
2. The mark is a four-petal flower: heart-shaped petals as pillow-shaped domes in the brand gradient (rose to violet) with a gold bead. It is built by `assets/brand/build_clover.py` from one height function, which writes the 3D model (`clover.glb`) and every picture, so the model and the images stay in step. Change the colours or proportions in that file and run it again.
3. The flower alone is the logo (`CloverMark`), with no tile, except on the gradient hero panel where it sits on a white tile.

### Consequences

- The legal texts' `[TÊN ỨNG DỤNG]` placeholder becomes "Clover" when the operating company fills the placeholders.
- A native splash image needs `expo-splash-screen`, which is not installed.

### Related Files

- `apps/mobile/assets/brand/`, `apps/mobile/src/components/ui/CloverMark.tsx`, `apps/mobile/app.json`, `docs/change.md`

## DEC-033 - Message actions: per-person hiding, recall, reactions without identities

Date: 2026-11-15

Status: Accepted (owner asked on 2026-11-15; branch feat/web-layout, not merged).

### Decision

1. **Recall** changes the row for both people (`recalledAt` set, text and image removed, reactions deleted). It is separate from `deleted` (sender deleted their account). The sender can recall at any time; there is no time limit. The image file is deleted unless an open report's snapshot references it (same evidence rule as account deletion).
2. **"Delete for me" and "delete conversation" never touch the other person's view.** One message: a `MessageHide (messageId, userId)` row. Whole conversation: a per-side timestamp on the conversation (`userAClearedAt` / `userBClearedAt`); messages up to it are filtered out for that person, and the conversation returns when a newer message arrives. Nothing is deleted from the database, so reports and the other person keep everything.
3. **Reactions** are one per person per message (`MessageReaction`), with the same six types as post reactions. Responses and the `message:reaction` socket event carry counts only, plus `myReaction` in HTTP responses; no user ids, so an anonymous conversation cannot leak who reacted.
4. **Mute** is a per-side flag on the conversation and only stops push; socket events and unread counts continue.

### Consequences

- Hidden and cleared messages stay in storage until the account or conversation is deleted; "delete for me" is not erasure.
- A push that was already delivered still shows the text of a message recalled later.
- Search is a substring match on message text (`ILIKE`), without an index: fine for one conversation, not for searching across all conversations.

### Related Files

- `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261115090000_message_actions/`, `apps/api/src/modules/messages/`, `apps/api/scripts/message-actions-smoke.cjs`, `docs/api-contract.md`

## DEC-034 - Dark theme: a live palette, per-theme style sheets, remount on change

Date: 2026-11-15

Status: Accepted (owner asked for dark mode with a device / light / dark choice)

### Context

DEC-027 kept one light palette. About 100 files read `clayColors` inside module-level `StyleSheet.create`, so colours were fixed when a file was imported. The owner asked for a dark theme that follows the device by default and can be forced light or dark in Settings.

### Decision

1. **Two palettes, same keys** (`theme/palettes.ts`: `palette`, `darkPalette`). Dark: cool near-black ground `#111015`, blocks one step lighter `#1B1A21`, the same hues. `primary` keeps the light value in dark, because it is a fill under white labels and white (`onPrimary`) is also the ink on photos and video in about 30 places; a lighter rose cannot hold 4.5:1 with white. Two keys were added for the cases this leaves: `primaryText` (the hue as text on the ground; equal to `primaryPressed` in light) and `onError` (label on an `error` fill; `error` is lightened in dark because it is mostly text and icons). `__tests__/paletteContrast.test.ts` checks the text pairs at 4.5:1 and the marks at 3:1 for both palettes.
2. **`clayColors` is a live view** of the active palette and **`themed(() => ...)`** (`theme/themed.ts`) wraps every module-level object that reads it (style sheets, `clayStyles`, `clayTypography`, the feature colour maps): built once per theme, read through getters. New code at module level must use `themed`; `__tests__/themeLeak.test.ts` fails when a module reads themed values at import time outside it.
3. **`theme/themeStore.ts`** holds the choice (`system` / `light` / `dark`), saved with the existing key-value storage (Keychain / Keystore on native, `localStorage` on web) and read synchronously at launch so the first frame is in the right theme. It listens to `Appearance`, and on native calls `Appearance.setColorScheme` so keyboards and system dialogs follow a forced choice.
4. **A theme change remounts the tree under the session provider** (`key` in `App.tsx`) and hands the navigation state to the new `NavigationContainer`. Re-rendering alone is not enough: memoised rows and list items would keep old colours. The user stays signed in and on the same screen; state inside screens (scroll position, text typed in a field) is reset.
5. Media viewers stay black with white ink in both themes (as in DEC-027), now with literals instead of palette keys that flip.
6. Web: `public/index.html` (Expo's template plus a small script) paints the saved theme's ground before the bundle loads.

### Consequences

- Shadows of content blocks are dropped in dark (they do not show on near-black); blocks rely on their edge and one tone step. Floating layers keep a deep black shadow.
- `primary` as an icon colour on dark surfaces is about 3.8:1: enough for marks, not for text. Text in the hue must use `primaryText`.
- Native launch screen and the Android navigation bar are not themed (no `expo-system-ui` / splash configuration); a dark device can show a light frame before the first React frame.
- `app.json` `userInterfaceStyle` is `automatic`: a development or production build must be rebuilt for it; Expo Go reads it at start.

### Related Files

- `apps/mobile/src/theme/` (`palettes.ts`, `colors.ts`, `themed.ts`, `themeStore.ts`, `clay.ts`, `typography.ts`, `webGlobalStyles.ts`), `apps/mobile/src/App.tsx`, `apps/mobile/public/index.html`, `apps/mobile/app.json`, `apps/mobile/src/features/settings/screens/SettingsScreen.tsx`, `apps/mobile/scripts/codemod-themed-styles.mjs`, `apps/mobile/__tests__/paletteContrast.test.ts`, `apps/mobile/__tests__/themeLeak.test.ts`
