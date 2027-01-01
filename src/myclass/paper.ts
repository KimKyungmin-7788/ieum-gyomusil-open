// 종이 한 장의 모양(과정안, 활동지, 기록). 화면 미리보기·인쇄와 한글 파일이 같은 내용을 쓴다.
/** 숫자가 붙으면 그 크기(pt)의 보통·굵은·굵은 빨강 글자다(월중행사표). */
type Sized = `${'body' | 'bold' | 'red'}${7 | 8 | 9 | 10}`;
/** body 10pt, bold 굵은 10pt, title 굵은 16pt, big 16pt, huge 굵은 24pt, trace 따라 쓰는 연한 24pt */
export type Look = 'body' | 'bold' | 'title' | 'big' | 'huge' | 'trace' | Sized;
/** h: 줄이 적어도 이만큼 높다(mm). bare: 테두리 없음. tight: 좁은 여백. sides: 그릴 테두리(없으면 네 면). shade: 회색 바탕 */
export interface PaperCell { r: number; c: number; rs?: number; cs?: number; text: string; look?: Look; head?: boolean; center?: boolean; bare?: boolean; h?: number; tight?: boolean; sides?: 'LR' | 'LRT' | 'LRB'; shade?: boolean }
export type Part = { p: string; look?: Look; align?: 'center' | 'right' } | { widths: number[]; cells: PaperCell[] } | { page: true };

export const SIZES = [10, 9, 8, 7] as const;
const LOOK = {
  body: 'font-size:10pt', bold: 'font-size:10pt;font-weight:700', title: 'font-size:16pt;font-weight:700',
  big: 'font-size:16pt', huge: 'font-size:24pt;font-weight:700', trace: 'font-size:24pt;color:#b8b8b8',
  ...Object.fromEntries(SIZES.flatMap((n) => [[`body${n}`, `font-size:${n}pt`], [`bold${n}`, `font-size:${n}pt;font-weight:700`], [`red${n}`, `font-size:${n}pt;font-weight:700;color:#c00000`]])),
} as Record<Look, string>;
const border = (c: PaperCell) => (c.bare ? 'border:0' : c.sides ? `border:0 solid #000;border-width:${c.sides.includes('T') ? 1 : 0}px 1px ${c.sides.includes('B') ? 1 : 0}px` : 'border:1px solid #000');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');
export const rowsOf = (cells: PaperCell[]) => Array.from({ length: Math.max(...cells.map((x) => x.r + (x.rs ?? 1))) }, (_, r) => cells.filter((x) => x.r === r).sort((a, b) => a.c - b.c));

export const paperHtml = (parts: Part[]) => {
  const pages: string[] = [''];
  for (const x of parts) {
    if ('page' in x) { pages.push(''); continue; }
    pages[pages.length - 1] += 'p' in x
      ? `<p style="margin:0 0 2mm;min-height:1.3em;line-height:1.5;${x.look && !x.align ? 'break-after:avoid;' : ''}${LOOK[x.look ?? 'body']}${x.align ? `;text-align:${x.align}` : ''}">${esc(x.p)}</p>`
      : `<table style="width:100%;margin:0 0 3mm;border-collapse:collapse;table-layout:fixed"><colgroup>${x.widths.map((w) => `<col style="width:${((w / x.widths.reduce((a, b) => a + b, 0)) * 100).toFixed(2)}%">`).join('')}</colgroup>${rowsOf(x.cells).map((row) => `<tr style="break-inside:avoid${row.some((c) => c.sides === 'LRT' || c.sides === 'LR') ? ';break-after:avoid' : ''}">${row.map((c) =>
        `<td colspan="${c.cs ?? 1}" rowspan="${c.rs ?? 1}" style="padding:${c.tight ? '.5mm 1mm' : '1.5mm 2mm'};${border(c)};${c.head ? 'background:#DEE5F7;' : c.shade ? 'background:#E8E8E8;' : ''}${c.h ? `height:${c.h}mm;` : ''}vertical-align:${c.head || c.center ? 'middle' : 'top'};text-align:${c.head || c.center ? 'center' : 'left'};line-height:${c.tight ? '1.35;word-break:keep-all' : 1.5};overflow-wrap:anywhere;${LOOK[c.look ?? (c.head ? 'bold' : 'body')]}">${esc(c.text)}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  return pages.map((p) => `<div class="print-page">${p}</div>`).join('');
};

export const saveFile = (data: BlobPart, type: string, name: string) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\n]/g, ' ').trim(); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
