import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';

import { UserListScreen } from '../../../components/common/UserListScreen';
import { USE_MOCK_API } from '../../../config/runtime';
import type { MainStackParamList } from '../../../navigation/types';
import { followApi } from '../../../services/followApi';
import { clayColors } from '../../../theme/colors';
import { useLayout } from '../../../theme/layout';
import { UnderlineTabs, type UnderlineTab } from '../components/UnderlineTabs';
import { themed } from '../../../theme/themed';

type FollowListScreenProps = NativeStackScreenProps<MainStackParamList, 'FollowList'>;
type FollowListType = MainStackParamList['FollowList']['type'];

const TABS: Array<UnderlineTab<FollowListType>> = [
  { accessibilityLabel: 'Xem người theo dõi', key: 'followers', label: 'Người theo dõi' },
  { accessibilityLabel: 'Xem đang theo dõi', key: 'following', label: 'Đang theo dõi' },
];

/** Followers / following of a user, with a follow button on every row. */
export function FollowListScreen({ route }: FollowListScreenProps) {
  const { userId } = route.params;
  const [type, setType] = useState<FollowListType>(route.params.type);
  const { feedColumn } = useLayout();

  const fetchPage = useCallback(
    async (page: number) =>
      USE_MOCK_API
        ? { hasMore: false, users: [] }
        : followApi.listUsers(`users/${userId}/${type}`, page),
    [type, userId],
  );

  return (
    <UserListScreen
      emptyText={
        type === 'followers' ? 'Chưa có người theo dõi nào.' : 'Chưa theo dõi ai.'
      }
      fetchPage={fetchPage}
      header={<UnderlineTabs onChange={setType} selected={type} style={[styles.tabs, feedColumn]} tabs={TABS} />}
      title={type === 'followers' ? 'Người theo dõi' : 'Đang theo dõi'}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  tabs: {
    backgroundColor: clayColors.canvas,
  },
}));
