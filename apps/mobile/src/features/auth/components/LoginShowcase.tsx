import { StyleSheet, View } from 'react-native';

import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { webLayout } from '../../../theme/layout';
import { IntroPicture } from '../../onboarding/components/IntroPicture';
import { themed } from '../../../theme/themed';

/** The reel and the conversation are phone screens: laid out at a phone's width, then shrunk. */
const PHONE_WIDTH = 390;

/**
 * Desktop sign-in, product panel (sits on the brand gradient): what the product
 * is, said once, and pieces of its own interface (a post as the feed column
 * draws it, a reel, a guarded conversation) rising from the panel's lower edge.
 */
export function LoginShowcase({ statement }: { statement: string }) {
  return (
    <View style={styles.panel}>
      <ClayText style={styles.statement} variant="display">
        {statement}
      </ClayText>
      <View style={styles.picture}>
        <View style={styles.post}>
          <IntroPicture kind="post" layoutWidth={webLayout.feedWidth} style={styles.fromTop} />
        </View>
        <View style={styles.phoneColumn}>
          <View style={styles.reel}>
            <IntroPicture kind="reel" layoutWidth={PHONE_WIDTH} style={styles.fromTop} />
          </View>
          <View style={styles.chat}>
            <IntroPicture kind="safety" layoutWidth={PHONE_WIDTH} style={styles.fromTop} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  chat: {
    height: 120,
  },
  fromTop: {
    justifyContent: 'flex-start',
    marginBottom: 0,
  },
  panel: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 48,
    paddingTop: 48,
  },
  phoneColumn: {
    gap: 12,
    width: 160,
  },
  picture: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    marginTop: 32,
  },
  // Starts lower than the reel beside it, so the three pieces read as one composition, not a grid.
  post: {
    flex: 1,
    height: 340,
    marginTop: 32,
  },
  reel: {
    height: 260,
  },
  statement: {
    color: clayColors.onPrimary,
  },
}));
