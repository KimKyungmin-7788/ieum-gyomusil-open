// 업무분장: 엑셀 읽기, 비교와 반영, 부서별 묶기
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));
const { applyStaff, byDept, compareStaff } = await import('../src/lib/staff');
const { hideName } = await import('../src/lib/privacy');
const { readStaffRows } = await import('../src/lib/staffExcel');

const d = (dept: string, name: string, role = '', duty = '') => ({ dept, name, role, duty });
const p = (id: string, ...x: Parameters<typeof d>) => ({ id, ...d(...x) });
const HEAD = ['부서', '이름', '직위', '담당 업무'];

it('이름 끝 글자를 가리고, 가린 이름과 사람이 아닌 말은 그대로 둔다', () => {
  const cases = { 홍길동: '홍길*', ' 김철 ': '김*', '엄영*': '엄영*', '황보엄영*': '황보엄영*', 김OO: '김OO', 김가람A: '김가*A', '조미영(임혜진)': '조미*(임혜*)', '조미영, 임혜진': '조미*, 임혜*', 공통: '공통', 미정: '미정', John: 'Joh*' };
  for (const [name, out] of Object.entries(cases)) {
    expect(hideName(name)).toBe(out);
    expect(hideName(out)).toBe(out);
  }
  expect(hideName('홍길동'.normalize('NFD'))).toBe('홍길*');
});

describe('엑셀 읽기', () => {
  it('가리면 같아지는 두 사람을 합치지 않고, 가린 양식을 다시 올려도 두 사람이다', () => {
    const { items } = readStaffRows([HEAD, ['교무부', '김가람', '교사', '학적'], ['', '김가온', '교사', '담임'], ['', '김가람', '', '고사']]);
    expect(items).toEqual([d('교무부', '김가*', '교사', '학적\n고사'), d('교무부', '김가*', '교사', '담임')]);
    const again = readStaffRows([HEAD, ...items.map((x) => [x.dept, x.name, x.role, x.duty])]).items;
    expect(again).toEqual(items);
    const saved = items.map((x, i) => ({ id: `${i}`, ...x }));
    expect(compareStaff(saved, again)).toEqual([]);
    expect(compareStaff(saved, [again[1]]).map((x) => [x.kind, x.key])).toEqual([['missing', '0']]);
    expect(new Set(compareStaff([], items).map((x) => x.key)).size).toBe(2);
  });
  it('예전에 실명으로 저장한 명단도 가린 이름과 맞춘다', () => {
    expect(compareStaff([p('1', '교무부', '홍길동')], [d('교무부', '홍길*')])).toEqual([]);
  });
  it('합친 칸은 윗줄을 잇고, 한 사람의 여러 줄 업무를 모은다', () => {
    expect(readStaffRows([['제목'], HEAD, ['교무부', '김가', '부장', '학적'], [null, null, null, '시간표'], [null, '김나', '교사', null], ['교무부', '김가', '', '고사'], [null, null, null, null]])).toEqual({
      items: [d('교무부', '김*', '부장', '학적\n시간표\n고사'), d('교무부', '김*', '교사')],
      problems: [],
    });
  });
  it('부서가 바뀌면 앞사람에게 업무를 잇지 않고 알린다', () => {
    const r = readStaffRows([HEAD, ['교무부', '김가', '', ''], ['학생부', null, '', '생활지도']]);
    expect(r.items).toHaveLength(1);
    expect(r.problems).toEqual(['3째 줄: 이름이 비어 있어 건너뜀']);
  });
  it('부서 없이 시작하면 알리고, 양식이 아니면 멈춘다', () => {
    expect(readStaffRows([HEAD, ['', '김가', '', '']]).problems[0]).toContain('부서가 비어');
    expect(() => readStaffRows([['이름', '부서']])).toThrow('양식');
  });
});

describe('비교와 반영', () => {
  const mine = [p('1', '교무부', '김가*'), p('2', '학생부', '김나*'), p('3', '학생부', '김다*')];
  it('같으면 없음, 부서 이동은 바뀜, 빠진 사람은 없음으로 나온다', () => {
    expect(compareStaff(mine, mine)).toEqual([]);
    const diffs = compareStaff(mine, [d('교무부', '김가*'), d('연구부', '김나*'), d('연구부', '김라*')]);
    expect(diffs.map((x) => [x.kind, (x.mine ?? x.theirs)!.name])).toEqual([['changed', '김나*'], ['added', '김라*'], ['missing', '김다*']]);
    const out = applyStaff(mine, diffs);
    expect(out.map((x) => `${x.dept}${x.name}`)).toEqual(['교무부김가*', '연구부김나*', '연구부김라*']);
    expect(out[1].id).toBe('2');
  });
  it('이름이 같은 두 사람은 부서를 옮긴 것으로 짐작하지 않는다', () => {
    const diffs = compareStaff([p('1', '교무부', '김가*'), p('2', '학생부', '김가*')], [d('연구부', '김가*')]);
    expect(diffs.map((x) => x.kind)).toEqual(['added', 'missing', 'missing']);
  });
  it('두 부서를 맡은 사람은 따로 맞춘다', () => {
    const two = [p('1', '교무부', '김가*'), p('2', '학생부', '김가*')];
    expect(compareStaff(two, [d('학생부', '김가*'), d('교무부', '김가*', '부장')]).map((x) => [x.kind, x.key])).toEqual([['changed', '1']]);
  });
  it('부서 목록 순서로 묶고 목록에 없는 부서는 뒤에 둔다', () => {
    expect(byDept(mine, ['학생부', '빈부서']).map((g) => [g.dept, g.list.length])).toEqual([['학생부', 2], ['빈부서', 0], ['교무부', 1]]);
  });
});
