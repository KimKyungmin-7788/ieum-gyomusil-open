// 방문자 엑셀 내려받기. 엑셀 부품은 버튼을 누를 때만 불러온다.
import type { Checkin, Visitor } from './types';
import { slotsLabel, STATUS_LABEL, visitStatus, WEEKDAYS, type MonthStats } from './visitors';

const head = { fontWeight: 'bold' as const, backgroundColor: '#F3E6EC', borderStyle: 'thin' as const, borderColor: '#BBBBBB' };
const cell = (value: string | number) => ({ value, type: typeof value === 'number' ? Number : String });
const row = (values: (string | number)[]) => values.map(cell);
const header = (values: string[]) => values.map((value) => ({ value, ...head }));
const widths = (list: number[]) => list.map((width) => ({ width }));

function when(v: Visitor) {
  return v.kind === 'short' ? v.time ?? '' : slotsLabel(v.slots);
}

export async function downloadVisitorList(list: Visitor[], today: string) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const data = [
    header(['유형', '이름', '소속·기관', '방문 목적', '과정', '교육 내용', '시수', '담당 부서', '담당자', '시작일', '종료일', '요일·시간', '차량', '비고', '상태', '등록한 사람']),
    ...list.map((v) =>
      row([
        v.kind === 'regular' ? '정기' : '단기', v.name, v.org ?? '', v.purpose, v.course ?? '', v.spec ?? '', v.hours ?? '',
        v.dept ?? '', v.staff ?? '', v.from, v.to, when(v), v.car ?? '', v.note ?? '', STATUS_LABEL[visitStatus(v, today)], v.author,
      ]),
    ),
  ];
  await writeXlsxFile(data, { columns: widths([6, 10, 18, 10, 8, 16, 6, 12, 10, 12, 12, 22, 16, 20, 8, 10]) }).toFile(`방문자목록_${today}.xlsx`);
}

export async function downloadVisitorStats(month: string, s: MonthStats, checkins: Record<string, Record<string, Checkin>>) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const [y, m] = month.split('-').map(Number);
  const title = `${y}년 ${m}월 방문자 현황`;
  const checked = s.visits.filter((x) => checkins[x.v.id]?.[x.date]).length;
  const tallyRows = (label: string, t: [string, number][]) => [header([label, '방문 건수']), ...t.map(([k, n]) => row([k, n])), [null, null]];
  const summary = [
    [{ value: title, fontWeight: 'bold' as const, fontSize: 14, columnSpan: 2 }, null],
    row(['그 달 방문 건수', s.visits.length]),
    row(['방문한 사람 수', s.people]),
    row(['입실 확인 건수', checked]),
    row(['진행 중 외부강사(오늘 기준)', s.activeInstructors]),
    row(['30일 안에 끝나는 정기 방문', s.ending.length]),
    [null, null],
    ...tallyRows('방문 목적', s.byPurpose),
    ...tallyRows('담당 부서', s.byDept),
    ...tallyRows('과정', s.byCourse),
  ];
  const visits = [
    header(['날짜', '요일', '시간', '유형', '이름', '소속·기관', '방문 목적', '담당 부서', '담당자', '차량', '입실 확인', '확인한 사람']),
    ...s.visits.map((x) => {
      const c = checkins[x.v.id]?.[x.date];
      const at = c?.at?.toDate();
      const [yy, mm, dd] = x.date.split('-').map(Number);
      return row([
        x.date, WEEKDAYS[new Date(yy, mm - 1, dd).getDay()], x.time, x.v.kind === 'regular' ? '정기' : '단기', x.v.name, x.v.org ?? '',
        x.v.purpose, x.v.dept ?? '', x.v.staff ?? '', x.v.car ?? '',
        c ? (at ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : '확인') : '', c?.by ?? '',
      ]);
    }),
  ];
  const instructors = [
    header(['이름', '소속·기관', '과정', '교육 내용', '담당 부서', '요일·시간', '시수', '그 달 방문', '시작일', '종료일', '상태']),
    ...s.instructors.map(({ v, count, status }) =>
      row([v.name, v.org ?? '', v.course ?? '', v.spec ?? '', v.dept ?? '', when(v), v.hours ?? '', count, v.from, v.to, STATUS_LABEL[status]]),
    ),
  ];
  await writeXlsxFile([
    { data: summary, sheet: '요약', columns: widths([28, 12]) },
    { data: visits, sheet: '방문 기록', columns: widths([12, 5, 7, 6, 10, 18, 10, 12, 10, 16, 9, 10]) },
    { data: instructors, sheet: '외부강사', columns: widths([10, 18, 8, 16, 12, 22, 6, 9, 12, 12, 8]) },
  ]).toFile(`방문자통계_${month}.xlsx`);
}
