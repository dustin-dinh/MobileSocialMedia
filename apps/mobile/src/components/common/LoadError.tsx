import { StyleSheet, View } from 'react-native';

import { clayColors } from '../../theme/colors';
import { claySpacing } from '../../theme/spacing';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayButton } from '../ui/ClayButton';
import { ClayText } from '../ui/ClayText';
import { themed } from '../../theme/themed';

type LoadErrorProps = {
  message?: string;
  onRetry?: () => void;
  title?: string;
};

/**
 * Full-area error state for a screen whose first load failed, or whose target
 * is gone. Same build as `EmptyState` (mark in a tinted circle, title, one
 * line, one action) in the negative pair, so the two read as one family.
 */
export function LoadError({
  message = 'Kiểm tra kết nối mạng rồi thử lại.',
  onRetry,
  title = 'Không tải được nội dung',
}: LoadErrorProps) {
  return (
    <View accessibilityRole="alert" style={styles.container}>
      <View style={styles.badge}>
        <ClayIcon color={clayColors.error} name="WarningCircle" size={24} />
      </View>
      <ClayText level={2} style={styles.title} variant="heading">
        {title}
      </ClayText>
      <ClayText style={styles.message} variant="body">
        {message}
      </ClayText>
      {onRetry ? (
        <ClayButton
          accessibilityLabel="Thử tải lại"
          onPress={onRetry}
          style={styles.button}
          title="Thử lại"
          variant="secondary"
        />
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  badge: {
    alignItems: 'center',
    backgroundColor: clayColors.errorBg,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: claySpacing.base,
    width: 64,
  },
  button: {
    marginTop: claySpacing.base,
  },
  container: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: claySpacing.xl,
    paddingVertical: claySpacing.xxxl,
  },
  message: {
    color: clayColors.textSecondary,
    marginTop: claySpacing.xs,
    maxWidth: 320,
    textAlign: 'center',
  },
  title: {
    textAlign: 'center',
  },
}));
