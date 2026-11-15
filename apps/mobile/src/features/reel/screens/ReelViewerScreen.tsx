import { Pressable, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClayIcon } from '../../../components/icons/ClayIcon';
import type { MainStackParamList } from '../../../navigation/types';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { useIsScreenFocused } from '../../../navigation/useIsScreenFocused';
import { clayColors } from '../../../theme/colors';
import { isHovered, useLayout } from '../../../theme/layout';
import { clayDimensions, clayRadii } from '../../../theme/spacing';
import { ReelsFeed } from './ReelsFeed';
import { themed } from '../../../theme/themed';

type ReelViewerScreenProps = NativeStackScreenProps<MainStackParamList, 'ReelViewer'>;

/**
 * Full-screen reels opened from a video in a post: plays that video first,
 * then the recommended reels. Back returns to where the video was tapped.
 */
export function ReelViewerScreen({ route }: ReelViewerScreenProps) {
  const insets = useSafeAreaInsets();
  const navigation = useAppNavigation();
  const isFocused = useIsScreenFocused();
  // Desktop web: the video is a card on the light page, so the back control is ink on the page.
  const { isDesktop } = useLayout();

  return (
    <View style={[styles.container, isDesktop && styles.containerOnPage, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <ReelsFeed
        bottomInset={insets.bottom + 12}
        initialPost={route.params.post}
        isActive={isFocused}
      />
      <Pressable
        accessibilityLabel="Quay lại"
        accessibilityRole="button"
        hitSlop={8}
        onPress={navigation.back}
        style={(state) => [
          styles.backButton,
          { top: insets.top + clayDimensions.gutter },
          isDesktop && styles.backButtonOnPage,
          isDesktop && isHovered(state) && styles.backButtonHover,
        ]}
      >
        <ClayIcon
          color={isDesktop ? clayColors.text : clayColors.onPrimary}
          name="CaretLeft"
          size={22}
          weight="bold"
        />
      </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  backButtonHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  backButtonOnPage: {
    backgroundColor: 'transparent',
    borderRadius: clayRadii.control,
  },
  // A neutral disc keeps the white glyph readable on a bright frame; same as the mute button.
  backButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    borderRadius: clayRadii.pill,
    height: clayDimensions.minTouchTarget,
    justifyContent: 'center',
    left: clayDimensions.gutter,
    position: 'absolute',
    width: clayDimensions.minTouchTarget,
  },
  container: {
    // Media viewers keep a black ground.
    backgroundColor: '#000000',
    flex: 1,
  },
  containerOnPage: {
    backgroundColor: clayColors.canvas,
  },
}));
