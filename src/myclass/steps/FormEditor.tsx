// 연간교육계획 편집 화면. 화면은 한 줄 머리글의 표로 보여 주고, 복사·인쇄는 formHtml이 학교 양식 모양으로 만든다
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import { loadLessons, type Achievement, type Index, type Standard, type Unit } from '../data';
import {
  COL_WIDTH, SEMESTERS, addCode, addLine, canFill, colName, fillBlock, formHtml, formRows, isBlank,
  draftContents, monthLabel, moveColumns, newBlock, partsOf, planTitle, removeCode, toCsv, toTsv, unitLabel, unitTopics, unitsInBlock,
  type Block, type ColumnKey, type LineCol, type Plan, type Topic,
} from '../plan';
import { Panel } from './Panel';
import { AiSettings } from './AiSettings';
import { getKey } from '../ai';
import { planHwpx } from '../hwpx';

export interface Active { id: string; col: ColumnKey; lv: number }
export type Drag = { type: 'std'; code: string; from?: string } | { type: 'line'; col: LineCol; line: string } | { type: 'col'; key: ColumnKey };
interface P { ix: Index; plan: Plan; update: (f: (p: Plan) => Plan) => void; ach: Map<string, Achievement> | null; stdMap: Map<string, Standard>; names: string[] }

const loadTopics = async (u: Unit) => unitTopics(u, await loadLessons(u.unitId));

/** 글 길이에 맞춰 늘어나는 칸 */
function AutoText({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder?: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const e = ref.current; if (!e) return; e.style.height = '0'; e.style.height = `${e.scrollHeight}px`; };
  useLayoutEffect(fit);
  // 칸 너비가 바뀌거나 글꼴이 늦게 뜨면 줄 수가 달라진다
  useEffect(() => {
    let w = 0;
    const ro = new ResizeObserver(([x]) => { if (x.contentRect.width !== w) { w = x.contentRect.width; fit(); } });
    ro.observe(ref.current!);
    document.fonts.ready.then(fit);
    return () => ro.disconnect();
  }, []);
  return <textarea ref={ref} rows={1} className="cell-text" value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} />;
}

