import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { clayColors } from '../../../theme/colors';
import { desktopEvents } from '../../../navigation/desktop/desktopEvents';
import { clayStyles } from '../../../theme/clay';
import { clayRadii } from '../../../theme/spacing';
import { PostComposer, type PostComposerHandle } from '../screens/CreateScreen';
import { themed } from '../../../theme/themed';

/**
 * Desktop web: the new-post form as a centred dialog, opened from the side
 * navigation ("Đăng bài") and from the feed's composer row. Phones keep the
 * Create tab.
 */
export function ComposeDialog() {
  const [open, setOpen] = useState(false);
  const composer = useRef<PostComposerHandle>(null);

  useEffect(() => desktopEvents.onOpenCompose(() => setOpen(true)), []);

  const close = useCallback(() => setOpen(false), []);
  // Escape and the scrim go through the composer, which asks before a draft is lost.
  const requestClose = () => composer.current?.cancel();

  if (!open) {
    return null;
  }

  return (
    <Modal animationType="fade" onRequestClose={requestClose} transparent visible>
      <View style={styles.overlay}>
        {/* Not a tab stop: the keyboard closes the dialog with Escape or its close button. */}
        <Pressable
          accessibilityLabel="Đóng"
          focusable={false}
          onPress={requestClose}
          style={StyleSheet.absoluteFill}
        />
        <View aria-label="Bài viết mới" aria-modal role="dialog" style={styles.card}>
          <PostComposer onDone={close} ref={composer} />
        </View>
      </View>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    ...clayStyles.floating,
    borderRadius: clayRadii.dialog,
    height: 520,
    maxHeight: '100%',
    maxWidth: 560,
    overflow: 'hidden',
    width: '100%',
  },
  overlay: {
    alignItems: 'center',
    backgroundColor: clayColors.scrim,
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
}));
