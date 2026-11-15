import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { clayColors } from '../../theme/colors';
import { clayMotion } from '../../theme/motion';
import { fontFamilies } from '../../theme/typography';
import { ClayIcon } from '../icons/ClayIcon';
import { ClayText } from '../ui/ClayText';
import { themed } from '../../theme/themed';

type UserAvatarProps = {
  avatarUrl: string | null;
  /** Used for the initials shown when there is no picture. */
  name: string;
  size?: number;
};

// Tint and ink pairs from the palette; a name always lands on the same one.
// A function, not a constant: the pairs follow the active theme.
const fallbackTones = () => [
  { backgroundColor: clayColors.primarySoft, color: clayColors.primaryInk },
  { backgroundColor: clayColors.accentSoft, color: clayColors.accentInk },
  { backgroundColor: clayColors.warningBg, color: clayColors.warningInk },
  { backgroundColor: clayColors.primaryTrack, color: clayColors.primaryInk },
  { backgroundColor: clayColors.surfaceWell, color: clayColors.textSecondary },
] as const;

/** First letters of the first and last word ("Nguyễn Văn An" is "NA"), tone picked by the name. */
export function avatarFallback(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? '')[0] ?? '';
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  let hash = 0;

  for (const char of name.trim()) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  }

  const tones = fallbackTones();

  return { initials: (first + last).toUpperCase(), tone: tones[hash % tones.length] };
}

/** Round avatar; without a picture, the person's initials on a tint that is theirs. */
export const UserAvatar = memo(function UserAvatar({ avatarUrl, name, size = 44 }: UserAvatarProps) {
  const shape = { borderRadius: size / 2, height: size, width: size };

  if (avatarUrl) {
    return (
      <Image
        cachePolicy="memory-disk"
        contentFit="cover"
        source={{ uri: avatarUrl }}
        style={[styles.image, shape]}
        transition={clayMotion.base}
      />
    );
  }

  const { initials, tone } = avatarFallback(name);

  return (
    <View style={[styles.fallback, shape, { backgroundColor: tone.backgroundColor }]}>
      {initials ? (
        <ClayText
          // Two letters stop fitting below 28px.
          style={[styles.initials, { color: tone.color, fontSize: size * 0.38, lineHeight: size * 0.5 }]}
          variant="caption"
        >
          {size < 28 ? initials[0] : initials}
        </ClayText>
      ) : (
        <ClayIcon color={tone.color} name="User" size={Math.round(size * 0.5)} />
      )}
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    backgroundColor: clayColors.surfaceWell,
  },
  initials: {
    fontFamily: fontFamilies.semiBold,
  },
}));
