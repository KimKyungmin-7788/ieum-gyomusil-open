import { describe, expect, it } from 'vitest';
import { carTail, hideAuthor, hideMiddle, hideName, hideTeachers, looksLikeName, privateIn } from '../src/lib/privacy';

describe('개인정보 검사', () => {
  it('번호와 학생·학부모 이름은 막는다', () => {
    for (const t of ['문의 010-1234-5678', '문의 01012345678', '010 1234 5678', '120304-3123456', '1203043123456', 'kim@school.kr', '홍길동 학생 전학', '김OO 학부모 상담', '김*수 학생', '김민 학생', '학생(홍길동)', '학부모: 이영희', '홍길동 학생'.normalize('NFD')])
      expect(privateIn(t), t).not.toBe('');
  });
  it('흔한 행사와 업무 글은 막지 않는다', () => {
    for (const t of ['', '학생 1명', '전체 학생 대상', '모든 학생', '고등 학생', '중학생 진로체험', '초등학생', '신입생 학부모 연수', '전교 학생회', '재학생 학부모', '장애 학생 인권교육', '방과후 학생', '유치원 학부모', '고등부 학생', '전공과 학생', '우수 학생 시상', '문제 학생', '지원 학생', '전입 학생', '신규 학생', '한부모 학생 지원', '교무실 02-123-4567', '2026-12-10 10:00', '개학식(10:00~)', '방과후 학교', '현장체험 학생 안전교육', '이동 학생', '전출 학생', '주간 학생 지도', '김장 학부모 봉사', '학생(고등부)', '학생(전공과)', '학부모: 전체', '성교육 학생 참여', '조리원 학생', '원거리 학생', '하교 학생 지도', '오전 학생 활동', '오후 학생 활동', '고학년 학생', '저학년 학생', '배려 학생', '주말 학생 캠프', '현장실습 학생', '도우미 학생', '우수한 학생', '신청자 학부모 안내'])
      expect(privateIn(t), t).toBe('');
  });
});

describe('이름 가리기', () => {
  it('끝 글자, 가운데 글자, 차량번호', () => {
    expect(['홍길동', '조미영(임혜진)', '김민', '엄영*', '김OO', '원어민', '외부강사', '교무부', '공통', '김은실'].map(hideName)).toEqual(['홍길*', '조미*(임혜*)', '김*', '엄영*', '김OO', '원어민', '외부강사', '교무부', '공통', '김은*']);
    expect(['김민수', '김민', '남궁민수', '김*수', 'John'].map(hideMiddle)).toEqual(['김*수', '김*', '남**수', '김*수', 'J**n']);
    expect(['12가 3456 흰색 SUV', '3456', '흰색'].map(carTail)).toEqual(['3456', '3456', '']);
  });
  it('이미 가린 이름을 다시 가려도 그대로다', () => {
    for (const n of ['홍길동', '김민', '남궁민수']) {
      expect(hideName(hideName(n))).toBe(hideName(n));
      expect(hideMiddle(hideMiddle(n))).toBe(hideMiddle(n));
    }
  });
  it('작성자가 교실명이면 그대로 둔다', () => {
    for (const r of ['중학 2-1', '3층 교무실', '도서관', '고등', '전공과 1반', '유치원', '예전 시트에서 옮김', '교실명 없음']) expect(hideAuthor(r), r).toBe(r);
    expect(hideAuthor('김보라')).toBe('김보*');
    expect(looksLikeName('김보라 선생님')).toBe(true);
  });
  it('가린 이름이 같은 다른 교사는 번호로 나누고, 다시 가려도 그대로다', () => {
    const c = (homeroom: string, t: string) => [{ homeroom, cells: { '1-1': { s: '국어', t }, '1-2': { s: '수학' } } }];
    const { groups, twins } = hideTeachers([c('김민수', '김민지'), c('김민수', '이영희')]);
    expect(groups.map((g) => [g[0].homeroom, g[0].cells['1-1'].t])).toEqual([['김민*1', '김민*2'], ['김민*1', '이영*']]);
    expect(twins).toEqual(['김민*1', '김민*2']);
    expect(hideTeachers(groups)).toEqual({ groups, twins: [] });
  });
});
