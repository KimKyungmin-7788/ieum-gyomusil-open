// 학년도: 3월부터 다음 해 2월까지. 1~2월은 지난 학년도에 속한다.

export function currentAcademicYear(now = new Date()): number {
  return now.getMonth() >= 2 ? now.getFullYear() : now.getFullYear() - 1;
}

/** 1월 1일부터 새 학년도를 시작할 때까지 준비할 학년도. 그 밖에는 null. */
export const nextYearOf = (academicYear: number, now = new Date()) => (now.getFullYear() > academicYear ? academicYear + 1 : null);

/** 이미 새 학년도를 시작했으면 멈춘다. 켜 둔 예전 화면이 지운 준비 자료를 다시 만들지 않게 저장하기 전에 부른다. */
export function checkPreparing(academicYear: number) {
  if (nextYearOf(academicYear) === null) throw new Error('새 학년도를 이미 시작했습니다. 새로 고쳐 주세요.');
}
