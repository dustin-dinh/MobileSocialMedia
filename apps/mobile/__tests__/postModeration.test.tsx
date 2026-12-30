import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PostCard } from '../src/features/feed/components/PostCard';
import { feedEvents } from '../src/features/feed/feedEvents';
import { mapApiPost } from '../src/features/feed/services/postMapper';
import type { Post } from '../src/features/feed/types';
import { NotificationItem } from '../src/features/notifications/components/NotificationItem';
import type { AppNotification } from '../src/features/notifications/types';
import { EditPostModal } from '../src/features/post/components/EditPostModal';
import { postService } from '../src/features/post/services/postService';
import * as toast from '../src/components/common/toast';

const initialMetrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={initialMetrics}>
      <NavigationContainer>{children}</NavigationContainer>
    </SafeAreaProvider>
  );
}

const ownBasePost: Post = {
  author: {
    avatarUrl: null,
    displayName: 'Test User',
    id: 'user-1',
    username: 'testuser',
  },
  commentsCount: 0,
  content: 'Bài viết thử nghiệm kiểm duyệt',
  createdAt: new Date().toISOString(),
  id: 'post-mod-1',
  isLiked: false,
  isSaved: false,
  likesCount: 0,
  media: [],
  privacy: 'PUBLIC',
};

describe('PostCard moderation status banners', () => {
  it('shows PENDING banner to the post author', async () => {
    const { getByText, unmount } = await render(
      <TestWrapper>
        <PostCard post={{ ...ownBasePost, moderationStatus: 'PENDING' }} />
      </TestWrapper>,
    );

    expect(
      getByText('Đang kiểm duyệt nội dung — chỉ mình bạn thấy trong lúc chờ AI xác minh'),
    ).toBeTruthy();

    await unmount();
  });

  it('shows REJECTED banner with moderationReason to the post author', async () => {
    const { getByText, unmount } = await render(
      <TestWrapper>
        <PostCard
          post={{
            ...ownBasePost,
            moderationReason: 'Chứa hình ảnh vi phạm tiêu chuẩn cộng đồng',
            moderationStatus: 'REJECTED',
          }}
        />
      </TestWrapper>,
    );

    expect(getByText('Bài viết không được phê duyệt hiển thị')).toBeTruthy();
    expect(getByText('Lý do: Chứa hình ảnh vi phạm tiêu chuẩn cộng đồng')).toBeTruthy();

    await unmount();
  });

  it('hides PENDING and REJECTED banners from non-author viewers', async () => {
    const otherPost: Post = {
      ...ownBasePost,
      author: {
        avatarUrl: null,
        displayName: 'Other User',
        id: 'user-other',
        username: 'otheruser',
      },
      moderationReason: 'Nội dung nội bộ',
      moderationStatus: 'REJECTED',
    };

    const { queryByText, unmount } = await render(
      <TestWrapper>
        <PostCard post={otherPost} />
      </TestWrapper>,
    );

    expect(queryByText('Bài viết không được phê duyệt hiển thị')).toBeNull();
    expect(queryByText(/Nội dung nội bộ/)).toBeNull();

    await unmount();
  });

  it('hides moderation banner for APPROVED posts', async () => {
    const { queryByText, unmount } = await render(
      <TestWrapper>
        <PostCard post={{ ...ownBasePost, moderationStatus: 'APPROVED' }} />
      </TestWrapper>,
    );

    expect(queryByText(/Đang kiểm duyệt nội dung/)).toBeNull();
    expect(queryByText(/Bài viết không được phê duyệt hiển thị/)).toBeNull();

    await unmount();
  });
});

describe('NotificationItem POST_REJECTED', () => {
  it('renders cleanly when actor equals author with no image and opens handler on press', async () => {
    const notification: AppNotification = {
      actor: {
        avatarUrl: null,
        displayName: 'Test User',
        id: 'user-1',
        username: 'testuser',
      },
      createdAt: new Date().toISOString(),
      id: 'notif-rej-1',
      isRead: false,
      postId: 'post-rej-1',
      type: 'POST_REJECTED',
    };
    const onPressItem = jest.fn();

    const { getByLabelText, getByText, unmount } = await render(
      <TestWrapper>
        <NotificationItem
          notification={notification}
          onPressItem={onPressItem}
          onToggleFollowBack={jest.fn()}
        />
      </TestWrapper>,
    );

    expect(getByText(/Kiểm duyệt nội dung/)).toBeTruthy();
    expect(
      getByText(/Bài viết của bạn không được phê duyệt hiển thị\. Nhấn để xem lý do chi tiết\./),
    ).toBeTruthy();

    await act(async () => {
      fireEvent.press(
        getByLabelText('Thông báo kiểm duyệt: Bài viết không được phê duyệt hiển thị'),
      );
    });
    expect(onPressItem).toHaveBeenCalledWith(notification);

    await unmount();
  });
});

