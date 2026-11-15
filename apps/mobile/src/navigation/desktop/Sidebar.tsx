import { StackActions } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { UserAvatar } from '../../components/common/UserAvatar';
import { ClayIcon, type ClayIconName } from '../../components/icons/ClayIcon';
import { CloverMark } from '../../components/ui/CloverMark';
import { ClayText } from '../../components/ui/ClayText';
import { useAuthSession } from '../../features/auth/authSession';
import { useUnreadMessages } from '../../features/messages/unreadMessages';
import { useUnreadNotifications } from '../../features/notifications/unreadStore';
import { clayColors } from '../../theme/colors';
import { isHovered, webLayout } from '../../theme/layout';
import { getClayBoxShadow } from '../../theme/clay';
import { clayRadii } from '../../theme/spacing';
import { fontFamilies, tabularNums } from '../../theme/typography';
import { navigationRef } from '../navigationRef';
import { useActiveRoute } from '../routeStore';
import type { MainStackParamList, MainTabParamList } from '../types';
import { desktopEvents } from './desktopEvents';
import { themed } from '../../theme/themed';

type NavKey = 'home' | 'search' | 'reels' | 'messages' | 'notifications' | 'profile' | 'settings';

const SETTINGS_ROUTES = new Set([
  'Settings',
  'ChangePassword',
  'BlockedUsers',
  'MutedUsers',
  'AnonymousMessages',
  'DeleteAccount',
  'TwoFactor',
  'Legal',
]);

function activeKey(route: ReturnType<typeof useActiveRoute>): NavKey | undefined {
  switch (route?.name) {
    case 'Home':
      return (route.params as { pane?: string } | undefined)?.pane === 'reels' ? 'reels' : 'home';
    case 'ReelViewer':
      return 'reels';
    case 'Search':
      return 'search';
    case 'Messages':
    case 'Chat':
    case 'NewMessage':
      return 'messages';
    case 'Notifications':
    case 'FollowRequests':
      return 'notifications';
    case 'Profile':
      return 'profile';
    default:
      return route && SETTINGS_ROUTES.has(route.name) ? 'settings' : undefined;
  }
}

/** Back to the tabs (dropping whatever was pushed on top), on the given tab. */
function goToTab(screen: keyof MainTabParamList, params?: { pane: 'feed' | 'reels' }) {
  if (navigationRef.isReady()) {
    navigationRef.dispatch(StackActions.popTo('Tabs', { params, screen }));
  }
}

/** A top-level page above the tabs: the stack is cut back first so it never piles up. */
function goToPage(name: Extract<keyof MainStackParamList, 'Notifications' | 'Settings'>) {
  if (!navigationRef.isReady()) {
    return;
  }

  if ((navigationRef.getRootState()?.index ?? 0) > 0) {
    navigationRef.dispatch(StackActions.popToTop());
  }

  navigationRef.dispatch(StackActions.push(name));
}

type NavItemProps = {
  active?: boolean;
  /** Replaces the icon (the profile item shows the avatar). */
  avatar?: ReactNode;
  badge?: number;
  icon: ClayIconName;
  label: string;
  onPress: () => void;
  /** The one filled action of the navigation (new post). */
  primary?: boolean;
  showLabel: boolean;
};

