import { StyleSheet, View } from 'react-native';

import { ClayIcon, type ClayIconName } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { clayRadii } from '../../../theme/spacing';
import { IntroPicture } from '../../onboarding/components/IntroPicture';
import { themed } from '../../../theme/themed';

/** The panel is 520 wide with 48 padding. */
const PANEL_CONTENT_WIDTH = 424;

const POINTS: { icon: ClayIconName; text: string }[] = [
  { icon: 'Inbox', text: 'Tin nhắn từ người lạ vào mục Tin nhắn chờ' },
  { icon: 'EyeSlash', text: 'Ảnh nhạy cảm được làm mờ, chạm để xem' },
  { icon: 'TriangleWarning', text: 'Cảnh báo tin nhắn có dấu hiệu lừa đảo' },
];

/**
 * Desktop register, product panel (on the brand gradient): why the 18+ rule is
 * there and what it buys. The points sit in a white block, because small text
 * on the gradient itself would not reach contrast.
 */
export function RegisterShowcase({ statement }: { statement: string }) {
  return (
    <View style={styles.panel}>
      <ClayText style={styles.statement} variant="display">
        {statement}
      </ClayText>
      <View style={styles.points}>
        {POINTS.map((point) => (
          <View key={point.text} style={styles.point}>
            <View style={styles.pointIcon}>
              <ClayIcon color={clayColors.primary} name={point.icon} size={20} />
            </View>
            <ClayText style={styles.pointText} variant="body">
              {point.text}
            </ClayText>
          </View>
        ))}
      </View>
      {/* The conversation the points describe. */}
      <View style={styles.chat}>
        <IntroPicture kind="safety" layoutWidth={PANEL_CONTENT_WIDTH} style={styles.chatPicture} />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  chat: {
    height: 280,
    marginTop: 32,
  },
  chatPicture: {
    justifyContent: 'flex-start',
    marginBottom: 0,
  },
  panel: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 48,
    paddingTop: 48,
  },
  point: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  pointIcon: {
    alignItems: 'center',
    backgroundColor: clayColors.primarySoft,
    borderRadius: clayRadii.control,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  pointText: {
    flex: 1,
  },
  points: {
    backgroundColor: clayColors.surface,
    marginTop: 32,
    borderRadius: clayRadii.card,
    gap: 16,
    padding: 20,
  },
  statement: {
    color: clayColors.onPrimary,
  },
}));