describe('mapApiPost and feedEvents postModerated', () => {
  it('maps moderationStatus and moderationReason from API payload', () => {
    const mapped = mapApiPost({
      author: ownBasePost.author,
      content: 'Hello',
      createdAt: ownBasePost.createdAt,
      id: 'api-post-1',
      media: [],
      moderationReason: 'Cần xem lại',
      moderationStatus: 'PENDING',
    });

    expect(mapped.moderationStatus).toBe('PENDING');
    expect(mapped.moderationReason).toBe('Cần xem lại');
  });

  it('delivers postModerated events to listeners', () => {
    const received: Array<{
      moderationReason: string | null;
      moderationStatus: string;
      postId: string;
    }> = [];
    const unsubscribe = feedEvents.on('postModerated', (payload) => {
      received.push(payload);
    });

    feedEvents.emitPostModerated({
      moderationReason: 'Vi phạm',
      moderationStatus: 'REJECTED',
      postId: 'post-99',
    });
    unsubscribe();

    expect(received).toEqual([
      {
        moderationReason: 'Vi phạm',
        moderationStatus: 'REJECTED',
        postId: 'post-99',
      },
    ]);
  });
});

describe('EditPostModal re-moderation sync', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('emits updated PENDING status/reason, clears REJECTED banner on PostCard, and shows toast', async () => {
    const rejectedPost: Post = {
      ...ownBasePost,
      content: 'Nội dung cũ bị từ chối',
      moderationReason: 'Lý do vi phạm cũ',
      moderationStatus: 'REJECTED',
    };
    const pendingPost: Post = {
      ...rejectedPost,
      content: 'Nội dung mới đã sửa sạch',
      moderationReason: null,
      moderationStatus: 'PENDING',
    };

    jest.spyOn(postService, 'updatePost').mockResolvedValue(pendingPost);
    const toastSpy = jest.spyOn(toast, 'showToast').mockImplementation(() => {});
    const onClose = jest.fn();

    const emitted: Post[] = [];
    const unsubscribe = feedEvents.on('postUpdated', (updated) => {
      emitted.push(updated);
    });

    const { getByDisplayValue, getByLabelText, getByText, queryByText, rerender, unmount } =
      await render(
        <TestWrapper>
          <PostCard post={rejectedPost} />
          <EditPostModal onClose={onClose} post={rejectedPost} visible />
        </TestWrapper>,
      );

    expect(getByText('Bài viết không được phê duyệt hiển thị')).toBeTruthy();

    await act(async () => {
      fireEvent.changeText(
        getByDisplayValue('Nội dung cũ bị từ chối'),
        'Nội dung mới đã sửa sạch',
      );
    });

    await act(async () => {
      fireEvent.press(getByLabelText('Lưu thay đổi bài viết'));
      await Promise.resolve();
    });

    unsubscribe();

    expect(emitted).toHaveLength(1);
    expect(emitted[0].moderationStatus).toBe('PENDING');
    expect(emitted[0].moderationReason).toBeNull();
    expect(toastSpy).toHaveBeenCalledWith('Đã lưu chỉnh sửa, hệ thống đang kiểm duyệt lại...');
    expect(onClose).toHaveBeenCalled();

    await rerender(
      <TestWrapper>
        <PostCard post={emitted[0]} />
      </TestWrapper>,
    );

    expect(queryByText('Bài viết không được phê duyệt hiển thị')).toBeNull();
    expect(
      getByText('Đang kiểm duyệt nội dung — chỉ mình bạn thấy trong lúc chờ AI xác minh'),
    ).toBeTruthy();

    await unmount();
  });
});
