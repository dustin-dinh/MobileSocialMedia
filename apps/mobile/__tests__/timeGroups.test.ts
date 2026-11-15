import { groupByTime, timeGroup } from '../src/features/notifications/timeGroups';

const now = new Date(2026, 10, 14, 12, 0);
const at = (id: string, day: number, hour = 9) => ({ createdAt: new Date(2026, 10, day, hour).toISOString(), id });

describe('timeGroups', () => {
  it('sorts a time into today, this week or earlier', () => {
    expect(timeGroup(at('a', 14, 0).createdAt, now)).toBe('Hôm nay');
    expect(timeGroup(at('a', 13, 23).createdAt, now)).toBe('Tuần này');
    expect(timeGroup(at('a', 8).createdAt, now)).toBe('Tuần này');
    expect(timeGroup(at('a', 7).createdAt, now)).toBe('Trước đó');
  });

  it('puts one header before each section and marks the ends of its block', () => {
    const rows = groupByTime([at('1', 14), at('2', 14, 8), at('3', 12), at('4', 1)], now);

    expect(rows.map((row) => (row.type === 'header' ? row.title : row.key))).toEqual([
      'Hôm nay',
      '1',
      '2',
      'Tuần này',
      '3',
      'Trước đó',
      '4',
    ]);
    expect(rows[1]).toMatchObject({ first: true, last: false });
    expect(rows[2]).toMatchObject({ first: false, last: true });
    expect(rows[4]).toMatchObject({ first: true, last: true });
    expect(groupByTime([], now)).toEqual([]);
  });
});
