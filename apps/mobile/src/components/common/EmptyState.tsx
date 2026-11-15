import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { clayColors } from '../../theme/colors';
import { claySpacing } from '../../theme/spacing';
import { ClayIcon, type ClayIconName } from '../icons/ClayIcon';
import { ClayButton } from '../ui/ClayButton';
import { ClayText } from '../ui/ClayText';
import { themed } from '../../theme/themed';

type EmptyStateProps = {
  /** One primary action that gets the person out of the empty state. */
  action?: { label: string; onPress: () => void };
  /** Extra content under the text (replaces or follows the action). */
  children?: ReactNode;
  icon: ClayIconName;
  style?: StyleProp<ViewStyle>;
  text?: string;
  title: string;
  /** `accent` for neutral information, `primary` (default) for the product's own moments. */
  tone?: 'primary' | 'accent';
};

/**
 * The shared empty state: an icon in a tinted circle, a short title, one line
 * of help and at most one action. Every "nothing here yet" in the app uses it,
 * so they read as one family.
 */
export function EmptyState({ action, children, icon, style, text, title, tone = 'primary' }: EmptyStateProps) {
  const isAccent = tone === 'accent';

  return (
    <View style={[styles.container, style]}>
      <View style={[styles.badge, isAccent && styles.badgeAccent]}>
        <ClayIcon color={isAccent ? clayColors.accent : clayColors.primary} name={icon} size={28} />
      </View>
      <ClayText level={2} style={styles.title} variant="heading">
        {title}
      </ClayText>
      {text ? (
        <ClayText style={styles.text} variant="body">
          {text}
        </ClayText>
      ) : null}
      {action ? (
        <ClayButton
          accessibilityLabel={action.label}
          label={action.label}
          onPress={action.onPress}
          style={styles.action}
        />
      ) : null}
      {children}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  action: {
    marginTop: claySpacing.base,
  },
  badge: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: claySpacing.base,
    width: 64,
  },
  badgeAccent: {
    backgroundColor: clayColors.accentSoft,
  },
  container: {
    alignItems: 'center',
    paddingHorizontal: claySpacing.xl,
    paddingVertical: claySpacing.xxxl,
  },
  text: {
    color: clayColors.textSecondary,
    marginTop: claySpacing.xs,
    maxWidth: 320,
    textAlign: 'center',
  },
  title: {
    textAlign: 'center',
  },
}));
