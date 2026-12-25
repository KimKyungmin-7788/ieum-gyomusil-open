// 교수 학습 내용을 AI로 다시 쓰기: 요청 문장 만들기, 답 읽기, 오픈라우터 무료 모델 부르기
// 키는 교사의 브라우저(localStorage)에만 두고, 보내는 글은 교과·단원·성취기준·교수 학습 내용 칸의 활동뿐이다.

import { nameFor } from './account';

const KEY = 'annual-plan-openrouter-key';
export const getKey = () => localStorage.getItem(nameFor(KEY)) ?? '';
export const setKey = (k: string) => (k ? localStorage.setItem(nameFor(KEY), k) : localStorage.removeItem(nameFor(KEY)));

export interface Ask { subject: string; level: string; units: string[]; standards: string[]; topics: string[]; lines: number }

/** 교사가 자기 AI(챗GPT·클로드·제미나이 등)에 그대로 붙여 넣어도 되는 요청 문장 */
export const buildPrompt = (a: Ask) => [
  `특수교육 ${a.level} ‘${a.subject}’ 연간교육계획의 ‘교수 학습 내용’ 칸을 쓰려고 해요.`,
  a.topics.length ? `아래 활동 ${a.topics.length}개를 빠짐없이 담아 ${a.lines}줄로 다시 써 주세요.` : `아래 단원과 성취기준에 맞는 수업 활동을 ${a.lines}줄로 제안해 주세요.`,
  '',
  '[규칙]',
  `- 꼭 ${a.lines}줄만 쓰고, 줄마다 ‘-’로 시작해요.`,
  a.topics.length ? '- 순서를 지키고, 비슷한 활동끼리 한 줄로 묶어요.' : '- 쉬운 활동에서 어려운 활동 순서로 써요.',
  '- 한 줄은 30자 안팎, ‘~하기’로 끝내요.',
  ...(a.topics.length ? ['- 목록에 없는 활동은 새로 만들지 않아요.'] : ['- 성취기준에서 벗어난 활동은 넣지 않아요.']),
  '- 설명이나 인사말 없이 줄만 써요.',
  '',
  ...(a.units.length ? [`[단원] ${a.units.join(', ')}`] : []),
  ...(a.standards.length ? ['[성취기준]', ...a.standards.map((s) => `- ${s}`)] : []),
  ...(a.topics.length ? ['[활동]', ...a.topics.map((t, i) => `${i + 1}. ${t.replace(/^-/, '')}`)] : []),
].join('\n');

/** AI의 답에서 줄만 골라 ‘-’로 맞춘다. 목록 표시(-, •, 1.)가 붙은 줄이 있으면 그 줄만 쓰고 앞뒤 말은 버린다 */
const MARK = /^(?:[-*•·]|\d+[.)])\s*/;
export const parseLines = (text: string) => {
  const all = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('```') && !/^\[.*\]$/.test(l));
  const marked = all.filter((l) => MARK.test(l));
  return (marked.length ? marked : all).map((l) => `-${l.replace(MARK, '').replace(/\*\*/g, '').trim()}`).filter((l) => l !== '-');
};

// 한국어를 잘 쓰는 무료 모델을 앞에 둔다. 목록은 자주 바뀌므로 지금 있는 것만 고르고, 마지막은 무료 모델 자동 선택.
const PREFER = ['google/gemma-4-31b-it:free', 'z-ai/glm-5.3:free', 'google/gemma-4-26b-a4b-it:free'];
let freeModels: Promise<string[]> | null = null;
const pickModels = async () => {
  freeModels ??= fetch('https://openrouter.ai/api/v1/models').then((r) => r.json())
    .then((d: { data: { id: string }[] }) => d.data.map((m) => m.id).filter((id) => id.endsWith(':free')))
    .catch(() => []);
  const have = await freeModels;
  return [...PREFER.filter((m) => have.includes(m)).slice(0, 2), 'openrouter/free'];
};

export class AiError extends Error {}

/** 보낼 글에 든 학생 이름을 찾는다. 성을 뺀 이름(민수)과 띄어 쓴 이름(김 민수)도 본다. */
/** 맥에서 온 글(파일 이름)은 한글 낱자가 풀려 있어(NFD) 모아서 견준다 */
export const findNames = (source: string, names: string[]) => {
  const text = source.normalize('NFC');
  const tight = text.replace(/\s+/g, '').toLowerCase();
  const hits = names.flatMap((raw) => {
    const n = raw.normalize('NFC').replace(/\s+/g, '').toLowerCase();
    if (n.length < 2) return [];
    // 두 글자는 붙여 읽으면 다른 낱말 사이에서 잘못 걸리므로 원래 글에서만 찾는다
    if (n.length > 2 ? tight.includes(n) : text.toLowerCase().includes(n)) return [raw.trim()];
    const given = /^[가-힣]{3,4}$/.test(n) ? [n.slice(1), ...(n.length === 4 ? [n.slice(2)] : [])] : [];
    return given.filter((g) => text.includes(g)).slice(0, 1);
  });
  return [...new Set(hits)];
};

/** names: 보내면 안 되는 학생 이름. 글에 있으면 보내지 않고 던진다.
 * 무료 모델로만 보낸다(유료 모델로 넘어가지 않게 목록에 :free와 무료 라우터만 넣는다) */
export const askOpenRouter = async (prompt: string, names: string[], key = getKey()) => {
  const found = findNames(prompt, names);
  if (found.length) throw new AiError(`학생 이름(${found.join(', ')})이 들어 있어 보내지 않았어요.`);
  if (!key) throw new AiError('AI 키가 없어요. ‘AI 연결’에서 오픈라우터 키를 넣어 주세요.');
  let r: Response;
  try {
    r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-OpenRouter-Title': 'Annual Plan Helper', 'X-OpenRouter-App-Visibility': 'hidden' },
      body: JSON.stringify({ models: await pickModels(), messages: [{ role: 'user', content: prompt }], temperature: 0.4 }),
    });
  } catch {
    throw new AiError('인터넷 연결을 확인해 주세요. 학교망에서 막혔다면 ‘요청 문장 복사’를 써 주세요.');
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(body?.error?.message ?? '');
    if (r.status === 401) throw new AiError('키가 맞지 않아요. 오픈라우터에서 키를 다시 복사해 넣어 주세요.');
    if (r.status === 429) throw new AiError('무료 사용량을 다 썼거나 지금 붐벼요. 잠시 뒤에 다시 하거나 ‘요청 문장 복사’를 써 주세요.');
    if (/data policy|privacy|training/i.test(m)) throw new AiError('오픈라우터 개인정보 설정에서 무료 모델 사용을 켜 주세요. (‘AI 연결’ 안내 3단계)');
    throw new AiError(`AI가 답하지 못했어요 (${r.status}). ${m}`.trim());
  }
  const text: string = body?.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new AiError('AI가 빈 답을 보냈어요. 다시 눌러 주세요.');
  return { text, model: String(body?.model ?? '') };
};
