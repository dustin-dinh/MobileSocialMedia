import { NavigationContext, StackActions } from '@react-navigation/native';
import { useContext, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ConfirmModal } from '../../../components/common/ConfirmModal';
import { showToast } from '../../../components/common/toast';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import type { MainStackParamList } from '../../../navigation/types';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { themed } from '../../../theme/themed';

/** The settings screen that is showing; its item in the desktop menu carries the selected fill. */
export type SettingsItemKey =
  | 'overview'
  | 'password'
  | 'twoFactor'
  | 'anonymous'
  | 'blocked'
  | 'muted'
  | 'terms'
  | 'privacy'
  | 'community'
  | 'delete';

type MenuItem = {
  destructive?: boolean;
  icon: string;
  /** A `SettingsItemKey` for screens inside this layout; anything else is a page outside it. */
  key: string;
  label: string;
  params?: object;
  route: keyof MainStackParamList;
};

/** "Sign out everywhere" confirmation, shared by the phone settings list and the desktop menu. */
export function SignOutConfirm({ onClose, visible }: { onClose: () => void; visible: boolean }) {
  const { signOut } = useAuthSession();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);

    try {
      // On success the root navigator swaps to the auth screens by itself.
      await signOut();
    } catch {
      setIsSigningOut(false);
      onClose();
      showToast('Không đăng xuất được. Kiểm tra kết nối rồi thử lại.', 'error');
    }
  };

  return (
    <ConfirmModal
      confirmLabel="Đăng xuất"
      icon="SignOut"
      isBusy={isSigningOut}
      message="Bạn sẽ được đăng xuất trên mọi thiết bị đang dùng tài khoản này, và cần đăng nhập lại để tiếp tục."
      onCancel={onClose}
      onConfirm={handleSignOut}
      title="Đăng xuất khỏi mọi thiết bị?"
      visible={visible}
    />
  );
}

function MenuRow({
  active = false,
  item,
  onPress,
}: {
  active?: boolean;
  item: Pick<MenuItem, 'destructive' | 'icon' | 'label'>;
  onPress: () => void;
}) {
  const ink = item.destructive ? clayColors.errorInk : active ? clayColors.primaryInk : clayColors.text;

  return (
    <Pressable
      accessibilityLabel={item.label}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={(state) => [
        styles.item,
        active && (item.destructive ? styles.itemActiveDestructive : styles.itemActive),
        !active && (state.pressed || isHovered(state)) && styles.itemHover,
      ]}
    >
      <ClayIcon
        color={item.destructive ? clayColors.error : active ? clayColors.primary : clayColors.textSecondary}
        name={item.icon}
        size={18}
      />
      <ClayText numberOfLines={1} style={[styles.itemLabel, { color: ink }, active && styles.itemLabelActive]}>
        {item.label}
      </ClayText>
    </Pressable>
  );
}