export function FormEditor({ ix, plan, update, ach, stdMap, names }: P) {
  const sem = plan.semester;
  const blocks = plan.blocks[sem];
  const cols = plan.columns.filter((c) => !plan.hidden.includes(c));
  const [active, setActive] = useState<Active>({ id: blocks[0]?.id, col: 'standard', lv: 0 });
  const [over, setOver] = useState('');
  const [msg, setMsg] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const drag = useRef<Drag | null>(null);
  const cur = blocks.find((b) => b.id === active.id) ?? blocks[0];
  const units = ix.units.filter((u) => u.subject === plan.subject);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  // 표에 적힌 단원들의 차시 활동과 출처
  const [topics, setTopics] = useState<Record<string, Topic[]>>({});
  const inUse = units.filter((u) => blocks.some((b) => unitsInBlock([u], b).length));
  useEffect(() => {
    if (ix.noLessons) return;
    for (const u of inUse) if (!topics[u.unitId]) loadTopics(u).then((t) => setTopics((o) => ({ ...o, [u.unitId]: t }))).catch(() => {});
  }, [inUse.map((u) => u.unitId).join()]);

  const setBlocks = (f: (bs: Block[]) => Block[]) => update((p) => ({ ...p, blocks: { ...p.blocks, [sem]: f(p.blocks[sem]) } }));
  const setBlock = (id: string, f: (b: Block) => Block) => setBlocks((bs) => bs.map((b) => (b.id === id ? f(b) : b)));
  const setLevel = (id: string, i: number, patch: Partial<Block['levels'][number]>) =>
    setBlock(id, (b) => ({ ...b, levels: b.levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const takeOut = (id: string, code: string) => setBlock(id, (b) => removeCode(ix, b, code, ach?.get(code)));

  // ── 행 ──
  const addRow = (afterId?: string) => {
    const nb = newBlock();
    setBlocks((bs) => {
      const i = afterId ? bs.findIndex((b) => b.id === afterId) + 1 : bs.length;
      return [...bs.slice(0, i), nb, ...bs.slice(i)];
    });
    setActive({ id: nb.id, col: 'month', lv: 0 });
  };
  const moveRow = (id: string, d: -1 | 1) => setBlocks((bs) => {
    const a = [...bs], i = a.findIndex((b) => b.id === id), j = i + d;
    if (j < 0 || j >= a.length) return bs;
    [a[i], a[j]] = [a[j], a[i]];
    return a;
  });
  const deleteRow = (b: Block) => {
    if (!isBlank(b) && !confirm(`${monthLabel(b)} 행에 쓴 내용이 지워져요. 지울까요?`)) return;
    setBlocks((bs) => bs.filter((x) => x.id !== b.id));
  };

  // ── 열 ──
  const shiftCol = (c: ColumnKey, d: -1 | 1) => update((p) => ({ ...p, columns: moveColumns(p.columns, [c], cols[cols.indexOf(c) + d]) }));

  // ── 끌어 놓기 ──
  const start = (d: Drag) => (e: DragEvent) => {
    e.stopPropagation();
    drag.current = d;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
  };
  const end = () => { drag.current = null; setOver(''); };
  const dropOnRow = (id: string) => (e: DragEvent) => {
    const d = drag.current;
    if (!d || d.type === 'col') return;
    e.preventDefault();
    if (d.type === 'line') {
      setBlock(id, (b) => ({ ...b, [d.col]: addLine(b[d.col], d.line) }));
      setActive({ id, col: d.col, lv: 0 });
    } else if (d.from !== id) {
      if (d.from) takeOut(d.from, d.code);
      setBlock(id, (b) => addCode(ix, b, d.code));
      setActive({ id, col: 'standard', lv: 0 });
    }
    end();
  };
  const overRow = (id: string) => (e: DragEvent) => {
    if (!drag.current || drag.current.type === 'col') return;
    e.preventDefault();
    if (over !== id) setOver(id);
  };
  // 들어온 순간(dragenter)에도 허락해야 빠르게 끌어 놓아도 놓인다
  const overCol = (c: ColumnKey) => (e: DragEvent) => {
    if (drag.current?.type !== 'col') return;
    e.preventDefault();
    setOver(`col:${c}`);
  };
  const dropOnCol = (c: ColumnKey) => (e: DragEvent) => {
    const d = drag.current;
    if (d?.type !== 'col') return;
    e.preventDefault();
    update((p) => ({ ...p, columns: moveColumns(p.columns, [d.key], c) }));
    end();
  };

  // ── 초안·내보내기 ──
  const fillable = blocks.filter((b) => canFill(b, ach, ix.noLessons));
  const fill = async () => {
    const need = new Map((ix.noLessons ? [] : fillable).flatMap((b) => unitsInBlock(units, b)).map((u) => [u.unitId, u]));
    const lines = new Map<string, string[]>();
    await Promise.all([...need.values()].map((u) => loadTopics(u).then((t) => lines.set(unitLabel(u), t.map((x) => x.line))).catch(() => {})));
    const ids = new Set(fillable.map((b) => b.id));
    update((p) => {
      const used = new Set(Object.values(p.blocks).flat().flatMap((b) => b.content.split('\n').flatMap(partsOf)));
      const contents = draftContents(p.blocks[sem].filter((b) => ids.has(b.id) && !b.content.trim()), lines, used, p.groups);
      const next = p.blocks[sem].map((b) => (ids.has(b.id) ? fillBlock(b, ach, contents.get(b.id) ?? '') : b));
      return { ...p, blocks: { ...p.blocks, [sem]: next } };
    });
    setMsg('초안을 만들었어요. 칸을 눌러 다듬어 주세요.');
  };
  const copy = async () => {
    const html = formHtml(plan, sem, stdMap);
    const done = `${sem} 양식을 복사했어요. 한글이나 엑셀에서 Ctrl+V 하세요.`;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([toTsv(formRows(plan, sem, stdMap))], { type: 'text/plain' }),
      })]);
      setMsg(done);
    } catch {
      // 클립보드 권한이 없는 브라우저: 화면 밖에 표를 그려 선택한 뒤 복사
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px';
      box.innerHTML = html;
      document.body.appendChild(box);
      const range = document.createRange(); range.selectNodeContents(box);
      const s = window.getSelection()!; s.removeAllRanges(); s.addRange(range);
      const ok = document.execCommand('copy');
      s.removeAllRanges(); box.remove();
      setMsg(ok ? done : '복사하지 못했어요. 인쇄·PDF나 CSV를 써 주세요.');
    }
  };
  const hwpx = () => {
    const url = URL.createObjectURL(new Blob([planHwpx(plan, stdMap)], { type: 'application/hwp+zip' }));
    const a = document.createElement('a'); a.href = url; a.download = `${planTitle(plan, sem)}.hwpx`; a.click(); URL.revokeObjectURL(url);
    setMsg('한글 파일(hwpx)을 내려받았어요.');
  };
  const csv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(formRows(plan, sem, stdMap))], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `${planTitle(plan, sem)}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  // 주 버튼은 하나: 성취기준 넣기 → 초안 만들기 → 양식 복사
  const started = blocks.some((b) => b.codes.length);
  const step = !started ? 0 : fillable.length ? 1 : 2;
  const pickStd = () => { if (!cur) return; setActive({ id: cur.id, col: 'standard', lv: 0 }); setTimeout(() => document.querySelector<HTMLInputElement>('#std-q')?.focus()); };
  const cta = step === 0 ? { label: `+ ${cur ? monthLabel(cur) : ''}에 성취기준 넣기`, run: pickStd }
    : step === 1 ? { label: `초안 만들기 (${fillable.length}행)`, run: fill } : { label: '양식 복사하기', run: copy };
  const STEPS = [
    { t: '성취기준 고르기', d: '달마다 가르칠 성취기준만 넣어요' },
    { t: '초안 만들기', d: ix.noLessons ? '성취수준·평가방법이 자동으로 채워져요' : '성취수준·평가방법·교수 학습 내용이 자동으로 채워져요' },
    { t: '다듬고 복사하기', d: '칸을 눌러 고친 뒤 한글·엑셀에 붙여요' },
  ];

  // ── 칸 ──
  const isOn = (b: Block, c: ColumnKey, lv = 0) => cur?.id === b.id && active.col === c && (c !== 'level' || active.lv === lv);
  const cellProps = (b: Block, c: ColumnKey, lv = 0) => ({
    className: `c-${c} ${isOn(b, c, lv) ? 'on' : ''}`,
    onFocus: () => { if (!isOn(b, c, lv)) setActive({ id: b.id, col: c, lv }); },
    onClick: (e: MouseEvent<HTMLElement>) => {
      setActive({ id: b.id, col: c, lv });
      if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('textarea')?.focus();
    },
  });
  const cell = (b: Block, c: ColumnKey, i: number): ReactNode => {
    if (c === 'level') {
      const l = b.levels[i];
      return (
        <Fragment key={c}>
          <td className="c-lv"><AutoText label="수준 이름" value={l.label} onChange={(v) => setLevel(b.id, i, { label: v })} /></td>
          <td {...cellProps(b, c, i)}><AutoText label={`${monthLabel(b)} ${l.label} 성취수준`} value={l.text} placeholder="+ 추가" onChange={(v) => setLevel(b.id, i, { text: v })} /></td>
        </Fragment>
      );
    }
    if (i) return null;
    const rowSpan = cols.includes('level') ? b.levels.length : 1;
    if (c === 'standard') {
      return (
        <td key={c} rowSpan={rowSpan} {...cellProps(b, c)}>
          {b.codes.map((code) => (
            <div key={code} className="std-chip" draggable onDragStart={start({ type: 'std', code, from: b.id })} onDragEnd={end} title="끌어서 다른 달로 옮길 수 있어요">
              <b>{code}</b>
              <button className="x" aria-label={`${code} 빼기`} onClick={(e) => { e.stopPropagation(); takeOut(b.id, code); }}>✕</button>
              <div>{stdMap.get(code)?.statement}</div>
            </div>
          ))}
          <button className="add-in" aria-label={`${monthLabel(b)} 성취기준 추가`}>+ 추가</button>
        </td>
      );
    }
    return (
      <td key={c} rowSpan={rowSpan} {...cellProps(b, c)}>
        <AutoText label={c === 'month' ? '월' : `${monthLabel(b)} ${colName(c)}`} value={b[c]} placeholder={c === 'month' ? '월' : '+ 추가'} onChange={(v) => setBlock(b.id, (x) => ({ ...x, [c]: v }))} />
      </td>
    );
  };

  return (
    <>
      <main className="mc-main wide">
        <div className="doc-head">
          <input className="t-title" aria-label="양식 제목" value={plan.titles[sem]} placeholder={planTitle({ ...plan, titles: { '1학기': '', '2학기': '' } }, sem)}
            onChange={(e) => update((p) => ({ ...p, titles: { ...p.titles, [sem]: e.target.value } }))} />
          <input className="t-class" aria-label="학교·학년·반" value={plan.classLabel} placeholder="학교·학년·반 쓰기" onChange={(e) => update((p) => ({ ...p, classLabel: e.target.value }))} />
          <button className={`ai-link ${getKey() ? 'on' : ''}`} onClick={() => setAiOpen(true)}>{getKey() ? '● AI 연결됨' : 'AI 연결'}</button>
          <div className="mc-seg" role="tablist">
            {SEMESTERS.map((s) => (
              <button key={s} role="tab" aria-selected={s === sem} className={s === sem ? 'on' : ''}
                onClick={() => { update((p) => ({ ...p, semester: s })); setActive({ id: plan.blocks[s][0]?.id, col: 'standard', lv: 0 }); }}>{s}</button>
            ))}
          </div>
        </div>
        {plan.hidden.length > 0 && (
          <div className="hidden-cols">숨긴 열 {plan.hidden.map((c) => (
            <button key={c} className="mc-chip" onClick={() => update((p) => ({ ...p, hidden: p.hidden.filter((x) => x !== c) }))}>+ {colName(c)}</button>
          ))}</div>
        )}

        <ol className="flow" aria-label="만드는 순서">
          {STEPS.map((x, i) => (
            <li key={i} className={i === step ? 'now' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <button disabled={i === 1 && !fillable.length} onClick={[pickStd, fill, copy][i]}>
                <span className="no">{i < step ? '✓' : i + 1}</span><span><b>{x.t}</b><small>{x.d}</small></span>
              </button>
            </li>
          ))}
        </ol>

        <div className="desk">
          <div className="sheet">
            <p className="col-hint"><span className="col-tab">열 제목</span>을 끌어 열 순서를 바꿔요</p>
            <table className="form">
              <colgroup>{cols.flatMap((c) => COL_WIDTH[c].map((w, i) => <col key={c + i} style={{ width: `${w}%` }} />))}</colgroup>
              <thead>
                <tr>
                  {cols.map((c, i) => (
                    <th key={c} colSpan={COL_WIDTH[c].length} draggable title="끌어서 옮기기"
                      className={`col-h ${over === `col:${c}` ? 'drop' : ''}`}
                      onDragStart={start({ type: 'col', key: c })} onDragEnd={end} onDrop={dropOnCol(c)}
                      onDragEnter={overCol(c)} onDragOver={overCol(c)}>
                      <span className="col-tab">{colName(c)}</span>
                      <span className="col-tools">
                        <button aria-label={`${colName(c)} 왼쪽으로`} title="왼쪽으로" disabled={i === 0} onClick={() => shiftCol(c, -1)}>←</button>
                        <button aria-label={`${colName(c)} 오른쪽으로`} title="오른쪽으로" disabled={i === cols.length - 1} onClick={() => shiftCol(c, 1)}>→</button>
                        <button aria-label={`${colName(c)} 숨기기`} title="이 열 숨기기" disabled={cols.length === 1} onClick={() => update((p) => ({ ...p, hidden: [...p.hidden, c] }))}>숨김</button>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              {blocks.map((b) => (
                <tbody key={b.id} className={`${over === b.id ? 'drop' : ''} ${cur?.id === b.id ? 'cur' : ''}`} onDragEnter={overRow(b.id)} onDragOver={overRow(b.id)} onDrop={dropOnRow(b.id)}>
                  {(cols.includes('level') ? b.levels : [0]).map((_, i) => <tr key={i}>{cols.map((c) => cell(b, c, i))}</tr>)}
                </tbody>
              ))}
            </table>
            <button className="add-row" onClick={() => addRow()}>+ 행 추가</button>
          </div>

          {cur && (
            <Panel ix={ix} plan={plan} ach={ach} stdMap={stdMap} units={units} block={cur} active={active} setActive={setActive}
              topics={topics} groups={plan.groups} setGroups={(n) => update((p) => ({ ...p, groups: n }))} names={names} openAi={() => setAiOpen(true)} setBlock={(f) => setBlock(cur.id, f)} setBlocks={setBlocks} takeOut={(code) => takeOut(cur.id, code)} start={start} end={end}
              rowTools={{ first: blocks[0] === cur, last: blocks[blocks.length - 1] === cur, up: () => moveRow(cur.id, -1), down: () => moveRow(cur.id, 1), add: () => addRow(cur.id), del: () => deleteRow(cur) }} />
          )}
        </div>
      </main>

      <footer className="cta-bar">
        <div className="cta-inner wide">
          <span className="cta-msg"><span className="mc-toast" role="status">{msg}</span>{!msg && <span className="mc-hint">{step === 1 ? '성취기준을 넣은 행의 빈 칸만 채워요. 이미 쓴 칸은 그대로 둬요.' : '칸을 누르면 넣을 재료가 나와요.'}</span>}</span>
          <div className="cta-right">
            <button className="mc-btn ghost" onClick={hwpx}>한글(hwpx)</button>
            <button className="mc-btn ghost" onClick={csv}>CSV</button>
            <button className="mc-btn ghost" onClick={() => window.print()}>인쇄·PDF</button>
            {cta.run !== copy && <button className="mc-btn ghost" onClick={copy}>양식 복사</button>}
            <button className="mc-btn big primary" onClick={cta.run}>{cta.label}</button>
          </div>
        </div>
      </footer>

      {aiOpen && <AiSettings close={() => setAiOpen(false)} />}

      <div className="print-only">
        {SEMESTERS.filter((s) => s === sem || plan.blocks[s].some((b) => !isBlank(b))).map((s) => (
          <div key={s} className="print-page" dangerouslySetInnerHTML={{ __html: formHtml(plan, s, stdMap) }} />
        ))}
      </div>
    </>
  );
}
