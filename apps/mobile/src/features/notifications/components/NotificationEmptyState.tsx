import { EmptyState } from '../../../components/common/EmptyState';

type NotificationEmptyStateProps = {
  activeTab: 'all' | 'unread';
};

/** Nothing to show: the header and the filter stay above it. */
export function NotificationEmptyState({ activeTab }: NotificationEmptyStateProps) {
  return activeTab === 'unread' ? (
    <EmptyState icon="Check" text="Không còn thông báo nào chưa đọc." title="Bạn đã đọc hết thông báo" />
  ) : (
    <EmptyState
      icon="Bell"
      text="Khi có người thích, bình luận hoặc theo dõi bạn, bạn sẽ thấy ở đây."
      title="Chưa có thông báo"
    />
  );
}
