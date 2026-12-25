// 앱용 교육과정 데이터(k12) 형식과 불러오기. 시험 모드는 plan-data 폴더를 /data로 내주고(vite.plan-data.ts), 이음교무실 배포본은 연간계획 사이트의 공개 자료를 읽는다(vite.config.ts).
const BASE = import.meta.env.VITE_DATA_BASE ?? '/data';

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
  /** 공개 사이트용 자료에는 차시 활동이 없다(지도서에서 옮긴 글이라 뺐다) */
  noLessons?: boolean;
  dataVersion: string; schools: { id: School; label: string }[];
  subjects: { school: School; subject: string; unitCount: number; standardCount: number }[];
  standards: Standard[]; units: Unit[]; links: Link[];
}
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
  lessonId: string; label: string | null; topic: string | null; content: string[];
  source: { sourceId: string; pdfPage: number | null };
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

const TIER_ORDER = { stated: 0, described: 1, matched: 2, review: 3 } as const;
export const unitsFor = (ix: Index, code: string) => {
  const byId = new Map(ix.units.map((u) => [u.unitId, u]));
  return ix.links
    .filter((l) => l.code === code)
    .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || (a.role === 'primary' ? -1 : 1))
    .map((l) => ({ link: l, unit: byId.get(l.unitId)! }))
    .filter((x) => x.unit);
};
