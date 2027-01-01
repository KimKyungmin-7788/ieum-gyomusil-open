// 매뉴얼 파일(PDF, hwpx)에서 글만 읽는다. 파일은 브라우저 안에서만 열고 어디에도 올리지 않는다.
import { strFromU8, unzipSync } from 'fflate';
import type { ManualPage } from './manualFind';

export const MAX_FILE = 50 * 1024 * 1024;
export const MAX_PAGES = 500;
/** kind가 hwpx면 쪽 번호가 원본과 조금 다를 수 있다. blank는 글자가 없는 쪽 */
export type ReadFile = { name: string; kind: 'pdf' | 'hwpx'; pages: ManualPage[]; blank: number[] };

/** 글자 없는 파일, 잠긴 파일처럼 읽지 못한 이유를 담아 던진다 */
export class ManualFileError extends Error {}

const clean = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00a0\u200b\ufeff\ue000-\uf8ff\ufffd]/g, ' ') // eslint-disable-line no-control-regex
    .split('\n')
    .map((l) => l.replace(/ {2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

export async function readManualFile(file: File): Promise<ReadFile> {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'hwp') throw new ManualFileError('hwp 파일은 읽지 못합니다. 한글에서 hwpx나 PDF로 저장한 뒤 넣어 주세요.');
  if (ext !== 'pdf' && ext !== 'hwpx') throw new ManualFileError('PDF나 hwpx 파일을 골라 주세요.');
  if (file.size > MAX_FILE) throw new ManualFileError('50MB가 넘는 파일입니다. 나누어 넣어 주세요.');
  const data = new Uint8Array(await file.arrayBuffer());
  const texts = ext === 'pdf' ? await readPdf(data) : readHwpx(data);
  if (texts.length > MAX_PAGES) throw new ManualFileError(`${MAX_PAGES}쪽이 넘는 파일입니다. 나누어 넣어 주세요.`);
  const all = texts.map((t, i) => ({ n: i + 1, t: clean(t) }));
  const pages = all.filter((p) => p.t);
  // 스캔한 파일은 쪽마다 글자가 없거나 쪽 번호만 있다
  if (pages.reduce((sum, p) => sum + p.t.length, 0) < 10 * all.length)
    throw new ManualFileError(ext === 'pdf' ? '글자가 거의 없는 PDF입니다. 스캔한 파일은 읽지 못합니다. 원본 한글 파일을 hwpx나 PDF로 저장해 넣어 주세요.' : '글자가 거의 없는 파일입니다.');
  return { name: file.name, kind: ext, pages, blank: all.filter((p) => !p.t).map((p) => p.n) };
}

async function readPdf(data: Uint8Array): Promise<string[]> {
  const { pdfTexts } = await import('./manualPdf');
  try {
    return await pdfTexts(data, MAX_PAGES);
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new ManualFileError('비밀번호가 걸린 PDF입니다. 비밀번호를 푼 뒤 넣어 주세요.');
    if ((e as Error).name === 'InvalidPDFException') throw new ManualFileError('PDF 파일이 손상되어 열지 못했습니다.');
    throw e;
  }
}

/** 새 문단으로 보이는 줄 머리: 번호, 글머리표 */
const HEAD = /^([0-9]{1,2}[.)]|[가-하][.)]|\([0-9가-하]{1,2}\)|[①-⑳]|제\s?\d+\s?[조장절]|[-–•·○◦●□■◇◆▶▷※*])/;
export type PdfLine = { text: string; y: number; right: number; size: number };

/** PDF는 줄만 있고 문단이 없다. 줄 사이가 벌어지거나, 앞줄이 짧게 끝났거나, 번호로 시작하거나, 300자가 넘어 문장이 끝나면 새 문단으로 본다. */
export function joinLines(lines: PdfLine[]) {
  const edge = Math.max(0, ...lines.map((l) => l.right));
  let out = '';
  lines.forEach((l, i) => {
    const prev = lines[i - 1];
    const next = !prev || HEAD.test(l.text) || Math.abs(prev.y - l.y) > Math.max(prev.size, l.size) * 2.1 || prev.right < edge * 0.85 || Math.abs(prev.size - l.size) > 1.5 || (out.length - out.lastIndexOf('\n') > 300 && /[.?!]$/.test(prev.text));
    out += (i ? (next ? '\n' : ' ') : '') + l.text;
  });
  return out;
}

