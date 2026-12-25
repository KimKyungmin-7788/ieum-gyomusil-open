import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { (globalThis as { IDBKeyRange?: unknown }).IDBKeyRange = { bound: () => null }; });
import { fillLesson, parseLesson, rowFor } from '../src/myclass/lesson';
import { initialPlan, newBlock } from '../src/myclass/plan';
import { decryptFull, encryptFull, isFull } from '../src/myclass/backup';
import { initialSetup, sharedOf } from '../src/myclass/setup';
import { needsBackup, pick, type Rec } from '../src/myclass/records';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { findNames } from '../src/myclass/ai';
import { askPrompt, ASKS, cardFont, commas, KINDS, KIND, mix, parseSheet, sheetPaper, sheetPrompt } from '../src/myclass/material';
import { paperHwpx } from '../src/myclass/hwpx';
import { paperHtml } from '../src/myclass/paper';

describe('AI 답 읽기', () => {
  const L = ['가', '나', '다'], want = { goal: '낱말을 읽는다', open: '- 사진 보기', levels: { 가: '문장 말하기', 나: '카드 고르기' } };
  const read = (t: string) => { const x = parseLesson(t, L)!; return { goal: x?.goal, open: x?.open, levels: x?.levels }; };
  it.each([
    ['네!\n[학습 목표]\n낱말을 읽는다\n[도입]\n- 사진 보기\n[수준별 활동]\n[수준 가]\n문장 말하기\n[수준 나]\n카드 고르기'],
    ['## 1. 학습 목표\n낱말을 읽는다\n### 도입 (5분)\n- 사진 보기\n## 수준별 활동\n### 가 수준\n문장 말하기\n### 나 수준\n카드 고르기'],
    ['1. 학습 목표: 낱말을 읽는다\n2. **도입 (5분)**\n- 사진 보기\n**수준별 활동**\n- 가: 문장 말하기\n- **나**: 카드 고르기'],
    ['**학습 목표:** 낱말을 읽는다\n【도입】\n- 사진 보기\n수준 가: 문장 말하기\n수준 나: 카드 고르기'],
  ])('여러 모양의 제목을 읽는다 %#', (t) => expect(read(t)).toEqual(want));
  it('제목처럼 시작하는 내용은 내용으로 둔다', () => expect(parseLesson('[도입]\n- 도입에서 본 사진 다시 보기\n- 평가하지 않기', L)!.open).toBe('- 도입에서 본 사진 다시 보기\n- 평가하지 않기'));
  it('제목이 없으면 null, 채울 때는 빈 칸만', () => { expect(parseLesson('안녕하세요', L)).toBeNull(); expect(fillLesson({ goal: '내 것' }, { goal: '남', open: 'ㅇ' })).toMatchObject({ goal: '내 것', open: 'ㅇ' }); });
});
describe('연간계획 행 찾기', () => {
  const p = { ...initialPlan(), subject: '국어' }; const a = { ...newBlock('10'), content: '-가', unit: '1. 하나' }, b = { ...newBlock('10'), content: '', unit: '2. 둘' };
  p.blocks['2학기'] = [a, b];
  it('단원 이름에서 나온 차시, 적어 둔 행, 알 수 없는 글', () => {
    expect(rowFor(p, 1, '2026-10-12', { t: '2. 둘' })?.id).toBe(b.id);
    expect(rowFor(p, 1, '2026-10-12', { t: '고친 글', r: b.id })?.id).toBe(b.id);
    expect(rowFor(p, 1, '2026-10-12', { t: '고친 글' })).toBeUndefined();
  });
});
describe('학생 기록은 이 기기에만', () => {
  const rec = (x: Partial<Rec>): Rec => ({ id: 'r', made: 0, edited: 0, date: '2026-10-12', title: '', people: [{ id: 's1', name: '학생' }], text: '', files: [], ...x });
  it('계정에 보내는 코드가 기록 저장소를 부르지 않고, 학급 설정에도 섞이지 않는다', () => {
    for (const f of ['src/myclass/sync.ts', 'src/myclass/useSync.ts', 'src/lib/myclassCloud.ts', 'src/myclass/ai.ts', 'src/myclass/lesson.ts']) expect(readFileSync(f, 'utf8')).not.toMatch(/records|recdb/);
    for (const f of ['src/myclass/records.ts', 'src/myclass/recdb.ts', 'src/myclass/RecordCard.tsx', 'src/myclass/RecordsPage.tsx']) expect(readFileSync(f, 'utf8')).not.toMatch(/fetch\(|firebase|askOpenRouter|sendBeacon|XMLHttpRequest/i);
    expect(Object.keys(sharedOf({ ...initialSetup(), records: [rec({})] } as never)).sort()).toEqual(['calendar', 'klass', 'levelDefs', 'timetable', 'updatedAt']);
  });
  it('옮긴 수업의 기록은 옮긴 날로 거른다', () => {
    const all = [rec({ id: 'a', blockId: 'b1', subject: '국어' }), rec({ id: 'b', date: '2026-10-20', title: '생활' }), rec({ id: 'c', people: [{ id: 's2', name: '' }] })], spots = new Map([['b1', '2026-11-02-3']]);
    const f = { student: 's1', subject: '', from: '', to: '' };
    expect(pick(all, spots, f).map((x) => [x.rec.id, x.date])).toEqual([['b', '2026-10-20'], ['a', '2026-11-02']]);
    expect(pick(all, spots, { ...f, subject: '-' }).map((x) => x.rec.id)).toEqual(['b']);
    expect(pick(all, spots, { ...f, to: '2026-10-31' }).map((x) => x.rec.id)).toEqual(['b']);
  });
  it('백업 알림은 7일 뒤, 바뀐 기록이 있을 때만', () => {
    const d = 86_400_000, prefs = { marks: [], phrases: [], backupAt: 0, changedAt: 5 };
    expect(needsBackup({ recs: [rec({ made: 1 })], prefs }, 8 * d)).toBe(true);
    expect(needsBackup({ recs: [rec({ made: 1 })], prefs }, 6 * d)).toBe(false);
    expect(needsBackup({ recs: [rec({ made: 1 })], prefs: { ...prefs, backupAt: 9 } }, 90 * d)).toBe(false);
  });
});
describe('첨부가 든 작업 파일', () => {
  const files: Record<string, Uint8Array<ArrayBuffer>> = { a: crypto.getRandomValues(new Uint8Array(60000)), b: new Uint8Array(0) };
  const make = () => encryptFull({ plans: [], setup: initialSetup(), exportedAt: 1 }, ['a', 'b'], async (id) => new Blob([files[id]]), '비밀번호');
  const all = async (f: Blob) => { const x = await decryptFull(f, '비밀번호'), out: Record<string, Uint8Array> = {}; for await (const y of x.files()) out[y.id] = new Uint8Array(y.data); return out; };
  it('그대로 되돌아온다', async () => { const f = await make(); expect(await isFull(f)).toBe(true); expect(await all(f)).toEqual(files); expect(await isFull(new Blob(['{"app":"annual-plan"}']))).toBe(false); });
  it('비밀번호가 틀리거나 잘리거나 바뀐 파일은 까닭을 말한다', async () => {
    const f = await make(); await expect(decryptFull(f, '다른 것')).rejects.toThrow('비밀번호가 맞지 않아요');
    await expect(all(f.slice(0, f.size - 10))).rejects.toThrow('손상');
    const bytes = new Uint8Array(await f.arrayBuffer()); bytes[bytes.length - 40] ^= 1; await expect(all(new Blob([bytes]))).rejects.toThrow('손상');
  });
});
describe('활동지', () => {
  const items = KINDS.map((kind, i) => ({ id: `${i}`, kind, text: KIND[kind].hint }));
  it('예시 글로 만든 종이가 화면과 한글 파일에 같게 들어간다', () => {
    const parts = sheetPaper('겨울 <낱말>', '국어', items), html = paperHtml(parts), xml = strFromU8(unzipSync(paperHwpx('활동지', parts))['Contents/section0.xml']);
    for (const w of ['겨울 &lt;낱말&gt;', '눈사람', '우산', '목도리', '하고 싶나요']) { expect(html).toContain(w); expect(xml).toContain(w); }
    expect(html).not.toContain('[장갑]');
    // 표마다 칸 수가 맞아야 한글이 연다
    for (const t of xml.match(/<hp:tbl .*?<\/hp:tbl>/gs)!) { const cells = [...t.matchAll(/colSpan="(\d+)" rowSpan="(\d+)"/g)].reduce((a, m) => a + +m[1] * +m[2], 0); expect(cells).toBe(+t.match(/rowCnt="(\d+)"/)![1] * +t.match(/colCnt="(\d+)"/)![1]); }
  });
  it('덜 쓴 글도 멈추지 않는다', () => { for (const text of ['|', '=', '[', '[]', 'a | ', ' = b', ',,,', '\n\n', '없음']) for (const kind of KINDS) { const p = sheetPaper('', '', [{ id: '1', kind, text }]); paperHtml(p); paperHwpx('x', p); } });
  it('AI 답을 문제로 읽고 요청 문장의 예를 문제로 읽지 않는다', () => {
    expect(parseSheet('좋아요!\n### 2. **빈칸**:\n- 손에 [장갑]\n\n【잇기】\n손 = 장갑\n')).toEqual([{ kind: 'blank', text: '손에 [장갑]' }, { kind: 'match', text: '손 = 장갑' }]);
    expect(parseSheet('제목이 없어요')).toBeNull();
  });
  it.each([
    ['### 1. 고르기\n추울 때? | 장갑, 수박\n### 2. 빈칸 채우기\n손에 [장갑]을 껴요.', [['choose', '추울 때? | 장갑, 수박'], ['blank', '손에 [장갑]을 껴요.']]],
    ['[빈칸]\n손에 [장갑]을 껴요. (정답: 장갑)\n빈칸에 [목도리]\n[정답]\n1. 장갑\n도움이 되셨길 바랍니다!', [['blank', '손에 [장갑]을 껴요.\n빈칸에 [목도리]']]],
    ['[잇기]\n| 왼쪽 | 오른쪽 |\n|---|---|\n| 손 | 장갑 |\n| 목 | 목도리 |', [['match', '손 = 장갑\n목 = 목도리']]],
    ['[잇기]\n손 - 장갑\n목 → 목도리\n도움이 필요하시면 말씀해 주세요.', [['match', '손 = 장갑\n목 = 목도리']]],
    ['[고르기]\n추울 때 끼는 것은?\n① 장갑 ② 수박\n정답: 장갑\n더울 때는? ① 부채, ② 장갑', [['choose', '추울 때 끼는 것은? | 장갑, 수박\n더울 때는? | 부채, 장갑']]],
    ['[따라 쓰기] (가 수준)\n눈사람', [['trace', '눈사람']]],
    ['[따라 쓰기] 눈사람, 장갑\n**짧은 글쓰기:**\n눈이 오면?', [['trace', '눈사람\n장갑'], ['short', '눈이 오면?']]],
  ])('AI 답의 여러 모양 %#', (t, want) => expect(parseSheet(t as string)?.map((x) => [x.kind, x.text])).toEqual(want));
  it('요청 문장을 그대로 붙여 넣으면 문제로 읽지 않는다', () => expect(parseSheet(sheetPrompt({ subject: '국어', grade: '', text: '', unit: '', standards: [], levels: [], rowLevels: [] }, '가'))).toBeNull());
  it('수의 쉼표는 나누지 않는다', () => { expect(commas('1,000원, 2,500원')).toEqual(['1,000원', '2,500원']); expect(commas('1,2,3')).toEqual(['1', '2', '3']); expect(commas('1,000,000원，사과')).toEqual(['1,000,000원', '사과']); });
  it('잇기의 답은 바로 옆에 오지 않게 섞는다', () => {
    for (const a of [['과일', '옷', '과일', '옷'], ['a', 'b'], ['a', 'b', 'c'], [...'abcdefgh']]) { const x = mix(a); expect([...x].sort()).toEqual([...a].sort()); expect(x.some((w, i) => w === a[i])).toBe(false); expect(mix(a)).toEqual(x); }
    expect(mix([])).toEqual([]); expect(mix(['가'])).toEqual(['가']);
  });
  it('카드 글자는 읽을 만한 크기로 둔다', () => { for (const per of [1, 2, 4, 6, 9]) for (const w of ['', '눈', '눈이 펑펑 내려요', '가'.repeat(40)]) for (const pic of [true, false]) expect(cardFont(w, per, pic)).toBeGreaterThanOrEqual(14); });
  it('낱자가 풀린 이름도 찾는다', () => expect(findNames('김민수'.normalize('NFD'), ['김민수'])).toEqual(['김민수']));
  it('요청 문장에는 받은 재료만 들어간다', () => {
    const a = { subject: '국어', grade: '중학 2학년', text: '낱말', unit: '겨울', standards: ['기준'], levels: [{ label: '가', desc: '스스로' }], rowLevels: [] };
    for (const [k] of ASKS) expect(askPrompt(k, a, ['장갑'])).toContain('낱말'); expect(sheetPrompt(a, '가')).toContain('스스로');
  });
});
