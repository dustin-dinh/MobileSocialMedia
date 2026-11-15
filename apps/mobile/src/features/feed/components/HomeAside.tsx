import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { UserRow } from '../../../components/common/UserRow';
import { ClayText } from '../../../components/ui/ClayText';
import { useAppNavigation } from '../../../navigation/useAppNavigation';
import { clayColors } from '../../../theme/colors';
import { isHovered } from '../../../theme/layout';
import { clayRadii, claySpacing } from '../../../theme/spacing';
import { fontFamilies, tabularNums } from '../../../theme/typography';
import { useAuthSession } from '../../auth/authSession';
import { searchService, type TrendingHashtag } from '../../search/services/searchService';
import type { SearchedUser } from '../../search/types';
import { themed } from '../../../theme/themed';

const MAX_ROWS = 5;

const LEGAL_LINKS = [
  { doc: 'terms', label: 'Điều khoản sử dụng' },
  { doc: 'privacy', label: 'Chính sách quyền riêng tư' },
  { doc: 'community', label: 'Tiêu chuẩn cộng đồng' },
] as const;

/** Grey rows in place of a section that is still loading; nothing moves when it arrives. */
function Placeholder() {
  return (
    <View accessibilityLabel="Đang tải" accessibilityRole="progressbar" style={styles.placeholder}>
      {[72, 56, 64].map((width) => (
        <View key={width} style={[styles.placeholderLine, { width: `${width}%` }]} />
      ))}
    </View>
  );
}

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <View style={styles.block}>
      <ClayText level={2} style={styles.heading} variant="heading">
        {title}
      </ClayText>
      {children}
    </View>
  );
}

/**
 * Right column of the home feed on desktop web: the viewer's account, people
 * to follow, trending hashtags and the legal links. Every part is best
 * effort: a section that fails to load or has nothing is simply not shown.
 */
export function HomeAside() {
  const navigation = useAppNavigation();
  const { user } = useAuthSession();
  // `null` while loading.
  const [people, setPeople] = useState<SearchedUser[] | null>(null);
  const [tags, setTags] = useState<TrendingHashtag[] | null>(null);

  useEffect(() => {
    let isActive = true;

    searchService
      .searchUsers('')
      .then((page) => page.users.filter((person) => !person.isFollowing).slice(0, MAX_ROWS))
      .catch(() => [])
      .then((users) => isActive && setPeople(users));
    searchService
      .getTrendingHashtags()
      .then((trending) => trending.slice(0, MAX_ROWS))
      .catch(() => [])
      .then((trending) => isActive && setTags(trending));

    return () => {
      isActive = false;
    };
  }, []);

  return (
    <View style={styles.container}>
      {user ? (
        <View style={styles.block}>
          <UserRow onPress={navigation.openProfile} user={user} />
        </View>
      ) : null}

      {people === null || people.length > 0 ? (
        <Section title="Gợi ý cho bạn">
          {people === null ? (
            <Placeholder />
          ) : (
            people.map((person) => (
              <UserRow key={person.id} onPress={navigation.openProfile} user={person} />
            ))
          )}
        </Section>
      ) : null}

      {tags === null || tags.length > 0 ? (
        <Section title="Xu hướng">
          {tags === null ? (
            <Placeholder />
          ) : (
            tags.map((item) => (
              <Pressable
                accessibilityLabel={`Xem bài viết có #${item.tag}, ${item.postsCount} bài viết`}
                accessibilityRole="button"
                key={item.tag}
                onPress={() => navigation.openHashtag(item.tag)}
                style={(state) => [styles.tagRow, isHovered(state) && styles.rowHover]}
              >
                <ClayText numberOfLines={1} style={styles.tagName} variant="body">
                  #{item.tag}
                </ClayText>
                <ClayText style={tabularNums} variant="caption">
                  {item.postsCount} bài viết
                </ClayText>
              </Pressable>
            ))
          )}
        </Section>
      ) : null}

      <View style={styles.footer}>
        {LEGAL_LINKS.map((link) => (
          // A button, not a link: react-native-web's link has no href, so Enter would not open it.
          <Pressable
            accessibilityRole="button"
            key={link.doc}
            onPress={() => navigation.open('Legal', { doc: link.doc })}
          >
            {(state) => (
              <ClayText style={isHovered(state) && styles.linkHover} variant="meta">
                {link.label}
              </ClayText>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  block: {
    backgroundColor: clayColors.surface,
    borderColor: clayColors.border,
    borderRadius: clayRadii.card,
    borderWidth: 1,
    overflow: 'hidden',
    paddingVertical: claySpacing.xs,
  },
  container: {
    gap: claySpacing.md,
  },
  footer: {
    columnGap: claySpacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: claySpacing.base,
    rowGap: claySpacing.xs,
  },
  heading: {
    paddingBottom: claySpacing.xs,
    paddingHorizontal: claySpacing.base,
    paddingTop: claySpacing.sm,
  },
  linkHover: {
    textDecorationLine: 'underline',
  },
  placeholder: {
    gap: claySpacing.md,
    paddingHorizontal: claySpacing.base,
    paddingVertical: claySpacing.md,
  },
  placeholderLine: {
    backgroundColor: clayColors.surfaceWell,
    borderRadius: 4,
    height: 14,
  },
  rowHover: {
    backgroundColor: clayColors.surfaceWell,
  },
  tagName: {
    flex: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 20,
  },
  tagRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: claySpacing.md,
    minHeight: 40,
    paddingHorizontal: claySpacing.base,
  },
}));
