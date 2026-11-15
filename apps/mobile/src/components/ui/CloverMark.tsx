import { Image } from 'expo-image';
import type { StyleProp, ImageStyle } from 'react-native';

// A 3D render of the four-petal flower (see assets/brand/build_clover.py). Transparent background.
const SOURCE = require('../../../assets/brand/clover-mark.png');

type CloverMarkProps = {
  size?: number;
  style?: StyleProp<ImageStyle>;
};

/**
 * Clover's mark: the flower alone, no tile. Decorative wherever the name sits beside
 * it, so it is hidden from screen readers; give the surrounding control its own label.
 */
export function CloverMark({ size = 32, style }: CloverMarkProps) {
  return (
    <Image
      accessibilityElementsHidden
      contentFit="contain"
      importantForAccessibility="no-hide-descendants"
      source={SOURCE}
      style={[{ height: size, width: size }, style]}
    />
  );
}
