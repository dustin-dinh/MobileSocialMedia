import { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ClaySurface } from '../../../components/ui/ClaySurface';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayMotion, useReducedMotion } from '../../../theme/motion';
import { clayRadii } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';
import { REACTIONS, type ReactionType } from '../reactions';

const ITEM_SIZE = 44;
const BAR_PADDING = 6;
const BAR_WIDTH = REACTIONS.length * ITEM_SIZE + BAR_PADDING * 2;
const BAR_HEIGHT = ITEM_SIZE + BAR_PADDING * 2;

type ReactionBarProps = {
  /** Desktop web: the mouse entered / left the bar (it opens on hover there). */
  onHoverIn?: () => void;
  onHoverOut?: () => void;
  onSelect: (type: ReactionType) => void;
  selected?: ReactionType | null;
  style?: StyleProp<ViewStyle>;
};

/** The row of reactions itself; the caller places it. It rises in over `base`, unless motion is reduced. */
export function ReactionBar({ onHoverIn, onHoverOut, onSelect, selected, style }: ReactionBarProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    Animated.timing(progress, {
      duration: reduced ? 0 : clayMotion.base,
      easing: clayMotion.easeOut,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [progress, reduced]);

  return (
    <Animated.View
      style={[
        styles.arrival,
        style,
        {
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
      ]}
    >
      <ClaySurface
        borderRadius={clayRadii.pill}
        onPointerEnter={onHoverIn}
        onPointerLeave={onHoverOut}
        style={styles.bar}
        variant="dialog"
      >
        {REACTIONS.map((reaction) => (
          <Pressable
            accessibilityLabel={reaction.label}
            accessibilityRole="button"
            accessibilityState={{ selected: reaction.type === selected }}
            key={reaction.type}
            onPress={() => onSelect(reaction.type)}
            style={(state) => [
              styles.item,
              reaction.type === selected && styles.itemSelected,
              (state.pressed || isHovered(state)) && styles.itemPressed,
            ]}
          >
            <ClayText style={styles.emoji} variant="title">
              {reaction.emoji}
            </ClayText>
          </Pressable>
        ))}
      </ClaySurface>
    </Animated.View>
  );
}

type ReactionPickerProps = {
  /** Where the like button is on screen; the bar opens just above it. */
  anchor: { x: number; y: number } | null;
  onClose: () => void;
  onSelect: (type: ReactionType) => void;
  selected?: ReactionType | null;
};

/** The row of reactions that appears when the like button is held. */
export function ReactionPicker({ anchor, onClose, onSelect, selected }: ReactionPickerProps) {
  const { width } = useWindowDimensions();

  if (!anchor) {
    return null;
  }

  // Keep the whole bar on screen whatever the button's position.
  const left = Math.min(Math.max(8, anchor.x - 8), width - BAR_WIDTH - 8);
  const top = Math.max(8, anchor.y - BAR_HEIGHT - 8);

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible>
      <Pressable
        accessibilityLabel="Đóng bảng cảm xúc"
        accessibilityRole="button"
        onPress={onClose}
        style={styles.overlay}
      >
        <ReactionBar onSelect={onSelect} selected={selected} style={{ left, top }} />
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  arrival: {
    position: 'absolute',
  },
  bar: {
    flexDirection: 'row',
    padding: BAR_PADDING,
  },
  emoji: {
    fontSize: 26,
    lineHeight: 34,
  },
  item: {
    alignItems: 'center',
    height: ITEM_SIZE,
    justifyContent: 'center',
    width: ITEM_SIZE,
  },
  itemPressed: {
    transform: [{ scale: 1.25 }],
  },
  // The reaction already given: choosing it again removes it.
  itemSelected: {
    backgroundColor: clayColors.primarySoft,
    borderRadius: clayRadii.pill,
  },
  overlay: {
    flex: 1,
  },
}));
