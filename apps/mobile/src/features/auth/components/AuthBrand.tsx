import { StyleSheet, View } from 'react-native';

import { CloverMark } from '../../../components/ui/CloverMark';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { clayRadii } from '../../../theme/spacing';
import { themed } from '../../../theme/themed';

type AuthBrandProps = {
  /** 1 where the product name is the screen's title (Splash). */
  level?: 1;
  /** `lg` is the Splash lockup: a bigger mark above the name. */
  size?: 'md' | 'lg';
  /** `onGradient`: on the hero panel, where a gradient mark would vanish: a white tile and white name. */
  tone?: 'default' | 'onGradient';
};

/** The product's lockup: the Clover flower beside the name (above it at `lg`). */
export function AuthBrand({ level, size = 'md', tone = 'default' }: AuthBrandProps) {
  const isLarge = size === 'lg';
  const isOnGradient = tone === 'onGradient';
  const markSize = isLarge ? 88 : 36;
  const mark = isOnGradient ? (
    // On the hero panel a gradient flower would blend in: seat it on a white tile.
    <View style={[styles.tile, isLarge && styles.tileLarge]}>
      <CloverMark size={markSize - 10} />
    </View>
  ) : (
    <CloverMark size={markSize} />
  );

  return (
    <View style={[styles.container, isLarge && styles.containerLarge]}>
      {mark}
      <ClayText
        level={level}
        style={isOnGradient ? styles.nameOnGradient : undefined}
        variant={isLarge ? 'title' : 'heading'}
      >
        Clover
      </ClayText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  containerLarge: {
    flexDirection: 'column',
    gap: 16,
  },
  tile: {
    alignItems: 'center',
    backgroundColor: clayColors.surface,
    borderRadius: clayRadii.control,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  tileLarge: {
    borderRadius: clayRadii.dialog,
    height: 88,
    width: 88,
  },
  nameOnGradient: {
    color: clayColors.onPrimary,
  },
}));
