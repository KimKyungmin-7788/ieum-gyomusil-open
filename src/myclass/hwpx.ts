// 한글(hwpx) 파일 만들기. 한컴오피스 한글로 저장한 빈 가로 문서(src/hwpx)를 틀로 쓰고, 표만 새로 그려 넣는다.
import { strToU8, zipSync } from 'fflate';
import headerXml from './hwpx/header.xml?raw';
import sectionXml from './hwpx/section0.xml?raw';
import contentHpf from './hwpx/content.hpf?raw';
import versionXml from './hwpx/version.xml?raw';
import settingsXml from './hwpx/settings.xml?raw';
import containerXml from './hwpx/container.xml?raw';
import containerRdf from './hwpx/container.rdf?raw';
import manifestXml from './hwpx/manifest.xml?raw';
import type { Standard } from './data';
import { rowsOf, SIZES, type Look, type PaperCell, type Part } from './paper';
import { COL_WIDTH, SEMESTERS, cellText, headRows, isBlank, planTitle, type Plan, type Semester } from './plan';

// 다른 글에서 붙여 넣을 때 딸려 오는 보이지 않는 글자가 있으면 한글이 파일을 열지 못한다
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ── 머리(header.xml)에 글자 모양·문단 모양·테두리를 더한다 ──
const count = (tag: string) => Number(headerXml.match(new RegExp(`<hh:${tag} itemCnt="(\\d+)"`))![1]);
const C0 = count('charProperties'), P0 = count('paraProperties'), B0 = count('borderFills');
/** 글자 모양: 본문 9pt, 굵은 9pt, 제목 13pt(모두 함초롬돋움) */
const CH = { body: C0, bold: C0 + 1, title: C0 + 2 };
/** 종이(paper.ts)의 글자 모양: 크기, 굵게, 색 */
const LOOKS = { body: [1000, false, '#000000'], bold: [1000, true, '#000000'], title: [1600, true, '#000000'], big: [1600, false, '#000000'], huge: [2400, true, '#000000'], trace: [2400, false, '#B8B8B8'],
  ...Object.fromEntries(SIZES.flatMap((n) => [[`body${n}`, [n * 100, false, '#000000']], [`bold${n}`, [n * 100, true, '#000000']], [`red${n}`, [n * 100, true, '#C00000']]])),
} as Record<Look, [number, boolean, string]>;
const lookId = (l: Look) => C0 + 3 + Object.keys(LOOKS).indexOf(l);
const CHARS = 3 + Object.keys(LOOKS).length;
/** 문단 모양: 왼쪽, 가운데, 오른쪽 정렬 */
const PA = { left: P0, center: P0 + 1, right: P0 + 2 };
/** 테두리: 칸 실선, 머리 칸 실선+색 */
const BF = { cell: B0 + 1, head: B0 + 2, bare: B0 + 3, shade: B0 + 4, LR: B0 + 5, LRT: B0 + 6, LRB: B0 + 7 };

const charPr = (id: number, height: number, bold: boolean, color = '#000000') => `<hh:charPr id="${id}" height="${height}" textColor="${color}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2"><hh:fontRef hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/><hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/><hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/><hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/><hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>${bold ? '<hh:bold/>' : ''}<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>`;
const margin = '<hh:margin><hc:intent value="0" unit="HWPUNIT"/><hc:left value="0" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="0" unit="HWPUNIT"/><hc:next value="0" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="130" unit="HWPUNIT"/>';
const paraPr = (id: number, align: string) => `<hh:paraPr id="${id}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0" textDir="LTR"><hh:align horizontal="${align}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">${margin}</hp:case><hp:default>${margin}</hp:default></hp:switch><hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>`;
const side = (t: string, type = 'SOLID') => `<hh:${t}Border type="${type}" width="0.12 mm" color="#000000"/>`;
const borderFill = (id: number, fill?: string, type?: string, sides = '') => `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>${['left', 'right', 'top', 'bottom'].map((t) => side(t, sides.includes(t[0].toUpperCase()) ? 'SOLID' : type)).join('')}<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>${fill ? `<hc:fillBrush><hc:winBrush faceColor="${fill}" hatchColor="#999999" alpha="0"/></hc:fillBrush>` : ''}</hh:borderFill>`;

