import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import appConfig from '../../../../app.json';
import { ActionSheet } from '../../../components/common/ActionSheet';
import { ScreenHeader } from '../../../components/common/ScreenHeader';
import { showToast } from '../../../components/common/toast';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, claySpacing } from '../../../theme/spacing';
import { clayStyles } from '../../../theme/clay';
import { setThemePreference, useThemePreference, type ThemePreference } from '../../../theme/themeStore';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { fontFamilies } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { profileService } from '../../profile/services/profileService';
import { accountService } from '../accountService';
import { SettingsLayout, SignOutConfirm } from '../components/SettingsLayout';
import { IconTile, type SettingsTone } from '../components/SettingsBits';
import { themed } from '../../../theme/themed';

type Row = {
  destructive?: boolean;
  /** One grey line under the label: what the setting does or what happens. */
  description?: string;
  icon: string;
  key: string;
  /** Colour of the icon square; accent unless it is a destructive row. */
  tone?: SettingsTone;
  label: string;
  onPress: () => void;
  /** An on/off switch instead of a chevron. */
  toggle?: boolean;
  /** Current value, right-aligned before the chevron (or alone on read-only rows). */
  value?: string;
  /** No chevron and no press: the row only shows a value. */
  readOnly?: boolean;
};

type Group = { rows: Row[]; title?: string };

const THEME_LABELS: Record<ThemePreference, string> = {
  dark: 'Tối',
  light: 'Sáng',
  system: 'Theo thiết bị',
};
const THEME_HINTS: Record<ThemePreference, string> = {
  dark: 'Nền tối, dịu mắt khi dùng ban đêm.',
  light: 'Nền sáng, dễ đọc ngoài trời.',
  system: 'Sáng hoặc tối theo cài đặt của điện thoại hay trình duyệt.',
};
const THEME_ORDER: ThemePreference[] = ['system', 'light', 'dark'];

// Desktop web: these have their own item in the settings menu, so the overview leaves them out.
const IN_MENU = new Set([
  'password',
  'saved',
  'requests',
  'blocked',
  'muted',
  'terms',
  'privacy',
  'community',
  'signout',
  'delete',
]);

