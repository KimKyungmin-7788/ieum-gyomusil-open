// NEIS 학사일정을 내교실 학사일정으로 바꾼다. docs/MYCLASS-ACCOUNT-PLAN.md 16-2
// 온라인교무실 쪽 가져오기 창만 쓴다. 별도 사이트에는 들어가지 않는다.
import { addDays, holidaysOf, newId, toDate, type Off, type Setup, type Term } from './setup';

/** kind: NEIS의 수업공제일 구분('휴업일', '공휴일', '해당없음') */
export interface NeisDay { date: string; name: string; kind: string }
type Calendar = Setup['calendar'];

const weekend = (d: string) => toDate(d).getDay() % 6 === 0;
const holiday = (d: string) => holidaysOf(Number(d.slice(0, 4))).has(d);

/**
 * 지금 학사일정(cal)에 NEIS 자료를 더한 새 학사일정.
 * added: 새로 들어간 수업 없는 날. termsFound가 false면 방학을 찾지 못해 학기를 그대로 둔 것이다.
 */
export function applyNeis(cal: Calendar, days: NeisDay[]): { calendar: Calendar; added: Off[]; termsFound: boolean } {
  const first = `${cal.year}-03-01`, last = addDays(`${cal.year + 1}-03-01`, -1);
  const closed = new Map<string, string>();
  // 같은 날 둘 다 있으면 휴업일 이름(예: 겨울방학)을 남긴다
  for (const kind of ['공휴일', '휴업일']) for (const d of days) if (d.kind === kind) closed.set(d.date, d.name);

  /** from부터 step 방향으로 첫 수업일 */
  const classDay = (from: string, step: 1 | -1) => {
    let d = from;
    while (d >= first && d <= last && (weekend(d) || holiday(d) || closed.has(d))) d = addDays(d, step);
    return d;
  };
  const vacation = days.filter((d) => d.kind === '휴업일' && d.name.includes('방학')).map((d) => d.date).sort();
  const summer = vacation.filter((d) => d >= `${cal.year}-07-01` && d <= `${cal.year}-09-30`);
  const termsFound = summer.length > 0 && vacation.some((d) => d > `${cal.year}-09-30`);
  const terms: [Term, Term] = termsFound
    ? [{ start: classDay(first, 1), end: classDay(summer[0], -1) }, { start: classDay(summer[summer.length - 1], 1), end: classDay(last, -1) }]
    : cal.terms;

  const added: Off[] = [];
  const mine = (d: string) => cal.offs.some((o) => o.from <= d && d <= (o.to || o.from));
  for (const date of [...closed.keys()].sort()) {
    if (weekend(date) || holiday(date) || mine(date) || !terms.some((t) => t.start <= date && date <= t.end)) continue;
    const name = closed.get(date)!, run = added[added.length - 1];
    // 주말과 공휴일만 사이에 있으면 이어진 기간으로 본다
    let next = run && addDays(run.to, 1);
    while (next && next < date && (weekend(next) || holiday(next))) next = addDays(next, 1);
    if (run?.name === name && next === date) run.to = date;
    else added.push({ id: newId(), from: date, to: date, name });
  }
  return { calendar: { ...cal, terms, offs: [...cal.offs, ...added] }, added, termsFound };
}
