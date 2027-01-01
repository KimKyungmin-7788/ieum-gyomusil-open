// 예전 구글 시트(Apps Script 방문자 현황 앱)를 엑셀로 내려받은 파일을 읽어 방문자로 바꾼다.
// 엑셀 부품은 파일을 고를 때만 불러온다. docs/VISITORS-PLAN.md 4장 '예전 시트에서 옮겨 오기'
import { carTail, hideMiddle } from './privacy';
import { ymd } from './rooms';
import { checkVisitor, hideVisitor, type VisitorInput } from './visitors';
import type { Visitor, VisitSlot } from './types';

export type ImportRow = {
  line: number; // 엑셀 줄 번호(사람에게 보이는 번호)
  input: VisitorInput;
  notes: string[]; // 고쳐 넣은 점
  problem: string; // 있으면 옮기지 않는다
  duplicate: boolean; // 가린 이름·소속·유형·시작일이 같은 사람이 이미 있으면 옮기지 않는다
};

const DAY_INDEX: Record<string, number> = { 월: 1, 화: 2, 수: 3, 목: 4, 금: 5 };
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

function toDateStr(v: unknown): string {
  if (v instanceof Date) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`;
  const m = text(v).match(/^(20\d{2})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

// '9:00', '09:00:00', 엑셀 시각(하루의 몇 분의 1), 날짜 객체를 'HH:MM'으로
function toTime(v: unknown): string {
  if (v instanceof Date) return `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`;
  if (typeof v === 'number' && v >= 0 && v < 1) {
    const min = Math.round(v * 24 * 60);
    return `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  }
  const m = text(v).match(/(\d{1,2}):(\d{2})/);
  return m && +m[1] < 24 ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

// '월(09:00)·수(10:00)', '월·수', '월, 수' → 요일별 시간. 요일에 시간이 없으면 기본 시간.
function toSlots(weekday: string, fallback: string): VisitSlot[] {
  const out: VisitSlot[] = [];
  for (const m of weekday.matchAll(/([월화수목금])(?:\s*\(\s*(\d{1,2}:\d{2})\s*\))?/g)) {
    const day = DAY_INDEX[m[1]];
    if (!out.some((s) => s.day === day)) out.push({ day, time: m[2] ? toTime(m[2]) : fallback });
  }
  return out.sort((a, b) => a.day - b.day);
}

// 머리줄에서 열 위치를 찾는다. 못 찾으면 예전 앱의 열 순서를 쓴다.
const REG_HEAD: Record<string, string[]> = {
  type: ['방문유형', '유형'],
  name: ['방문자명', '방문자', '이름'],
  car: ['차량'],
  org: ['소속'],
  purpose: ['방문목적', '목적'],
  course: ['방문과정', '과정'],
  dept: ['담당부서', '부서'],
  staff: ['담당자'],
  from: ['방문일자', '방문일', '시작일'],
  to: ['종료일'],
  weekday: ['방문요일', '요일'],
  time: ['방문시간', '시간'],
  note: ['비고'],
};
const REG_DEFAULT: Record<string, number> = { type: 1, name: 2, car: 3, org: 4, purpose: 5, course: 6, dept: 7, staff: 8, from: 9, to: 10, weekday: 11, time: 12, note: 13 };

function findColumns(rows: unknown[][], heads: Record<string, string[]>, mustHave: string) {
  const h = rows.findIndex((r) => r.some((c) => heads[mustHave].some((k) => text(c).replace(/\s/g, '').startsWith(k))));
  if (h < 0) return null;
  const head = rows[h].map((c) => text(c).replace(/\s/g, ''));
  const cols: Record<string, number> = {};
  for (const [key, names] of Object.entries(heads)) {
    const i = head.findIndex((c) => names.some((n) => c.startsWith(n)));
    if (i >= 0) cols[key] = i;
  }
  return { headerRow: h, cols };
}

// 학년도 끝(2월 말). 종료일이 빈 정기 방문에 넣는다.
function schoolYearEnd(from: string) {
  const [y, m] = from.split('-').map(Number);
  const endYear = m >= 3 ? y + 1 : y;
  return ymd(new Date(endYear, 2, 0));
}

