const DAY_MS = 24 * 60 * 60 * 1000;

export type TimeGroup = 'Hôm nay' | 'Tuần này' | 'Trước đó';

/** The list's section for a notification: today (calendar day), the last seven days, or earlier. */
export function timeGroup(createdAt: string, now: Date = new Date()): TimeGroup {
  const date = new Date(createdAt);

  if (date.toDateString() === now.toDateString()) {
    return 'Hôm nay';
  }

  return now.getTime() - date.getTime() < 7 * DAY_MS ? 'Tuần này' : 'Trước đó';
}

export type GroupedRow<Item> =
  | { key: string; title: TimeGroup; type: 'header' }
  | { first: boolean; item: Item; key: string; last: boolean; type: 'item' };

/** Items (newest first) with a header row before each section, and each item's place in its block. */
export function groupByTime<Item extends { createdAt: string; id: string }>(
  items: Item[],
  now: Date = new Date(),
): GroupedRow<Item>[] {
  const rows: GroupedRow<Item>[] = [];

  items.forEach((item, index) => {
    const group = timeGroup(item.createdAt, now);
    const first = index === 0 || timeGroup(items[index - 1].createdAt, now) !== group;
    const next = items[index + 1];

    if (first) {
      rows.push({ key: `header-${group}`, title: group, type: 'header' });
    }

    rows.push({
      first,
      item,
      key: item.id,
      last: !next || timeGroup(next.createdAt, now) !== group,
      type: 'item',
    });
  });

  return rows;
}
