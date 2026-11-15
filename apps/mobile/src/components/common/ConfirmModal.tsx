import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';

import { clayColors } from '../../theme/colors';
import { claySpacing } from '../../theme/spacing';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayButton } from '../ui/ClayButton';
import { ClaySurface } from '../ui/ClaySurface';
import { ClayText } from '../ui/ClayText';
import { useArrival } from '../ui/useArrival';
import { ToastHost } from './toast';
import { themed } from '../../theme/themed';

export type ConfirmModalProps = {
  cancelLabel?: string;
  confirmLabel: string;
  /** Red confirm button and icon, for actions that cannot be undone. */
  destructive?: boolean;
  icon?: string;
  /** Disables both buttons and blocks dismissal while the action runs. */
  isBusy?: boolean;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
  visible: boolean;
};

/**
 * Confirmation dialog shared by every destructive or irreversible action
 * (delete comment, sign out, block, delete account...): a mark in a tinted
 * circle, the question, what it means, then cancel and confirm side by side.
 */
export function ConfirmModal({
  cancelLabel = 'Huỷ',
  confirmLabel,
  destructive = false,
  icon = 'WarningCircle',
  isBusy = false,
  message,
  onCancel,
  onConfirm,
  title,
  visible,
}: ConfirmModalProps) {
  const arrival = useArrival(visible, 12);

  return (
    <Modal
      animationType="fade"
      onRequestClose={isBusy ? undefined : onCancel}
      transparent
      visible={visible}
    >
      <Pressable
        accessibilityLabel="Đóng hộp thoại xác nhận"
        accessibilityRole="button"
        disabled={isBusy}
        onPress={onCancel}
        style={styles.overlay}
      >
        <Animated.View style={[styles.dialogWrap, arrival]}>
          <Pressable
            accessibilityLabel={title}
            onPress={() => {
              // Taps inside the dialog must not dismiss it.
            }}
            style={styles.dialogPress}
          >
            <ClaySurface variant="dialog" style={styles.dialog}>
              <View style={[styles.icon, destructive && styles.iconDestructive]}>
                <ClayIcon
                  color={destructive ? clayColors.error : clayColors.primary}
                  name={icon}
                  size={24}
                />
              </View>

              <ClayText level={2} variant="heading" style={styles.title}>
                {title}
              </ClayText>
              <ClayText variant="body" style={styles.message}>
                {message}
              </ClayText>

              <View style={styles.actions}>
                <View style={styles.buttonHalf}>
                  <ClayButton
                    accessibilityLabel={cancelLabel}
                    disabled={isBusy}
                    onPress={onCancel}
                    variant="secondary"
                  >
                    {cancelLabel}
                  </ClayButton>
                </View>
                <View style={styles.buttonHalf}>
                  <ClayButton
                    accessibilityLabel={confirmLabel}
                    disabled={isBusy}
                    isLoading={isBusy}
                    onPress={onConfirm}
                    variant={destructive ? 'danger' : 'primary'}
                  >
                    {confirmLabel}
                  </ClayButton>
                </View>
              </View>
            </ClaySurface>
          </Pressable>
        </Animated.View>
        <ToastHost bottomOffset={24} />
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: claySpacing.md,
    marginTop: claySpacing.xl,
    width: '100%',
  },
  buttonHalf: {
    flex: 1,
  },
  dialog: {
    alignItems: 'center',
    padding: claySpacing.xl,
  },
  dialogPress: {
    // The dialog swallows scrim taps; without this the whole of it shows a hand cursor on the web.
    cursor: 'auto',
  },
  dialogWrap: {
    maxWidth: 400,
    width: '88%',
  },
  icon: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    marginBottom: claySpacing.base,
    width: 48,
  },
  iconDestructive: {
    backgroundColor: clayColors.errorBg,
  },
  message: {
    color: clayColors.textSecondary,
    marginTop: claySpacing.sm,
    textAlign: 'center',
  },
  overlay: {
    alignItems: 'center',
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    textAlign: 'center',
  },
}));
