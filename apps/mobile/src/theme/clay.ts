import { ViewStyle } from 'react-native';
import { clayColors } from './colors';
import { clayRadii } from './spacing';
import { themed } from './themed';
import { activeThemeName } from './themeStore';

export type ClayElevation = 1 | 2 | 3;

const NO_SHADOW = '0px 0px 0px rgba(0,0,0,0)';

/**
 * Shadows (design v2): content blocks get one very soft shadow so white sits on
 * the ground without a hard edge; layers that float above the page (dialogs,
 * sheets, toasts, menus) get a deeper one. Nothing else has a shadow.
 *
 * `boxShadow` is used (not `elevation` / `shadow*`) because it renders the
 * same on Android and iOS.
 *
 * Dark theme: a soft shadow does not show on a near-black ground, so blocks rely on their
 * edge and one tone step; floating layers keep a deep black shadow.
 */
export function getClayBoxShadow(
  type: 'raised' | 'raisedPrimary' | 'inset' | 'card' | 'pill' | 'lite' | 'floating',
): string {
  const dark = activeThemeName() === 'dark';

  switch (type) {
    case 'floating':
      return dark ? '0px 16px 40px rgba(0,0,0,0.6)' : '0px 16px 40px rgba(23,21,28,0.18)';
    case 'raised':
    case 'card':
      return dark ? NO_SHADOW : '0px 1px 2px rgba(23,21,28,0.04), 0px 6px 20px rgba(23,21,28,0.05)';
    case 'raisedPrimary':
      return '0px 6px 16px rgba(224,36,94,0.28)';
    case 'pill':
    case 'inset':
    case 'lite':
    default:
      return NO_SHADOW;
  }
}

/** A content block on the page: white, rounded, a faint edge and a soft shadow. */
const flatCard = (): ViewStyle => ({
  backgroundColor: clayColors.surfaceHigh,
  borderColor: clayColors.border,
  borderRadius: clayRadii.card,
  borderWidth: 1,
  boxShadow: getClayBoxShadow('card'),
});

/** The same block without a shadow: rows of a long list, where shadows would stack. */
const liteCard = (): ViewStyle => ({
  backgroundColor: clayColors.surfaceHigh,
  borderColor: clayColors.border,
  borderRadius: clayRadii.card,
  borderWidth: 1,
});

export const clayStyles = themed(() => ({
  raised: flatCard(),
  raisedCard: flatCard(),
  // Lite tier: what list items use (no shadow).
  raisedLite: liteCard(),

  raisedPrimary: {
    backgroundColor: clayColors.primary,
    borderRadius: clayRadii.control,
  } as ViewStyle,

  inset: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.control,
    borderWidth: 1,
  } as ViewStyle,

  pill: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
  } as ViewStyle,

  /** A list row: full width, separated from the next one by a hairline. */
  row: {
    backgroundColor: clayColors.surface,
    borderBottomColor: clayColors.border,
    borderBottomWidth: 1,
  } as ViewStyle,

  /** Dialogs, bottom sheets, toasts, menus: the deep shadow. */
  floating: {
    backgroundColor: clayColors.surfaceHigh,
    borderColor: clayColors.border,
    borderWidth: 1,
    boxShadow: getClayBoxShadow('floating'),
  } as ViewStyle,
}));
