// 앱용 교육과정 데이터(k12) 형식과 불러오기. 시험 모드는 plan-data 폴더를 /data로 내주고(vite.plan-data.ts), 배포본은 교과 목록만 읽고 교과별 자료는 연간계획 사이트의 서버 함수에서 받는다(loadSubject).
const BASE = import.meta.env.VITE_DATA_BASE ?? '/data';
const SUBJECT = BASE.replace(/\/data$/, '/api/subject');

export type School = 'elementary' | 'middle' | 'high';
export interface Standard {
  code: string; school: School; gradeBand: string; subject: string;
  areaCode: string | null; area: string | null; statement: string; hasAchievementLevels: boolean;
}
export interface Unit {
  unitId: string; school: School; subject: string; grade: number | null; gradeBand: string | null;
  volume: string | null; unitNumber: string | number | null; title: string; kind: string | null;
  /** 지도서의 전체 차시 수. 자료에 없으면 비어 있다 */
  hours?: number;
}
export interface Link { code: string; unitId: string; tier: 'stated' | 'described' | 'matched' | 'review'; role: string | null; label: string }
export interface Index {
  /** 차시 활동을 내린 자료다(scripts/plan-public.mjs의 LESSONS) */
  noLessons?: boolean;
  dataVersion: string; schools: { id: School; label: string }[];
  subjects: { school: School; subject: string; unitCount: number; standardCount: number }[];
  standards: Standard[]; units: Unit[]; links: Link[];
  /** 교과별 성취기준 수. 교과를 고른 뒤에 자료를 받을 때만 있다 */
  catalog?: { school: School; gradeBand: string; subject: string; count: number }[];
}
/** 로그인한 뒤에 받는 교과 하나의 자료. lessons는 단원마다 그 차시들 */
export interface SubjectData { standards: Standard[]; units: Unit[]; links: Link[]; achievements: Achievement[]; lessons: Record<string, Lesson[]> }
export interface Slot { head: string; phrases: string[] }
export interface Achievement {
  code: string;
  contentElements: { knowledge: string[]; skills: string[]; values: string[] };
  commentary: string; considerations: string[];
  levels: { knowledge: string[]; skills: string[]; values: string[] };
  pool: { slots: Slot[]; sentences: string[] };
  references: { level: string; text: string }[];
}
export interface Lesson {
  /** 차시 번호. "3~4차시"처럼 묶인 것도 있다 */
  label: string | null; topic: string | null;
  source: { pdfPage: number | null };
  /** 교과서 쪽수 [시작, 끝]. 지도서에 쪽수 표가 없는 교과는 비어 있다 */
  textbookPages?: [number, number];
}

const json = async <T,>(path: string): Promise<T> => {
  const r = await fetch(`${BASE}/${path}`);
  if (!r.ok) throw new Error(`${path} 를 불러오지 못했습니다 (${r.status})`);
  return r.json();
};

export const loadIndex = () => json<Index>('index.json');
let achP: Promise<Map<string, Achievement>> | null = null;
export const loadAchievements = () =>
  (achP ??= json<{ records: Achievement[] }>('achievement.json').then((d) => new Map(d.records.map((r) => [r.code, r]))));
const unitCache = new Map<string, Promise<Lesson[]>>();
export const loadLessons = (unitId: string) => {
  if (!unitCache.has(unitId)) unitCache.set(unitId, json<{ lessons: Lesson[] }>(`units/${unitId}.json`).then((d) => d.lessons));
  return unitCache.get(unitId)!;
};
export const putLessons = (by: Record<string, Lesson[]>) => { for (const [id, ls] of Object.entries(by)) unitCache.set(id, Promise.resolve(ls)); };

/** 교과 하나의 자료를 받는다. 못 받으면 까닭을 화면에 보일 문장으로 던진다. */
const WHY: Record<number, string> = {
  401: '로그인을 다시 확인해야 해요. 로그아웃한 뒤 다시 로그인해 주세요.',
  403: '이 학교는 아직 교육과정 자료에 연결되지 않았어요. 대표교사가 개설 코드를 받은 메일에 학교 주소를 회신하면 연결돼요.',
  429: '하루에 열 수 있는 교과(한 사람 10개, 학교 전체 300개)를 모두 열었어요. 오늘 이미 연 교과는 계속 쓸 수 있고, 새 교과는 내일 열 수 있어요.',
};
export const loadSubject = async (subject: string, token: () => Promise<string>): Promise<SubjectData> => {
  let status = 0;
  try {
    const r = await fetch(`${SUBJECT}?name=${encodeURIComponent(subject)}`, { headers: { authorization: `Bearer ${await token()}` } });
    status = r.status;
    if (r.ok) return await r.json();
  } catch { /* 아래에서 알린다 */ }
  throw new Error(WHY[status] ?? '자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
};

const TIER_ORDER = { stated: 0, described: 1, matched: 2, review: 3 } as const;
export const unitsFor = (ix: Index, code: string) => {
  const byId = new Map(ix.units.map((u) => [u.unitId, u]));
  return ix.links
    .filter((l) => l.code === code)
    .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || (a.role === 'primary' ? -1 : 1))
    .map((l) => ({ link: l, unit: byId.get(l.unitId)! }))
    .filter((x) => x.unit);
};
