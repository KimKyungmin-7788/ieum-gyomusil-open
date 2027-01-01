import { describe, expect, it, vi } from 'vitest';
import { dueDate, dueLabel, findForms, isGoogleUrl, sortForms, type FormFile } from '../src/lib/collects';

vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));

const f = (title: string, dept: string) => ({ id: title, title, dept }) as FormFile;

describe('취합·서식', () => {
  it('남은 날을 오늘, 내일, D-, 마감으로 적는다', () => {
    expect(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-03-01'].map((d) => dueLabel(d, '2026-12-31'))).toEqual(['마감', '오늘', '내일', 'D-2', 'D-60']);
  });

  it('마감일에 요일을 붙이고, 반년 넘게 떨어진 다른 해만 해를 적는다', () => {
    expect(dueDate('2027-01-07', '2026-12-31')).toBe('1월 7일 (목)');
    expect(dueDate('2026-12-31', '2026-12-31')).toBe('12월 31일 (목)');
    expect(dueDate('2025-12-18', '2026-12-31')).toBe('2025년 12월 18일 (목)');
  });

  it('구글 문서도구와 드라이브 주소만 받는다', () => {
    expect(['https://docs.google.com/spreadsheets/d/a/edit#gid=0', 'https://drive.google.com/file/d/a/view'].every(isGoogleUrl)).toBe(true);
    expect(['http://docs.google.com/a', 'https://docs.google.com.evil.kr/a', 'https://docs.google.com@b.kr/', 'https://forms.gle/a', 'javascript:alert(1)', 'https://docs.google.com/a b', ''].some(isGoogleUrl)).toBe(false);
  });

  it('서식은 업무분장의 부서 순서로 놓고 이름과 부서로 찾는다', () => {
    const list = [f('투약 의뢰서', '보건실'), f('협의록', '연구부'), f('체험학습 신청서', '교무부'), f('결보강 신청서', '교무부'), f('기타 서식', '없는 부서')];
    const sorted = sortForms(list, ['교무부', '연구부', '보건실']);
    expect(sorted.map((x) => x.title)).toEqual(['결보강 신청서', '체험학습 신청서', '협의록', '투약 의뢰서', '기타 서식']);
    expect(findForms(sorted, '교무 신청').map((x) => x.title)).toEqual(['결보강 신청서', '체험학습 신청서']);
    expect(findForms(sorted, ' ')).toHaveLength(5);
  });
});