const header = () => headerXml
  .replace(`<hh:charProperties itemCnt="${C0}"`, `<hh:charProperties itemCnt="${C0 + CHARS}"`)
  .replace('</hh:charProperties>', charPr(CH.body, 900, false) + charPr(CH.bold, 900, true) + charPr(CH.title, 1300, true)
    + (Object.keys(LOOKS) as Look[]).map((l) => charPr(lookId(l), ...LOOKS[l])).join('') + '</hh:charProperties>')
  .replace(`<hh:paraProperties itemCnt="${P0}"`, `<hh:paraProperties itemCnt="${P0 + 3}"`)
  .replace('</hh:paraProperties>', paraPr(PA.left, 'LEFT') + paraPr(PA.center, 'CENTER') + paraPr(PA.right, 'RIGHT') + '</hh:paraProperties>')
  .replace(`<hh:borderFills itemCnt="${B0}"`, `<hh:borderFills itemCnt="${B0 + 7}"`)
  .replace('</hh:borderFills>', borderFill(BF.cell) + borderFill(BF.head, '#DEE5F7') + borderFill(BF.bare, undefined, 'NONE') + borderFill(BF.shade, '#E8E8E8')
    + (['LR', 'LRT', 'LRB'] as const).map((s) => borderFill(BF[s], undefined, 'NONE', s)).join('') + '</hh:borderFills>');

// ── 본문(section0.xml) ──
const PAGE_W = 84186, SIDE = 2835; // 가로 A4, 좌우 여백 10mm
const TABLE_W = PAGE_W - SIDE * 2 - 600;
const ROW_H = 1100;

const para = (text: string, cp: number, pp: number, pageBreak = false) =>
  `<hp:p id="0" paraPrIDRef="${pp}" styleIDRef="0" pageBreak="${pageBreak ? 1 : 0}" columnBreak="0" merged="0">${text ? `<hp:run charPrIDRef="${cp}"><hp:t>${esc(text)}</hp:t></hp:run>` : `<hp:run charPrIDRef="${cp}"/>`}</hp:p>`;
const paras = (text: string, cp: number, pp: number) => (text.split('\n').map((l) => para(l, cp, pp)).join('') || para('', cp, pp));

/** cp: 글자 모양, h: 높이, bare: 테두리 없음 (종이에서만 쓴다) */
interface Cell { sides?: PaperCell['sides']; shade?: boolean; cp?: number; h?: number; bare?: boolean; r: number; c: number; rs: number; cs: number; text: string; head?: boolean; center?: boolean; bold?: boolean }

const tc = (x: Cell, widths: number[]) => {
  const w = widths.slice(x.c, x.c + x.cs).reduce((a, b) => a + b, 0);
  return `<hp:tc name="" header="${x.head ? 1 : 0}" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${x.head ? BF.head : x.bare ? BF.bare : x.shade ? BF.shade : BF[x.sides ?? 'cell']}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${x.head || x.center ? 'CENTER' : 'TOP'}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${paras(x.text, x.cp ?? (x.head || x.bold ? CH.bold : CH.body), x.head || x.center ? PA.center : PA.left)}</hp:subList><hp:cellAddr colAddr="${x.c}" rowAddr="${x.r}"/><hp:cellSpan colSpan="${x.cs}" rowSpan="${x.rs}"/><hp:cellSz width="${w}" height="${x.h ?? ROW_H * x.rs}"/><hp:cellMargin left="283" right="283" top="141" bottom="141"/></hp:tc>`;
};

