// 업무분장 엑셀: 양식 내려받기와 올린 파일 읽기. 칸은 부서, 이름, 직위, 담당 업무. 엑셀 부품은 누를 때만 불러온다.
import { hideName, privateIn } from './privacy';
import type { StaffDraft } from './staff';

const HEAD = ['부서', '이름', '직위', '담당 업무'];
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

/** 합친 칸은 첫 줄에만 글이 있으므로 비어 있으면 윗줄을 잇는다. 한 사람의 업무가 여러 줄이면 하나로 모은다.
 * 이름은 여기서 가린다. 가려서 적어 온 이름은 다른 사람일 수 있어 같아도 모으지 않는다. */
export function readStaffRows(rows: unknown[][]): { items: StaffDraft[]; problems: string[] } {
  const at = rows.findIndex((r) => text(r[0]) === HEAD[0] && text(r[1]) === HEAD[1]);
  if (at < 0) throw new Error("업무분장을 찾지 못했습니다. '부서, 이름, 직위, 담당 업무' 줄이 있는 양식인지 확인해 주세요. 양식은 '엑셀 양식 내려받기'로 받을 수 있습니다.");
  const items: StaffDraft[] = [];
  const problems: string[] = [];
  const real = new Map<string, StaffDraft>(); // 부서와 실명으로 찾는다
  let dept = '';
  let last: StaffDraft | undefined;
  rows.slice(at + 1).forEach((r, i) => {
    const [d, name, role, duty] = [0, 1, 2, 3].map((c) => text(r[c]));
    const line = `${at + i + 2}째 줄`;
    if (d && d !== dept) {
      dept = d.slice(0, 30);
      last = undefined;
    }
    if (!name && !role && !duty) return;
    if (!name && (!last || role)) return void problems.push(`${line}: 이름이 비어 있어 건너뜀`);
    if (!dept) return void problems.push(`${line}: ${hideName(name)}의 부서가 비어 있어 건너뜀`);
    const why = privateIn(name, role, duty, dept);
    if (why) return void problems.push(`${line}: ${why}`);
    const known = name ? real.get(`${dept}/${name}`) : last;
    if (known) {
      known.role ||= role.slice(0, 20);
      known.duty = [known.duty, duty].filter(Boolean).join('\n').slice(0, 500);
      last = known;
      return;
    }
    last = { dept, name: hideName(name).slice(0, 20), role: role.slice(0, 20), duty: duty.slice(0, 500) };
    items.push(last);
    if (hideName(name) !== name) real.set(`${dept}/${name}`, last);
  });
  return { items, problems };
}

export async function readStaffFile(file: File) {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  let sheets: { data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(file)) as { data: unknown[][] }[];
  } catch {
    throw new Error('엑셀 파일(.xlsx)을 읽지 못했습니다.');
  }
  return readStaffRows(sheets[0]?.data ?? []);
}

/** 지금 명단이 있으면 채워서, 없으면 빈 양식으로 */
export async function downloadStaffForm(items: StaffDraft[], file = '업무분장_양식.xlsx') {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const border = { borderStyle: 'thin' as const, borderColor: '#BBBBBB' };
  const cell = (value: string) => ({ value, type: String, format: '@', wrap: true, alignVertical: 'top' as const, ...border });
  const data = [
    [{ value: '한 줄에 한 사람씩, 학교교육계획서에 공개된 내용만 적습니다. 이름 끝 글자는 올릴 때 가려집니다. 담당 업무에 사람 이름과 전화번호는 적지 않습니다.', type: String }],
    HEAD.map((value) => ({ value, type: String, fontWeight: 'bold' as const, backgroundColor: '#F3E6EC', align: 'center' as const, ...border })),
    ...[...items.map((x) => [x.dept, x.name, x.role, x.duty]), ...Array.from({ length: 30 }, () => ['', '', '', ''])].map((r) => r.map(cell)),
  ];
  await writeXlsxFile([{ data, sheet: '업무분장', columns: [{ width: 18 }, { width: 12 }, { width: 14 }, { width: 60 }] }] as never).toFile(file);
}