export async function readOldSheet(file: File, existing: Visitor[]): Promise<ImportRow[]> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(file)) as { sheet: string; data: unknown[][] }[];
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했습니다. 구글 시트에서 [파일 > 다운로드 > Microsoft Excel]로 받은 파일을 올려 주세요.');
  }
  const reg =
    sheets.find((s) => s.sheet.replace(/\s/g, '').includes('방문자등록')) ??
    sheets.find((s) => findColumns(s.data, REG_HEAD, 'name'));
  if (!reg) throw new Error("'방문자 등록' 시트를 찾지 못했습니다.");

  const found = findColumns(reg.data, REG_HEAD, 'name');
  const cols = found?.cols.name !== undefined ? { ...REG_DEFAULT, ...found.cols } : REG_DEFAULT;
  const start = found ? found.headerRow + 1 : 3;

  // 외부강사 목록 시트: 교육 내용·시수를 이름으로 붙인다(이름이 하나뿐일 때만).
  const inst = new Map<string, { spec: string; hours: string; count: number }>();
  const instSheet = sheets.find((s) => s.sheet.replace(/\s/g, '').includes('외부강사'));
  if (instSheet) {
    const f = findColumns(instSheet.data, { name: ['강사명', '이름', '성명'], spec: ['교육내용'], hours: ['시수'] }, 'name');
    const c = { name: 1, spec: 3, hours: 13, ...(f?.cols ?? {}) };
    for (const r of instSheet.data.slice(f ? f.headerRow + 1 : 3)) {
      const name = text(r[c.name]);
      if (!name) continue;
      const prev = inst.get(name);
      inst.set(name, { spec: text(r[c.spec]), hours: text(r[c.hours]), count: (prev?.count ?? 0) + 1 });
    }
  }

  const seen = new Set(existing.map((v) => `${hideMiddle(v.name)}|${v.org ?? ''}|${v.kind}|${v.from}`));
  const out: ImportRow[] = [];
  reg.data.slice(start).forEach((r, i) => {
    const name = text(r[cols.name]);
    if (!name) return;
    const notes: string[] = [];
    const kind = text(r[cols.type]).includes('정기') ? 'regular' : 'short';
    if (!text(r[cols.type])) notes.push('유형이 비어 단기로 넣음');
    const from = toDateStr(r[cols.from]);
    let to = toDateStr(r[cols.to]);
    const time = toTime(r[cols.time]);
    const slots = kind === 'regular' ? toSlots(text(r[cols.weekday]), time) : [];
    if (kind === 'regular' && from && !to) {
      to = schoolYearEnd(from);
      notes.push(`종료일이 없어 ${to}로 넣음`);
    }
    const purpose = text(r[cols.purpose]);
    let spec = '';
    let hours = '';
    if (purpose === '외부강사') {
      const hit = inst.get(name);
      if (hit?.count === 1) {
        spec = hit.spec;
        hours = hit.hours;
      } else if (hit) notes.push('외부강사 목록에 같은 이름이 여럿이라 교육 내용을 비움');
      else if (instSheet) notes.push('외부강사 목록에 없어 교육 내용을 비움');
    }
    const rawNote = text(r[cols.note]);
    const car = text(r[cols.car]);
    if (car && !carTail(car)) notes.push('차량번호 뒤 4자리를 찾지 못해 비움');
    const input: VisitorInput = hideVisitor({
      kind,
      name: cut(name, 30),
      org: cut(text(r[cols.org]), 50),
      car: carTail(car),
      purpose: cut(purpose, 20),
      course: cut(text(r[cols.course]), 20),
      dept: cut(text(r[cols.dept]), 30),
      staff: cut(text(r[cols.staff]), 20),
      from,
      to: kind === 'short' ? from : to,
      time: kind === 'short' ? time : '',
      slots,
      spec: cut(spec, 100),
      hours: cut(hours, 10),
      note: cut(rawNote.replace('✓ 입실확인', '').trim(), 200),
      author: '예전 시트에서 옮김',
    });
    out.push({
      line: start + i + 1,
      input,
      notes,
      problem: checkVisitor(input),
      duplicate: seen.has(`${input.name}|${input.org ?? ''}|${input.kind}|${input.from}`),
    });
  });
  if (out.length === 0) throw new Error('옮길 방문자가 없습니다. 방문자명 칸이 채워진 줄이 있는지 확인해 주세요.');
  return out;
}
