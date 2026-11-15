import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';

import { ImageViewer } from '../../../components/common/ImageViewer';
import { zoomInCursor } from '../../../components/common/ZoomableImage';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { BrandGradient } from '../../../components/ui/BrandGradient';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { profileColors } from '../profileTheme';
import type { UserProfile } from '../types';
import { UnderlineTabs, type UnderlineTab } from './UnderlineTabs';
import { themed } from '../../../theme/themed';

// The avatar straddles the cover's lower edge, inside a ring of the block's white.
export const PROFILE_AVATAR = { desktop: 128, phone: 80, ring: 4 } as const;
export const PROFILE_COVER_HEIGHT = { desktop: 220, phone: 128 } as const;
const GUTTER = clayDimensions.gutter;

export type ProfileTab = 'posts' | 'reposts';

function ProfileAvatar({ onOpen, profile, size }: { onOpen: () => void; profile: UserProfile; size: number }) {
  const initials = (profile.displayName ?? profile.username)
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const shape = { borderRadius: size / 2, height: size, width: size };

  return (
    <View style={[styles.avatarRing, { marginTop: -(size / 2 + PROFILE_AVATAR.ring) }]}>
      {profile.avatarUrl ? (
        <Pressable
          accessibilityLabel={`Xem ảnh đại diện của ${profile.displayName ?? profile.username}`}
          accessibilityRole="imagebutton"
          onPress={onOpen}
          style={[shape, zoomInCursor]}
        >
          <ExpoImage
            cachePolicy="memory-disk"
            contentFit="cover"
            source={{ uri: profile.avatarUrl }}
            style={[styles.avatar, shape]}
          />
        </Pressable>
      ) : (
        <View style={[styles.avatar, shape, styles.avatarFallback]}>
          <ClayText style={styles.avatarInitials} variant={size > PROFILE_AVATAR.phone ? 'display' : 'title'}>
            {initials}
          </ClayText>
        </View>
      )}
    </View>
  );
}

function formatCount(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }

  return String(value);
}

/**
 * One count as a figure: the number over its noun, or on desktop web the
 * number and its noun on one line. Tappable when it opens a list.
 */
function StatItem({
  inline,
  label,
  onPress,
  value,
}: {
  inline: boolean;
  label: string;
  onPress?: () => void;
  value: number;
}) {
  const formatted = formatCount(value);

  return (
    <Pressable
      accessibilityLabel={`${formatted} ${label}`}
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
      onPress={onPress}
      style={(state) => [
        styles.statItem,
        inline && styles.statItemInline,
        (state.pressed || isHovered(state)) && styles.statItemPressed,
      ]}
    >
      {inline ? (
        <ClayText style={styles.statLabelInline} variant="body">
          <ClayText style={styles.statValueInline} variant="body">
            {formatted}
          </ClayText>{' '}
          {label}
        </ClayText>
      ) : (
        <>
          <ClayText style={styles.statValue} variant="heading">
            {formatted}
          </ClayText>
          <ClayText style={styles.statLabel} variant="caption">
            {label}
          </ClayText>
        </>
      )}
    </Pressable>
  );
}

type ProfileHeaderProps = {
  activeTab: ProfileTab;
  /** A follow/unfollow/unblock request is in flight. */
  isActionPending?: boolean;
  /** The signed-in user's own profile: shows Edit and Settings instead of Follow. */
  isOwn: boolean;
  onChangeTab: (tab: ProfileTab) => void;
  onEditProfile?: () => void;
  /** Other people's profiles: open the conversation with this user. */
  onMessage?: () => void;
  /** Desktop web, when this user takes anonymous messages from the viewer: a button beside "Nhắn tin". */
  onMessageAnonymously?: () => void;
  /** Desktop web: the "more" button sits with the actions instead of in the title bar. */
  onOpenMenu?: () => void;
  onOpenSettings?: () => void;
  onPressStat?: (type: 'followers' | 'following') => void;
  onToggleFollow?: () => void;
  onUnblock?: () => void;
  profile: UserProfile;
};

const TABS: Array<UnderlineTab<ProfileTab>> = [
  { accessibilityLabel: 'Xem bài viết', key: 'posts', label: 'Bài viết' },
  { accessibilityLabel: 'Xem đăng lại', key: 'reposts', label: 'Đăng lại' },
];

/**
 * The top of a profile, one white block: the cover (the brand gradient when the
 * person has none), the avatar over its lower edge with the actions beside it,
 * then the name, bio and counts, and the posts / reposts tabs closing the block.
 * Phones and desktop web share the composition; desktop is a rounded card.
 */
