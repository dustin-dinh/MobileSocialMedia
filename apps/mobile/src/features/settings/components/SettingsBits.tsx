import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ClayIcon, type ClayIconName } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayStyles } from '../../../theme/clay';
import { clayColors } from '../../../theme/colors';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { themed } from '../../../theme/themed';

export type SettingsTone = 'accent' | 'danger' | 'neutral' | 'primary' | 'warning';

const TONES = themed<Record<SettingsTone, { bg: string; ink: string }>>(() => ({
  accent: { bg: clayColors.accentSoft, ink: clayColors.accent },
  danger: { bg: clayColors.errorBg, ink: clayColors.error },
  neutral: { bg: clayColors.surfaceWell, ink: clayColors.textSecondary },
  primary: { bg: clayColors.primarySoft, ink: clayColors.primary },
  warning: { bg: clayColors.warningBg, ink: clayColors.warningInk },
}));

/** An icon in a small tinted square (rows) or circle (status headers). */
export function IconTile({
  icon,
  round = false,
  size = 32,
  tone = 'accent',
}: {
  icon: ClayIconName | string;
  round?: boolean;
  size?: number;
  tone?: SettingsTone;
}) {
  const { bg, ink } = TONES[tone];

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: bg,
        borderRadius: round ? clayRadii.pill : clayRadii.small + 2,
        height: size,
        justifyContent: 'center',
        width: size,
      }}
    >
      <ClayIcon color={ink} name={icon} size={size >= 48 ? 24 : 16} />
    </View>
  );
}

/** A white inset block (gutter 16, radius 16) holding a form or a list of rows. */
export function SettingsCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** The top of a settings sub-screen: a tinted icon, what the setting is, its state, one line of help. */
export function StatusCard({
  children,
  icon,
  on,
  text,
  title,
  tone = 'accent',
}: {
  children?: ReactNode;
  icon: ClayIconName | string;
  /** Shows an "on / off" pill; leave out for a plain header. */
  on?: boolean;
  text?: string;
  title: string;
  tone?: SettingsTone;
}) {
  return (
    <SettingsCard>
      <View style={styles.statusHead}>
        <IconTile icon={icon} round size={48} tone={tone} />
        <View style={styles.statusText}>
          <ClayText level={2} variant="heading">
            {title}
          </ClayText>
          {on === undefined ? null : (
            <View style={[styles.pill, on ? styles.pillOn : styles.pillOff]}>
              {on ? <ClayIcon color={clayColors.success} name="Check" size={16} weight="bold" /> : null}
              <ClayText style={[styles.pillText, { color: on ? clayColors.text : clayColors.textSecondary }]} variant="meta">
                {on ? 'Đang bật' : 'Đang tắt'}
              </ClayText>
            </View>
          )}
        </View>
      </View>
      {text ? (
        <ClayText style={styles.statusLine} variant="body">
          {text}
        </ClayText>
      ) : null}
      {children}
    </SettingsCard>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    ...clayStyles.raisedLite,
    padding: claySpacing.base,
  },
  pill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: clayRadii.pill,
    flexDirection: 'row',
    gap: claySpacing.xs,
    marginTop: claySpacing.xs,
    paddingHorizontal: claySpacing.sm,
    paddingVertical: 2,
  },
  pillOff: {
    backgroundColor: clayColors.surfaceWell,
  },
  pillOn: {
    backgroundColor: clayColors.successBg,
  },
  pillText: {
    fontFamily: fontFamilies.medium,
  },
  statusHead: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.base,
  },
  statusLine: {
    color: clayColors.textSecondary,
    lineHeight: 24,
    marginTop: claySpacing.base,
  },
  statusText: {
    flex: 1,
  },
}));

/** Page padding of a settings sub-screen's scroll content. */
export const settingsContent = {
  gap: claySpacing.base,
  paddingHorizontal: clayDimensions.gutter,
  paddingTop: claySpacing.base,
} as const;
