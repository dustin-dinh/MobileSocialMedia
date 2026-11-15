import { Pressable, StyleSheet, View } from 'react-native';

import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayRadii, claySpacing } from '../../../theme/spacing';
import type { PostPrivacy } from '../../feed/types';
import { PostSheet, SheetOption } from './PostSheet';
import { themed } from '../../../theme/themed';

export type PostPrivacyModalProps = {
  currentPrivacy: PostPrivacy;
  onClose: () => void;
  onSelectPrivacy: (privacy: PostPrivacy) => void;
  visible: boolean;
};

type PrivacyOption = {
  description: string;
  icon: 'GlobeSimple' | 'Users' | 'LockKey';
  key: PostPrivacy;
  label: string;
};

const PRIVACY_OPTIONS: PrivacyOption[] = [
  {
    description: 'Bất kỳ ai trên ứng dụng đều có thể xem bài viết',
    icon: 'GlobeSimple',
    key: 'PUBLIC',
    label: 'Công khai',
  },
  {
    description: 'Chỉ người theo dõi và bạn bè mới có thể xem',
    icon: 'Users',
    key: 'FRIENDS',
    label: 'Bạn bè',
  },
  {
    description: 'Chỉ một mình bạn có thể xem bài viết này',
    icon: 'LockKey',
    key: 'ONLY_ME',
    label: 'Chỉ mình tôi',
  },
];

export function PostPrivacyModal({
  currentPrivacy,
  onClose,
  onSelectPrivacy,
  visible,
}: PostPrivacyModalProps) {
  return (
    <PostSheet
      closeLabel="Đóng tuỳ chọn quyền riêng tư"
      onClose={onClose}
      sheetLabel="Danh sách quyền riêng tư"
      subtitle="Quyền riêng tư quyết định phạm vi người có thể nhìn thấy nội dung của bạn."
      title="Ai có thể xem bài viết này?"
      visible={visible}
    >
      {PRIVACY_OPTIONS.map((option) => (
        <SheetOption
          accessibilityLabel={`Chọn quyền riêng tư: ${option.label}`}
          description={option.description}
          icon={option.icon}
          key={option.key}
          label={option.label}
          onPress={() => {
            onSelectPrivacy(option.key);
            onClose();
          }}
          selected={option.key === currentPrivacy}
        />
      ))}
    </PostSheet>
  );
}

/**
 * The audience of a post as a small pill; with `onPress` it opens the audience sheet.
 */
export function PrivacyPill({
  onPress,
  privacy = 'PUBLIC',
}: {
  onPress?: () => void;
  privacy?: PostPrivacy;
}) {
  const meta = PRIVACY_OPTIONS.find((item) => item.key === privacy) ?? PRIVACY_OPTIONS[0];

  return (
    <Pressable
      accessibilityLabel={`Quyền riêng tư hiện tại: ${meta.label}. Bấm để thay đổi.`}
      accessibilityRole="button"
      disabled={!onPress}
      // 32px tall: the slop brings the touch area to 44.
      hitSlop={6}
      onPress={onPress}
      style={(state) => [styles.pill, (state.pressed || isHovered(state)) && styles.pillPressed]}
    >
      <ClayIcon color={clayColors.textSecondary} name={meta.icon} size={16} />
      <ClayText style={styles.pillText} variant="caption">
        {meta.label}
      </ClayText>
      {onPress ? (
        // The icon set has no down caret here: the left one, turned.
        <View style={styles.pillCaret}>
          <ClayIcon color={clayColors.textSecondary} name="CaretLeft" size={16} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  pill: {
    alignItems: 'center',
    backgroundColor: clayColors.surfaceWell,
    borderRadius: clayRadii.pill,
    flexDirection: 'row',
    gap: claySpacing.xs,
    minHeight: 32,
    paddingHorizontal: claySpacing.md,
  },
  pillCaret: {
    marginRight: -claySpacing.xs,
    transform: [{ rotate: '-90deg' }],
  },
  pillPressed: {
    backgroundColor: clayColors.border,
  },
  pillText: {
    color: clayColors.textSecondary,
  },
}));