function NavItem({
  active = false,
  avatar,
  badge = 0,
  icon,
  label,
  onPress,
  primary = false,
  showLabel,
}: NavItemProps) {
  return (
    <Pressable
      accessibilityLabel={badge > 0 ? `${label}, ${badge} mục mới` : label}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={(state) => [
        styles.item,
        !showLabel && styles.itemRail,
        active && styles.itemActive,
        !active && !primary && (state.pressed || isHovered(state)) && styles.itemHover,
        primary && styles.itemPrimary,
        primary && (state.pressed || isHovered(state)) && styles.itemPrimaryActive,
      ]}
    >
      {(state) => (
        <>
          <View style={styles.iconSlot}>
            {avatar ?? (
              <ClayIcon
                color={primary ? clayColors.onPrimary : active ? clayColors.primary : clayColors.text}
                name={icon}
                size={24}
                weight={active ? 'fill' : 'regular'}
              />
            )}
            {badge > 0 && !showLabel ? <View style={styles.dot} /> : null}
          </View>
          {showLabel ? (
            <ClayText
              numberOfLines={1}
              style={[styles.label, active && styles.labelActive, primary && styles.labelPrimary]}
            >
              {label}
            </ClayText>
          ) : isHovered(state) ? (
            // The icon rail has no labels: name the item on hover.
            <View pointerEvents="none" style={styles.tooltip}>
              <ClayText numberOfLines={1} style={styles.tooltipText}>
                {label}
              </ClayText>
            </View>
          ) : null}
          {showLabel && badge > 0 ? (
            <View style={styles.badge}>
              <ClayText style={styles.badgeText}>{badge > 99 ? '99+' : badge}</ClayText>
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * Side navigation of the desktop web layout: the product's mark, the
 * destinations (with unread counts on the two queues), the new-post action,
 * and settings at the bottom. Below `navLabelsMin` it is an icon rail.
 */
export function Sidebar({ showLabels }: { showLabels: boolean }) {
  const { user } = useAuthSession();
  const active = activeKey(useActiveRoute());
  const unreadMessages = useUnreadMessages();
  const unreadNotifications = useUnreadNotifications();
  const name = user?.displayName?.trim() || user?.username || '';

  return (
    <View
      aria-label="Điều hướng chính"
      role="navigation"
      style={[styles.container, { width: showLabels ? webLayout.navWidth : webLayout.navRailWidth }]}
    >
      <Pressable
        accessibilityLabel="Clover, về trang chủ"
        accessibilityRole="button"
        onPress={() => goToTab('Home', { pane: 'feed' })}
        style={[styles.brand, !showLabels && styles.brandRail]}
      >
        <CloverMark size={40} />
        {showLabels ? <ClayText style={styles.brandName}>Clover</ClayText> : null}
      </Pressable>

      <NavItem
        active={active === 'home'}
        icon="House"
        label="Trang chủ"
        onPress={() => goToTab('Home', { pane: 'feed' })}
        showLabel={showLabels}
      />
      <NavItem
        active={active === 'search'}
        icon="MagnifyingGlass"
        label="Tìm kiếm"
        onPress={() => goToTab('Search')}
        showLabel={showLabels}
      />
      <NavItem
        active={active === 'reels'}
        icon="Play"
        label="Reels"
        onPress={() => goToTab('Home', { pane: 'reels' })}
        showLabel={showLabels}
      />
      <NavItem
        active={active === 'messages'}
        badge={unreadMessages}
        icon="ChatCircle"
        label="Tin nhắn"
        onPress={() => goToTab('Messages')}
        showLabel={showLabels}
      />
      <NavItem
        active={active === 'notifications'}
        badge={unreadNotifications}
        icon="Bell"
        label="Thông báo"
        onPress={() => goToPage('Notifications')}
        showLabel={showLabels}
      />
      <NavItem
        active={active === 'profile'}
        avatar={<UserAvatar avatarUrl={user?.avatarUrl ?? null} name={name} size={24} />}
        icon="User"
        label="Trang cá nhân"
        onPress={() => goToTab('Profile')}
        showLabel={showLabels}
      />

      <View style={styles.createGap} />
      <NavItem
        icon="Plus"
        label="Đăng bài"
        onPress={desktopEvents.openCompose}
        primary
        showLabel={showLabels}
      />

      <View style={styles.spacer} />

      <NavItem
        active={active === 'settings'}
        icon="Gear"
        label="Cài đặt"
        onPress={() => goToPage('Settings')}
        showLabel={showLabels}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  badge: {
    alignItems: 'center',
    backgroundColor: clayColors.primary,
    borderRadius: clayRadii.pill,
    height: 20,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 6,
  },
  badgeText: {
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.semiBold,
    fontSize: 11,
    lineHeight: 14,
    ...tabularNums,
  },
  brand: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    height: 56,
    marginBottom: 12,
    paddingHorizontal: 12,
  },
  createGap: {
    height: 12,
  },
  brandName: {
    color: clayColors.text,
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    lineHeight: 24,
  },
  brandRail: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  // On the page ground with one hairline, never a dark or tinted bar. zIndex keeps the
  // rail's hover labels above the page.
  container: {
    backgroundColor: clayColors.canvas,
    borderRightColor: clayColors.border,
    borderRightWidth: 1,
    paddingBottom: 16,
    paddingHorizontal: 12,
    paddingTop: 12,
    zIndex: 1,
  },
  dot: {
    backgroundColor: clayColors.primary,
    borderColor: clayColors.canvas,
    borderRadius: 6,
    borderWidth: 2,
    height: 12,
    position: 'absolute',
    right: -4,
    top: -3,
    width: 12,
  },
  iconSlot: {
    alignItems: 'center',
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  item: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: 16,
    height: 48,
    marginBottom: 4,
    paddingHorizontal: 12,
  },
  itemActive: {
    backgroundColor: clayColors.primarySoft,
  },
  itemHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  itemPrimary: {
    backgroundColor: clayColors.primary,
    boxShadow: getClayBoxShadow('raisedPrimary'),
  },
  itemPrimaryActive: {
    backgroundColor: clayColors.primaryPressed,
  },
  itemRail: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  label: {
    color: clayColors.text,
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
  },
  labelActive: {
    color: clayColors.primaryInk,
    fontFamily: fontFamilies.semiBold,
  },
  labelPrimary: {
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.semiBold,
  },
  spacer: {
    flex: 1,
  },
  tooltip: {
    backgroundColor: clayColors.text,
    borderRadius: clayRadii.small,
    boxShadow: getClayBoxShadow('floating'),
    left: 56,
    paddingHorizontal: 10,
    paddingVertical: 4,
    position: 'absolute',
    top: 12,
  },
  tooltipText: {
    color: clayColors.surface,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
  },
}));