/** 표 하나. bare면 바깥 테두리도 없다 */
const tbl = (rows: Cell[][], widths: number[], bare = false) => `<hp:p id="0" paraPrIDRef="${PA.left}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CH.body}"><hp:tbl id="${Math.floor(Math.random() * 2e9)}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${widths.length}" cellSpacing="0" borderFillIDRef="${bare ? BF.bare : BF.cell}" noAdjust="0"><hp:sz width="${widths.reduce((a, b) => a + b, 0)}" widthRelTo="ABSOLUTE" height="${rows.reduce((a, row) => a + Math.max(ROW_H, ...row.filter((x) => x.rs === 1).map((x) => x.h ?? 0)), 0)}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="283" right="283" top="141" bottom="141"/>${rows.map((row) => `<hp:tr>${row.map((x) => tc(x, widths)).join('')}</hp:tr>`).join('')}</hp:tbl><hp:t/></hp:run></hp:p>`;
/** 비율을 표 너비에 맞춘다 */
const fitWidths = (pct: number[], total: number) => {
  const sum = pct.reduce((a, b) => a + b, 0), widths = pct.map((x) => Math.round((x / sum) * total));
  widths[widths.length - 1] += total - widths.reduce((a, b) => a + b, 0);
  return widths;
};

/** 학기 하나의 표: 화면의 내보내기(formHtml)와 같은 머리글·칸 배치 */
const table = (p: Plan, s: Semester, std: Map<string, Standard>) => {
  const cols = p.columns.filter((c) => !p.hidden.includes(c));
  const widths = fitWidths(cols.flatMap((c) => COL_WIDTH[c]), TABLE_W);
  const cells: Cell[] = [];
  // 머리글: 칸이 차지한 자리를 피해 왼쪽부터 채운다
  const head = headRows(cols);
  const taken = head.map(() => new Array(widths.length).fill(false));
  head.forEach((row, r) => {
    let c = 0;
    for (const h of row) {
      while (taken[r][c]) c++;
      cells.push({ r, c, rs: h.rowSpan, cs: h.colSpan, text: h.label, head: true });
      for (let i = r; i < r + h.rowSpan; i++) for (let j = c; j < c + h.colSpan; j++) taken[i][j] = true;
      c += h.colSpan;
    }
  });
  let r = head.length;
  for (const b of p.blocks[s]) {
    const n = cols.includes('level') ? b.levels.length : 1;
    let c = 0;
    for (const col of cols) {
      if (col === 'level') {
        b.levels.forEach((l, i) => {
          cells.push({ r: r + i, c, rs: 1, cs: 1, text: l.label, center: true, bold: true });
          cells.push({ r: r + i, c: c + 1, rs: 1, cs: 1, text: l.text });
        });
        c += 2;
      } else {
        cells.push({ r, c, rs: n, cs: 1, text: cellText(b, col, std), center: col === 'month' || col === 'unit', bold: col === 'month' });
        c += 1;
      }
    }
    r += n;
  }
  return tbl(Array.from({ length: r }, (_, i) => cells.filter((x) => x.r === i).sort((a, b) => a.c - b.c)), widths);
};

/** 내보낼 학기: 지금 학기와, 내용이 있는 다른 학기 */
export const hwpxSemesters = (p: Plan) => SEMESTERS.filter((s) => s === p.semester || p.blocks[s].some((b) => !isBlank(b)));

/** 틀의 첫 문단(쪽 설정)은 그대로 두고 방향과 여백만 바꾼다 */
const opening = (wide: boolean, side: number, edge = 1417) => {
  const cut = sectionXml.indexOf('</hp:ctrl></hp:run>') + '</hp:ctrl></hp:run>'.length;
  return sectionXml.slice(0, cut)
    .replace(/landscape="NARROWLY"/, `landscape="${wide ? 'NARROWLY' : 'WIDELY'}"`)
    .replace(/<hp:margin header="\d+" footer="\d+" gutter="0" left="\d+" right="\d+" top="\d+" bottom="\d+"\/>/,
      `<hp:margin header="${edge}" footer="${edge}" gutter="0" left="${side}" right="${side}" top="${side}" bottom="${side}"/>`);
};

