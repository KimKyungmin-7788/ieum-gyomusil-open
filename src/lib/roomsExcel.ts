// 특별실 고정 시간표 엑셀 서식 내려받기·읽기. 엑셀 부품은 버튼을 누를 때만 불러온다.
import type { FixedSchedule, Period } from './types';
import { privateIn } from './privacy';
import { ymd } from './rooms';

const DAYS = ['월', '화', '수', '목', '금'];
const HEADER = '교시';
const FROM_LABEL = '적용 시작일';
const TO_LABEL = '적용 끝일';
const MAX_CELL = 30;

/** 지금 학년도(3월~다음 해 2월 말) */
function schoolYear() {
  const t = new Date();
  const y = t.getMonth() >= 2 ? t.getFullYear() : t.getFullYear() - 1;
  return { from: `${y}-03-01`, to: ymd(new Date(y + 1, 2, 0)) };
}

export async function downloadTemplate(roomName: string, periods: Period[], fixed: FixedSchedule | undefined) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const range = fixed ? { from: fixed.from, to: fixed.to } : schoolYear();
  const head = { fontWeight: 'bold' as const, backgroundColor: '#F3E6EC', align: 'center' as const, borderStyle: 'thin' as const, borderColor: '#BBBBBB' };
  const box = { borderStyle: 'thin' as const, borderColor: '#BBBBBB', align: 'center' as const, height: 28 };
  const data = [
    [{ value: `${roomName} 고정 시간표`, fontWeight: 'bold' as const, fontSize: 14, columnSpan: 7 }, null, null, null, null, null, null],
    [
      { value: FROM_LABEL, fontWeight: 'bold' as const },
      { value: range.from, type: String },
      { value: TO_LABEL, fontWeight: 'bold' as const },
      { value: range.to, type: String },
      null,
      null,
      null,
    ],
    [{ value: '칸에 학급·과목을 적으세요(예: 2-1반 음악). 사람 이름은 적지 않습니다. 빈칸은 누구나 예약할 수 있습니다. 날짜는 2026-03-02처럼 쓰고, 줄과 열 순서는 바꾸지 마세요.', columnSpan: 7, wrap: true, height: 36 }, null, null, null, null, null, null],
    [HEADER, '시각', ...DAYS].map((v) => ({ value: v, ...head })),
    ...periods.map((p, pi) => [
      { value: p.label, ...box, fontWeight: 'bold' as const },
      { value: `${p.start}~${p.end}`, ...box },
      ...DAYS.map((_, di) => ({ value: fixed?.cells[`${di + 1}-${pi}`] ?? '', type: String, ...box })),
    ]),
  ];
  await writeXlsxFile(data, { columns: [{ width: 10 }, { width: 13 }, ...DAYS.map(() => ({ width: 16 }))] }).toFile(`${roomName}_고정시간표.xlsx`);
}

type Parsed = { from: string; to: string; cells: Record<string, string> };

function toDateStr(v: unknown): string {
  if (v instanceof Date) return ymd(v);
  const m = String(v ?? '').trim().match(/^(20\d{2})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

/** 올린 파일을 읽는다. 문제가 있으면 사용자에게 보일 문장으로 예외를 던진다. */
export async function readTemplate(file: File, periods: Period[]): Promise<Parsed> {
  const { readSheet } = await import('read-excel-file/browser');
  let rows: unknown[][];
  try {
    rows = (await readSheet(file)) as unknown[][];
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했습니다. 내려받은 서식에 채워 올려 주세요.');
  }
  const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

  let from = '';
  let to = '';
  for (const r of rows) {
    r.forEach((v, i) => {
      if (text(v) === FROM_LABEL) from = toDateStr(r[i + 1]);
      if (text(v) === TO_LABEL) to = toDateStr(r[i + 1]);
    });
  }
  if (!from || !to) throw new Error('적용 시작일과 끝일을 2026-03-02처럼 적어 주세요.');
  if (from > to) throw new Error('적용 시작일이 끝일보다 늦습니다.');

  const h = rows.findIndex((r) => text(r[0]) === HEADER);
  if (h < 0) throw new Error(`'${HEADER}' 줄을 찾지 못했습니다. 내려받은 서식을 그대로 써 주세요.`);
  const body = rows.slice(h + 1).filter((r) => r.some((v) => text(v)));
  if (body.length > periods.length) throw new Error(`교시가 ${periods.length}개인데 표에는 ${body.length}줄이 있습니다. 서식을 새로 내려받아 주세요.`);

  const cells: Record<string, string> = {};
  body.forEach((r, pi) => {
    for (let d = 0; d < 5; d++) {
      const v = text(r[d + 2]);
      if (!v) continue;
      if (v.length > MAX_CELL) throw new Error(`${periods[pi].label} ${DAYS[d]}요일 칸이 너무 깁니다(${MAX_CELL}자까지).`);
      if (privateIn(v)) throw new Error(`${periods[pi].label} ${DAYS[d]}요일: ${privateIn(v)}`);
      cells[`${d + 1}-${pi}`] = v;
    }
  });
  return { from, to, cells };
}
