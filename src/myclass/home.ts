// 홈에서 쓰는 날짜 계산. 수업 블록은 board.ts
import { addDays, dayInfo, toDate, type Setup } from './setup';

/** 그 날이 든 주의 월~금 */
export const weekOf = (date: string) => {
  const mon = addDays(date, -((toDate(date).getDay() + 6) % 7));
  return Array.from({ length: 5 }, (_, i) => addDays(mon, i));
};

/** 다음 수업일. 한 해 안에 없으면 '' */
export const nextClassDay = (c: Setup['calendar'], date: string) => {
  for (let i = 1, d = addDays(date, 1); i <= 366; i++, d = addDays(d, 1)) if (dayInfo(c, d).kind === 'class') return d;
  return '';
};

/** 지금 학기. 학기 밖이면 다음에 시작할 학기, 그것도 없으면 -1 */
export const termFor = (c: Setup['calendar'], today: string) => {
  const now = dayInfo(c, today).term;
  return now >= 0 ? now : c.terms.findIndex((t) => t.start > today);
};

/** 월 칸이 가리키는 달: '6,7' → 6, 7 · '12~2' → 12, 1, 2. 달로 읽을 수 없으면 빈 목록 */
export const monthsIn = (text: string) => {
  const t = text.replace(/월|\s/g, '');
  if (!/^\d+([,.·~-]\d+)*$/.test(t)) return [];
  const out = t.split(/[,.·]/).flatMap((part) => {
    const ns = part.split(/[~-]/).map(Number), from = ns[0], to = ns[ns.length - 1];
    if ([from, to].some((n) => n < 1 || n > 12)) return [];
    return Array.from({ length: ((to - from + 12) % 12) + 1 }, (_, i) => ((from - 1 + i) % 12) + 1);
  });
  return [...new Set(out)];
};