export function ProfileHeader({
  activeTab,
  isActionPending = false,
  isOwn,
  onChangeTab,
  onEditProfile,
  onMessage,
  onMessageAnonymously,
  onOpenMenu,
  onOpenSettings,
  onPressStat,
  onToggleFollow,
  onUnblock,
  profile,
}: ProfileHeaderProps) {
  const displayName = profile.displayName ?? profile.username;
  const { isDesktop } = useLayout();
  const avatarSize = isDesktop ? PROFILE_AVATAR.desktop : PROFILE_AVATAR.phone;
  const coverStyle = [styles.cover, isDesktop && styles.coverDesktop];
  const isFollowActive = profile.isFollowing || profile.followRequested;
  // Which picture is open full-screen. The default gradient cover and the initials avatar are not pictures.
  const [viewing, setViewing] = useState<'avatar' | 'cover' | null>(null);
  const viewerUrl = viewing === 'avatar' ? profile.avatarUrl : viewing === 'cover' ? profile.coverUrl : null;

  const cover = profile.coverUrl ? (
    <Pressable
      accessibilityHint="Mở ảnh toàn màn hình"
      accessibilityLabel={`Ảnh bìa của ${displayName}`}
      accessibilityRole="imagebutton"
      onPress={() => setViewing('cover')}
      style={zoomInCursor}
    >
      <ExpoImage
        cachePolicy="memory-disk"
        contentFit="cover"
        source={{ uri: profile.coverUrl }}
        style={coverStyle}
      />
    </Pressable>
  ) : (
    <BrandGradient direction="horizontal" style={coverStyle} />
  );

  const actions = (
    <View style={styles.actions}>
      {isOwn ? (
        <>
          <ClayButton
            accessibilityLabel="Chỉnh sửa hồ sơ cá nhân"
            onPress={onEditProfile}
            size="sm"
            title="Chỉnh sửa hồ sơ"
            variant="secondary"
          />
          {/* Phones have no room for a second label beside the avatar: the gear alone says it. */}
          <ClayButton
            accessibilityLabel="Mở cài đặt tài khoản"
            icon={<ClayIcon color={clayColors.text} name="Gear" size={20} />}
            onPress={onOpenSettings}
            size="sm"
            title={isDesktop ? 'Cài đặt' : undefined}
            variant="secondary"
          />
        </>
      ) : profile.isBlocked ? (
        <ClayButton
          accessibilityLabel={`Bỏ chặn ${displayName}`}
          disabled={isActionPending}
          loading={isActionPending}
          onPress={onUnblock}
          size="sm"
          style={styles.followButton}
          title="Bỏ chặn"
          variant="secondary"
        />
      ) : (
        <>
          <ClayButton
            accessibilityLabel={
              profile.isFollowing
                ? `Bỏ theo dõi ${displayName}`
                : profile.followRequested
                  ? `Huỷ yêu cầu theo dõi ${displayName}`
                  : `Theo dõi ${displayName}`
            }
            disabled={isActionPending}
            loading={isActionPending}
            onPress={onToggleFollow}
            size="sm"
            style={styles.followButton}
            title={
              profile.isFollowing
                ? 'Đang theo dõi'
                : profile.followRequested
                  ? 'Đã gửi yêu cầu'
                  : profile.followsYou
                    ? 'Theo dõi lại'
                    : 'Theo dõi'
            }
            variant={isFollowActive ? 'secondary' : 'primary'}
          />
          {onMessage ? (
            <ClayButton
              accessibilityLabel={`Nhắn tin cho ${displayName}`}
              icon={isDesktop ? undefined : <ClayIcon color={clayColors.text} name="ChatCircle" size={20} />}
              onPress={onMessage}
              size="sm"
              title={isDesktop ? 'Nhắn tin' : undefined}
              variant="secondary"
            />
          ) : null}
          {onMessageAnonymously ? (
            <ClayButton
              accessibilityLabel={`Nhắn ẩn danh cho ${displayName}`}
              icon={<ClayIcon color={clayColors.text} name="Mask" size={20} />}
              onPress={onMessageAnonymously}
              size="sm"
              title="Nhắn ẩn danh"
              variant="secondary"
            />
          ) : null}
        </>
      )}
      {onOpenMenu ? (
        <Pressable
          accessibilityLabel="Tuỳ chọn khác"
          accessibilityRole="button"
          onPress={onOpenMenu}
          style={(state) => [styles.menuButton, (state.pressed || isHovered(state)) && styles.statItemPressed]}
        >
          <ClayIcon color={clayColors.text} name="DotsThree" size={20} weight="bold" />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.container, isDesktop && styles.containerDesktop]}>
      {cover}
      {viewerUrl ? <ImageViewer images={[viewerUrl]} onClose={() => setViewing(null)} /> : null}

      <View style={[styles.head, isDesktop && styles.padDesktop]}>
        <ProfileAvatar onOpen={() => setViewing('avatar')} profile={profile} size={avatarSize} />
        {actions}
      </View>

      <View style={[styles.identity, isDesktop && styles.padDesktop]}>
        {/* Own profile is a tab root, so the name is its h1; elsewhere the header bar holds the h1. */}
        <ClayText level={isOwn ? 1 : 2} numberOfLines={2} variant={isDesktop ? 'display' : 'title'}>
          {displayName}
        </ClayText>

        <View style={styles.usernameRow}>
          <ClayText numberOfLines={1} style={styles.username} variant="body">
            @{profile.username}
          </ClayText>
          {profile.isPrivate ? (
            <View accessibilityLabel="Tài khoản riêng tư" accessible style={styles.mark}>
              <ClayIcon color={clayColors.textSecondary} name="LockKey" size={16} />
              <ClayText style={styles.markText} variant="meta">
                Riêng tư
              </ClayText>
            </View>
          ) : null}
          {!isOwn && profile.followsYou ? (
            <View style={[styles.mark, styles.markAccent]}>
              <ClayText style={[styles.markText, styles.markTextAccent]} variant="meta">
                Theo dõi bạn
              </ClayText>
            </View>
          ) : null}
        </View>

        {profile.bio ? (
          <ClayText numberOfLines={4} style={styles.bio} variant="body">
            {profile.bio}
          </ClayText>
        ) : null}

        <View style={styles.stats}>
          <StatItem inline={isDesktop} label="bài viết" value={profile.postsCount} />
          <StatItem
            inline={isDesktop}
            label="người theo dõi"
            onPress={onPressStat ? () => onPressStat('followers') : undefined}
            value={profile.followersCount}
          />
          <StatItem
            inline={isDesktop}
            label="đang theo dõi"
            onPress={onPressStat ? () => onPressStat('following') : undefined}
            value={profile.followingCount}
          />
        </View>
      </View>

      <UnderlineTabs onChange={onChangeTab} selected={activeTab} style={styles.tabs} tabs={TABS} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  // Beside the avatar, under the cover; they wrap below it on a very narrow window.
  actions: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: claySpacing.sm,
    justifyContent: 'flex-end',
    paddingTop: claySpacing.md,
  },
  avatar: {
    // Shows a quiet circle while the picture loads.
    backgroundColor: profileColors.surfaceWell,
  },
  avatarFallback: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    justifyContent: 'center',
  },
  avatarInitials: {
    color: clayColors.primaryInk,
  },
  avatarRing: {
    backgroundColor: profileColors.surface,
    borderRadius: clayRadii.avatar,
    padding: PROFILE_AVATAR.ring,
  },
  // About 65 characters a line at most.
  bio: {
    color: profileColors.text,
    marginTop: claySpacing.md,
    maxWidth: 520,
  },
  container: {
    backgroundColor: profileColors.surface,
  },
  // Desktop web: the block is a card in the page column, the cover filling its top.
  containerDesktop: {
    ...clayStyles.raised,
    marginHorizontal: GUTTER,
    overflow: 'hidden',
  },
  cover: {
    backgroundColor: profileColors.surfaceWell,
    height: PROFILE_COVER_HEIGHT.phone,
    width: '100%',
  },
  coverDesktop: {
    height: PROFILE_COVER_HEIGHT.desktop,
  },
  // The label changes with the follow state and gives way to a spinner: a floor keeps the row steady.
  followButton: {
    minWidth: 112,
  },
  head: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: claySpacing.md,
    paddingHorizontal: GUTTER,
  },
  identity: {
    paddingHorizontal: GUTTER,
    paddingTop: claySpacing.md,
  },
  mark: {
    alignItems: 'center',
    backgroundColor: profileColors.surfaceWell,
    borderRadius: clayRadii.pill,
    flexDirection: 'row',
    gap: claySpacing.xs,
    paddingHorizontal: claySpacing.sm,
    paddingVertical: 2,
  },
  markAccent: {
    backgroundColor: clayColors.accentSoft,
  },
  markText: {
    color: profileColors.textSecondary,
    fontFamily: fontFamilies.medium,
  },
  markTextAccent: {
    color: clayColors.accentInk,
  },
  menuButton: {
    alignItems: 'center',
    borderRadius: clayRadii.control,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    width: clayDimensions.minTouchTarget,
  },
  padDesktop: {
    paddingHorizontal: claySpacing.xl,
  },
  // The press tone reaches past the text, so the row is pulled back by the same amount.
  statItem: {
    borderRadius: clayRadii.control,
    justifyContent: 'center',
    minHeight: clayDimensions.minTouchTarget,
    paddingHorizontal: claySpacing.sm,
    paddingVertical: claySpacing.xs,
  },
  statItemInline: {
    paddingVertical: 0,
  },
  statItemPressed: {
    backgroundColor: profileColors.surfaceWell,
  },
  statLabel: {
    fontFamily: fontFamilies.regular,
  },
  statLabelInline: {
    color: profileColors.textSecondary,
  },
  statValue: {
    ...tabularNums,
    color: profileColors.text,
    fontFamily: fontFamilies.bold,
  },
  statValueInline: {
    ...tabularNums,
    color: profileColors.text,
    fontFamily: fontFamilies.semiBold,
    // ClayText centres text vertically, which on the web drops a nested span below the line's baseline.
    textAlignVertical: 'auto',
  },
  stats: {
    columnGap: claySpacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -claySpacing.sm,
    marginTop: claySpacing.sm,
  },
  tabs: {
    marginTop: claySpacing.sm,
  },
  username: {
    color: profileColors.caption,
    flexShrink: 1,
    fontSize: 14,
  },
  usernameRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: claySpacing.sm,
    marginTop: 2,
  },
}));
