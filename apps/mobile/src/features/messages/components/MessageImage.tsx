import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { ImageViewer } from '../../../components/common/ImageViewer';
import { zoomInCursor } from '../../../components/common/ZoomableImage';
import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies } from '../../../theme/typography';
import { themed } from '../../../theme/themed';

type MessageImageProps = {
  /** Possibly sensitive and not yet opened: blurred under a cover. */
  blurred: boolean;
  messageId: string;
  /** Held with a finger: the message's actions. */
  onLongPress?: () => void;
  onReveal: () => void;
  /** "Nhấn" with a mouse, "Chạm" with a finger. */
  press: string;
  uri: string;
};

/** A picture in a chat: a photo with its own shape, not a box inside a bubble. */
export function MessageImage({ blurred, messageId, onLongPress, onReveal, press, uri }: MessageImageProps) {
  // Square until the picture reports its shape, then between 3:4 and 3:2, so one photo never fills the screen.
  const [ratio, setRatio] = useState(1);
  const [viewing, setViewing] = useState(false);

  const picture = (
    <Image
      accessibilityLabel={blurred ? 'Ảnh có thể nhạy cảm, đang bị làm mờ' : 'Ảnh trong tin nhắn'}
      // Same strength on Android and iOS; the picture underneath is not recognisable.
      blurRadius={blurred ? 60 : 0}
      cachePolicy="memory-disk"
      contentFit="cover"
      onLoad={({ source }) => {
        if (source.width > 0 && source.height > 0) {
          setRatio(Math.min(1.5, Math.max(0.75, source.width / source.height)));
        }
      }}
      // The API signs each chat image URL for a limited time, so the URL
      // differs on every load; cache by message instead of by URL.
      source={{ cacheKey: `message-image-${messageId}`, uri }}
      style={styles.image}
    />
  );

  return (
    <View style={[styles.frame, { aspectRatio: ratio }]}>
      {/* Only a revealed picture opens the viewer: the cover comes first. */}
      {blurred ? (
        picture
      ) : (
        <Pressable
          accessibilityHint="Mở ảnh toàn màn hình"
          accessibilityLabel="Ảnh trong tin nhắn"
          accessibilityRole="imagebutton"
          delayLongPress={350}
          onLongPress={onLongPress}
          onPress={() => setViewing(true)}
          style={[styles.image, zoomInCursor]}
        >
          {picture}
        </Pressable>
      )}
      {viewing ? <ImageViewer images={[uri]} onClose={() => setViewing(false)} /> : null}
      {blurred ? (
        <Pressable
          accessibilityHint="Ảnh có thể chứa nội dung nhạy cảm"
          accessibilityLabel="Xem ảnh"
          accessibilityRole="button"
          delayLongPress={350}
          onLongPress={onLongPress}
          onPress={onReveal}
          style={(state) => [styles.cover, (state.pressed || isHovered(state)) && styles.coverActive]}
        >
          <ClayIcon color={clayColors.onPrimary} name="EyeSlash" size={24} />
          <ClayText style={styles.coverTitle} variant="caption">
            Ảnh nhạy cảm
          </ClayText>
          <View style={styles.coverAction}>
            <ClayText style={styles.coverActionText} variant="meta">
              {press} để xem
            </ClayText>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  // A neutral dark scrim over the blurred picture: the same mark wherever an image is held back.
  cover: {
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 20, 0.55)',
    bottom: 0,
    gap: claySpacing.sm,
    justifyContent: 'center',
    left: 0,
    padding: claySpacing.md,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  coverAction: {
    borderColor: clayColors.onPrimary,
    borderRadius: clayRadii.pill,
    borderWidth: 1,
    paddingHorizontal: claySpacing.md,
    paddingVertical: claySpacing.xs,
  },
  coverActionText: {
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.medium,
  },
  coverActive: {
    backgroundColor: 'rgba(20, 20, 20, 0.65)',
  },
  coverTitle: {
    color: clayColors.onPrimary,
    fontFamily: fontFamilies.semiBold,
    textAlign: 'center',
  },
  // The hairline keeps a pale photo's edge on the pale ground.
  frame: {
    backgroundColor: clayColors.surfaceWell,
    borderColor: clayColors.border,
    borderRadius: clayRadii.media,
    borderWidth: 1,
    maxWidth: '100%',
    overflow: 'hidden',
    width: 240,
  },
  image: {
    flex: 1,
  },
}));
