// 계획 상태, 저장, 초안 만들기, 양식 표 내보내기
import type { Book } from './month';
import { unitsFor, type Achievement, type Index, type Lesson, type School, type Standard, type Unit } from './data';

export const LEVELS = ['가', '나', '다'] as const;
export const SEMESTERS = ['1학기', '2학기'] as const;
export type Semester = (typeof SEMESTERS)[number];

/** picks: 성취기준마다 풀의 열별로 고른 구절 번호. -1은 성취기준 표현 그대로 */
export interface LevelEntry { label: string; text: string; picks: Record<string, number[]> }
/** 양식의 한 행(월 하나 또는 '6,7'처럼 묶은 달) */
export interface Block { id: string; month: string; codes: string[]; levels: LevelEntry[]; eval: string; unit: string; content: string }
export type LineCol = 'eval' | 'unit' | 'content';

export const COLUMNS = { month: '월', standard: '성취\n기준', level: '성취수준', eval: '평가\n방법', unit: '단원\n(주제)', content: '교수 학습 내용' } as const;
export type ColumnKey = keyof typeof COLUMNS;
export const colName = (c: ColumnKey) => COLUMNS[c].split('\n').join('');

export interface Plan {
  id: string; updatedAt: number;
  /** 상단 교과 탭의 순서. 예전 계획에는 없다 */
  createdAt?: number;
  editing: boolean; school: School | null; gradeBand: string | null; subject: string | null;
  classLabel: string; semester: Semester; titles: Record<Semester, string>; blocks: Record<Semester, Block[]>;
  columns: ColumnKey[]; hidden: ColumnKey[];
  /** 교수 학습 내용을 몇 줄로 묶을지 */
  groups: number;
  /** 교과서 단원과 차시. 내교실의 월별 수업 정리에서 넣는다 */
  books?: Book[];
}

export const EVAL_METHODS = ['관찰평가', '체크리스트', '발표', '포트폴리오', '실습', '구술', '토의토론', '프로젝트', '실험', '실기'];
const DEFAULT_MONTHS: Record<Semester, string[]> = { '1학기': ['3', '4', '5', '6,7'], '2학기': ['8,9', '10', '11', '12,1'] };

const newId = () => Math.random().toString(36).slice(2, 10);
export const newBlock = (month = ''): Block => ({
  id: newId(), month, codes: [],
  levels: LEVELS.map((label) => ({ label, text: '', picks: {} })), eval: '', unit: '', content: '',
});
export const defaultBlocks = (): Plan['blocks'] => ({
  '1학기': DEFAULT_MONTHS['1학기'].map((m) => newBlock(m)), '2학기': DEFAULT_MONTHS['2학기'].map((m) => newBlock(m)),
});
export const initialPlan = (): Plan => ({
  id: newId(), updatedAt: Date.now(),
  editing: false, school: null, gradeBand: null, subject: null, classLabel: '', semester: '1학기',
  titles: { '1학기': '', '2학기': '' }, blocks: defaultBlocks(),
  columns: ['month', 'standard', 'level', 'eval', 'unit', 'content'], hidden: [], groups: 4,
});

export const planTitle = (p: Plan, s: Semester) => p.titles[s] || `${s} ${p.subject}과 교과운영계획`;
export const isBlank = (b: Block) => !b.codes.length && !b.eval && !b.unit && !b.content && b.levels.every((l) => !l.text);
export const monthLabel = (b: Block) => (/^[\d,.\s~-]*\d[\d,.\s~-]*$/.test(b.month) ? `${b.month.trim()}월` : b.month.trim() || '이 행');

// ── 줄 단위로 넣고 빼기 ──
const lines = (t: string) => t.split('\n');
export const hasLine = (t: string, line: string) => lines(t).some((x) => x.trim() === line);
export const addLine = (t: string, line: string) => (hasLine(t, line) ? t : [t.trimEnd(), line].filter(Boolean).join('\n'));
export const removeLine = (t: string, line: string) => lines(t).filter((x) => x.trim() !== line).join('\n');

