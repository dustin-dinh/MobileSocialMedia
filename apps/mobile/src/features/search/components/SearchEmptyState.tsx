import { EmptyState } from '../../../components/common/EmptyState';

type SearchEmptyStateProps = {
  onClear?: () => void;
  query: string;
};

/** Nothing typed, or nothing found: one sentence and, after a search, one way out. */
export function SearchEmptyState({ onClear, query }: SearchEmptyStateProps) {
  if (!query.trim()) {
    return (
      <EmptyState
        icon="MagnifyingGlass"
        text="Nhập tên, @username hoặc #hashtag để tìm."
        title="Tìm người và bài viết"
        tone="accent"
      />
    );
  }

  return (
    <EmptyState
      action={onClear ? { label: 'Xóa tìm kiếm', onPress: onClear } : undefined}
      icon="MagnifyingGlass"
      text={`Không có kết quả cho "${query}". Thử một từ khoá khác.`}
      title="Không tìm thấy gì"
      tone="accent"
    />
  );
}
