import { StyleSheet } from 'react-native';

import { EmptyState } from '../../../components/common/EmptyState';
import { ClayButton } from '../../../components/ui/ClayButton';
import { claySpacing } from '../../../theme/spacing';

type ProfileEmptyPostsProps = {
  onCreatePost: () => void;
};

/** Own profile with no posts yet: what will appear here and the one action that fills it. */
export function ProfileEmptyPosts({ onCreatePost }: ProfileEmptyPostsProps) {
  return (
    <EmptyState icon="PencilSimple" text="Bài viết đầu tiên của bạn sẽ hiện ở đây." title="Bạn chưa đăng bài nào">
      <ClayButton
        accessibilityLabel="Tạo bài viết đầu tiên của bạn"
        onPress={onCreatePost}
        style={styles.button}
        title="Viết bài đầu tiên"
        variant="primary"
      />
    </EmptyState>
  );
}

const styles = StyleSheet.create({
  button: {
    marginTop: claySpacing.base,
  },
});