/** Desktop web: every settings destination in one column, always beside the open screen. */
function SettingsMenu({ active, width }: { active: SettingsItemKey; width: number }) {
  const navigation = useContext(NavigationContext);
  const { user } = useAuthSession();
  const [isSignOutVisible, setIsSignOutVisible] = useState(false);

  const sections: Array<{ items: MenuItem[]; title: string }> = [
    {
      items: [
        { icon: 'User', key: 'overview', label: 'Tổng quan', route: 'Settings' },
        {
          icon: 'LockKey',
          key: 'password',
          label: user?.hasPassword === false ? 'Đặt mật khẩu' : 'Đổi mật khẩu',
          route: 'ChangePassword',
        },
        { icon: 'BookmarkSimple', key: 'saved', label: 'Bài viết đã lưu', route: 'SavedPosts' },
      ],
      title: 'Tài khoản',
    },
    {
      items: [{ icon: 'ShieldCheck', key: 'twoFactor', label: 'Xác thực hai lớp', route: 'TwoFactor' }],
      title: 'Bảo mật',
    },
    {
      items: [
        { icon: 'Mask', key: 'anonymous', label: 'Tin nhắn ẩn danh', route: 'AnonymousMessages' },
        { icon: 'UserPlus', key: 'requests', label: 'Yêu cầu theo dõi', route: 'FollowRequests' },
        { icon: 'Prohibit', key: 'blocked', label: 'Người dùng đã chặn', route: 'BlockedUsers' },
        { icon: 'SpeakerSlash', key: 'muted', label: 'Đã tắt tiếng', route: 'MutedUsers' },
      ],
      title: 'Quyền riêng tư',
    },
    {
      items: [
        { icon: 'Flag', key: 'terms', label: 'Điều khoản sử dụng', params: { doc: 'terms' }, route: 'Legal' },
        {
          icon: 'EyeSlash',
          key: 'privacy',
          label: 'Chính sách quyền riêng tư',
          params: { doc: 'privacy' },
          route: 'Legal',
        },
        {
          icon: 'ShieldCheck',
          key: 'community',
          label: 'Tiêu chuẩn cộng đồng',
          params: { doc: 'community' },
          route: 'Legal',
        },
      ],
      title: 'Giới thiệu',
    },
  ];

  const go = (item: MenuItem) => {
    if (item.key === active) {
      return;
    }

    if (item.key === 'overview') {
      // Back to the overview under this screen, or in its place when the screen was opened by its address.
      navigation?.dispatch(StackActions.popTo('Settings'));
    } else if (active === 'overview') {
      navigation?.dispatch(StackActions.push(item.route, item.params));
    } else {
      // From one sub-screen to another: swap it, so Back always returns to the overview.
      navigation?.dispatch(StackActions.replace(item.route, item.params));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.menuContent} style={[styles.menuScroll, { width }]}>
      <View aria-label="Mục cài đặt" role="navigation" style={styles.menu}>
        {sections.map((section) => (
          <View key={section.title}>
            <ClayText style={styles.sectionTitle} variant="caption">
              {section.title}
            </ClayText>
            {section.items.map((item) => (
              <MenuRow active={item.key === active} item={item} key={item.key} onPress={() => go(item)} />
            ))}
          </View>
        ))}
        <ClayText style={styles.sectionTitle} variant="caption">
          Phiên đăng nhập
        </ClayText>
        <MenuRow item={{ icon: 'SignOut', label: 'Đăng xuất' }} onPress={() => setIsSignOutVisible(true)} />
        {/* The destructive action stays last and apart from the rest. */}
        <View style={styles.menuRule} />
        <MenuRow
          active={active === 'delete'}
          item={{ destructive: true, icon: 'Trash', label: 'Xoá tài khoản' }}
          onPress={() => go({ icon: 'Trash', key: 'delete', label: 'Xoá tài khoản', route: 'DeleteAccount' })}
        />
      </View>
      <SignOutConfirm onClose={() => setIsSignOutVisible(false)} visible={isSignOutVisible} />
    </ScrollView>
  );
}

/**
 * Frame of every settings screen. On desktop web it puts the settings menu
 * beside the screen, so the menu is always visible and each screen keeps its
 * own address; on phones (and signed out, where Legal is a plain page) it adds
 * nothing. The tree keeps one shape, so resizing across the breakpoint never
 * remounts the screen.
 */
export function SettingsLayout({ active, children }: { active: SettingsItemKey; children: ReactNode }) {
  const { hasAside, isDesktop, wideColumn } = useLayout();
  const { isAuthenticated } = useAuthSession();
  const showMenu = isDesktop && isAuthenticated;

  return (
    <View style={styles.page}>
      <View style={[styles.frame, showMenu && wideColumn, showMenu && styles.frameDesktop]}>
        {showMenu ? <SettingsMenu active={active} width={hasAside ? 300 : 256} /> : null}
        <View style={[styles.pane, showMenu && styles.paneDesktop]}>{children}</View>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  frame: {
    flex: 1,
  },
  frameDesktop: {
    flexDirection: 'row',
    gap: claySpacing.base,
    paddingHorizontal: clayDimensions.gutter,
  },
  item: {
    alignItems: 'center',
    borderRadius: clayRadii.control - 2,
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 40,
    paddingHorizontal: claySpacing.md,
  },
  itemActive: {
    backgroundColor: clayColors.primarySoft,
  },
  itemActiveDestructive: {
    backgroundColor: clayColors.errorBg,
  },
  itemHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  itemLabel: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  itemLabelActive: {
    fontFamily: fontFamilies.semiBold,
  },
  menu: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.card,
    borderWidth: 1,
    padding: claySpacing.sm,
  },
  menuContent: {
    paddingBottom: claySpacing.xl,
    paddingTop: claySpacing.xl,
  },
  menuRule: {
    backgroundColor: clayColors.border,
    height: 1,
    marginHorizontal: claySpacing.md,
    marginVertical: claySpacing.sm,
  },
  menuScroll: {
    flexGrow: 0,
  },
  page: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  pane: {
    flex: 1,
  },
  // About 75 characters of text a line once the screen's own margins are taken off.
  paneDesktop: {
    maxWidth: 560 + clayDimensions.gutter * 2,
  },
  sectionTitle: {
    color: clayColors.caption,
    paddingBottom: claySpacing.xs,
    paddingHorizontal: claySpacing.md,
    paddingTop: claySpacing.md,
  },
}));
