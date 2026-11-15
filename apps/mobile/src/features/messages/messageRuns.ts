import type { Message } from './services/messageService';

/** Messages of one sender closer together than this read as one run of bubbles. */
const RUN_GAP_MS = 5 * 60 * 1000;
/** A time label is shown when two neighbouring messages are further apart than this. */
const TIME_GAP_MS = 15 * 60 * 1000;

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const pad = (value: number) => String(value).padStart(2, '0');
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "09:41". */
export const clockTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

type Stamp = Pick<Message, 'createdAt' | 'senderId' | 'storyId'>;

const gap = (later: Stamp, earlier: Stamp) =>
  new Date(later.createdAt).getTime() - new Date(earlier.createdAt).getTime();

/** A day's name starts here (the first message, or the first of a new day). */
function startsDay(item: Stamp, older: Stamp | undefined): boolean {
  return !older || !sameDay(new Date(item.createdAt), new Date(older.createdAt));
}

/** A new run starts at `item`: another sender, a pause, a time label or a story reply's own label. */
function startsRun(item: Stamp, older: Stamp | undefined): boolean {
  return (
    !older ||
    older.senderId !== item.senderId ||
    Boolean(item.storyId) ||
    startsDay(item, older) ||
    gap(item, older) > RUN_GAP_MS
  );
}

export type MessagePlace = {
  /** Last bubble of its run: it carries the avatar and the outer corner. */
  endsRun: boolean;
  /** "Hôm nay", "Hôm qua" or a date, when a new day starts here. */
  day: string | null;
  /** "09:41", when the day starts here or after a pause. */
  time: string | null;
  startsRun: boolean;
};

/**
 * Where a message sits among its neighbours, for a list that is newest first:
 * `older` is the next item of the list, `newer` the previous one.
 */
export function placeMessage(
  item: Stamp,
  older: Stamp | undefined,
  newer: Stamp | undefined,
  now: Date = new Date(),
): MessagePlace {
  const date = new Date(item.createdAt);
  const newDay = startsDay(item, older);
  const showTime = newDay || (older !== undefined && gap(item, older) > TIME_GAP_MS);

  return {
    day: newDay ? dayLabel(date, now) : null,
    endsRun: !newer || startsRun(newer, item),
    startsRun: showTime || startsRun(item, older),
    time: showTime ? clockTime(date) : null,
  };
}

export function dayLabel(date: Date, now: Date = new Date()): string {
  if (sameDay(date, now)) {
    return 'Hôm nay';
  }

  if (sameDay(date, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) {
    return 'Hôm qua';
  }

  const dayMonth = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;

  return date.getFullYear() === now.getFullYear()
    ? `${WEEKDAYS[date.getDay()]}, ${dayMonth}`
    : `${dayMonth}/${date.getFullYear()}`;
}
