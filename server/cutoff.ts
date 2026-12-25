// 한국 날짜 기준으로 1년 전 날짜(YYYY-MM-DD). 이보다 앞서 끝난 방문을 지운다.
export function cutoffDate(now = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `${Number(kst.slice(0, 4)) - 1}${kst.slice(4)}`;
}
