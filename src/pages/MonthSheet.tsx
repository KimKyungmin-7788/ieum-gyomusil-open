import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconDownload, IconExport } from '../components/Icons';
import { useToast } from '../components/Toast';
import { fitSheet, PAGE, sheetTitle, type Shape, type SheetData } from '../lib/monthSheet';
import { paperHtml, saveFile } from '../myclass/paper';
import { Dialog } from './TimetableDialogs';

const SHAPE_KEY = 'ieum.monthSheet';
const SHAPES: [Shape, string][] = [['calendar', '달력형'], ['list', '목록형']];

// 월중행사표: 모양과 넣을 일정을 고르고, 보이는 그대로 인쇄하거나 한글 파일로 받는다.
export function MonthSheet({ data, schedule, names, hidden, holidayFail, onClose }: { data: SheetData; schedule: string; names: string[]; hidden: string[]; holidayFail: boolean; onClose: () => void }) {
  const toast = useToast();
  const [shape, setShape] = useState<Shape>(() => (localStorage.getItem(SHAPE_KEY) === 'list' ? 'list' : 'calendar'));
  const [off, setOff] = useState(hidden);
  const [fontsReady, setFontsReady] = useState(false);
  const [zoom, setZoom] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 글꼴이 바뀌면 줄 수도 바뀌므로 다 불러온 뒤에 크기를 잰다
    document.fonts.ready.then(() => setFontsReady(true));
  }, []);
  useEffect(() => {
    const el = view.current!;
    const watch = new ResizeObserver(([e]) => setZoom(Math.min(1, e.contentRect.width / (((PAGE[shape].w + 24) * 96) / 25.4))));
    watch.observe(el);
    return () => watch.disconnect();
  }, [shape]);

  const picked = useMemo<SheetData>(
    () => ({ ...data, bands: off.includes(schedule) ? [] : data.bands, events: data.events.filter((e) => !off.includes(e.dept)) }),
    [data, off, schedule],
  );
  const { parts, onePage } = useMemo(() => fitSheet(picked, shape), [picked, shape, fontsReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const html = useMemo(() => ({ __html: paperHtml(parts) }), [parts]);

  function print() {
    document.body.classList.add('printing-sheet');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-sheet'), { once: true });
    window.print();
  }
  async function hwpx() {
    try {
      const { paperHwpx } = await import('../myclass/hwpx');
      saveFile(paperHwpx(sheetTitle(data), parts, shape === 'calendar' ? 'wide' : 'tall') as Uint8Array<ArrayBuffer>, 'application/hwp+zip', `${sheetTitle(data)}.hwpx`);
    } catch {
      toast('한글 파일을 만들지 못했습니다.');
    }
  }

  return (
    <Dialog
      title="월중행사표"
      className="ms-dialog"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={hwpx}>
            <IconDownload size={18} /> 한글 파일
          </button>
          <button type="button" className="btn btn-primary event-save" onClick={print}>
            <IconExport size={18} /> 인쇄
          </button>
        </>
      }
    >
      <div className="ms-tools">
        <div className="seg" role="group" aria-label="표 모양">
          {SHAPES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={shape === id ? 'on' : ''}
              aria-pressed={shape === id}
              onClick={() => {
                setShape(id);
                localStorage.setItem(SHAPE_KEY, id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="sc-courses" role="group" aria-label="넣을 일정">
          {names.map((n) => (
            <label key={n}>
              <input type="checkbox" checked={!off.includes(n)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== n) : [...off, n])} />
              {n}
            </label>
          ))}
        </div>
      </div>
      {holidayFail && <p className="hint">나이스에서 공휴일을 불러오지 못해 표에 빠진 공휴일이 있을 수 있습니다.</p>}
      {!onePage && <p className="hint">행사가 많아 두 장 이상으로 나옵니다.</p>}
      <div className="ms-view" ref={view}>
        <div className={`ms-paper ms-${shape}`} style={{ zoom: zoom || 0.1 }} dangerouslySetInnerHTML={html} />
      </div>
      <p className="hint">PDF로 받으려면 인쇄 창에서 'PDF로 저장'을 고릅니다.</p>
      {createPortal(<div className={`ms-print ms-${shape}`} dangerouslySetInnerHTML={html} />, document.body)}
    </Dialog>
  );
}
