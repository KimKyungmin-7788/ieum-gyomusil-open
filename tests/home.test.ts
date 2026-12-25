// 내교실 홈: 학기와 주 계산, 월 칸 읽기
import { describe, expect, it } from 'vitest';
import { monthsIn, nextClassDay, termFor, weekOf } from '../src/myclass/home';
import { initialSetup, type Setup } from '../src/myclass/setup';

const setup = (cells: Record<string, string>, periods = 6): Setup => ({
  ...initialSetup(), timetable: { periods, cells },
  calendar: { year: 2026, terms: [{ start: '2026-03-03', end: '2026-07-22' }, { start: '2026-08-18', end: '2027-01-05' }], offs: [{ id: 'a', from: '2026-10-07', to: '2026-10-08', name: '체험학습' }] },
});

describe('날짜', () => {
  it('방학에는 다음 학기를, 학년도가 끝나면 -1을 낸다', () => {
    const c = setup({}).calendar;
    expect(['2026-07-22', '2026-08-01', '2026-08-18', '2027-02-01'].map((d) => termFor(c, d))).toEqual([0, 1, 1, -1]);
  });
  it('주는 월요일에 시작하고 일요일은 앞 주에 든다', () => {
    expect(weekOf('2026-10-11')).toEqual(['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09']);
    expect(weekOf('2026-10-12')[0]).toBe('2026-10-12');
  });
  it('다음 수업일은 쉬는 날을 건너뛴다', () => {
    const c = setup({}).calendar;
    expect(nextClassDay(c, '2026-10-06')).toBe('2026-10-12');
    expect(nextClassDay(c, '2026-07-22')).toBe('2026-08-18');
    expect(nextClassDay(c, '2027-01-05')).toBe('');
  });
});

describe('월 칸', () => {
  it('묶은 달과 범위를 읽는다', () => {
    expect(monthsIn('3')).toEqual([3]);
    expect(monthsIn('6, 7월')).toEqual([6, 7]);
    expect(monthsIn('3~5')).toEqual([3, 4, 5]);
    expect(monthsIn('12-2')).toEqual([12, 1, 2]);
    for (const x of ['', '학기 초', '3월 1주', '13', '0']) expect(monthsIn(x)).toEqual([]);
  });
});
