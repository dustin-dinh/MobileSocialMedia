import { dayLabel, placeMessage } from '../src/features/messages/messageRuns';

const at = (iso: string, senderId = 'a', storyId?: string) => ({ createdAt: iso, senderId, storyId });
// Local time on purpose: days are the reader's days.
const local = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString();
const now = new Date(2026, 10, 14, 12, 0);

describe('messageRuns', () => {
  it('groups one sender within five minutes into a run', () => {
    const first = at(local(14, 9, 0));
    const second = at(local(14, 9, 2));
    const third = at(local(14, 9, 3));

    expect(placeMessage(first, undefined, second, now)).toMatchObject({
      day: 'Hôm nay',
      endsRun: false,
      startsRun: true,
      time: '09:00',
    });
    expect(placeMessage(second, first, third, now)).toMatchObject({
      day: null,
      endsRun: false,
      startsRun: false,
      time: null,
    });
    expect(placeMessage(third, second, undefined, now)).toMatchObject({ endsRun: true, startsRun: false });
  });

  it('breaks the run on another sender, a pause and a story reply', () => {
    const mine = at(local(14, 9, 0), 'a');
    const theirs = at(local(14, 9, 1), 'b');
    const later = at(local(14, 9, 10), 'b');
    const story = at(local(14, 9, 11), 'b', 'story-1');

    expect(placeMessage(mine, undefined, theirs, now).endsRun).toBe(true);
    expect(placeMessage(theirs, mine, later, now)).toMatchObject({ endsRun: true, startsRun: true, time: null });
    // Nine minutes: a new run, but not yet a time label.
    expect(placeMessage(later, theirs, story, now)).toMatchObject({ endsRun: true, startsRun: true, time: null });
    expect(placeMessage(story, later, undefined, now).startsRun).toBe(true);
  });

  it('labels a pause with the time and a new day with its name', () => {
    const yesterday = at(local(13, 23, 50));
    const today = at(local(14, 0, 5));
    const afterPause = at(local(14, 0, 30));

    expect(placeMessage(today, yesterday, afterPause, now)).toMatchObject({ day: 'Hôm nay', time: '00:05' });
    expect(placeMessage(afterPause, today, undefined, now)).toMatchObject({ day: null, time: '00:30' });
  });

  it('names days', () => {
    expect(dayLabel(new Date(2026, 10, 14, 1), now)).toBe('Hôm nay');
    expect(dayLabel(new Date(2026, 10, 13, 23), now)).toBe('Hôm qua');
    expect(dayLabel(new Date(2026, 10, 9, 8), now)).toBe('Thứ Hai, 09/11');
    expect(dayLabel(new Date(2025, 11, 31, 8), now)).toBe('31/12/2025');
  });
});
