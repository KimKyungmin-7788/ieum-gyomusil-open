import { COURSES, DEFAULT_LEVELS, fitLevels, newId, subjectsOf, type Setup, type Student } from '../setup';
import { MARKS, type Log } from '../records';
import { LockSection } from './Lock';

interface P { setup: Setup; update: (f: (s: Setup) => Setup) => void; log: Log | null; lockChanged: () => void }

export function ClassPage({ setup, update, log, lockChanged }: P) {
  const { klass, levelDefs, students } = setup;
  const subjects = subjectsOf(setup);
  const setKlass = (patch: Partial<Setup['klass']>) => update((s) => ({ ...s, klass: { ...s.klass, ...patch } }));
  const setStudent = (id: string, patch: Partial<Student>) => update((s) => ({ ...s, students: s.students.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  /** 단계 수를 바꾼다. 줄어서 없어진 수준을 쓰던 학생은 가장 아래 단계로 옮긴다. */
  const setCount = (n: number) => update((s) => {
    const defs = DEFAULT_LEVELS.slice(0, n).map((d) => s.levelDefs.find((x) => x.label === d.label) ?? d);
    return { ...s, levelDefs: defs, students: fitLevels(s.students, defs) };
  });
  const add = () => update((s) => ({ ...s, students: [...s.students, { id: newId(), name: '', level: '', levels: {}, note: '' }] }));
  const remove = (st: Student) => {
    const n = log?.recs.filter((r) => r.people.some((p) => p.id === st.id)).length ?? 0;
    if ((st.name || st.note || n) && !confirm(`${st.name || '이 학생'}의 정보를 지울까요? 되돌릴 수 없어요.`)) return;
    if (n && confirm(`${st.name || '이 학생'}의 학생 기록 ${n}개와 첨부도 함께 지울까요?\n\n확인: 기록도 지워요. 다른 학생과 함께한 기록에서는 이름만 빼요.\n취소: 기록은 남겨요. ‘학생 기록’에서 계속 볼 수 있어요.`)) log!.dropStudent(st.id).catch((e) => alert(e.message));
    update((s) => ({ ...s, students: s.students.filter((x) => x.id !== st.id) }));
  };
  const levelSelect = (value: string, onChange: (v: string) => void, blank: string, label: string) => (
    <select className="mini" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{blank}</option>
      {levelDefs.map((d) => <option key={d.label}>{d.label}</option>)}
    </select>
  );

  return (
    <main className="mc-main step setup">
      <h1>우리반</h1>
      <p className="lead">학급과 학생을 적어요. 학생 정보는 이 컴퓨터의 브라우저에만 저장되고 어디로도 보내지 않아요. 학급과 수준 설명은 내 계정에 저장돼요.</p>

      <section className="mc-section">
        <h2>학급</h2>
        <div className="inline-fields">
          <label>과정
            <select value={klass.course} onChange={(e) => setKlass({ course: e.target.value })}>
              <option value="">고르기</option>
              {COURSES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>학년<input className="mc-input" inputMode="numeric" value={klass.grade} onChange={(e) => setKlass({ grade: e.target.value })} /></label>
          <label>반<input className="mc-input" value={klass.room} onChange={(e) => setKlass({ room: e.target.value })} /></label>
        </div>
      </section>

      <section className="mc-section">
        <div className="sec-head">
          <h2>학생 수준</h2>
          <div className="mc-seg" role="group" aria-label="수준 단계 수">
            {[3, 4, 5].map((n) => <button key={n} className={levelDefs.length === n ? 'on' : ''} onClick={() => setCount(n)}>{n}단계</button>)}
          </div>
        </div>
        <p className="mc-hint">필요한 지원의 정도로 나눈 기본 설명이에요. 우리 반에 맞게 고쳐 쓰세요.</p>
        <ul className="level-defs">
          {levelDefs.map((d, i) => (
            <li key={d.label}>
              <span className={`lv-tag lv${Math.min(i, 2)}`}>{d.label}</span>
              <input className="mc-input" aria-label={`${d.label} 수준 설명`} value={d.desc}
                onChange={(e) => update((s) => ({ ...s, levelDefs: s.levelDefs.map((x) => (x.label === d.label ? { ...x, desc: e.target.value } : x)) }))} />
            </li>
          ))}
        </ul>
      </section>

      <section className="mc-section">
        <div className="sec-head">
          <h2>학생 <small>{students.length}명</small></h2>
          <button className="mc-btn outline" onClick={add}>+ 학생 추가</button>
        </div>
        {students.length === 0
          ? <p className="mc-empty">아직 학생이 없어요. ‘학생 추가’를 눌러 이름과 수준을 적어 주세요.</p>
          : (
            <div className="scroll-x">
              <table className="grid students">
                <thead>
                  <tr>
                    <th>이름</th><th>기본 수준</th>
                    {subjects.map((s) => <th key={s}>{s}</th>)}
                    <th className="wide">특성 (의사소통, 강점, 유의할 점)</th><th />
                  </tr>
                </thead>
                <tbody>
                  {students.map((st) => (
                    <tr key={st.id}>
                      <td><input className="mc-input name" aria-label="이름" value={st.name} placeholder="이름" onChange={(e) => setStudent(st.id, { name: e.target.value })} /></td>
                      <td>{levelSelect(st.level, (v) => setStudent(st.id, { level: v }), '고르기', `${st.name} 기본 수준`)}</td>
                      {subjects.map((s) => (
                        <td key={s}>{levelSelect(st.levels[s] ?? '', (v) => setStudent(st.id, { levels: { ...st.levels, [s]: v } }), st.level || '-', `${st.name} ${s} 수준`)}</td>
                      ))}
                      <td><textarea className="mc-input" rows={1} aria-label="특성" value={st.note} onChange={(e) => setStudent(st.id, { note: e.target.value })} /></td>
                      <td><button className="mc-btn tiny danger" onClick={() => remove(st)}>지우기</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        <p className="mc-hint">{subjects.length
          ? '교과 칸은 기본 수준과 다를 때만 고르세요. 비워 두면 기본 수준을 따라요.'
          : '시간표에 교과를 넣으면 교과마다 수준을 따로 고를 수 있어요.'}</p>
      </section>

      {log && (
        <section className="mc-section">
          <h2>수행 정도</h2>
          <p className="mc-hint">학생 기록에서 누르는 단추의 이름이에요. 고치면 이미 쓴 기록에도 새 이름으로 보여요.</p>
          <div className="inline-fields">
            {log.prefs.marks.map((m, i) => (
              <label key={m.id}>{i + 1}번 단추<input className="mc-input" defaultValue={m.name} maxLength={12} placeholder={MARKS[i].name}
                onBlur={(e) => { const name = e.target.value.trim() || MARKS[i].name; e.target.value = name; if (name !== m.name) log.setPrefs((p) => ({ ...p, marks: p.marks.map((x) => (x.id === m.id ? { ...x, name } : x)) })).catch((x) => alert(x.message)); }} /></label>
            ))}
          </div>
        </section>
      )}

      <LockSection changed={lockChanged} />
    </main>
  );
}