const SKIP = new Set(['header', 'footer', 'hiddenComment', 'fieldBegin']);
const LONG = 4000; // 한 쪽에 들어갈 수 없는 길이

/** 한글 파일은 쪽 번호가 없다. 줄의 세로 자리가 위로 돌아가면 다음 쪽으로 센다. */
export function readHwpx(data: Uint8Array): string[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, { filter: (f) => /^Contents\/section\d+\.xml$/.test(f.name) && f.originalSize < 100_000_000 });
  } catch {
    throw new ManualFileError('hwpx 파일이 손상되어 열지 못했습니다.');
  }
  const names = Object.keys(files).sort((a, b) => parseInt(a.slice(16)) - parseInt(b.slice(16)));
  if (!names.length) throw new ManualFileError('hwpx 파일에서 본문을 찾지 못했습니다.');
  const pages = names.flatMap((name) => {
    const xml = strFromU8(files[name]);
    if (!xml.includes('<hs:sec')) throw new ManualFileError('암호가 걸렸거나 배포용으로 저장한 한글 파일입니다. 풀어서 다시 저장한 뒤 넣어 주세요.');
    return sectionPages(xml);
  });
  // 여러 쪽에 걸친 표나 줄 정보가 없는 파일은 한 쪽이 너무 길어지므로 나눈다
  return pages.flatMap((t) => (t.length > LONG ? split(t, 1500) : [t]));
}

function split(text: string, size: number) {
  const out: string[] = [''];
  for (const line of text.split('\n')) {
    if (out[out.length - 1].length > size) out.push('');
    out[out.length - 1] += `${line}\n`;
  }
  return out;
}

function sectionPages(xml: string): string[] {
  const pages = [''];
  // 표의 칸마다 글을 따로 모았다가 한 줄로 잇는다
  const boxes = [''];
  const rows: string[][] = [];
  let depth = 0, inText = 0, skip = 0, last = -1, breaks = false, segs: number[] = [];
  const add = (s: string) => void (boxes[boxes.length - 1] += s);
  for (const [, close, tag, attrs, self, text] of xml.matchAll(/<(\/?)(?:\w+:)?(\w+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (text !== undefined) {
      if (inText && !skip) add(plain(text));
    } else if (SKIP.has(tag)) {
      if (!self) skip += close ? -1 : 1;
    } else if (skip) {
      continue;
    } else if (tag === 't') {
      if (!self) inText += close ? -1 : 1;
    } else if (inText && (tag === 'lineBreak' || tag === 'tab' || tag === 'nbSpace' || tag === 'fwSpace')) {
      if (!close) add(tag === 'lineBreak' ? '\n' : ' ');
    } else if (tag === 'tr' && !self) {
      if (!close) rows.push([]);
      else {
        const cells = rows.pop()!.filter((c) => c.trim());
        add(`${cells.every((c) => c.length < 200) && cells.length > 1 ? cells.map((c) => c.trim().replace(/\s*\n\s*/g, ' ')).join(' | ') : cells.join('\n')}\n`);
      }
    } else if (tag === 'tc' && !self) {
      if (!close) boxes.push('');
      else rows[rows.length - 1]?.push(boxes.pop()!);
    } else if (tag === 'tbl' && !close) {
      add('\n');
    } else if (tag === 'lineseg' && depth === 1) {
      segs.push(Number(attrs.match(/vertpos="(-?\d+)"/)?.[1] ?? 0));
    } else if (tag === 'p' && !self) {
      if (!close) {
        if (!depth++) [breaks, segs] = [/pageBreak="1"/.test(attrs), []];
        continue;
      }
      add('\n');
      if (--depth) continue;
      if ((breaks || (segs.length && segs[0] < last)) && pages.some((p) => p.trim())) pages.push('');
      pages[pages.length - 1] += boxes[0];
      boxes[0] = '';
      segs.forEach((v, i) => i && v < segs[i - 1] && pages.push(''));
      if (segs.length) last = segs[segs.length - 1];
    }
  }
  return pages;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (name ? (NAMED[name] ?? all) : String.fromCodePoint(Math.min(0x10ffff, parseInt(hex ?? dec, hex ? 16 : 10)))));
