// 수업 자료: 수준별 활동지와 낱말·그림 카드의 내용, 종이 모양, AI 요청 문장
import type { Around } from './lesson';
import type { Part, PaperCell } from './paper';

export type Kind = 'trace' | 'choose' | 'match' | 'blank' | 'short';
export interface Item { id: string; kind: Kind; text: string }
/** pic: 이 컴퓨터에만 있는 그림의 번호 */
export interface Card { id: string; w: string; pic?: string }
export interface Material { sheets?: Record<string, Item[]>; cards?: { items: Card[]; per: number } }

/** 이름, 학생에게 보일 안내, 쓰는 법, 예 */
export const KIND: Record<Kind, { name: string; ask: string; how: string; hint: string }> = {
  trace: { name: '따라 쓰기', ask: '흐린 글자를 따라 쓰고, 옆 칸에 써 보세요.', how: '한 줄에 낱말이나 문장 하나', hint: '눈사람\n장갑' },
  choose: { name: '고르기', ask: '알맞은 것을 골라 동그라미 하세요.', how: '한 줄에 문제 하나: 질문 | 보기, 보기, 보기', hint: '추울 때 손에 끼는 것은? | 장갑, 수박, 우산' },
  match: { name: '잇기', ask: '서로 어울리는 것끼리 이어 보세요.', how: '한 줄에 한 쌍: 왼쪽 = 오른쪽', hint: '손 = 장갑\n목 = 목도리' },
  blank: { name: '빈칸', ask: '빈칸에 알맞은 말을 써 보세요.', how: '비울 말을 [ ]로 감싸요', hint: '손이 시려서 [장갑]을 껴요.' },
  short: { name: '짧은 글', ask: '생각을 써 보세요.', how: '한 줄에 질문 하나', hint: '눈이 오면 무엇을 하고 싶나요?' },
};
export const KINDS = Object.keys(KIND) as Kind[];
export const PER = [1, 2, 4, 6, 9];
export const gridOf = (per: number): [cols: number, rows: number] => (({ 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] } as Record<number, [number, number]>)[per] ?? [2, 2]);

const lines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);
const split = (t: string, at: RegExp) => { const m = t.match(at); return m ? [t.slice(0, m.index).trim(), t.slice(m.index! + m[0].length).trim()] : [t.trim(), '']; };

/** 쉼표로 나눈다. 1,000 같은 수의 쉼표는 그대로 둔다. */
export const commas = (t: string) => t.replace(/(\d),(?=\d{3}(?!\d))/g, '$1\u0001').split(/\s*[,，、]\s*/).map((x) => x.replace(/\u0001/g, ',').trim()).filter(Boolean);
/** 오른쪽 답을 섞는 순서. 답이 바로 옆에 오는 줄이 가장 적은 것을 고른다. 같은 글이면 늘 같은 순서라 화면과 인쇄가 같다. */
export const mix = (answers: string[]) => {
  let seed = [...answers.join()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, answers.length), best = answers, least = Infinity;
  for (let t = 0; t < 40 && least; t++) {
    const x = [...answers];
    for (let i = x.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) >>> 0; const j = (seed >>> 8) % (i + 1); [x[i], x[j]] = [x[j], x[i]]; }
    const same = x.filter((w, i) => w === answers[i]).length;
    if (same < least) { least = same; best = x; }
  }
  return best;
};
/** 카드 글자 크기(pt). 가장 긴 낱말이 한 줄에, 전체가 칸 안에 들어가게 한다. */
export const cardFont = (w: string, per: number, pic: boolean) => {
  const [cols, rows] = gridOf(per), width = 172 / cols - 14, height = (257 / rows - 14) * (pic ? 0.3 : 0.8);
  const long = Math.max(1, ...w.split(/\s+/).map((x) => x.length));
  return Math.max(14, Math.min((pic ? 44 : 76) / Math.sqrt(cols), width / long * 2.6, Math.sqrt(width * height / (1.7 * Math.max(1, w.length))) * 2.83));
};

