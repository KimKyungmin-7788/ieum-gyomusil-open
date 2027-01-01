import type { Index } from '../data';
import { isBlank, type Plan } from '../plan';

interface P { ix: Index; plans: Plan[]; open: (id: string) => void; create: () => void; remove: (id: string) => void; foot: boolean; contact?: string }

export function PlanList({ ix, plans, open, create, remove, foot, contact }: P) {
  const list = [...plans].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <main className="mc-main step">
      <h1>나의 연간교육계획</h1>
      <p className="lead">교과마다 계획을 따로 만들어요. {foot ? '이 컴퓨터의 브라우저에만 저장돼요.' : '내 계정에 저장돼요.'}</p>
      <div className="plan-grid">
        {list.map((p) => {
          const filled = Object.values(p.blocks).flat().filter((b) => !isBlank(b)).length;
          return (
            <div key={p.id} className="plan-card">
              <button className="plan-open" onClick={() => open(p.id)}>
                <span className="sname">{p.subject}</span>
                <small>{ix.schools.find((s) => s.id === p.school)?.label} {p.gradeBand}학년군{p.classLabel && ` · ${p.classLabel}`}</small>
                <small>{filled ? `${filled}개 행 작성` : '아직 비어 있음'} · {new Date(p.updatedAt).toLocaleDateString('ko-KR')}</small>
              </button>
              <button className="mc-btn tiny danger" onClick={() => remove(p.id)}>지우기</button>
            </div>
          );
        })}
        <button className="plan-card plan-new" onClick={create}>+ 새 교과 계획</button>
      </div>
      {foot && (
        <footer className="site-foot">
          <p>특수교육 기본 교육과정의 성취기준으로 연간교육계획을 만들어요. 무료이고, 교과를 열 때 구글 계정으로 한 번 확인해요.</p>
          <p>출처: 교육부 고시 특수교육 교육과정(성취기준), 국립특수교육원 「기본 교육과정 평가 자료」(2023, 성취수준), 교육부 특수교육 기본 교육과정 교사용 지도서(단원·차시). 교육부·국립특수교육원이 만든 서비스가 아니에요.</p>
          <nav aria-label="안내"><a href="/privacy">개인정보처리방침</a><a href="/terms">이용약관</a><a href={`mailto:${contact}`}>문의</a></nav>
        </footer>
      )}
    </main>
  );
}
