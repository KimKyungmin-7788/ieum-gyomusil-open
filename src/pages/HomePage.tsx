import { hideAuthor } from '../lib/privacy';
import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { deptColor } from '../lib/dept';
import type { SchoolEvent } from '../lib/types';
import { IconBell, IconMeal, IconNews, IconRefresh, IconSchedule } from '../components/Icons';
import { useSession } from '../lib/session';
import { ALLERGENS, fetchMeals, type Dish, type Meal } from '../lib/meal';
import { schoolWeek, ymd } from '../lib/rooms';
import { EventsPage } from './EventsPage';
import { TodayBox } from './TodayBox';
import { WeeklyPage } from './WeeklyPage';
import { RoomsTodayCard } from './RoomsTodayCard';
import { VisitorsTodayCard } from './VisitorsTodayCard';


// 첫 화면: 왼쪽에 오늘의 일정과 주간업무(전환하면 월중행사 달력), 그 아래 카드 줄, 오른쪽 작은 카드들
export function HomePage() {
  const [view, setView] = useState<'week' | 'month'>('week');
  const toggle = (
    <div className="seg" role="group" aria-label="보기 바꾸기">
      <button className={view === 'week' ? 'on' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>
        주간
      </button>
      <button className={view === 'month' ? 'on' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>
        월간
      </button>
    </div>
  );
  return (
    <div className="home">
      <div className="home-main stack" style={{ gap: 14 }}>
        <TodayBox />
        {view === 'week' ? (
          <div className="home-block">
            <WeeklyPage head={toggle} />
          </div>
        ) : (
          <EventsPage home head={toggle} />
        )}
      </div>
      <aside className="home-side" aria-label="요약 카드">
        <MealCard />
        <EduNewsCard />
        <DdayCard />
      </aside>
      <section className="home-below" aria-label="오늘 현황 카드">
        <RoomsTodayCard />
        <VisitorsTodayCard />
        <NewsCard />
      </section>
    </div>
  );
}

type Phase = { at: 'loading' } | { at: 'done'; meals: Meal[] } | { at: 'error' };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const allergy = (d: Dish) => (d.codes.length ? `알레르기: ${d.codes.map((c) => ALLERGENS[c]).join(', ')}` : undefined);

// 급식: 학교의 NEIS 코드로 오늘 또는 이번 주(주말이면 다음 주) 점심 메뉴를 불러온다.
function MealCard() {
  const { access } = useSession();
  const school = access.kind === 'admin' || access.kind === 'device' ? access.school : null;
  const [view, setView] = useState<'day' | 'week'>('day');
  const [phase, setPhase] = useState<Phase>({ at: 'loading' });
  const [tries, setTries] = useState(0);
  const now = new Date();
  const today = ymd(now);
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const days = view === 'day' ? [now] : schoolWeek(now);
  const from = ymd(days[0]).replaceAll('-', '');
  const to = ymd(days[days.length - 1]).replaceAll('-', '');

  useEffect(() => {
    if (!school) return;
    let alive = true;
    setPhase({ at: 'loading' });
    fetchMeals(school.neisOfficeCode, school.neisSchoolCode, from, to).then(
      (meals) => alive && setPhase({ at: 'done', meals }),
      () => alive && setPhase({ at: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [school, from, to, tries]);

  const mealOf = (d: Date) => (phase.at === 'done' ? phase.meals.find((m) => m.date === ymd(d).replaceAll('-', '')) : undefined);
  const meal = mealOf(now);
  const md = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`;

  return (
    <section className="home-card meal-card">
      <div className="spread">
        <h2 className="home-card-title">
          <IconMeal size={18} />
          급식
        </h2>
        <div className="seg" role="group" aria-label="급식 기간">
          <button className={view === 'day' ? 'on' : ''} aria-pressed={view === 'day'} onClick={() => setView('day')}>
            오늘
          </button>
          <button className={view === 'week' ? 'on' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>
            {weekend ? '다음 주' : '이번 주'}
          </button>
        </div>
      </div>
      <span className="muted">{view === 'day' ? `${md(now)} (${WEEK[now.getDay()]})` : `${md(days[0])} ~ ${md(days[days.length - 1])}`}</span>
      {phase.at === 'loading' && <p className="home-card-empty">급식을 불러오고 있습니다.</p>}
      {phase.at === 'error' && (
        <div className="home-card-empty stack" style={{ gap: 8 }}>
          <span>급식을 불러오지 못했습니다.</span>
          <button className="btn btn-secondary" onClick={() => setTries((n) => n + 1)}>
            <IconRefresh size={16} />
            다시 불러오기
          </button>
        </div>
      )}
      {phase.at === 'done' && view === 'week' && (
        <ul className="meal-week">
          {days.map((d) => (
            <li key={ymd(d)} className={ymd(d) === today ? 'now' : ''}>
              <b>
                {WEEK[d.getDay()]}
                <small>{d.getDate()}일</small>
              </b>
              <p>
                {mealOf(d)?.dishes.map((x, i, all) => (
                  <span key={i} title={allergy(x)}>
                    {x.name}
                    {i < all.length - 1 && ', '}
                  </span>
                )) ?? <span className="muted">급식 없음</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
      {phase.at === 'done' && view === 'day' && !meal && <p className="home-card-empty">오늘은 급식이 없는 날입니다.</p>}
      {view === 'day' && meal && (
        <>
          <ul className="meal-list">
            {meal.dishes.map((d, i) => (
              <li key={`${i}-${d.name}`} title={allergy(d)}>
                {d.name}
              </li>
            ))}
          </ul>
          {meal.kcal && <p className="muted">{meal.kcal}</p>}
        </>
      )}
    </section>
  );
}

type SchoolDay = { date: string; end: string; name: string };
type DdayPhase = { at: 'loading' } | { at: 'done'; items: SchoolDay[] } | { at: 'error' };

const keyOf = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (k: string) => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8));
const shortDate = (k: string) => {
  const d = dateOf(k);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
};

// D-day: NEIS 학사일정에서 다가오는 행사와 남은 날을 보여 준다.
function DdayCard() {
  const { access } = useSession();
  const school = access.kind === 'admin' || access.kind === 'device' ? access.school : null;
  const [phase, setPhase] = useState<DdayPhase>({ at: 'loading' });
  const alive = useRef(true);
  const today = new Date();
  const todayKey = keyOf(today);

  const load = useCallback(async () => {
    if (!school) return;
    setPhase({ at: 'loading' });
    try {
      const res = await fetch(`/api/schedule?office=${school.neisOfficeCode}&school=${school.neisSchoolCode}&from=${todayKey}&v=2`);
      if (!res.ok) throw new Error('schedule_unavailable');
      const { items } = (await res.json()) as { items: SchoolDay[] };
      if (alive.current) setPhase({ at: 'done', items });
    } catch {
      if (alive.current) setPhase({ at: 'error' });
    }
  }, [school, todayKey]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const dday = (k: string) => {
    const n = Math.round((dateOf(k).getTime() - dateOf(todayKey).getTime()) / 86400000);
    return n === 0 ? 'D-day' : `D-${n}`;
  };
  const [first, ...rest] = phase.at === 'done' ? phase.items : [];

  return (
    <section className="home-card">
      <h2 className="home-card-title">
        <IconSchedule size={18} />
        D-day
      </h2>
      {phase.at === 'loading' && <p className="home-card-empty">학사일정을 불러오고 있습니다.</p>}
      {phase.at === 'error' && (
        <div className="home-card-empty stack" style={{ gap: 8 }}>
          <span>학사일정을 불러오지 못했습니다.</span>
          <button className="btn btn-secondary" onClick={() => void load()}>
            <IconRefresh size={16} />
            다시 불러오기
          </button>
        </div>
      )}
      {phase.at === 'done' && !first && <p className="home-card-empty">다가오는 학사일정이 없습니다.</p>}
      {first && (
        <>
          <div className="dday-main">
            <span className="dday-num">{dday(first.date)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="dday-name">{first.name}</div>
              <div className="muted">
                {shortDate(first.date)}
                {first.end !== first.date && ` ~ ${shortDate(first.end)}`}
              </div>
            </div>
          </div>
          {rest.length > 0 && (
            <ul className="dday-list">
              {rest.slice(0, 4).map((e) => (
                <li key={e.date + e.name}>
                  <span className="dday-tag">{dday(e.date)}</span>
                  <span className="dday-list-name">{e.name}</span>
                  <span className="muted">{shortDate(e.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

const ago = (ms: number) => {
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  return d === 1 ? '어제' : `${d}일 전`;
};

// 소식: 새로 올라온 월중행사 최신 5개
function NewsCard() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const [items, setItems] = useState<SchoolEvent[] | null>(null);
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    if (!schoolId) return;
    const offEvents = onSnapshot(
      query(collection(db, `schools/${schoolId}/events`), orderBy('createdAt', 'desc'), limit(5)),
      (s) => setItems(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolEvent, 'id'>) }))),
      () => setItems([]),
    );
    const offDept = onSnapshot(
      doc(db, `schools/${schoolId}/config/departments`),
      (s) => setNames((s.data()?.names as string[] | undefined) ?? []),
      () => setNames([]),
    );
    return () => {
      offEvents();
      offDept();
    };
  }, [schoolId]);

  return (
    <section className="home-card">
      <h2 className="home-card-title">
        <IconBell size={18} />
        소식
      </h2>
      {items === null && <p className="home-card-empty">소식을 불러오고 있습니다.</p>}
      {items?.length === 0 && <p className="home-card-empty">아직 새로 올라온 월중행사가 없습니다.</p>}
      {items && items.length > 0 && (
        <ul className="news-list">
          {items.map((e) => {
            const c = deptColor(e.dept, names);
            const [, mm, dd] = e.date.split('-').map(Number);
            return (
              <li key={e.id}>
                <div className="news-text">
                  <span className="news-dept" style={{ color: c.strong, background: c.soft }}>
                    {e.dept}
                  </span>
                  {e.content}
                </div>
                <div className="news-meta">
                  {hideAuthor(e.author)} · {mm}월 {dd}일 행사{e.createdAt ? ` · ${ago(e.createdAt.toMillis())} 등록` : ''}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type NewsTab = { key: string; label: string; items: { title: string; link: string; source: string; date: string }[] };

// 오늘의 교육뉴스: 교육 전문지 RSS를 서버 함수가 모아 탭 4개로 나눈다.
function EduNewsCard() {
  const [tabs, setTabs] = useState<NewsTab[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [on, setOn] = useState(0);

  const load = useCallback(() => {
    setFailed(false);
    fetch('/api/news')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { tabs: NewsTab[] }) => setTabs(d.tabs))
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const tab = tabs?.[on];
  return (
    <section className="home-card">
      <h2 className="home-card-title">
        <IconNews size={18} />
        오늘의 교육뉴스
      </h2>
      {failed && (
        <div className="home-card-empty">
          <div>
            뉴스를 불러오지 못했습니다.
            <br />
            <button type="button" className="btn-text" onClick={load}>
              <IconRefresh size={14} /> 다시 불러오기
            </button>
          </div>
        </div>
      )}
      {!failed && !tabs && <p className="home-card-empty">뉴스를 불러오고 있습니다.</p>}
      {tabs && tab && (
        <>
          <div className="edunews-tabs" role="tablist" aria-label="뉴스 분류">
            {tabs.map((t, i) => (
              <button key={t.key} type="button" role="tab" aria-selected={i === on} className={i === on ? 'on' : ''} onClick={() => setOn(i)}>
                {t.label}
              </button>
            ))}
          </div>
          {tab.items.length === 0 ? (
            <p className="home-card-empty">최근 2주 동안 올라온 기사가 없습니다.</p>
          ) : (
            <ul className="news-list" role="tabpanel">
              {tab.items.map((n) => (
                <li key={n.link}>
                  <a className="news-text edunews-link" href={n.link} target="_blank" rel="noopener noreferrer">
                    {n.title}
                  </a>
                  <div className="news-meta">
                    {n.source} · {ago(Date.parse(n.date))}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="edunews-note">에듀프레스·에듀인뉴스·교육플러스·에이블뉴스 RSS. 제목을 누르면 원문으로 이동합니다.</p>
        </>
      )}
    </section>
  );
}
