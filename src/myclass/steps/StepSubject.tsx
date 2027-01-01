import type { Index, School } from '../data';
import { defaultBlocks, isBlank, type Plan } from '../plan';

interface P { ix: Index; plan: Plan; update: (f: (p: Plan) => Plan) => void }

export function StepSubject({ ix, plan, update }: P) {
  const set = (patch: Partial<Plan>) => update((p) => ({ ...p, ...patch }));
  const rows = ix.catalog ?? ix.standards.map((s) => ({ ...s, count: 1 }));
  const bandsOf = (school: School | null) => [...new Set(rows.filter((s) => s.school === school).map((s) => s.gradeBand))].sort();
  const bands = bandsOf(plan.school);
  const counts = new Map<string, number>();
  for (const s of rows) if (s.school === plan.school && s.gradeBand === plan.gradeBand) counts.set(s.subject, (counts.get(s.subject) ?? 0) + s.count);
  const subjects = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));

  /** 교과가 바뀌면 양식을 새로 편다 */
  const change = (patch: Partial<Plan>) => {
    const dirty = Object.values(plan.blocks).flat().some((b) => !isBlank(b)) || !!plan.books?.length;
    if (dirty && !confirm('교과를 바꾸면 양식에 채운 내용과 교과서 단원이 지워져요. 바꿀까요?')) return;
    set({ ...patch, ...(dirty ? { blocks: defaultBlocks() } : {}), titles: { '1학기': '', '2학기': '' }, books: undefined });
  };
  const pickSchool = (school: School) => {
    const b = bandsOf(school);
    change({ school, gradeBand: b.length === 1 ? b[0] : null, subject: null });
  };

  return (
    <>
      <main className="mc-main step">
        <h1>어떤 교과의 연간계획을 쓰나요?</h1>
        <p className="lead">교과를 고르면 연간교육계획 양식이 열리고, 그 위에서 바로 채워요.</p>

        <div className="mc-field">
          <div className="label">학교급</div>
          <div className="choice-row">
            {ix.schools.map((s) => (
              <button key={s.id} className={`choice ${plan.school === s.id ? 'on' : ''}`} onClick={() => plan.school !== s.id && pickSchool(s.id)}>{s.label}</button>
            ))}
          </div>
        </div>

        {plan.school && bands.length > 1 && (
          <div className="mc-field">
            <div className="label">학년군</div>
            <div className="choice-row">
              {bands.map((b) => (
                <button key={b} className={`choice ${plan.gradeBand === b ? 'on' : ''}`} onClick={() => plan.gradeBand !== b && change({ gradeBand: b, subject: null })}>{b}학년군</button>
              ))}
            </div>
          </div>
        )}

        {plan.gradeBand && (
          <div className="mc-field">
            <div className="label">교과 <small>(숫자는 성취기준 수)</small></div>
            <div className="subject-grid">
              {subjects.map(([name, n]) => (
                <button key={name} className={`subject ${plan.subject === name ? 'on' : ''}`} onClick={() => plan.subject !== name && change({ subject: name })}>
                  <span className="sname">{name}</span><span className="scount">{n}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      <footer className="cta-bar">
        <div className="cta-inner">
          <span className="mc-hint">{plan.subject ? '' : '학교급과 교과를 고르면 양식을 열 수 있어요'}</span>
          <button className="mc-btn big primary" disabled={!plan.subject} onClick={() => set({ editing: true })}>{plan.subject ? `${plan.subject} 양식 열기` : '양식 열기'} →</button>
        </div>
      </footer>
    </>
  );
}