const itemParts = (it: Item): Part[] => {
  const rows = lines(it.text), cells: PaperCell[] = [];
  if (it.kind === 'trace') {
    let r = 0;
    for (const w of rows) {
      // 큰 글자로 한 칸에 들어가지 않는 글은 아래 줄에 쓰게 한다
      if (w.length <= 5) { cells.push({ r, c: 0, text: w, look: 'trace', center: true, h: 17 }, { r, c: 1, text: '', h: 17 }, { r, c: 2, text: '', h: 17 }); r++; }
      else { cells.push({ r, c: 0, cs: 3, text: w, look: 'trace', h: 17 }, { r: r + 1, c: 0, cs: 3, text: '', h: 17 }); r += 2; }
    }
    return [{ widths: [1, 1, 1], cells }];
  }
  if (it.kind === 'choose') return rows.flatMap((x): Part[] => {
    const [q, a] = split(x, /\s*[|｜]\s*/), opts = commas(a);
    return [{ p: q, look: 'big' }, ...(opts.length ? [{ widths: opts.map(() => 1), cells: opts.map((text, c) => ({ r: 0, c, text, look: 'big' as const, center: true, h: 15 })) }] : [])];
  });
  if (it.kind === 'match') {
    const pairs = rows.map((x) => split(x, /\s*[=＝]\s*/)), right = mix(pairs.map((x) => x[1]));
    pairs.forEach(([a], r) => cells.push({ r, c: 0, text: a, look: 'big', center: true, h: 15 }, { r, c: 1, text: '•', look: 'big', center: true, bare: true, h: 15 }, { r, c: 2, text: '', bare: true, h: 15 }, { r, c: 3, text: '•', look: 'big', center: true, bare: true, h: 15 },
      { r, c: 4, text: right[r], look: 'big', center: true, h: 15 }));
    return [{ widths: [33, 7, 20, 7, 33], cells }];
  }
  if (it.kind === 'blank') {
    const words = [...new Set(rows.flatMap((x) => [...x.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim())))].sort((a, b) => a.localeCompare(b, 'ko'));
    return [...(words.length > 1 ? [{ widths: [14, 86], cells: [{ r: 0, c: 0, text: '보기', head: true }, { r: 0, c: 1, text: words.join('\u00a0\u00a0 \u00a0\u00a0'), look: 'big' as const, center: true, h: 12 }] }] : []),
      ...rows.map((x): Part => ({ p: x.replace(/\[([^\]]+)\]/g, (_, w: string) => `(${'\u00a0'.repeat(Math.max(8, w.length * 5))})`), look: 'big' }))];
  }
  return rows.flatMap((q): Part[] => [{ p: q, look: 'big' }, { widths: [1], cells: [0, 1, 2].map((r) => ({ r, c: 0, text: '', h: 12 })) }]);
};
export const hasText = (items: Item[] = []) => items.some((x) => x.text.trim());
export const sheetPaper = (title: string, subject: string, items: Item[]): Part[] => [
  { p: title, look: 'huge', align: 'center' }, { p: `${subject}    이름: ______________`, look: 'big', align: 'right' },
  ...items.filter((x) => x.text.trim()).flatMap((x, i) => [{ p: `${i + 1}. ${KIND[x.kind].ask}`, look: 'title' as const }, ...itemParts(x), { p: '' }]),
];

