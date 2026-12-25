// 내교실 가져오기: NEIS 학사일정 계산과 전체시간표에서 교사 시간표 뽑기
import { describe, expect, it, vi } from 'vitest';
import { applyNeis, type NeisDay } from '../src/myclass/neis';
import { addDays, classDays, defaultTerms, holidaysOf, type Setup } from '../src/myclass/setup';

vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));
const { lessonsByTeacher, subjectsByCell } = await import('../src/lib/timetable');

const cal = (year = 2026, offs: Setup['calendar']['offs'] = []): Setup['calendar'] => ({ year, terms: defaultTerms(year), offs });
const span = (from: string, to: string, name: string, kind = '휴업일') => {
  const out: NeisDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, name, kind });
  return out;
};
const day = (date: string, name: string, kind = '휴업일') => span(date, date, name, kind);
/** NEIS에서 받은 모양(2026학년도) */
const summer = [...day('2026-07-22', '여름방학식', '해당없음'), ...span('2026-07-23', '2026-08-17', '여름방학'), ...day('2026-08-18', '개학식', '해당없음')];
const base = [
  ...day('2026-03-02', '대체공휴일', '공휴일'), ...day('2026-03-03', '입학식', '해당없음'), ...day('2026-04-06', '학교재량휴업일'),
  ...day('2026-05-01', '노동절', '공휴일'), ...day('2026-06-03', '지방선거일', '공휴일'), ...day('2026-07-17', '제헌절', '공휴일'), ...summer,
];
const school2026 = [...base, ...day('2027-01-05', '졸업식 및 종업식', '해당없음'), ...span('2027-01-06', '2027-02-28', '겨울방학')];
const brief = (o: { from: string; to: string; name: string }) => [o.from, o.to, o.name];

describe('학사일정 가져오기', () => {
  it('2026학년도 실제 자료', () => {
    const r = applyNeis(cal(), school2026);
    expect(r.calendar.terms).toEqual([{ start: '2026-03-03', end: '2026-07-22' }, { start: '2026-08-18', end: '2027-01-05' }]);
    expect(r.added.map(brief)).toEqual([['2026-04-06', '2026-04-06', '학교재량휴업일'], ['2026-06-03', '2026-06-03', '지방선거일']]);
  });
  it('2월에 등교하는 학교는 겨울방학이 수업 없는 날이 된다', () => {
    const r = applyNeis(cal(), [...base, ...span('2026-12-31', '2027-02-02', '겨울방학'), ...span('2027-02-13', '2027-02-28', '학년말방학')]);
    expect(r.calendar.terms[1]).toEqual({ start: '2026-08-18', end: '2027-02-12' });
    expect(r.added.map(brief)).toContainEqual(['2026-12-31', '2027-02-02', '겨울방학']);
    expect(classDays(r.calendar, 1).filter((d) => d >= '2026-12-31' && d <= '2027-02-02')).toEqual([]);
  });
  it('방학이 평일만 올라와 있어도 한 기간으로 묶는다', () => {
    const winter = span('2026-12-31', '2027-02-02', '겨울방학').filter((d) => ![0, 6].includes(new Date(`${d.date}T00:00`).getDay()));
    const r = applyNeis(cal(), [...base, ...winter, ...span('2027-02-13', '2027-02-28', '학년말방학')]);
    expect(r.added.filter((o) => o.name === '겨울방학')).toHaveLength(1);
  });
  it('여름방학이나 겨울방학이 없으면 학기를 그대로 둔다', () => {
    for (const days of [school2026.filter((d) => d.name !== '여름방학'), base]) {
      const r = applyNeis(cal(), days);
      expect(r.termsFound).toBe(false);
      expect(r.calendar.terms).toEqual(cal().terms);
      expect(r.added.map((o) => o.name)).toContain('학교재량휴업일');
    }
  });
  it('빈 자료는 아무것도 바꾸지 않는다', () => {
    expect(applyNeis(cal(2027), []).calendar).toEqual(cal(2027));
  });
  it('직접 넣은 날은 남고, 두 번 가져와도 겹치지 않는다', () => {
    const mine = [{ id: 'a', from: '2026-04-06', to: '2026-04-07', name: '내가 넣은 날' }, { id: 'b', from: '2026-10-12', to: '2026-10-12', name: '현장학습' }];
    const once = applyNeis(cal(2026, mine), school2026);
    expect(once.calendar.offs.slice(0, 2)).toEqual(mine);
    expect(once.added.map((o) => o.name)).toEqual(['지방선거일']);
    const twice = applyNeis(once.calendar, school2026);
    expect(twice.added).toEqual([]);
    expect(twice.calendar).toEqual(once.calendar);
  });
});

describe('공휴일', () => {
  it('노동절과 제헌절은 2026년부터, 주말이면 대체공휴일까지', () => {
    expect(holidaysOf(2025).has('2025-05-01')).toBe(false);
    expect(holidaysOf(2025).has('2025-07-17')).toBe(false);
    expect(holidaysOf(2026).get('2026-05-01')).toBe('노동절');
    expect(holidaysOf(2026).get('2026-07-17')).toBe('제헌절');
    expect(holidaysOf(2027).get('2027-05-03')).toBe('대체공휴일(노동절)');
    expect(holidaysOf(2027).get('2027-07-19')).toBe('대체공휴일(제헌절)');
  });
});

describe('시간표 가져오기', () => {
  const tts = {
    elem: { periods: [], classes: [{ name: '6-1', homeroom: '다', cells: { '3-1': { s: '체육', t: '나' } } }] },
    middle: { periods: [], classes: [
      { name: '1-1', homeroom: '가', cells: { '1-1': { s: '국어' }, '1-2': { s: '체육', t: '나' }, '2-1': { s: '합반체육', t: '나' } } },
      { name: '1-2', homeroom: '라', cells: { '1-2': { s: '음악', t: '나' }, '2-1': { s: '합반체육', t: '나' } } },
    ] },
  };
  const of = (name: string) => Object.fromEntries(subjectsByCell(lessonsByTeacher(tts).get(name)!));
  it('담임은 전담이 들어오는 시간을 비운다', () => expect(of('가')).toEqual({ '1-1': ['국어'] }));
  it('전담은 여러 반과 과정을 모으고, 겹친 과목만 둘 다 남긴다', () =>
    expect(of('나')).toEqual({ '1-2': ['체육', '음악'], '2-1': ['합반체육'], '3-1': ['체육'] }));
});