// ── 단원 ──
const VOLUME: Record<string, string> = { 가: '①', 나: '②', 다: '③' };
export const unitLabel = (u: Unit) => {
  const v = VOLUME[u.volume ?? ''];
  return u.unitNumber == null ? u.title : v ? `${v}-${u.unitNumber}. ${u.title}` : `${u.unitNumber}. ${u.title}`;
};
/** 단원이 실린 교과서 이름: '진로와 직업 가권', '국어 3학년' */
const bookName = (u: Unit) => [u.subject, u.grade && `${u.grade}학년`, u.volume !== u.subject && u.volume && (u.volume.length === 1 ? `${u.volume}권` : u.volume)].filter(Boolean).join(' ');
/** 같은 활동이 여러 차시에 걸치면 이어지는 쪽끼리 합친다 */
const pageText = (ranges: [number, number][]) => {
  const out: [number, number][] = [];
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out.map(([a, b]) => (a === b ? a : `${a}~${b}`)).join(', ');
};
/** 차시 활동 한 줄과 그 출처 */
export interface Topic { line: string; source: string; book: string; pages: [number, number][]; guide: [number, number][] }
/** 여러 활동의 출처를 합친다. 교과서 쪽수를 모르면 지도서 PDF의 쪽을 적는다. */
export const sourceOf = (ts: Topic[]) => [...new Set(ts.map((t) => t.book))].map((book) => {
  const mine = ts.filter((t) => t.book === book);
  const pages = mine.flatMap((t) => t.pages), guide = mine.flatMap((t) => t.guide);
  return [book, pages.length ? `교과서\u00a0${pageText(pages)}쪽` : guide.length && `지도서\u00a0PDF\u00a0${pageText(guide)}쪽`].filter(Boolean).join(' · ');
}).join(' / ');
/** 단원의 차시 활동. 도입 삽화만 보는 차시는 뺀다. */
export const unitTopics = (u: Unit, lessons: Lesson[]): Topic[] => {
  const by = new Map<string, Lesson[]>();
  for (const l of lessons) if (l.topic && !(l.topic.includes('도입 삽화') && l.topic.length < 25)) by.set(`-${l.topic}`, [...(by.get(`-${l.topic}`) ?? []), l]);
  return [...by].map(([line, ls]) => {
    const t: Topic = {
      line, source: '', book: bookName(u),
      pages: ls.flatMap((l) => (l.textbookPages ? [l.textbookPages] : [])),
      guide: ls.flatMap((l): [number, number][] => (l.source.pdfPage ? [[l.source.pdfPage, l.source.pdfPage]] : [])),
    };
    return { ...t, source: sourceOf([t]) };
  });
};

// ── 교수 학습 내용: 한 줄에 활동 여러 개를 ' · '로 묶는다 ──
const SEP = ' · ';
/** 묶인 줄을 활동 줄로 나눈다: '-가 · 나' → ['-가', '-나'] */
export const partsOf = (line: string) => line.trim().replace(/^-/, '').split(SEP).map((x) => `-${x.trim()}`);
const joinParts = (ps: string[]) => `-${ps.map((x) => x.replace(/^-/, '')).join(SEP)}`;
export const hasTopic = (t: string, topic: string) => lines(t).some((x) => partsOf(x).includes(topic));
export const removeTopic = (t: string, topic: string) => lines(t).flatMap((x) => {
  if (!partsOf(x).includes(topic)) return [x];
  const rest = partsOf(x).filter((y) => y !== topic);
  return rest.length ? [joinParts(rest)] : [];
}).join('\n');
/** 활동들을 순서대로 k줄에 고르게 나눠 묶는다 */
export const groupTopics = (topics: string[], k: number) => {
  const n = Math.min(k, topics.length), out: string[] = [];
  for (let i = 0, at = 0; i < n; i++) {
    const size = Math.floor(topics.length / n) + (i < topics.length % n ? 1 : 0);
    out.push(joinParts(topics.slice(at, at += size)));
  }
  return out;
};
/** 칸에 든 차시 활동을 order 순서대로 k줄로 다시 묶는다. 직접 쓴 줄은 뒤에 그대로 둔다. */
export const regroup = (t: string, order: string[], k: number) => {
  const known = new Set(order);
  const inCell = new Set(lines(t).flatMap(partsOf));
  const own = lines(t).filter((x) => x.trim() && !partsOf(x).every((p) => known.has(p)));
  return [...groupTopics(order.filter((o) => inCell.has(o)), k), ...own].join('\n');
};
/** 단원 칸에 적힌 단원들 */
export const unitsInBlock = (units: Unit[], b: Block) => units.filter((u) => hasLine(b.unit, unitLabel(u)));

export const addCode = (ix: Index, b: Block, code: string): Block => {
  if (b.codes.includes(code)) return b;
  const labels = unitsFor(ix, code).map((x) => unitLabel(x.unit));
  const unit = !labels.length || labels.some((l) => hasLine(b.unit, l)) ? b.unit : addLine(b.unit, labels[0]);
  return { ...b, codes: [...b.codes, code], unit };
};
/** 성취기준을 빼면 거기서 온 성취수준 문장과, 남은 성취기준과 관계없는 자동 단원도 함께 뺀다. */
export const removeCode = (ix: Index, b: Block, code: string, a?: Achievement): Block => {
  const codes = b.codes.filter((c) => c !== code);
  const kept = new Set(codes.flatMap((c) => unitsFor(ix, c).map((x) => unitLabel(x.unit))));
  const first = unitsFor(ix, code)[0];
  const unit = first && !kept.has(unitLabel(first.unit)) ? removeLine(b.unit, unitLabel(first.unit)) : b.unit;
  const levels = b.levels.map((l) => {
    if (!a || !l.picks[code]) return l;
    const { [code]: old, ...picks } = l.picks;
    return { ...l, picks, text: removeLine(l.text, compose(a, old)) };
  });
  return { ...b, codes, unit, levels };
};

