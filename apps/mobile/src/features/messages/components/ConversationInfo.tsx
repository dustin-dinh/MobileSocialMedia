import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { ActionSheetOption } from '../../../components/common/ActionSheet';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';
import type { PostAuthor } from '../../feed/types';
import { ANONYMOUS_USER_ID } from '../services/messageService';
import { PeerAvatar } from './PeerAvatar';

type ConversationInfoProps = {
  muted: boolean;
  /** Absent for a hidden anonymous sender: there is no profile to show. */
  onOpenProfile?: () => void;
  onSearch: () => void;
  onToggleMuted: () => void;
  /** The conversation's own actions (delete, report, block...), as rows. */
  options: ActionSheetOption[];
  peer: PostAuthor;
};

/** "Thông tin cuộc trò chuyện": who it is with, three quick actions, then the conversation's actions. */
export function ConversationInfo({
  muted,
  onOpenProfile,
  onSearch,
  onToggleMuted,
  options,
  peer,
}: ConversationInfoProps) {
  const isAnonymous = peer.id === ANONYMOUS_USER_ID;
  const name = peer.displayName?.trim() || peer.username;

  const quickActions = [
    ...(onOpenProfile ? [{ icon: 'User', label: 'Trang cá nhân', onPress: onOpenProfile }] : []),
    {
      icon: muted ? 'BellSlash' : 'Bell',
      label: muted ? 'Bật thông báo' : 'Tắt thông báo',
      onPress: onToggleMuted,
    },
    { icon: 'MagnifyingGlass', label: 'Tìm kiếm', onPress: onSearch },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.identity}>
        <PeerAvatar peer={peer} size={88} />
        <ClayText numberOfLines={2} style={styles.name} variant="title">
          {name}
        </ClayText>
        <ClayText style={styles.username} variant="caption">
          {isAnonymous ? 'Danh tính được ẩn' : `@${peer.username}`}
        </ClayText>
      </View>

      <View style={styles.quickActions}>
        {quickActions.map((action) => (
          <Pressable
            accessibilityLabel={action.label}
            accessibilityRole="button"
            key={action.label}
            onPress={action.onPress}
            style={styles.quickAction}
          >
            {(state) => (
              <>
                <View
                  style={[styles.quickIcon, (state.pressed || isHovered(state)) && styles.quickIconActive]}
                >
                  <ClayIcon color={clayColors.text} name={action.icon} size={20} />
                </View>
                <ClayText numberOfLines={1} style={styles.quickLabel} variant="caption">
                  {action.label}
                </ClayText>
              </>
            )}
          </Pressable>
        ))}
      </View>

      <View style={styles.rows}>
        {options.map((option) => {
          const color = option.destructive ? clayColors.error : clayColors.text;

          return (
            <Pressable
              accessibilityLabel={option.label}
              accessibilityRole="button"
              key={option.key}
              onPress={option.onPress}
              style={(state) => [styles.row, (state.pressed || isHovered(state)) && styles.rowActive]}
            >
              <View style={styles.rowIcon}>
                <ClayIcon color={color} name={option.icon} size={20} />
              </View>
              <View style={styles.rowText}>
                <ClayText style={{ color }} variant="body" weight="medium">
                  {option.label}
                </ClayText>
                {option.description ? (
                  <ClayText style={styles.rowDescription} variant="caption">
                    {option.description}
                  </ClayText>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    content: {
      paddingBottom: claySpacing.xl,
    },
    identity: {
      alignItems: 'center',
      paddingHorizontal: claySpacing.xl,
      paddingTop: claySpacing.xl,
    },
    name: {
      marginTop: claySpacing.md,
      textAlign: 'center',
    },
    quickAction: {
      alignItems: 'center',
      gap: claySpacing.xs,
      minHeight: clayDimensions.minTouchTarget,
      width: 96,
    },
    quickActions: {
      flexDirection: 'row',
      gap: claySpacing.sm,
      justifyContent: 'center',
      paddingVertical: claySpacing.lg,
    },
    quickIcon: {
      alignItems: 'center',
      backgroundColor: clayColors.surfaceWell,
      borderRadius: clayRadii.pill,
      height: clayDimensions.minTouchTarget,
      justifyContent: 'center',
      width: clayDimensions.minTouchTarget,
    },
    quickIconActive: {
      backgroundColor: clayColors.control,
    },
    quickLabel: {
      color: clayColors.textSecondary,
    },
    row: {
      alignItems: 'center',
      borderRadius: clayRadii.control,
      flexDirection: 'row',
      gap: claySpacing.base,
      minHeight: 52,
      paddingHorizontal: claySpacing.md,
      paddingVertical: claySpacing.sm,
    },
    rowActive: {
      backgroundColor: clayColors.surfaceWell,
    },
    rowDescription: {
      color: clayColors.textSecondary,
      marginTop: 2,
    },
    // One fixed icon slot so every label starts on the same edge.
    rowIcon: {
      alignItems: 'center',
      width: 24,
    },
    rowText: {
      flex: 1,
    },
    // The rule separates "who and quick actions" from what can be done to the conversation.
    rows: {
      borderTopColor: clayColors.rule,
      borderTopWidth: 1,
      paddingHorizontal: claySpacing.sm,
      paddingTop: claySpacing.sm,
    },
    username: {
      color: clayColors.caption,
      marginTop: 2,
    },
  }),
);
