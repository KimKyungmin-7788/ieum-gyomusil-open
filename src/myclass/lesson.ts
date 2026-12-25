// 수업 기획: 블록에 담는 글, 연간계획에서 그 차시의 재료 찾기, AI 요청 문장, 수업 과정안
import type { Block } from './board';
import { monthsIn } from './home';
import { partsOf, SEMESTERS, type Block as Row, type Plan } from './plan';
import type { Part, PaperCell } from './paper';
import { toDate, type LevelDef } from './setup';
import { hasText, type Material } from './material';

export const FIELDS = [
  ['goal', '학습 목표', '이 시간이 끝나면 학생이 할 수 있는 것'],
  ['tools', '준비물', '교사와 학생이 준비할 것'],
  ['open', '도입', '동기 유발, 지난 시간 떠올리기, 목표 확인'],
  ['main', '전개', '활동 1, 활동 2, 활동 3'],
  ['close', '정리', '배운 것 확인, 다음 시간 알리기'],
  ['check', '평가', '무엇을 어떻게 볼지'],
] as const;
export type Field = (typeof FIELDS)[number][0];
/** 빈 칸은 담지 않는다. levels: 수준마다의 활동, links: 한 줄에 하나씩, sheet·cards: 자료(material.ts) */
export type Lesson = Partial<Record<Field, string>> & { levels?: Record<string, string>; links?: string } & Material;

/** 빈 글과 빈 묶음을 뺀다. 남는 것이 없으면 undefined */
export const tidy = (l: Lesson): Lesson | undefined => {
  const levels = Object.fromEntries(Object.entries(l.levels ?? {}).filter(([, t]) => t.trim()));
  const sheets = Object.fromEntries(Object.entries(l.sheets ?? {}).filter(([, x]) => x.length));
  const out = Object.fromEntries(Object.entries({ ...l, levels: Object.keys(levels).length ? levels : undefined, sheets: Object.keys(sheets).length ? sheets : undefined, cards: l.cards?.items.length ? l.cards : undefined })
    .filter(([, v]) => (typeof v === 'string' ? v.trim() : v !== undefined))) as Lesson;
  return Object.keys(out).length ? out : undefined;
};
export const hasPlan = (b: Block) => !!b.l && (FIELDS.some(([f]) => b.l![f]) || !!b.l.levels);
export const hasMaterial = (b: Block) => !!(Object.values(b.l?.sheets ?? {}).some(hasText) || b.l?.cards?.items.some((x) => x.w.trim() || x.pic) || b.l?.links);

const inMonth = (rows: Row[], date: string) => rows.filter((r) => monthsIn(r.month).includes(Number(date.slice(5, 7))));
/** 이 차시가 나올 수 있는 행: 그 달의 행, 없으면 그 학기의 모든 행 */
export const rowsNear = (plan: Plan | undefined, term: number, date: string): Row[] => {
  const rows = plan && term >= 0 ? plan.blocks[SEMESTERS[term]].filter((r) => r.unit || r.content || r.codes.length) : [], m = inMonth(rows, date);
  return m.length ? m : rows;
};
/** 연간계획에서 이 차시가 나온 행. 적어 둔 행, 글이 같은 행(옮긴 블록도 찾는다), 그 달에 하나뿐인 행 차례로 본다. 짐작할 수 없으면 비운다. */
export const rowFor = (plan: Plan | undefined, term: number, date: string, b: Pick<Block, 't' | 'r'>): Row | undefined => {
  if (!plan || term < 0) return undefined;
  const rows = plan.blocks[SEMESTERS[term]], near = inMonth(rows, date), parts = partsOf(b.t).filter((x) => x !== '-');
  const has = (r: Row) => { const all = new Set([...r.content.split('\n'), ...r.unit.split('\n')].flatMap(partsOf)); return parts.some((x) => all.has(x)); };
  return rows.find((r) => b.r && r.id === b.r) ?? near.find(has) ?? rows.find(has) ?? (near.length === 1 ? near[0] : undefined);
};

export interface Around { subject: string; grade: string; text: string; unit: string; standards: string[]; levels: LevelDef[]; rowLevels: { label: string; text: string }[] }
/** AI에 보내는 글. 학생 이름과 기록은 넣지 않는다. */
export const lessonPrompt = (a: Around) => [
  `특수교육 ${a.grade} ‘${a.subject}’ 한 차시(40~50분)의 수업을 기획해 주세요.`,
  '',
  `[차시 내용] ${a.text}`,
  ...(a.unit ? [`[단원] ${a.unit.split('\n').join(', ')}`] : []),
  ...(a.standards.length ? ['[성취기준]', ...a.standards.map((s) => `- ${s}`)] : []),
  '[학생 수준]', ...a.levels.map((l) => `- ${l.label}: ${[l.desc, a.rowLevels.find((x) => x.label === l.label)?.text.split('\n').join(' ')].filter(Boolean).join(' / ')}`),
  '',
  '[규칙]',
  '- 아래 제목을 그대로 쓰고, 제목 다음 줄부터 내용을 써요. 다른 제목이나 인사말은 쓰지 않아요.',
  '- 한 줄에 하나씩 짧게 쓰고, 활동은 ‘~하기’로 끝내요.',
  '- 학교에서 바로 구할 수 있는 준비물만 써요.',
  '- 수준별 활동은 같은 주제로 하되 도움의 정도와 과제를 다르게 해요.',
  '',
  ...FIELDS.map(([, name]) => `[${name}]`),
  ...a.levels.map((l) => `[수준 ${l.label}]`),
].join('\n');

