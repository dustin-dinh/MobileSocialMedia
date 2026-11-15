import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';

import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { clayRadii } from '../../../theme/spacing';
import type { PostMedia } from '../types';
import { themed } from '../../../theme/themed';

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);

  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`; // taste-skill-ignore: a clock (1:05), not numbering
}

/**
 * A video inside a post card: a poster with a play badge and no player, so a
 * long feed holds no video decoders. Tapping it opens the full-screen reel
 * viewer on this video (`onPress`). `style` sizes the poster where the column
 * is wider than a phone (desktop web).
 */
export function FeedVideo({
  media,
  onPress,
  style,
}: {
  media: PostMedia;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.container, style]}>
        <Pressable
          accessibilityLabel="Phát video"
          accessibilityRole="button"
          onPress={onPress}
          style={styles.fill}
        >
          {media.thumbnailUrl ? (
            <Image
              cachePolicy="memory-disk"
              contentFit="cover"
              // Signed URL changes per load: cache by media id.
              source={{ cacheKey: `post-thumb-${media.id}`, uri: media.thumbnailUrl }}
              style={styles.fill}
            />
          ) : null}
          <View style={styles.badgeLayer}>
            <View style={styles.playBadge}>
              <ClayIcon color={clayColors.onPrimary} name="Play" size={28} weight="fill" />
            </View>
          </View>
          {media.durationMs ? (
            <View style={styles.duration}>
              <ClayText style={styles.durationText} variant="meta">
                {formatDuration(media.durationMs)}
              </ClayText>
            </View>
          ) : null}
        </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  badgeLayer: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  container: {
    aspectRatio: 4 / 5,
    // Media ground: black in both themes.
    backgroundColor: '#000000',
    borderRadius: clayRadii.media,
    overflow: 'hidden',
    width: '100%',
  },
  duration: {
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 8,
    bottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    position: 'absolute',
    right: 10,
  },
  durationText: {
    color: clayColors.onPrimary,
    fontVariant: ['tabular-nums'],
  },
  fill: {
    flex: 1,
  },
  playBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
}));
