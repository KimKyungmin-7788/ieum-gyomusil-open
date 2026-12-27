// 학사일정: 나이스 자료 묶기, 비교와 반영, 달력 띠 줄 맞추기, 엑셀 읽기
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));
const { applyDiffs, compareSchedule, groupNeis, isHoliday, weekLanes, yearEnd, yearOf } = await import('../src/lib/schedule');
const { readCourses, readDate, readRows } = await import('../src/lib/scheduleExcel');
const { addDays } = await import('../src/myclass/setup');

type Item = ReturnType<typeof applyDiffs>[number];
const day = (date: string, name: string, kind = '해당없음') => ({ date, name, kind });
const span = (from: string, to: string, name: string, kind = '휴업일') => {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(day(d, name, kind));
  return out;
};
const it_ = (id: string, name: string, from: string, to = from, c: Item['c'] = [], h = false): Item => ({ id, name, from, to, c, h });
const draft = (name: string, from: string, to = from, c: Item['c'] = [], h = false) => ({ name, from, to, c, h });
const kinds = (d: ReturnType<typeof compareSchedule>) => d.map((x) => [x.kind, x.mine?.name, x.theirs?.name]);

describe('나이스 자료 묶기', () => {
  it('하루씩 오는 방학은 한 줄이 되고, 겹치는 공휴일은 따로 남는다', () => {
    const days = [...span('2026-07-23', '2026-08-17', '여름방학'), day('2026-08-15', '광복절', '공휴일')];
    expect(groupNeis({ elem: days, middle: days })).toEqual([draft('여름방학', '2026-07-23', '2026-08-17'), draft('광복절', '2026-08-15', '2026-08-15', [], true)]);
  });
  it('주말과 공휴일을 빼고 넣은 방학도 이어지지만, 다른 행사는 끊어진다', () => {
    const d = (n: string) => [day('2026-08-14', n), day('2026-08-18', n)]; // 사이가 토, 일, 대체공휴일
    expect(groupNeis({ high: d('여름방학') })).toHaveLength(1);
    expect(groupNeis({ high: d('체험학습') })).toHaveLength(2);
  });
  it('일부 과정만 하는 행사에만 과정을 적는다. 학교에 없는 과정은 세지 않는다', () => {
    const out = groupNeis({ elem: [day('2026-04-28', '소풍'), day('2026-05-14', '체육대회')], middle: [day('2026-05-14', '체육대회')], major: [] });
    expect(out).toEqual([draft('소풍', '2026-04-28', '2026-04-28', ['elem']), draft('체육대회', '2026-05-14')]);
  });
  it('이름이 같은 다른 날 일정은 따로 둔다', () => {
    expect(groupNeis({ elem: [day('2026-03-02', '대체공휴일', '공휴일'), day('2026-05-25', '대체공휴일', '공휴일')] })).toHaveLength(2);
  });
});

describe('비교와 반영', () => {
  const mine = [
    it_('1', '체육대회', '2026-05-14'), it_('2', '겨울방학식', '2026-12-30'), it_('3', '겨울방학', '2026-12-31', '2027-01-31'),
    it_('4', '작품 전시회', '2026-12-14', '2026-12-18'), it_('5', '졸업식', '2027-02-04'), it_('6', '대체공휴일', '2026-03-02', '2026-03-02', [], true),
  ];
  const theirs = [
    draft('체육 대회', '2026-05-14'), draft('겨울방학식', '2026-12-31'), draft('겨울방학', '2027-01-01', '2027-01-31'),
    draft('졸업식 및 종업식', '2027-02-04'), draft('대체공휴일', '2026-03-02', '2026-03-02', [], true), draft('대체공휴일', '2026-05-25', '2026-05-25', [], true), draft('재량휴업일', '2027-02-10'),
  ];
  const diffs = compareSchedule(mine, theirs);
  it('같은 것은 빼고, 바뀐 것·한쪽에만 있는 것을 가린다', () => {
    expect(kinds(diffs)).toEqual([
      ['added', undefined, '대체공휴일'], ['changed', '겨울방학식', '겨울방학식'],
      ['changed', '겨울방학', '겨울방학'], ['changed', '졸업식', '졸업식 및 종업식'], ['added', undefined, '재량휴업일'], ['missing', '작품 전시회', undefined],
    ]);
    expect(new Set(diffs.map((d) => d.key)).size).toBe(diffs.length);
  });
  it('날이 같아도 이름이 다르면 다른 행사로 본다', () => {
    expect(kinds(compareSchedule([it_('1', '학부모 총회', '2026-03-18')], [draft('진단평가', '2026-03-18')])).map((x) => x[0]).sort()).toEqual(['added', 'missing']);
  });
  it('이름이 같아도 한 달 넘게 떨어지면 다른 행사로 본다', () => {
    expect(compareSchedule([it_('1', '개학식', '2026-08-18')], [draft('개학식', '2027-02-01')])).toHaveLength(2);
  });
  it('과정만 달라도 찾아낸다', () => {
    expect(kinds(compareSchedule([it_('1', '수련활동', '2026-09-09')], [draft('수련활동', '2026-09-09', '2026-09-09', ['high'])]))).toEqual([['changed', '수련활동', '수련활동']]);
  });
  it('고른 것만 바뀌고 나머지는 그대로다. 모두 반영하면 다시 비교할 것이 없다', () => {
    const one = applyDiffs(mine, diffs.filter((d) => d.mine?.id === '2'));
    expect(one.find((x) => x.id === '2')?.from).toBe('2026-12-31');
    expect(one.filter((x) => x.id !== '2')).toEqual(mine.filter((x) => x.id !== '2'));
    expect(compareSchedule(applyDiffs(mine, diffs), theirs)).toEqual([]);
  });
  it('고르는 사이 다른 사람이 더한 일정은 남고, 지운 일정은 되살아나지 않는다', () => {
    const now = [...mine.filter((x) => x.id !== '2'), it_('9', '새 행사', '2026-06-01')];
    const out = applyDiffs(now, diffs);
    expect(out.some((x) => x.id === '9')).toBe(true);
    expect(out.some((x) => x.id === '2')).toBe(false);
  });
});

