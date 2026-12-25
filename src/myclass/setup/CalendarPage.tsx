import type { ReactNode } from 'react';
import { classDays, dayInfo, defaultTerms, holidaysOf, iso, newId, toDate, type Off, type Setup, type Term } from '../setup';

interface P { setup: Setup; update: (f: (s: Setup) => Setup) => void; importer?: ReactNode }
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

export function CalendarPage({ setup, update, importer }: P) {
  const cal = setup.calendar, { year, terms, offs } = cal;
  const setCal = (patch: Partial<Setup['calendar']>) => update((s) => ({ ...s, calendar: { ...s.calendar, ...patch } }));
  const setTerm = (i: number, patch: Partial<Term>) => setCal({ terms: terms.map((t, j) => (j === i ? { ...t, ...patch } : t)) as [Term, Term] });
  const setOff = (id: string, patch: Partial<Off>) => setCal({ offs: offs.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  const days = [classDays(cal, 0), classDays(cal, 1)];
  /** 학기 중 평일에 걸린 공휴일 */
  const holidays = [year, year + 1].flatMap((y) => [...holidaysOf(y)]).filter(([d]) => dayInfo(cal, d).kind === 'holiday' && dayInfo(cal, d).term >= 0);
  const months = Array.from({ length: 12 }, (_, i) => new Date(year, 2 + i, 1));

  /** 달력에서 수업일을 누르면 쉬는 날로, 쉬는 날을 누르면 다시 수업일로 */
  const toggle = (date: string) => {
    const info = dayInfo(cal, date);
    if (info.kind === 'class') return setCal({ offs: [...offs, { id: newId(), from: date, to: date, name: '재량휴업일' }] });
    const o = offs.find((x) => x.from <= date && date <= (x.to || x.from));
    if (!o) return;
    if (o.from === (o.to || o.from) || confirm(`${short(o.from)}~${short(o.to)} ${o.name} 전체를 지울까요?`)) setCal({ offs: offs.filter((x) => x.id !== o.id) });
  };

  return (
    <main className="mc-main step setup">
      <div className="sec-head"><h1>학사일정</h1>{importer}</div>
      <p className="lead">학기와 수업 없는 날을 넣으면 수업할 수 있는 날을 세요. 공휴일은 자동으로 들어가요.</p>

      <section className="mc-section">
        <h2>학기</h2>
        <div className="inline-fields">
          <label>학년도
            <input className="mc-input" type="number" min={2020} max={2100} value={year}
              onChange={(e) => { const y = Number(e.target.value); if (y >= 2020 && y <= 2100) setCal({ year: y, terms: defaultTerms(y) }); }} />
          </label>
          {terms.map((t, i) => (
            <label key={i}>{i + 1}학기
              <span className="range">
                <input className="mc-input" type="date" aria-label={`${i + 1}학기 시작`} value={t.start} onChange={(e) => setTerm(i, { start: e.target.value })} />
                ~
                <input className="mc-input" type="date" aria-label={`${i + 1}학기 끝`} value={t.end} min={t.start} onChange={(e) => setTerm(i, { end: e.target.value })} />
              </span>
            </label>
          ))}
        </div>
        <p className="mc-hint">날짜는 임시로 넣어 둔 값이에요. 우리 학교의 개학일과 방학식 날로 고쳐 주세요.</p>
        <div className="stat-row">
          <div className="stat"><small>1학기 수업일</small><b>{days[0].length}일</b></div>
          <div className="stat"><small>2학기 수업일</small><b>{days[1].length}일</b></div>
          <div className="stat total"><small>연간 수업일</small><b>{days[0].length + days[1].length}일</b></div>
        </div>
      </section>

      <section className="mc-section">
        <div className="sec-head">
          <h2>수업 없는 날</h2>
          <button className="mc-btn outline" onClick={() => setCal({ offs: [...offs, { id: newId(), from: terms[0].start, to: terms[0].start, name: '' }] })}>+ 기간으로 추가</button>
        </div>
        <p className="mc-hint">재량휴업일, 개교기념일, 종일 행사처럼 교과 수업을 하지 않는 날이에요. 아래 달력에서 날짜를 눌러도 들어가요.</p>
        {offs.length > 0 && (
          <ul className="off-list">
            {[...offs].sort((a, b) => a.from.localeCompare(b.from)).map((o) => (
              <li key={o.id}>
                <input className="mc-input" type="date" aria-label="시작" value={o.from} onChange={(e) => setOff(o.id, { from: e.target.value, to: o.to < e.target.value ? e.target.value : o.to })} />
                ~
                <input className="mc-input" type="date" aria-label="끝" value={o.to} min={o.from} onChange={(e) => setOff(o.id, { to: e.target.value })} />
                <input className="mc-input name" aria-label="이름" placeholder="이름 (예: 재량휴업일)" value={o.name} onChange={(e) => setOff(o.id, { name: e.target.value })} />
                <button className="mc-btn tiny danger" onClick={() => setCal({ offs: offs.filter((x) => x.id !== o.id) })}>지우기</button>
              </li>
            ))}
          </ul>
        )}
        <p className="mc-hint auto">
          <b>자동으로 넣은 공휴일</b> {holidays.length ? holidays.map(([d, n]) => `${short(d)} ${n}`).join(' · ') : '없음'}
          <br />선거일 같은 임시 공휴일은 들어 있지 않으니 {importer ? 'NEIS에서 가져오거나 ' : ''}위에 직접 넣어 주세요.
        </p>
      </section>

      <section className="mc-section">
        <div className="sec-head">
          <h2>{year}학년도 달력</h2>
          <span className="legend"><i className="k-class" />수업일 <i className="k-off" />수업 없는 날 <i className="k-holiday" />공휴일 <i className="k-vacation" />방학</span>
        </div>
        <div className="year-grid">
          {months.map((m) => {
            const y = m.getFullYear(), mo = m.getMonth(), n = new Date(y, mo + 1, 0).getDate();
            const cells = Array.from({ length: n }, (_, i) => iso(new Date(y, mo, i + 1)));
            return (
              <div key={mo} className="mini-month">
                <h3>{mo + 1}월 <small>{cells.filter((d) => dayInfo(cal, d).kind === 'class').length}일</small></h3>
                <div className="mini-grid">
                  {WEEK.map((w, i) => <span key={w} className={`wd wd-${i}`}>{w}</span>)}
                  {Array.from({ length: m.getDay() }, (_, i) => <span key={`b${i}`} />)}
                  {cells.map((d) => {
                    const info = dayInfo(cal, d), can = info.kind === 'class' || info.kind === 'off';
                    return (
                      <button key={d} className={`day k-${info.kind} wd-${toDate(d).getDay()}`} disabled={!can} title={info.name || undefined}
                        aria-label={`${mo + 1}월 ${Number(d.slice(8))}일 ${info.name || (info.kind === 'class' ? '수업일' : '')}`} aria-pressed={can ? info.kind === 'off' : undefined}
                        onClick={() => toggle(d)}>{Number(d.slice(8))}</button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