// ── 성취수준 ──
/** 풀의 열마다 고른 구절을 이어 성취수준 문장을 만든다. */
export const compose = (a: Achievement, picks: number[]) =>
  a.pool.slots.map((s, i) => s.phrases[picks[i]] ?? s.head).join(' ').replace(/\s+/g, ' ').trim();

/**
 * 초안 추천(규칙). 앞 열은 소재 목록일 때가 많아 성취기준 표현을 그대로 두고,
 * 수행을 나타내는 마지막 열에서 가=위, 나=가운데, 다=아래 구절을 고른다.
 * 나중에 AI 추천(서버 함수)으로 바꿀 자리.
 */
export const draftPicks = (a: Achievement, levelIndex: number) =>
  a.pool.slots.map((s, i, all) => (i < all.length - 1 || !s.phrases.length ? -1 : Math.round((levelIndex / 2) * (s.phrases.length - 1))));

/** 고른 구절로 문장을 바꾼다. 칸에 앞 문장이 있으면 그 자리에서 바꾸고, 없으면 새 줄로 넣는다. */
export const setPicks = (l: LevelEntry, code: string, a: Achievement, picks: number[]): LevelEntry => {
  const old = l.picks[code] && compose(a, l.picks[code]);
  const next = compose(a, picks);
  const text = old && hasLine(l.text, old) ? lines(l.text).map((x) => (x.trim() === old ? next : x)).join('\n') : addLine(l.text, next);
  return { ...l, text, picks: { ...l.picks, [code]: picks } };
};

export const canFill = (b: Block, ach: Map<string, Achievement> | null, noLessons = false) =>
  b.codes.length > 0 && (!b.eval.trim() || (!noLessons && !b.content.trim() && !!b.unit.trim()) ||
    (b.levels.some((l) => !l.text.trim()) && b.codes.some((c) => ach?.get(c)?.pool.slots.length)));

/**
 * 초안의 교수 학습 내용. 같은 단원이 여러 행에 걸치면 그 단원의 활동을 행 순서대로 나눠 주고,
 * 행마다 k줄로 묶는다. topics: 단원 이름표 → 차시 활동, used: 이미 다른 행에 넣은 활동
 */
export const draftContents = (bs: Block[], topics: Map<string, string[]>, used: Set<string>, k: number) => {
  const share = new Map<string, string[]>();
  const unitsOf = (b: Block) => lines(b.unit).map((u) => u.trim()).filter((u) => topics.has(u));
  for (const u of new Set(bs.flatMap(unitsOf))) {
    const mine = bs.filter((b) => unitsOf(b).includes(u));
    const all = topics.get(u)!, fresh = all.filter((t) => !used.has(t)), list = fresh.length ? fresh : all;
    mine.forEach((b, i) => share.set(`${b.id}|${u}`, list.slice(Math.round((i * list.length) / mine.length), Math.round(((i + 1) * list.length) / mine.length))));
  }
  return new Map(bs.map((b) => [b.id, groupTopics(unitsOf(b).flatMap((u) => share.get(`${b.id}|${u}`) ?? []), k).join('\n')]));
};

/** 빈 칸만 초안으로 채운다. content: draftContents가 만든 이 행의 교수 학습 내용 */
export const fillBlock = (b: Block, ach: Map<string, Achievement> | null, content: string): Block => {
  const levels = b.levels.map((l, i) => {
    if (l.text.trim()) return l;
    return b.codes.reduce<LevelEntry>((acc, c) => {
      const a = ach?.get(c);
      return a?.pool.slots.length ? setPicks(acc, c, a, draftPicks(a, i)) : acc;
    }, { ...l, text: '', picks: {} });
  });
  return { ...b, levels, content: b.content.trim() ? b.content : content, eval: b.eval.trim() ? b.eval : '-관찰평가' };
};

// ── 열 옮기기 ──
/** keys 열을 target 쪽으로 옮긴다. 오른쪽으로 갈 때는 target 뒤, 왼쪽으로 갈 때는 target 앞에 놓는다. */
export const moveColumns = (cols: ColumnKey[], keys: ColumnKey[], target: ColumnKey) => {
  if (keys.includes(target)) return cols;
  const after = cols.indexOf(keys[0]) < cols.indexOf(target);
  const moving = cols.filter((c) => keys.includes(c));
  const rest = cols.filter((c) => !keys.includes(c));
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, ...moving);
  return rest;
};