// ── AI 요청 문장. 학생 이름과 기록은 넣지 않는다 ──
const about = (a: Around) => [`[차시 내용] ${a.text}`, ...(a.unit ? [`[단원] ${a.unit.split('\n').join(', ')}`] : []), ...(a.standards.length ? ['[성취기준]', ...a.standards.map((s) => `- ${s}`)] : [])];
export const sheetPrompt = (a: Around, label: string) => [
  `특수교육 ${a.grade} ‘${a.subject}’ 수업의 활동지 내용을 만들어 주세요.`, '', ...about(a),
  `[학생 수준] ${a.levels.find((l) => l.label === label)?.desc ?? label}`, '',
  '[규칙]', '- 아래 제목 가운데 이 수준에 맞는 것을 2~3개 골라, 제목을 그대로 쓰고 그 아래에 내용을 써요. 인사말은 쓰지 않아요.',
  '- 낱말은 생활에서 자주 쓰는 쉬운 말로, 문장은 짧게 써요.', '- 제목마다 3~5줄을 써요.', '- 고르기는 정답 자리를 문제마다 바꿔요. 정답은 따로 쓰지 않아요.', '',
  ...KINDS.flatMap((k) => [`[${KIND[k].name}]`, `(${KIND[k].how}) 예: ${KIND[k].hint.split('\n')[0]}`]),
].join('\n');
const NAMES: [Kind, string][] = [['trace', '따라\\s*쓰기'], ['choose', '고르기'], ['match', '(?:선\\s*)?잇기'], ['blank', '빈\\s*칸(?:\\s*(?:채우기|넣기|쓰기))?'], ['short', '짧은\\s*글(?:\\s*(?:쓰기|짓기))?']];
/** 제목 줄이면 종류와 같은 줄에 이어 쓴 내용. 글 속의 ‘빈칸에’ 같은 말은 제목이 아니다. */
const headOf = (line: string): { kind: Kind; rest: string } | null => {
  const t = line.replace(/^#+\s*/, '').replace(/^\d+[.)]\s*/, '');
  for (const [kind, name] of NAMES) {
    const m = t.match(new RegExp(`^([[【]?)\\s*${name}(?:\\s*(?:활동|문제))?\\s*([\\]】]?)\\s*(?:\\([^)]*\\))?\\s*([:：]?)\\s*(.*)$`));
    if (m && (!m[4] || m[2] || m[3] || line.startsWith('#'))) return { kind, rest: m[2] || m[3] ? m[4] : '' };
  }
  return null;
};
const STOP = /^#|^[[【][^\]】]*[\]】]\s*[:：]?$|^(정답|답안|해설)\s*[:：]?$/;
const CHAT = /도움이 되|되셨길|(필요|원)하(시면|신)|드릴게요|드리겠|드릴까요/;
export const parseSheet = (text: string): { kind: Kind; text: string }[] | null => {
  const out: { kind: Kind; rows: string[] }[] = [];
  let now: (typeof out)[number] | null = null, table = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\*\*/g, '').replace(/\s*[(（[]\s*(정답|답)\s*[:：][^)）\]]*[)）\]]/g, '').trim();
    if (!line || /^(```|-{3,}$)/.test(line)) continue;
    const head = headOf(line);
    if (head) {
      now = { kind: head.kind, rows: head.rest ? (head.kind === 'trace' ? commas(head.rest) : [head.rest]) : [] };
      out.push(now); table = false; continue;
    }
    // 모르는 제목이나 정답 묶음이 나오면 다음 제목까지 넣지 않는다
    if (STOP.test(line)) { now = null; continue; }
    if (!now || /^[(（]/.test(line) || /^(정답|답|답안|해설)\s*[:：]/.test(line) || CHAT.test(line)) continue;
    let x = line;
    if (x.startsWith('|')) {
      // 표의 머리 줄은 바로 아래의 구분 줄을 보고 뺀다
      if (/^[|\s:-]+$/.test(x)) { if (table) now.rows.pop(); continue; }
      const c = x.split('|').map((v) => v.trim()).filter(Boolean);
      if (c.length > 1 && /^\d+[.)]?$/.test(c[0])) c.shift();
      x = now.kind === 'choose' && c.length > 1 ? `${c[0]} | ${c.slice(1).join(', ')}` : now.kind === 'match' && c.length > 1 ? `${c[0]} = ${c[1]}` : c.join(' ');
      table = true;
    } else table = false;
    x = x.replace(/^([-*•]|\d+[.)])\s+/, '');
    const marks = x.match(/[①-⑳]/g)?.length ?? 0;
    if (now.kind === 'choose' && !/[|｜]/.test(x) && marks > 1) {
      const at = x.search(/[①-⑳]/), q = x.slice(0, at).trim(), opts = x.slice(at).split(/[①-⑳]/).map((v) => v.replace(/[,，]\s*$/, '').trim()).filter(Boolean).join(', '), prev = now.rows[now.rows.length - 1];
      if (!q && prev && !/[|｜]/.test(prev)) now.rows.pop();
      x = `${q || prev || ''} | ${opts}`;
    } else x = x.replace(/[①-⑳]\s*/g, '');
    if (now.kind === 'match' && !/[=＝]/.test(x)) x = x.replace(/\s*(?:<?-+>|[→↔⇔➔—–])\s*|\s+-\s+/, ' = ');
    now.rows.push(x);
  }
  const good = out.filter((x) => x.rows.length).map((x) => ({ kind: x.kind, text: x.rows.join('\n') }));
  return good.length ? good : null;
};
export const ASKS = [['ppt', '발표 자료'], ['picture', '그림'], ['sheet', '활동지']] as const;
export type Ask = (typeof ASKS)[number][0];
export const askPrompt = (kind: Ask, a: Around, words: string[]) => {
  const levels = ['[학생 수준]', ...a.levels.map((l) => `- ${l.label}: ${l.desc}`)], head = `특수교육 ${a.grade} ‘${a.subject}’ 수업에 쓸`;
  if (kind === 'ppt') return [`${head} 발표 자료(PPT)를 만들어 주세요.`, '', ...about(a), ...levels, '', '[규칙]', '- 8~10장으로, 한 장에 한 가지 내용만 담아요.', '- 글은 한 장에 두 줄까지, 글자는 크게 써요.', '- 장마다 어울리는 그림이나 사진을 하나씩 넣어요.',
    '- 동기 유발, 학습 목표, 활동 1~3, 정리 퀴즈, 다음 시간 순서로 만들어요.', '- 정리 퀴즈는 둘 중 하나를 고르는 문제로 해요.', '- 장마다 교사가 할 말을 발표자 노트에 한두 문장으로 써요.'].join('\n');
  if (kind === 'picture') return [`${head} 낱말 카드 그림을 그려 주세요.`, '', ...about(a), `[그릴 낱말] ${words.length ? words.join(', ') : '차시 내용에서 중요한 낱말 6개를 골라 주세요.'}`, '', '[규칙]', '- 낱말마다 그림을 한 장씩, 모두 같은 그림체로 그려요.', '- 정사각형에 흰 배경, 물건 하나만 가운데에 크게 그려요.',
    '- 굵고 또렷한 선과 단순한 색을 쓰고, 어린아이 같은 꾸밈은 줄여요.', '- 그림 안에 글자를 넣지 않아요.'].join('\n');
  return [`${head} 수준별 활동지를 만들어 주세요.`, '', ...about(a), ...levels, '', '[규칙]', '- 수준마다 A4 한 장으로, 같은 주제로 하되 과제와 도움의 정도를 다르게 해요.', '- 글자를 크게 하고 쓸 자리를 넉넉하게 둬요.', '- 따라 쓰기, 고르기, 잇기, 빈칸 채우기, 짧은 글쓰기에서 수준에 맞게 골라요.', '- 이름 쓰는 칸을 넣고, 답은 따로 정리해 주세요.'].join('\n');
};
