// 학급·학생·학사일정·시간표: 형식, 기본값, 공휴일과 수업일 계산
export interface LevelDef { label: string; desc: string }
/** level: 기본 수준, levels: 교과마다 다를 때만 적는다 */
export interface Student { id: string; name: string; level: string; levels: Record<string, string>; note: string }
export interface Off { id: string; from: string; to: string; name: string }
export interface Term { start: string; end: string }
export interface Setup {
  updatedAt: number;
  klass: { course: string; grade: string; room: string };
  levelDefs: LevelDef[];
  students: Student[];
  /** year: 학년도. terms: 1학기, 2학기. offs: 공휴일 말고 학교가 정한 수업 없는 날 */
  calendar: { year: number; terms: [Term, Term]; offs: Off[] };
  /** cells: '요일(1=월)-교시' → 교과 */
  timetable: { periods: number; cells: Record<string, string> };
}

/** 학생 명단을 뺀 학급 설정. 계정(서버)에는 이것만 보낸다. */
export type SharedSetup = Omit<Setup, 'students'>;
/** 보낼 항목을 하나씩 적는다. 항목이 늘어도 여기에 적기 전에는 서버로 가지 않는다. */
export const sharedOf = ({ updatedAt, klass, levelDefs, calendar, timetable }: Setup): SharedSetup => ({ updatedAt, klass, levelDefs, calendar, timetable });
/** 없어진 수준을 쓰던 학생은 가장 아래 단계로 옮긴다 */
export const fitLevels = (students: Student[], defs: LevelDef[]): Student[] => {
  const last = defs[defs.length - 1].label, fit = (l: string) => (!l || defs.some((d) => d.label === l) ? l : last);
  return students.map((x) => ({ ...x, level: fit(x.level), levels: Object.fromEntries(Object.entries(x.levels).map(([k, v]) => [k, fit(v)])) }));
};

export const COURSES = ['초등', '중학', '고등', '전공과'];
export const DAYS = ['월', '화', '수', '목', '금'];
/** 필요한 지원의 정도로 나눈 기본 설명. 학급에서 고쳐 쓴다. */
export const DEFAULT_LEVELS: LevelDef[] = [
  { label: '가', desc: '말로 안내하면 스스로 수행하고, 읽고 쓰기를 활용함' },
  { label: '나', desc: '시범이나 말 촉구가 있으면 수행하고, 낱말·짧은 문장으로 표현함' },
  { label: '다', desc: '그림·사진 단서와 부분 도움으로 수행하고, 고르기로 참여함' },
  { label: '라', desc: '손을 잡아 주면 일부 수행하고, 몸짓·AAC로 표현함' },
  { label: '마', desc: '자극에 반응하고 경험하는 것이 중심이며, 전적인 지원이 필요함' },
];

export const newId = () => Math.random().toString(36).slice(2, 10);
/** 새 학년도: 12월부터는 다음 해를 준비한다 */
const comingYear = () => { const d = new Date(); return d.getFullYear() + (d.getMonth() >= 11 ? 1 : d.getMonth() < 2 ? -1 : 0); };
export const defaultTerms = (y: number): [Term, Term] => [
  { start: `${y}-03-02`, end: `${y}-07-20` }, { start: `${y}-08-17`, end: `${y + 1}-01-06` },
];
export const initialSetup = (): Setup => {
  const year = comingYear();
  return {
    updatedAt: 0, klass: { course: '', grade: '', room: '' }, levelDefs: DEFAULT_LEVELS, students: [],
    calendar: { year, terms: defaultTerms(year), offs: [] }, timetable: { periods: 7, cells: {} },
  };
};
export const classLabel = (s: Setup) => {
  const { course, grade, room } = s.klass;
  return [course, grade && `${grade}학년`, room && `${room}반`].filter(Boolean).join(' ');
};
/** 시간표에 적힌 교과 (적힌 순서) */
export const subjectsOf = (s: Setup) => [...new Set(
  Array.from({ length: s.timetable.periods }, (_, p) => DAYS.map((_, d) => s.timetable.cells[`${d + 1}-${p + 1}`]?.trim())).flat().filter(Boolean) as string[],
)];

// ── 날짜 ('YYYY-MM-DD' 글자로 다룬다) ──
const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };

