import { describe, expect, it, vi } from 'vitest';
import { reportedAt, splitRepairs, type Repair } from '../src/lib/repairs';

vi.mock('../src/firebase', () => ({ auth: {}, db: {} }));

const r = (id: string, status: Repair['status'], doneOn?: string) => ({ id, status, doneOn }) as Repair;

describe('고장신고 목록', () => {
  it('접수가 처리 중보다 먼저, 완료는 최근에 끝낸 것이 먼저 나온다', () => {
    const { open, done } = splitRepairs([r('a', 'doing'), r('b', 'new'), r('c', 'done', '2026-12-01'), r('d', 'new'), r('e', 'done', '2026-12-20')]);
    expect(open.map((x) => x.id)).toEqual(['b', 'd', 'a']);
    expect(done.map((x) => x.id)).toEqual(['e', 'c']);
  });

  it('신고한 때를 오늘, 어제, 날짜, 다른 해로 나누어 적는다', () => {
    const now = new Date(2027, 0, 1, 10, 0);
    expect(reportedAt(new Date(2027, 0, 1, 9, 5), now)).toBe('오늘 09:05');
    expect(reportedAt(new Date(2026, 11, 31, 15, 20), now)).toBe('어제 15:20');
    expect(reportedAt(new Date(2026, 11, 30, 15, 20), now)).toBe('2026년 12월 30일');
    expect(reportedAt(new Date(2027, 2, 8), new Date(2027, 2, 20))).toBe('3월 8일');
  });
});
