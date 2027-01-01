// 매뉴얼 찾기. 브라우저 안에서만 찾고, 찾은 말은 저장하거나 보내지 않는다.
// 띄어쓰기를 무시하고 견주며, 조사와 어미를 떼고, 아래 낱말 묶음으로 비슷한 말도 함께 찾는다.

/** 매뉴얼 한 쪽. n은 원본의 쪽 번호, t는 문단을 줄바꿈으로 이은 글 */
export type ManualPage = { n: number; t: string };
export type ManualText = { id: string; title: string; pages: ManualPage[] };
export type Hit = { id: string; title: string; n: number; line: number; text: string };
/** words: 화면에 색을 칠할 낱말, also: 묻지 않았지만 함께 찾은 낱말 */
export type Found = { hits: Hit[]; words: string[]; also: string[] };

// 한 줄이 한 묶음. '='이 붙은 것은 모양이 바뀌는 말이다(보이는 말=찾을 앞부분들).
const GROUPS = `학생 아이 아동
보호자 학부모 부모님 부모
다치다=다치,다쳤,다친,다칠 부상 안전사고 응급 상처
아프다=아프,아픈,아파,아플 응급 통증 질병
쓰러지다=쓰러지,쓰러졌,쓰러진 응급 의식
투약 복약 의약품 약품 약
경련 발작 뇌전증
구급차 119 응급
알레르기 알러지 아나필락시스
감염병 전염병 독감 확진
결석 출결 미등교
조퇴 출결
지각 출결
현장체험학습 현장학습 체험학습 소풍 견학
휴가 연가 병가 특별휴가 복무
출장 여비 복무
구입 구매 물품 품의
학교폭력 학폭 괴롭힘 따돌림
아동학대 학대
화재 불 소방 대피
지진 대피
실종 사라지다=사라지,사라졌,사라진 없어지다=없어지,없어졌,없어진
도전행동 문제행동 위기행동 자해 공격행동
개별화교육 개별화교육계획 IEP
통학버스 통학차량 스쿨버스
태블릿 스마트기기 패드
고장 수리
컴퓨터 노트북 PC
와이파이 무선인터넷 인터넷
비밀번호 암호 패스워드
전학 전입 전출
생활기록부 생기부
가정통신문 안내문
보결 보강 결강
시간강사 강사
비품 교구 기자재
방과후학교 방과후 늘봄 돌봄
휠체어 보조기기
엘리베이터 승강기
신변처리 기저귀 화장실
서식 양식 신청서`
  .split('\n')
  .map((line) => line.split(' ').map((w) => ({ name: w.split('=')[0], verb: w.includes('='), stems: (w.split('=')[1] ?? w).toLowerCase().split(',') })));

const TAILS = ['에게서', '으로부터', '이라고', '에서는', '에게는', '으로는', '하려면', '하려고', '합니다', '하나요', '인가요', '해야', '하면', '하는', '하기', '했을', '되면', '되는', '됐을', '이면', '에서', '에게', '한테', '으로', '부터', '까지', '마다', '이나', '이란', '하고', '께서', '은', '는', '이', '가', '을', '를', '에', '의', '로', '와', '과', '도', '만', '할', '한'];
const STOPS = new Set('때 때는 때에 어떻게 어떡해 무엇 무엇을 뭐 뭘 누구 누가 누구에게 누구한테 어디 어디에 어디서 언제 왜 방법 방법은 경우 경우에 알려 알려줘 알려야 알려주세요 하나 하나요 났을 났을때 났는데 났어요 나면 해 해야 해요 하면 할 하는 한다 있나 있나요 있는 있을 있어 되나요 되는 돼 돼요 좀 것 수 그 이 저 및 또는 관련 관한 대한 대해'.split(' '));

const squeeze = (s: string) => s.toLowerCase().replace(/\s+/g, '');
/** 묶음에 있는 한 글자 낱말(약, 불) */
const SINGLE = new Set(GROUPS.flat().flatMap((w) => w.stems.filter((s) => s.length === 1)));
const cut = (word: string) => {
  const tail = TAILS.find((t) => word.endsWith(t) && (word.length - t.length >= 2 || SINGLE.has(word.slice(0, -t.length))));
  return tail ? word.slice(0, -tail.length) : word;
};

/** 찾을 낱말 하나: 묻는 사람이 쓴 말(own)과 비슷한 말(near) */
type Term = { own: string[]; near: { name: string; stems: string[] }[] };