const squash = (x: string) => x.replace(/\s/g, '');
/** 줄에서 제목과 그 뒤에 이어 쓴 내용을 가른다: '## 1. 도입 (5분)', '**학습 목표:** 내용', '[수준 가]' */
const heading = (raw: string) => {
  const line = raw.trim().replace(/\*\*|__/g, ''), marked = /^(#+|\[|【|<)/.test(line);
  const m = line.replace(/^#+\s*/, '').replace(/^(\d+[.)]|[-*•①-⑨])\s*/, '').match(/^[[【<]?\s*(학습\s*목표|준비물|도입|전개|정리|평가|수준별\s*활동|수준\s*[가-마]|[가-마]\s*수준|[가-마](?=\s*[:：\]】]))(?:\s*[(（][^)）]*[)）])?\s*[\]】>]?\s*([:：])?\s*(.*)$/);
  // 표시가 없는 줄은 제목만 있거나 쌍점이 붙은 때만 제목으로 본다('도입에서 …하기'는 내용이다)
  return m && (marked || m[2] || !m[3]) ? { name: squash(m[1]), rest: m[3] } : null;
};
/** AI의 답을 제목마다 나눈다. 제목이 하나도 없으면 null */
export const parseLesson = (text: string, labels: string[]): Lesson | null => {
  const out: Lesson = {}, levels: Record<string, string> = {};
  const add = (o: Record<string, unknown>, k: string) => (x: string) => { o[k] = [o[k], x].filter(Boolean).join('\n'); };
  let put: ((line: string) => void) | null = null, any = false, inLevels = false;
  for (const raw of text.split('\n')) {
    const h = heading(raw), f = h && FIELDS.find(([, name]) => squash(name) === h.name)?.[0];
    const lv = h && !f ? labels.find((l) => h.name === `수준${l}` || h.name === `${l}수준` || (inLevels && h.name === l)) : undefined;
    if (f || lv || h?.name === '수준별활동') {
      any = true; inLevels = !f;
      put = f ? add(out as Record<string, unknown>, f) : lv ? add(levels, lv) : null;
      if (h!.rest && put) put(h!.rest);
      continue;
    }
    const line = raw.trim().replace(/\*\*/g, '');
    if (line && !/^(```|-{3,}$)/.test(line) && put) put(line);
  }
  return any ? tidy({ ...out, levels }) ?? null : null;
};
/** 이미 쓴 칸은 두고 빈 칸만 채운다 */
export const fillLesson = (mine: Lesson, draft: Lesson): Lesson => ({
  ...draft, ...tidy(mine), levels: { ...draft.levels, ...tidy(mine)?.levels },
});

export const dateText = (k: string) => {
  const d = toDate(k.slice(0, 10)), p = k.slice(11);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.(${'일월화수목금토'[d.getDay()]})${/^\d+$/.test(p) ? ` ${p}교시` : ''}`;
};
/** 수업 과정안 한 장 */
export const lessonPaper = (b: Block, k: string, x: { klass: string; unit: string; standards: string[]; labels: string[] }): Part[] => {
  const l = b.l ?? {}, cells: PaperCell[] = [];
  let r = 0;
  const pair = (a: string, av: string, c: string, cv: string) => {
    cells.push({ r, c: 0, text: a, head: true }, { r, c: 1, text: av }, { r, c: 2, text: c, head: true }, { r, c: 3, text: cv }); r++;
  };
  const wide = (name: string, text: string, h = 0) => { cells.push({ r, c: 0, text: name, head: true }, { r, c: 1, cs: 3, text, h }); r++; };
  pair('교과', b.s ?? '', '일시', dateText(k));
  pair('단원', x.unit, '대상', x.klass);
  wide('주제', b.t);
  if (x.standards.length) wide('성취기준', x.standards.join('\n'));
  wide('학습 목표', l.goal ?? '', 12);
  wide('준비물', l.tools ?? '');
  cells.push({ r, c: 0, text: '단계', head: true }, { r, c: 1, cs: 3, text: '교수·학습 활동', head: true }); r++;
  wide('도입', l.open ?? '', 22); wide('전개', l.main ?? '', 55); wide('정리', l.close ?? '', 22);
  const levels = x.labels.filter((n) => l.levels?.[n]);
  if (levels.length) {
    cells.push({ r, c: 0, text: '수준', head: true }, { r, c: 1, cs: 3, text: '수준별 활동', head: true }); r++;
    for (const n of levels) wide(n, l.levels![n]);
  }
  wide('평가', l.check ?? '', 14);
  return [{ p: `${b.s ?? ''}과 수업 과정안`, look: 'title', align: 'center' }, { widths: [14, 42, 12, 32], cells }];
};