// ── 공휴일 ──
/** 음력 월·일 (한국 음력, 윤달은 leap) */
const lunarFmt = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric' });
const lunar = (d: Date) => {
  const ps = lunarFmt.formatToParts(d);
  const month = ps.find((p) => p.type === 'month')!.value;
  return { m: parseInt(month, 10), d: Number(ps.find((p) => p.type === 'day')!.value), leap: /\D/.test(month) };
};
const holidayCache = new Map<number, Map<string, string>>();
/** 그 해(1~12월)의 공휴일과 대체공휴일. 선거일 같은 임시 공휴일은 들어 있지 않다. */
export const holidaysOf = (year: number): Map<string, string> => {
  if (holidayCache.has(year)) return holidayCache.get(year)!;
  const out = new Map<string, string>();
  const put = (date: string, name: string) => { if (!out.has(date)) out.set(date, name); };
  /** [날짜, 이름, 대체공휴일 규칙: 'sun' 일요일만, 'weekend' 토·일, '' 없음] */
  const base: [string, string, string][] = [
    [`${year}-01-01`, '신정', ''], [`${year}-03-01`, '삼일절', 'weekend'], [`${year}-05-05`, '어린이날', 'weekend'],
    [`${year}-06-06`, '현충일', ''], [`${year}-08-15`, '광복절', 'weekend'], [`${year}-10-03`, '개천절', 'weekend'],
    [`${year}-10-09`, '한글날', 'weekend'], [`${year}-12-25`, '성탄절', 'weekend'],
  ];
  // 2026년 5월 1일부터 공휴일(대통령령 제36290호). 대체공휴일도 적용된다.
  if (year >= 2026) base.push([`${year}-05-01`, '노동절', 'weekend'], [`${year}-07-17`, '제헌절', 'weekend']);
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
    const l = lunar(d), day = iso(d);
    if (l.leap) continue;
    if (l.m === 1 && l.d === 1) for (const n of [-1, 0, 1]) base.push([addDays(day, n), n ? '설날 연휴' : '설날', 'sun']);
    if (l.m === 4 && l.d === 8) base.push([day, '부처님오신날', 'weekend']);
    if (l.m === 8 && l.d === 15) for (const n of [-1, 0, 1]) base.push([addDays(day, n), n ? '추석 연휴' : '추석', 'sun']);
  }
  for (const [date, name] of base) put(date, name);
  // 대체공휴일: 겹친 날 다음의 첫 평일(공휴일이 아닌 날)
  const seen = new Set<string>();
  for (const [date, name, rule] of [...base].sort((a, b) => a[0].localeCompare(b[0]))) {
    const dow = toDate(date).getDay();
    const clash = seen.has(date) || (rule === 'sun' && dow === 0) || (rule === 'weekend' && (dow === 0 || dow === 6));
    seen.add(date);
    if (!rule || !clash) continue;
    let sub = addDays(date, 1);
    while (out.has(sub) || toDate(sub).getDay() % 6 === 0) sub = addDays(sub, 1);
    out.set(sub, `대체공휴일(${name.replace(' 연휴', '')})`);
  }
  holidayCache.set(year, out);
  return out;
};

// ── 수업일 ──
export type DayKind = 'class' | 'weekend' | 'holiday' | 'off' | 'vacation';
export interface DayInfo { kind: DayKind; term: number; name: string }
/** 그 날이 수업일인지. term: 0=1학기, 1=2학기, -1=학기 밖 */
export const dayInfo = (c: Setup['calendar'], date: string): DayInfo => {
  const term = c.terms.findIndex((t) => t.start <= date && date <= t.end);
  const d = toDate(date);
  const holiday = holidaysOf(d.getFullYear()).get(date);
  const off = c.offs.find((o) => o.from <= date && date <= (o.to || o.from));
  if (d.getDay() % 6 === 0) return { kind: 'weekend', term, name: holiday ?? '' };
  if (holiday) return { kind: 'holiday', term, name: holiday };
  if (term < 0) return { kind: 'vacation', term, name: '' };
  if (off) return { kind: 'off', term, name: off.name };
  return { kind: 'class', term, name: '' };
};
/** 학기의 수업일 */
export const classDays = (c: Setup['calendar'], term: number) => {
  const out: string[] = [], t = c.terms[term];
  if (!t.start || !t.end) return out;
  for (let d = t.start; d <= t.end; d = addDays(d, 1)) if (dayInfo(c, d).kind === 'class') out.push(d);
  return out;
};
