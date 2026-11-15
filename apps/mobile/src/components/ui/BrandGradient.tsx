import { useId, useState, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { clayColors } from "../../theme/colors";

type BrandGradientProps = {
  children?: ReactNode;
  /** Two or more stops; defaults to the brand gradient (rose to violet). */
  colors?: readonly string[];
  /** Direction: `diagonal` (top-left to bottom-right), `horizontal` or `vertical`. */
  direction?: "diagonal" | "horizontal" | "vertical";
  style?: StyleProp<ViewStyle>;
};

const ENDS = {
  diagonal: { x2: "1", y2: "1" },
  horizontal: { x2: "1", y2: "0" },
  vertical: { x2: "0", y2: "1" },
} as const;

/**
 * A view filled with a gradient: the brand mark, story rings, hero panels.
 * Drawn with react-native-svg so it looks the same on Android, iOS and the web
 * (React Native has no stable gradient background). Size and radius come from
 * `style`; children sit on top. Keep it to small marks and a few hero moments.
 *
 * The SVG gets the measured pixel size of the view, not "100%": on iPhone (Expo Go) a
 * percent-sized SVG kept its first size when the text on top wrapped to another line, so the
 * gradient came out shorter and narrower than the block and the last line ran off it.
 */
export function BrandGradient({
  children,
  colors = [clayColors.gradientStart, clayColors.gradientEnd],
  direction = "diagonal",
  style,
}: BrandGradientProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) =>
      current && current.width === width && current.height === height
        ? current
        : { width, height },
    );
  };

  return (
    <View
      onLayout={onLayout}
      style={[styles.container, { backgroundColor: colors[0] }, style]}
    >
      {size ? (
        <Svg
          height={size.height}
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
          width={size.width}
        >
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" {...ENDS[direction]}>
              {colors.map((color, index) => (
                <Stop
                  key={color + index}
                  offset={index / (colors.length - 1)}
                  stopColor={color}
                />
              ))}
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${id})`} height={size.height} width={size.width} />
        </Svg>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
  },
});
