import type { ClayIconName } from '../../../components/icons/ClayIcon';
import type { Post } from '../../feed/types';
import { PostSheet, SheetOption } from './PostSheet';

export type PostOptionsModalProps = {
  isAuthor: boolean;
  /** The viewer muted the post's author: the option reads "Bỏ tắt tiếng". */
  isAuthorMuted?: boolean;
  isSaved?: boolean;
  onChangePrivacy?: () => void;
  onClose: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
  onHide?: () => void;
  onReport?: () => void;
  onSave?: () => void;
  onShare?: () => void;
  onToggleMute?: () => void;
  post: Post;
  visible: boolean;
};

type OptionItem = {
  description: string;
  icon: ClayIconName;
  iconActive?: boolean;
  isDestructive?: boolean;
  key: string;
  label: string;
  onPress?: () => void;
};

/** The "more" menu of a post: manage it (its author) or act on it (everyone else). */
export function PostOptionsModal({
  isAuthor,
  isAuthorMuted = false,
  isSaved = false,
  onChangePrivacy,
  onClose,
  onDelete,
  onEdit,
  onHide,
  onReport,
  onSave,
  onShare,
  onToggleMute,
  visible,
}: PostOptionsModalProps) {
  const options: OptionItem[] = isAuthor
    ? [
        {
          description: 'Chỉnh sửa nội dung văn bản bài viết',
          icon: 'PencilSimple',
          key: 'edit',
          label: 'Chỉnh sửa bài viết',
          onPress: onEdit,
        },
        {
          description: 'Điều chỉnh ai có thể nhìn thấy bài viết này',
          icon: 'GlobeSimple',
          key: 'privacy',
          label: 'Thay đổi quyền riêng tư',
          onPress: onChangePrivacy,
        },
        {
          description: 'Gỡ bài viết này vĩnh viễn khỏi trang cá nhân',
          icon: 'Trash',
          isDestructive: true,
          key: 'delete',
          label: 'Xoá bài viết',
          onPress: onDelete,
        },
      ]
    : [
        {
          description: 'Chia sẻ tới bạn bè hoặc ứng dụng khác',
          icon: 'ShareNetwork',
          key: 'share',
          label: 'Chia sẻ bài viết',
          onPress: onShare,
        },
        {
          description: isSaved ? 'Gỡ khỏi danh sách bài viết đã lưu' : 'Lưu lại để xem sau bất kỳ lúc nào',
          icon: 'BookmarkSimple',
          iconActive: isSaved,
          key: 'save',
          label: isSaved ? 'Bỏ lưu bài viết' : 'Lưu bài viết',
          onPress: onSave,
        },
        {
          description: 'Ẩn bớt các bài viết tương tự khỏi bảng tin',
          icon: 'EyeSlash',
          key: 'hide',
          label: 'Ẩn bài viết',
          onPress: onHide,
        },
        {
          description: isAuthorMuted
            ? 'Bài viết và tin của người này hiện lại trên bảng tin'
            : 'Không thấy bài viết và tin của người này trên bảng tin. Họ sẽ không được báo',
          icon: isAuthorMuted ? 'SpeakerHigh' : 'SpeakerSlash',
          key: 'mute',
          label: isAuthorMuted ? 'Bỏ tắt tiếng' : 'Tắt tiếng',
          onPress: onToggleMute,
        },
        {
          description: 'Báo cáo nội dung vi phạm tiêu chuẩn cộng đồng',
          icon: 'Flag',
          isDestructive: true,
          key: 'report',
          label: 'Báo cáo bài viết',
          onPress: onReport,
        },
      ];

  return (
    <PostSheet
      closeLabel="Đóng tuỳ chọn bài viết"
      onClose={onClose}
      sheetLabel="Menu tuỳ chọn bài viết"
      title={isAuthor ? 'Quản lý bài viết của bạn' : 'Tuỳ chọn bài viết'}
      visible={visible}
    >
      {options.map((item) => (
        <SheetOption
          description={item.description}
          destructive={item.isDestructive}
          icon={item.icon}
          iconActive={item.iconActive}
          key={item.key}
          label={item.label}
          onPress={() => {
            onClose();
            item.onPress?.();
          }}
        />
      ))}
    </PostSheet>
  );
}