const section = (p: Plan, std: Map<string, Standard>) => {
  const start = opening(true, SIDE);
  const body = hwpxSemesters(p).map((s, i) => {
    const title = `<hp:run charPrIDRef="${CH.title}"><hp:t>${esc(planTitle(p, s))}</hp:t></hp:run>`;
    const first = i === 0
      ? `${start}${title}</hp:p>`
      : `<hp:p id="0" paraPrIDRef="${PA.left}" styleIDRef="0" pageBreak="1" columnBreak="0" merged="0">${title}</hp:p>`;
    return first + para(p.classLabel, CH.bold, PA.right) + table(p, s, std);
  }).join('');
  return `${body}</hs:sec>`;
};

/** 한글에서 열리는 hwpx 파일 */
const file = (title: string, sectionBody: string) => {
  const hpf = contentHpf.replace(/<opf:title>.*?<\/opf:title>/, `<opf:title>${esc(title)}</opf:title>`)
    .replace(/(<opf:meta name="(?:creator|lastsaveby)" content="text">)[^<]*(<\/opf:meta>)/g, '$1$2');
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    mimetype: [strToU8('application/hwp+zip'), { level: 0 }], // 맨 앞, 압축하지 않음
    'version.xml': [strToU8(versionXml), { level: 6 }],
    'Contents/header.xml': [strToU8(header()), { level: 6 }],
    'Contents/section0.xml': [strToU8(sectionBody), { level: 6 }],
    'Preview/PrvText.txt': [strToU8(title), { level: 6 }],
    'settings.xml': [strToU8(settingsXml), { level: 6 }],
    'META-INF/container.rdf': [strToU8(containerRdf), { level: 6 }],
    'Contents/content.hpf': [strToU8(hpf), { level: 6 }],
    'META-INF/container.xml': [strToU8(containerXml), { level: 6 }],
    'META-INF/manifest.xml': [strToU8(manifestXml), { level: 6 }],
  };
  return zipSync(files);
};
export const planHwpx = (p: Plan, std: Map<string, Standard>) => file(planTitle(p, p.semester), section(p, std));

const MM = 283.46, PAPER_SIDE = 4252, PAPER_W = 59528 - PAPER_SIDE * 2 - 300; // 세로 A4, 여백 15mm
const SHEET_SIDE = 3402; // 월중행사표 여백 12mm
/** 종이(paper.ts)를 A4 한글 파일로. sheet는 월중행사표(좁은 여백, 가로나 세로) */
export const paperHwpx = (title: string, parts: Part[], sheet?: 'wide' | 'tall') => {
  const width = sheet ? (sheet === 'wide' ? PAGE_W : 59528) - SHEET_SIDE * 2 - 300 : PAPER_W;
  let brk = false, body = `${sheet ? opening(sheet === 'wide', SHEET_SIDE, 0) : opening(false, PAPER_SIDE)}<hp:run charPrIDRef="${CH.body}"/></hp:p>`;
  for (const x of parts) {
    if ('page' in x) { brk = true; continue; }
    if ('p' in x) {
      x.p.split('\n').forEach((line, i) => { body += para(line, lookId(x.look ?? 'body'), PA[x.align ?? 'left'], brk && !i); });
    } else {
      if (brk) body += para('', CH.body, PA.left, true);
      body += tbl(rowsOf(x.cells).map((row) => row.map((c) => ({ ...c, rs: c.rs ?? 1, cs: c.cs ?? 1, cp: lookId(c.look ?? (c.head ? 'bold' : 'body')), h: Math.round((c.h || (c.tight ? 4 : 7)) * MM) }))), fitWidths(x.widths, width), x.cells.some((c) => c.bare));
    }
    brk = false;
  }
  return file(title, `${body}</hs:sec>`);
};
