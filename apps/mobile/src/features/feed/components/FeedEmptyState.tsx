import { StyleSheet, View } from 'react-native';

import { EmptyState } from '../../../components/common/EmptyState';
import { clayColors } from '../../../theme/colors';
import { clayStyles } from '../../../theme/clay';
import { useLayout } from '../../../theme/layout';
import { themed } from '../../../theme/themed';

/**
 * Shown when the home feed has nothing: the feed only holds posts from the
 * viewer and the people they follow, so the way forward is to follow someone.
 */
export function FeedEmptyState({ onFindPeople }: { onFindPeople?: () => void }) {
  const { isDesktop } = useLayout();

  return (
    <View style={[styles.container, isDesktop && styles.containerDesktop]}>
      <EmptyState
        action={onFindPeople ? { label: 'Tìm người để theo dõi', onPress: onFindPeople } : undefined}
        icon="Users"
        text="Bảng tin hiện bài viết của bạn và của những người bạn theo dõi."
        title="Chưa có bài viết nào"
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  container: {
    backgroundColor: clayColors.surface,
  },
  // Desktop web: a white block on the page's ground, like the posts it stands in for.
  containerDesktop: clayStyles.raised,
}));