function SettingsGroup({ rows, title }: Group) {
  return (
    <View style={styles.group}>
      {title ? (
        <ClayText level={2} style={styles.groupTitle} variant="caption">
          {title}
        </ClayText>
      ) : null}
      <View style={styles.groupRows}>
        {rows.map((row, index) => (
          <Pressable
            accessibilityHint={row.description}
            accessibilityLabel={row.value ? `${row.label}: ${row.value}` : row.label}
            accessibilityRole={row.toggle === undefined ? 'button' : 'switch'}
            accessibilityState={row.toggle === undefined ? undefined : { checked: row.toggle }}
            disabled={row.readOnly}
            key={row.key}
            onPress={row.onPress}
            style={(state) => [
              styles.row,
              index > 0 && styles.rowDivider,
              (state.pressed || isHovered(state)) && !row.readOnly && styles.rowPressed,
            ]}
          >
            <IconTile icon={row.icon} tone={row.destructive ? 'danger' : row.tone ?? 'accent'} />
            <View style={styles.rowText}>
              <ClayText style={[styles.rowLabel, row.destructive && styles.rowLabelDanger]} variant="body">
                {row.label}
              </ClayText>
              {row.description ? (
                <ClayText style={styles.rowDescription} variant="caption">
                  {row.description}
                </ClayText>
              ) : null}
            </View>
            {row.value !== undefined ? (
              <ClayText numberOfLines={1} style={styles.rowValue} variant="caption">
                {row.value}
              </ClayText>
            ) : null}
            {row.toggle !== undefined ? (
              <Switch
                accessibilityElementsHidden
                importantForAccessibility="no"
                onValueChange={row.onPress}
                thumbColor={clayColors.onPrimary}
                // Toggles use the positive green, never the brand hue.
                trackColor={{ false: clayColors.control, true: clayColors.success }}
                value={row.toggle}
              />
            ) : row.readOnly ? null : (
              <ClayIcon color={clayColors.caption} name="CaretRight" size={16} />
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Account settings: profile, password, blocked users, legal pages, sign out, delete account. */
export function SettingsScreen() {
  const navigation = useAppNavigation();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const { updateUser, user } = useAuthSession();
  const [isSignOutVisible, setIsSignOutVisible] = useState(false);
  const [isMessagePermissionVisible, setIsMessagePermissionVisible] = useState(false);
  const [isThemeVisible, setIsThemeVisible] = useState(false);
  const themeChoice = useThemePreference();
  const messagePermission = user?.messagePermission ?? 'EVERYONE';

  // Same pattern as the private switch: shown at once, put back if the save fails.
  const handleSetMessagePermission = async (next: 'EVERYONE' | 'FOLLOWING') => {
    if (next === messagePermission) {
      return;
    }

    updateUser?.({ messagePermission: next });

    try {
      await accountService.setMessagePermission(next);
      showToast(
        next === 'FOLLOWING'
          ? 'Chỉ người bạn theo dõi mới bắt đầu nhắn tin được với bạn.'
          : 'Mọi người đều nhắn được cho bạn; người lạ vào Tin nhắn chờ.',
      );
    } catch {
      updateUser?.({ messagePermission });
      showToast('Không lưu được thay đổi. Vui lòng thử lại.', 'error');
    }
  };

  // The switch moves at once; a failed save moves it back.
  const handleTogglePrivate = async () => {
    const next = !user?.isPrivate;

    updateUser?.({ isPrivate: next });

    try {
      await profileService.setPrivate(next);
      showToast(
        next
          ? 'Tài khoản đã chuyển sang riêng tư.'
          : 'Tài khoản đã công khai. Các yêu cầu đang chờ được chấp nhận.',
      );
    } catch {
      updateUser?.({ isPrivate: !next });
      showToast('Không lưu được thay đổi. Vui lòng thử lại.', 'error');
    }
  };

  const groups: Group[] = [
    {
      rows: [
        {
          icon: 'Inbox',
          key: 'email',
          label: 'Email',
          onPress: () => undefined,
          readOnly: true,
          value: user?.email ?? '',
        },
        {
          icon: 'LockKey',
          key: 'password',
          label: user?.hasPassword === false ? 'Đặt mật khẩu' : 'Đổi mật khẩu',
          onPress: () => navigation.open('ChangePassword'),
        },
        {
          icon: 'BookmarkSimple',
          key: 'saved',
          label: 'Bài viết đã lưu',
          onPress: () => navigation.open('SavedPosts'),
        },
      ],
      title: 'Tài khoản',
    },
    {
      rows: [
        {
          description: 'Nhập thêm mã gửi qua email mỗi lần đăng nhập.',
          icon: 'ShieldCheck',
          key: 'twoFactor',
          tone: 'primary',
          label: 'Xác thực hai lớp',
          onPress: () => navigation.open('TwoFactor'),
          value: user?.twoFactorEnabled ? 'Đang bật' : 'Đang tắt',
        },
      ],
      title: 'Bảo mật',
    },
    {
      rows: [
        {
          description: 'Chỉ người bạn chấp nhận mới xem được bài viết.',
          icon: 'LockKey',
          key: 'private',
          tone: 'primary',
          label: 'Tài khoản riêng tư',
          onPress: () => void handleTogglePrivate(),
          toggle: user?.isPrivate ?? false,
        },
        {
          description: 'Bật qua màn hình giải thích rủi ro.',
          icon: 'Mask',
          key: 'anonymous',
          tone: 'primary',
          label: 'Nhận tin nhắn ẩn danh',
          // Turning it on goes through the risk warning; off is immediate.
          onPress: () => navigation.open('AnonymousMessages'),
          toggle: user?.allowAnonymousMessages ?? false,
        },
        {
          icon: 'ChatCircle',
          key: 'messagePermission',
          label: 'Ai được nhắn tin cho tôi',
          onPress: () => setIsMessagePermissionVisible(true),
          value: messagePermission === 'FOLLOWING' ? 'Người tôi theo dõi' : 'Mọi người',
        },
        {
          icon: 'UserPlus',
          key: 'requests',
          label: 'Yêu cầu theo dõi',
          onPress: () => navigation.open('FollowRequests'),
        },
        {
          icon: 'Prohibit',
          key: 'blocked',
          label: 'Người dùng đã chặn',
          onPress: () => navigation.open('BlockedUsers'),
        },
        {
          icon: 'SpeakerSlash',
          key: 'muted',
          label: 'Đã tắt tiếng',
          onPress: () => navigation.open('MutedUsers'),
        },
      ],
      title: 'Quyền riêng tư',
    },
    {
      rows: [
        {
          icon: 'Moon',
          key: 'theme',
          label: 'Giao diện',
          onPress: () => setIsThemeVisible(true),
          value: THEME_LABELS[themeChoice],
        },
      ],
      title: 'Hiển thị',
    },
    {
      rows: [
        {
          icon: 'Flag',
          key: 'terms',
          label: 'Điều khoản sử dụng',
          onPress: () => navigation.open('Legal', { doc: 'terms' }),
        },
        {
          icon: 'EyeSlash',
          key: 'privacy',
          label: 'Chính sách quyền riêng tư',
          onPress: () => navigation.open('Legal', { doc: 'privacy' }),
        },
        {
          icon: 'ShieldCheck',
          key: 'community',
          label: 'Tiêu chuẩn cộng đồng',
          onPress: () => navigation.open('Legal', { doc: 'community' }),
        },
        {
          icon: 'Sparkle',
          key: 'version',
          label: 'Phiên bản',
          onPress: () => undefined,
          readOnly: true,
          value: appConfig.expo.version,
        },
      ],
      title: 'Giới thiệu',
    },
    {
      rows: [
        {
          icon: 'SignOut',
          key: 'signout',
          label: 'Đăng xuất',
          onPress: () => setIsSignOutVisible(true),
          value: user?.username ? `@${user.username}` : undefined,
        },
      ],
      title: 'Phiên đăng nhập',
    },
    {
      rows: [
        {
          description: 'Xoá vĩnh viễn hồ sơ, bài viết và dữ liệu của bạn.',
          destructive: true,
          icon: 'Trash',
          key: 'delete',
          label: 'Xoá tài khoản',
          onPress: () => navigation.open('DeleteAccount'),
        },
      ],
    },
  ];
  // Desktop web: the menu beside this screen holds the destinations; what is left is the account at a glance.
  const shownGroups = isDesktop
    ? groups
        .map((group) => ({ ...group, rows: group.rows.filter((row) => !IN_MENU.has(row.key)) }))
        .filter((group) => group.rows.length > 0)
    : groups;

  return (
    <SettingsLayout active="overview">
      <View style={styles.container}>
        {/* Desktop: a top-level page of the side navigation, nothing to go back to. */}
        <ScreenHeader onBack={isDesktop ? undefined : navigation.back} title="Cài đặt" />
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}>
          <View style={styles.account}>
            <UserAvatar
              avatarUrl={user?.avatarUrl ?? null}
              name={user?.displayName ?? user?.username ?? ''}
              size={56}
            />
            <View style={styles.accountText}>
              <ClayText numberOfLines={1} style={{ fontFamily: fontFamilies.bold }} variant="heading">
                {user?.displayName ?? user?.username}
              </ClayText>
              <ClayText numberOfLines={1} style={{ color: clayColors.textSecondary }} variant="caption">
                {user?.username ? `@${user.username}` : ''}
              </ClayText>
            </View>
          </View>
          {shownGroups.map((group, index) => (
            <SettingsGroup key={group.title ?? index} rows={group.rows} title={group.title} />
          ))}
        </ScrollView>

        <ActionSheet
          onClose={() => setIsMessagePermissionVisible(false)}
          options={[
            {
              description: 'Người lạ nhắn được, tin của họ vào Tin nhắn chờ cho tới khi bạn chấp nhận.',
              // The chosen option carries the check; the other keeps an empty slot so labels line up.
              icon: messagePermission === 'EVERYONE' ? 'Check' : '',
              key: 'EVERYONE',
              label: 'Mọi người',
              onPress: () => void handleSetMessagePermission('EVERYONE'),
            },
            {
              description: 'Chỉ người bạn đang theo dõi mới bắt đầu cuộc trò chuyện mới được.',
              icon: messagePermission === 'FOLLOWING' ? 'Check' : '',
              key: 'FOLLOWING',
              label: 'Người tôi theo dõi',
              onPress: () => void handleSetMessagePermission('FOLLOWING'),
            },
          ]}
          title="Ai được nhắn tin cho tôi"
          visible={isMessagePermissionVisible}
        />
        <ActionSheet
          onClose={() => setIsThemeVisible(false)}
          options={THEME_ORDER.map((choice) => ({
            description: THEME_HINTS[choice],
            icon: choice === themeChoice ? 'Check' : '',
            key: choice,
            label: THEME_LABELS[choice],
            // The whole app is redrawn in the new theme and stays on this screen.
            onPress: () => setThemePreference(choice),
          }))}
          title="Giao diện"
          visible={isThemeVisible}
        />
        <SignOutConfirm onClose={() => setIsSignOutVisible(false)} visible={isSignOutVisible} />
      </View>
    </SettingsLayout>
  );
}

const styles = themed(() => StyleSheet.create({
  account: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.base,
    marginHorizontal: clayDimensions.gutter,
    marginTop: claySpacing.base,
    padding: claySpacing.base,
    ...clayStyles.raised,
  },
  accountText: {
    flex: 1,
  },
  container: {
    backgroundColor: clayColors.canvas,
    flex: 1,
  },
  group: {
    marginTop: claySpacing.xl,
  },
  // An inset block: white, radius 16, one faint edge; rows divided inside it.
  groupRows: {
    ...clayStyles.raisedLite,
    marginHorizontal: clayDimensions.gutter,
    overflow: 'hidden',
  },
  groupTitle: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.semiBold,
    paddingBottom: claySpacing.sm,
    paddingHorizontal: clayDimensions.gutter + claySpacing.xs,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 56,
    paddingHorizontal: claySpacing.base,
    paddingVertical: claySpacing.sm,
  },
  rowDescription: {
    color: clayColors.textSecondary,
    fontFamily: fontFamilies.regular,
    marginTop: 2,
  },
  // The rule starts under the label, not under the icon tile.
  rowDivider: {
    borderTopColor: clayColors.rule,
    borderTopWidth: 1,
  },
  rowLabel: {
    fontFamily: fontFamilies.medium,
  },
  rowLabelDanger: {
    color: clayColors.errorInk,
  },
  rowPressed: {
    backgroundColor: clayColors.surfaceWell,
  },
  rowText: {
    flex: 1,
  },
  rowValue: {
    color: clayColors.textSecondary,
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    maxWidth: '50%',
  },
}));
