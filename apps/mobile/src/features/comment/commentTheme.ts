import { clayColors } from '../../theme/colors';
import { clayRadii } from '../../theme/spacing';
import { themed } from '../../theme/themed';

export const commentColors = themed(() => ({
  background: clayColors.canvas,
  border: clayColors.border,
  caption: clayColors.caption,
  handle: clayColors.border,
  inputBg: clayColors.surfaceWell,
  liked: clayColors.liked,
  overlay: clayColors.scrim,
  placeholder: clayColors.caption,
  primary: clayColors.primary,
  primaryDisabled: clayColors.primarySoft,
  primaryPressed: clayColors.primaryPressed,
  surface: clayColors.surface,
  text: clayColors.text,
  textSecondary: clayColors.textSecondary,
  unliked: clayColors.caption,
}) as const);

export const commentRadii = {
  avatar: 20,
  button: clayRadii.control,
  input: clayRadii.control,
  modal: clayRadii.modal,
} as const;