describe('달력 띠', () => {
  const week = Array.from({ length: 7 }, (_, i) => addDays('2026-12-13', i));
  it('이어지는 띠는 한 주 내내 같은 줄에 있다', () => {
    const lanes = weekLanes([it_('a', '짧은 행사', '2026-12-13', '2026-12-14'), it_('b', '작품 전시회', '2026-12-14', '2026-12-18'), it_('c', '상담', '2026-12-16')], week);
    expect(lanes.map((c) => c.map((x) => x?.id ?? '-').join(''))).toEqual(['a', 'ab', '-b', 'cb', '-b', '-b', '']);
  });
  it('지난주에서 넘어온 일정도 보인다', () => {
    expect(weekLanes([it_('v', '방학', '2026-12-01', '2027-01-31')], week).every((c) => c[0]?.id === 'v')).toBe(true);
  });
});

describe('엑셀 읽기', () => {
  it('여러 날짜 모양을 읽고, 없는 날짜는 거른다', () => {
    for (const v of [new Date(Date.UTC(2026, 2, 3)), '2026-03-03', '2026. 3. 3.', '2026.3.3(화)', '26.3.3', '3/3', '3월 3일']) expect(readDate(v, 2026)).toBe('2026-03-03');
    expect(readDate('2/5', 2026)).toBe('2027-02-05');
    for (const v of ['2026-02-30', '개학', '', null, 3, '3월 3일~5일']) expect(readDate(v, 2026)).toBe('');
  });
  it('과정을 읽는다', () => {
    expect(readCourses('초, 중')).toEqual(['elem', 'middle']);
    expect(readCourses('고등·전공과')).toEqual(['high', 'major']);
    for (const v of ['', null, '전체', '초중고전공과']) expect(readCourses(v)).toEqual([]);
    expect(readCourses('유치원')).toBeNull();
  });
  it('잘못된 줄은 이유를 알리고 건너뛴다', () => {
    const { items, problems } = readRows([
      ['안내 글'], ['시작일', '끝나는 날', '행사 이름', '과정'], ['2026-05-14', '', '체육대회', ''], [null, null, null, null],
      ['2026-05-05', '', '어린이날', ''], ['2026-05-20', '2026-05-18', '거꾸로', ''], ['2025-05-20', '', '지난해', ''], ['2026-06-01', '', '', ''], ['x', '', '날짜 없음', ''], ['2026-06-02', '', '유치원 행사', '유'],
    ], 2026);
    expect(items).toEqual([draft('어린이날', '2026-05-05', '2026-05-05', [], true), draft('체육대회', '2026-05-14')]);
    expect(problems).toHaveLength(5);
    expect(problems[0]).toContain('6째 줄');
    expect(() => readRows([['월', '화']], 2026)).toThrow('학사일정을 찾지 못했습니다');
  });
  it('학년도 경계와 공휴일', () => {
    expect([yearOf('2026-02-28'), yearOf('2026-03-01'), yearEnd(2027)]).toEqual([2025, 2026, '2028-02-29']);
    expect([isHoliday('2026-09-24', '2026-09-26'), isHoliday('2026-09-23', '2026-09-24')]).toEqual([true, false]);
  });
});