function termsOf(words: string): Term[] {
  const raw = words.toLowerCase().split(/[^0-9a-z가-힣]+/).filter(Boolean);
  const kept = raw.filter((w) => !STOPS.has(w));
  const terms = new Map<string, Term>();
  for (const word of kept.length ? kept : raw) {
    const base = cut(word);
    const mine = GROUPS.filter((g) => g.some((w) => w.stems.some((s) => (w.verb ? word.startsWith(s) : s === base || s === word))));
    const verb = mine.flat().find((w) => w.verb && w.stems.some((s) => word.startsWith(s)));
    const own = verb ? verb.stems : [base];
    // 한 글자 낱말은 다른 말의 일부로 너무 많이 걸리므로, 비슷한 말이 있으면 그 말로만 찾는다
    const near = [...new Map(mine.flat().map((w) => [w.name, w])).values()].filter((w) => !w.stems.some((s) => own.includes(s)) && w.name.length > 1);
    terms.set(own[0], { own: own[0].length > 1 || !near.length ? own : [], near });
  }
  return [...terms.values()];
}

/** 문단 안에서 낱말이 있는 자리(원래 글의 시작과 끝). 띄어쓰기가 달라도 찾는다. */
export function marks(text: string, words: string[]): [number, number][] {
  const at: number[] = [];
  let flat = '';
  for (let i = 0; i < text.length; i++)
    if (!/\s/.test(text[i])) {
      flat += text[i].toLowerCase();
      at.push(i);
    }
  const found: [number, number][] = [];
  for (const w of words) for (let i = flat.indexOf(w); i >= 0; i = flat.indexOf(w, i + w.length)) found.push([at[i], at[i + w.length - 1] + 1]);
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out: [number, number][] = [];
  for (const [s, e] of found) {
    const last = out[out.length - 1];
    if (last && s < last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

/** 쪽마다 가장 잘 맞는 문단 하나를 골라 맞는 순서로 돌려준다. 물은 낱말의 3분의 1 넘게 맞아야 찾은 것으로 본다. */
export function findIn(manuals: ManualText[], words: string, max = 30): Found {
  const terms = termsOf(words);
  const none = { hits: [], words: [], also: [] };
  if (!terms.length) return none;
  const pages = manuals.flatMap((m) => m.pages.map((p) => ({ m, p, title: squeeze(m.title), lines: p.t.split('\n').map(squeeze) })));
  // 글 한 줄에서 낱말이 맞은 정도: 쓴 말 그대로면 1, 비슷한 말이면 0.7
  const hit = (line: string, t: Term) => (t.own.some((s) => line.includes(s)) ? 1 : t.near.some((w) => w.stems.some((s) => line.includes(s))) ? 0.7 : 0);
  const rows = pages.map((x) => ({ ...x, by: terms.map((t) => x.lines.map((l) => hit(l, t))), head: terms.map((t) => hit(x.title, t)) }));
  // 드문 낱말일수록 무겁게(0.5~1), 어디에도 없는 낱말은 1
  const weight = terms.map((_, i) => 1 - 0.5 * (rows.filter((r) => r.by[i].some(Boolean)).length / Math.max(1, rows.length)));
  const total = weight.reduce((a, b) => a + b, 0);
  const scored = rows.flatMap((r) => {
    const near = terms.map((_, i) => Math.max(r.head[i], ...r.by[i]));
    if (near.reduce((sum, v, i) => sum + (v ? weight[i] : 0), 0) / total < 0.34) return [];
    let best = 0, line = -1;
    r.lines.forEach((_, at) => {
      if (!r.by.some((b) => b[at])) return;
      const score = terms.reduce((sum, _t, i) => sum + weight[i] * (r.by[i][at] || near[i] * 0.4), 0);
      // 점수가 같으면 제목보다 긴 설명을 고른다
      if (score > best || (score === best && r.lines[at].length > r.lines[line].length)) [best, line] = [score, at];
    });
    return line < 0 ? [] : [{ score: best, hit: { id: r.m.id, title: r.m.title, n: r.p.n, line, text: r.p.t.split('\n')[line] } }];
  });
  if (!scored.length) return none;
  scored.sort((a, b) => b.score - a.score);
  const hits = scored.filter((s) => s.score >= scored[0].score * 0.3).slice(0, max).map((s) => s.hit);
  const seen = hits.map((h) => squeeze(h.text));
  const near = [...new Map(terms.flatMap((t) => t.near).map((w) => [w.name, w])).values()].filter((w) => w.stems.some((s) => seen.some((l) => l.includes(s))));
  return { hits, words: [...new Set([...terms.flatMap((t) => t.own), ...near.flatMap((w) => w.stems)])], also: near.map((w) => w.name) };
}

/** 목록에 보일 글: 긴 문단은 처음 맞은 낱말 둘레만 */
export function excerpt(text: string, words: string[], size = 150) {
  if (text.length <= size) return text;
  const at = marks(text, words)[0]?.[0] ?? 0;
  const from = at < 50 ? 0 : text.indexOf(' ', at - 40) + 1 || at;
  const start = Math.min(from, at);
  return `${start ? '… ' : ''}${text.slice(start, start + size).trim()}${start + size < text.length ? ' …' : ''}`;
}
