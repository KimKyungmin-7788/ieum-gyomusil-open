// PDF에서 글자 읽기(Mozilla PDF.js, Apache-2.0). 매뉴얼을 넣을 때만 내려받는다.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { joinLines, ManualFileError, type PdfLine } from './manualFile';

GlobalWorkerOptions.workerSrc = workerUrl;

// 글꼴을 넣지 않은 한글 PDF에 필요한 글자표. 한국어 것만 우리 사이트에서 내려받는다.
const CMAPS = import.meta.glob<string>('../../node_modules/pdfjs-dist/cmaps/{KSC,UniKS,Adobe-Korea1}*.bcmap', { query: '?url&no-inline', import: 'default', eager: true });
class KoreanMaps {
  async fetch({ filename }: { kind: string; filename: string }) {
    const url = Object.entries(CMAPS).find(([path]) => path.endsWith(`/${filename}`))?.[1];
    if (!url) throw new Error(`없는 글자표: ${filename}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`글자표를 받지 못함: ${filename}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

export async function pdfTexts(data: Uint8Array, max: number): Promise<string[]> {
  const task = getDocument({ data, BinaryDataFactory: KoreanMaps, cMapUrl: '/', cMapPacked: true, useWorkerFetch: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > max) throw new ManualFileError(`${max}쪽이 넘는 파일입니다. 나누어 넣어 주세요.`);
    const out: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      const lines: PdfLine[] = [];
      let line: PdfLine | null = null;
      const end = () => {
        if (line?.text.trim()) lines.push({ ...line, text: line.text.trim() });
        line = null;
      };
      for (const it of items) {
        if (!('str' in it)) continue;
        if (it.str.trim()) {
          line ??= { text: '', y: it.transform[5], right: 0, size: it.height };
          line.right = Math.max(line.right, it.transform[4] + it.width);
        }
        if (line) line.text += it.str;
        if (it.hasEOL) end();
      }
      end();
      out.push(joinLines(lines));
      page.cleanup();
    }
    return out;
  } finally {
    await task.destroy();
  }
}
