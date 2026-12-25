// 학년도: 3월부터 다음 해 2월까지. 1~2월은 지난 학년도에 속한다.
export function currentAcademicYear(now = new Date()): number {
  return now.getMonth() >= 2 ? now.getFullYear() : now.getFullYear() - 1;
}
