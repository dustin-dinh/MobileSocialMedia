import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ScreenHeader } from '../../../components/common/ScreenHeader';
import { ToastHost } from '../../../components/common/toast';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClaySurface } from '../../../components/ui/ClaySurface';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii, claySpacing } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';

type ChatPanelProps = {
  children: ReactNode;
  /** Desktop web: a fixed height, for a panel whose content is a list. */
  tall?: boolean;
  onClose: () => void;
  title: string;
  visible: boolean;
};

/**
 * Secondary content of a chat (its overview, its search): a full page with a back
 * button on phones, a centred dialog on desktop web like the app's other sheets.
 * The system back button and Escape close it.
 */
export function ChatPanel({ children, onClose, tall = false, title, visible }: ChatPanelProps) {
  const { dialogOverlay, dialogSheet } = useLayout();

  return (
    <Modal
      animationType={dialogSheet ? 'fade' : 'slide'}
      onRequestClose={onClose}
      transparent={Boolean(dialogSheet)}
      visible={visible}
    >
      {dialogSheet ? (
        <Pressable
          accessibilityLabel={`Đóng ${title}`}
          accessibilityRole="button"
          onPress={onClose}
          style={[styles.overlay, dialogOverlay]}
        >
          <Pressable
            accessibilityLabel={title}
            onPress={() => {
              // Taps inside the dialog must not dismiss it.
            }}
            style={[dialogSheet, tall && styles.tall]}
          >
            <ClaySurface style={styles.dialog} variant="dialog">
              <View style={styles.dialogHeader}>
                <ClayText level={2} numberOfLines={1} style={styles.fill} variant="heading">
                  {title}
                </ClayText>
                <Pressable
                  accessibilityLabel="Đóng"
                  accessibilityRole="button"
                  onPress={onClose}
                  style={(state) => [styles.close, (state.pressed || isHovered(state)) && styles.closeActive]}
                >
                  <ClayIcon color={clayColors.textSecondary} name="X" size={20} />
                </Pressable>
              </View>
              {children}
            </ClaySurface>
          </Pressable>
        </Pressable>
      ) : (
        <View style={styles.page}>
          <ScreenHeader onBack={onClose} title={title} />
          {children}
        </View>
      )}
      <ToastHost bottomOffset={24} />
    </Modal>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    close: {
      alignItems: 'center',
      borderRadius: clayRadii.pill,
      height: clayDimensions.minTouchTarget,
      justifyContent: 'center',
      marginRight: -claySpacing.md,
      width: clayDimensions.minTouchTarget,
    },
    closeActive: {
      backgroundColor: clayColors.surfaceWell,
    },
    dialog: {
      flex: 1,
    },
    dialogHeader: {
      alignItems: 'center',
      borderBottomColor: clayColors.rule,
      borderBottomWidth: 1,
      flexDirection: 'row',
      minHeight: 60,
      paddingHorizontal: claySpacing.lg,
    },
    fill: {
      flex: 1,
    },
    overlay: {
      backgroundColor: clayColors.scrim,
      flex: 1,
    },
    page: {
      backgroundColor: clayColors.canvas,
      flex: 1,
    },
    tall: {
      height: 560,
      maxHeight: '100%',
    },
  }),
);