// ── 양식 머리글 (화면과 내보내기가 같은 모양을 쓴다) ──
export interface Head { label: string; keys: ColumnKey[]; colSpan: number; rowSpan: number }
export const headRows = (cols: ColumnKey[]): Head[][] => {
  const one = (c: ColumnKey, rowSpan: number): Head => ({ label: COLUMNS[c], keys: [c], colSpan: c === 'level' ? 2 : 1, rowSpan });
  const li = cols.indexOf('level'), ei = cols.indexOf('eval');
  if (li < 0) return [cols.map((c) => one(c, 1))];
  const sub: Head[] = [{ label: '수준', keys: [], colSpan: 1, rowSpan: 1 }, { label: '일반적 특성', keys: [], colSpan: 1, rowSpan: 1 }];
  if (ei < 0 || Math.abs(li - ei) !== 1) return [cols.map((c) => one(c, c === 'level' ? 1 : 2)), sub];
  const pair = cols.filter((c) => c === 'level' || c === 'eval');
  return [
    cols.flatMap((c) => (c === pair[0] ? [{ label: '평 가 계 획', keys: pair, colSpan: 3, rowSpan: 1 }] : c === pair[1] ? [] : [one(c, 3)])),
    pair.map((c) => one(c, c === 'level' ? 1 : 2)),
    sub,
  ];
};
export const COL_WIDTH: Record<ColumnKey, number[]> = { month: [5], standard: [15], level: [5, 32], eval: [11], unit: [11], content: [21] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
const standardText = (b: Block, std: Map<string, Standard>) => b.codes.map((c) => `[${c}]\n${std.get(c)?.statement ?? ''}`).join('\n\n');
export const cellText = (b: Block, c: Exclude<ColumnKey, 'level'>, std: Map<string, Standard>) => (c === 'standard' ? standardText(b, std) : b[c]);

export const formHtml = (p: Plan, s: Semester, std: Map<string, Standard>) => {
  const cols = p.columns.filter((c) => !p.hidden.includes(c));
  const widths = cols.flatMap((c) => COL_WIDTH[c]);
  const total = widths.reduce((x, y) => x + y, 0);
  const box = 'border:1px solid #000;padding:4px 5px;';
  const head = headRows(cols).map((r) => `<tr>${r.map((h) =>
    `<th colspan="${h.colSpan}" rowspan="${h.rowSpan}" style="${box}background:#DEE5F7;text-align:center;font-weight:bold">${esc(h.label)}</th>`).join('')}</tr>`).join('');
  const body = p.blocks[s].map((b) => {
    const n = cols.includes('level') ? b.levels.length : 1;
    return Array.from({ length: n }, (_, i) => `<tr>${cols.map((c) => {
      if (c === 'level') return `<td style="${box}text-align:center">${esc(b.levels[i].label)}</td><td style="${box}">${esc(b.levels[i].text)}</td>`;
      return i ? '' : `<td rowspan="${n}" style="${box}${c === 'month' || c === 'unit' ? 'text-align:center' : ''}">${esc(cellText(b, c, std))}</td>`;
    }).join('')}</tr>`).join('');
  }).join('');
  return `<table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr><td style="border:0;font-weight:bold">${esc(planTitle(p, s))}</td><td style="border:0;font-weight:bold;text-align:right">${esc(p.classLabel)}</td></tr></table>`
    + `<table border="1" style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:9pt"><colgroup>${widths.map((w) => `<col style="width:${((w / total) * 100).toFixed(1)}%">`).join('')}</colgroup><thead>${head}</thead><tbody>${body}</tbody></table>`;
};

/** CSV와 글자만 붙는 곳에 쓰는 표: 양식의 한 행을 한 줄로 */
export const formRows = (p: Plan, s: Semester, std: Map<string, Standard>) => {
  const cols = p.columns.filter((c) => !p.hidden.includes(c));
  return [cols.map(colName), ...p.blocks[s].map((b) => cols.map((c) =>
    (c === 'level' ? b.levels.map((l) => `${l.label}: ${l.text}`).join('\n') : cellText(b, c, std))))];
};
const quote = (c: string) => `"${c.replace(/"/g, '""')}"`;
export const toTsv = (rows: string[][]) => rows.map((r) => r.map(quote).join('\t')).join('\n');
export const toCsv = (rows: string[][]) => '\uFEFF' + rows.map((r) => r.map(quote).join(',')).join('\r\n');
