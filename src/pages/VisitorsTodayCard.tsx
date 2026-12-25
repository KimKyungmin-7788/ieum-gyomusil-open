import { Link } from 'react-router-dom';
import { IconCheck, IconVisitor } from '../components/Icons';
import { ymd } from '../lib/rooms';
import { useSession } from '../lib/session';
import { useCheckins, useVisitors, visitsByDate, WEEKDAYS } from '../lib/visitors';

const MAX = 6;

// 홈: 오늘 오는 방문자(시간순)와 입실 여부. 누르면 방문자 화면의 출입 현황으로 간다.
export function VisitorsTodayCard() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const visitors = useVisitors(schoolId);
  const now = new Date();
  const today = ymd(now);
  const visits = visitsByDate(visitors ?? [], [today])[0].visits;
  const checkins = useCheckins(schoolId, visits.map((x) => x.v.id));
  const done = visits.filter((x) => checkins[x.v.id]?.[today]).length;

  return (
    <section className="home-card">
      <h2 className="home-card-title">
        <IconVisitor size={18} />
        오늘 방문자
        <span className="home-card-sub">
          {now.getMonth() + 1}월 {now.getDate()}일 ({WEEKDAYS[now.getDay()]})
        </span>
      </h2>
      {visitors === null && <p className="home-card-empty">방문자를 불러오고 있습니다.</p>}
      {visitors && visits.length === 0 && (
        <p className="home-card-empty">
          <span>
            오늘 방문 예정이 없습니다.
            <br />
            <Link to="/app/office/visitors">방문자 화면</Link>에서 등록할 수 있습니다.
          </span>
        </p>
      )}
      {visits.length > 0 && (
        <>
          <p className="vt-sum">
            {visits.length}명 중 {done}명 입실
          </p>
          <ul className="vt-list">
            {visits.slice(0, MAX).map((x) => {
              const ok = !!checkins[x.v.id]?.[today];
              return (
                <li key={x.v.id}>
                  <Link to="/app/office/visitors" className={`vt-row${ok ? ' done' : ''}`}>
                    <span className="vt-time">{x.time || '-'}</span>
                    <span className="vt-name">
                      <strong>{x.v.name}</strong>
                      {x.v.org && <small>{x.v.org}</small>}
                    </span>
                    <span className="vt-state">{ok ? <><IconCheck size={13} /> 입실</> : '대기'}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {visits.length > MAX && (
            <Link to="/app/office/visitors" className="vt-more">
              {visits.length - MAX}명 더 보기
            </Link>
          )}
        </>
      )}
    </section>
  );
}
