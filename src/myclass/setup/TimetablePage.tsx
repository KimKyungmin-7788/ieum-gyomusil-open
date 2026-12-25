import type { ReactNode } from 'react';
import { DAYS, subjectsOf, type Setup } from '../setup';

interface P { setup: Setup; update: (f: (s: Setup) => Setup) => void; suggestions: string[]; importer?: ReactNode }

export function TimetablePage({ setup, update, suggestions, importer }: P) {
  const { periods, cells } = setup.timetable;
  const setTt = (patch: Partial<Setup['timetable']>) => update((s) => ({ ...s, timetable: { ...s.timetable, ...patch } }));
  const counts = subjectsOf(setup).map((s) => [s, Object.entries(cells).filter(([k, v]) => v.trim() === s && Number(k.split('-')[1]) <= periods).length] as const);
  const total = counts.reduce((n, [, c]) => n + c, 0);

  return (
    <main className="mc-main step setup">
      <div className="sec-head"><h1>시간표</h1>{importer}</div>
      <p className="lead">요일과 교시마다 내가 가르치는 교과를 적어요. 여기에 적은 대로 교과별 시수를 세요.</p>

      <section className="mc-section">
        <div className="sec-head">
          <h2>주간 시간표</h2>
          <label className="stepper">하루 교시 수
            <button className="mc-btn tiny" aria-label="교시 줄이기" disabled={periods <= 4} onClick={() => setTt({ periods: periods - 1 })}>−</button>
            <b>{periods}</b>
            <button className="mc-btn tiny" aria-label="교시 늘리기" disabled={periods >= 8} onClick={() => setTt({ periods: periods + 1 })}>+</button>
          </label>
        </div>
        <div className="scroll-x">
          <table className="grid tt">
            <thead><tr><th />{DAYS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: periods }, (_, p) => (
                <tr key={p}>
                  <th>{p + 1}교시</th>
                  {DAYS.map((d, i) => {
                    const k = `${i + 1}-${p + 1}`;
                    return (
                      <td key={k}>
                        <input className="mc-input" list="subjects" aria-label={`${d}요일 ${p + 1}교시`} value={cells[k] ?? ''}
                          onChange={(e) => setTt({ cells: { ...cells, [k]: e.target.value } })} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <datalist id="subjects">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        <p className="mc-hint">내가 가르치지 않는 시간은 비워 두세요. 교과 이름은 연간계획의 교과 이름과 같게 적어야 서로 이어져요.</p>
      </section>

      <section className="mc-section">
        <h2>주당 시수 <small>모두 {total}시간</small></h2>
        {counts.length === 0
          ? <p className="mc-empty">시간표를 채우면 교과별 주당 시수가 나와요.</p>
          : <div className="chips">{counts.map(([s, n]) => <span key={s} className="count-chip"><b>{s}</b> {n}</span>)}</div>}
      </section>
    </main>
  );
}
