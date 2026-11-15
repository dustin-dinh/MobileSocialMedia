import { StyleSheet, View } from 'react-native';

import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { clayRadii } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';

type FormMessageProps = {
  message: string | null;
  tone?: 'error' | 'info' | 'success';
};

const TONES = themed(() => ({
  error: { background: clayColors.errorBg, icon: 'WarningCircle', iconColor: clayColors.error, ink: clayColors.errorInk },
  info: { background: clayColors.primarySoft, icon: null, iconColor: clayColors.primaryInk, ink: clayColors.primaryInk },
  success: { background: clayColors.successBg, icon: 'Check', iconColor: clayColors.success, ink: clayColors.text },
}) as const);

/** A status line over the form's button. An icon sits beside the words: colour is not the only sign. */
export function FormMessage({ message, tone = 'info' }: FormMessageProps) {
  if (!message) {
    return null;
  }

  const { background, icon, iconColor, ink } = TONES[tone];

  return (
    <View accessibilityRole="alert" style={[styles.container, { backgroundColor: background }]}>
      {icon ? <ClayIcon color={iconColor} name={icon} size={16} weight={tone === 'success' ? 'bold' : 'regular'} /> : null}
      <ClayText style={[styles.message, { color: ink }]} variant="caption">
        {message}
      </ClayText>
    </View>
  );
}

const styles = StyleSheet.create({
  // Pale status pairs: tint ground, dark ink, no edge.
  container: {
    alignItems: 'flex-start',
    borderRadius: clayRadii.control,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  message: {
    flex: 1,
  },
});
