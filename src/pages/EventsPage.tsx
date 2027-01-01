import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { EventDetail, EventDialog } from '../components/EventDialog';
import { CalHead } from '../components/CalHead';
import { IconClose, IconPlus } from '../components/Icons';
import { deptColor } from '../lib/dept';
import { useSchedule, weekLanes, yearOf, type ScheduleItem } from '../lib/schedule';
import { useSession } from '../lib/session';
import { courseLabel } from '../lib/timetable';
import type { SchoolEvent } from '../lib/types';
import { MonthSheet } from './MonthSheet';

const SCHEDULE = '학사일정';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 달력에 보이는 날짜들: 그 달 1일이 든 주의 일요일부터 말일이 든 주의 토요일까지
function gridDays(year: number, month: number) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const start = new Date(year, month, 1 - first.getDay());
  const count = first.getDay() + last.getDate() + (6 - last.getDay());
  return Array.from({ length: count }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

function useIsPhone() {
  const mq = '(max-width: 767px)';
  const [phone, setPhone] = useState(() => window.matchMedia(mq).matches);
  useEffect(() => {
    const m = window.matchMedia(mq);
    const on = () => setPhone(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

// home: 홈 화면용. 일정이 여러 개인 날은 작은 표시로 줄여 누르면 모달로 보여 준다.
// 폰에서 오늘 줄로 자동으로 내려가는 것도 끈다(위 카드가 가려지지 않게). 오늘의 일정은 홈의 TodayBox가 보여 준다.
// head: 홈에서 주간·월간 전환 단추를 제목 줄에 넣을 때 쓴다.
export function EventsPage({ home = false, head }: { home?: boolean; head?: ReactNode }) {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const myUid = access.kind === 'admin' || access.kind === 'device' ? access.user.uid : '';
  const isAdmin = access.kind === 'admin';
  const isPhone = useIsPhone();

  const today = new Date();
  const todayKey = ymd(today);
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const days = useMemo(() => gridDays(cursor.year, cursor.month), [cursor]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [deptNames, setDeptNames] = useState<string[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [opened, setOpened] = useState<SchoolEvent | null>(null);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const [neisHolidays, setHolidays] = useState<Map<string, string>>(new Map());
  const [holidayFail, setHolidayFail] = useState(false);
  const [holidayFrom, setHolidayFrom] = useState(''); // 공휴일 답을 받은 달력의 첫날. from과 다르면 아직 불러오는 중
  const [hidden, setHidden] = useState<string[]>([]); // 꺼 둔 학사일정·부서
  const [sheet, setSheet] = useState(false);
  const school = access.kind === 'admin' || access.kind === 'device' ? access.school : null;

  // 폰에서는 이번 달을 열면 오늘 줄로 내려 준다.
  const todayRow = useRef<HTMLLIElement>(null);
  const isThisMonth = cursor.year === today.getFullYear() && cursor.month === today.getMonth();
  useEffect(() => {
    if (!home && isPhone && isThisMonth) todayRow.current?.scrollIntoView({ block: 'center' });
  }, [home, isPhone, isThisMonth]);

  const from = ymd(days[0]);
  const to = ymd(days[days.length - 1]);

  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/events`), where('date', '>=', from), where('date', '<=', to), orderBy('date')),
      (s) => setEvents(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolEvent, 'id'>) }))),
      () => setEvents([]),
    );
  }, [schoolId, from, to]);

  // 공휴일(명절, 국경일, 대체공휴일 등): NEIS 학사일정에서 보이는 달력 범위만 가져온다.
  useEffect(() => {
    if (!school) return;
    let alive = true;
    const qs = `office=${school.neisOfficeCode}&school=${school.neisSchoolCode}&from=${from.replace(/-/g, '')}&to=${to.replace(/-/g, '')}`;
    fetch(`/api/holidays?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('holidays_unavailable'))))
      .then(({ items }: { items: { date: string; name: string }[] }) => {
        if (!alive) return;
        const map = new Map<string, string>();
        for (const h of items) map.set(h.date, map.has(h.date) ? `${map.get(h.date)} · ${h.name}` : h.name);
        setHolidays(map);
        setHolidayFail(false);
        setHolidayFrom(from);
      })
      .catch(() => {
        if (!alive) return;
        setHolidays(new Map());
        setHolidayFail(true);
        setHolidayFrom(from);
      });
    return () => {
      alive = false;
    };
  }, [school, from, to]);

  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      doc(db, `schools/${schoolId}/config/departments`),
      (s) => setDeptNames((s.data()?.names as string[] | undefined) ?? []),
      () => setDeptNames([]),
    );
  }, [schoolId]);

  // 학사일정. 2월과 3월이 함께 보이는 달은 두 학년도를 읽는다.
  const yearA = useSchedule(schoolId, yearOf(from));
  const yearB = useSchedule(schoolId, yearOf(to));
  const schedule = useMemo(() => {
    const items = [yearA, yearOf(from) === yearOf(to) ? null : yearB].flatMap((y) => (y && y !== 'fail' ? y.items : []));
    return items.filter((x) => x.from <= to && x.to >= from);
  }, [yearA, yearB, from, to]);
  const bands = useMemo(() => schedule.filter((x) => !x.h), [schedule]);
  // 공휴일은 띠 대신 빨간 날짜로 보인다. 나이스에 없는 날은 학사일정에 넣은 공휴일로 채운다.
  const holidays = useMemo(() => {
    const map = new Map(neisHolidays);
    for (const x of schedule) if (x.h) for (const d of days.map(ymd)) if (x.from <= d && d <= x.to && !map.has(d)) map.set(d, x.name);
    return map;
  }, [neisHolidays, schedule, days]);
  const lanes = useMemo(() => {
    const map = new Map<string, (ScheduleItem | null)[]>();
    if (hidden.includes(SCHEDULE)) return map;
    const keys = days.map(ymd);
    for (let i = 0; i < keys.length; i += 7) weekLanes(bands, keys.slice(i, i + 7)).forEach((c, j) => map.set(keys[i + j], c));
    return map;
  }, [bands, days, hidden]);
  const shownDepts = useMemo(() => {
    const used = new Set(events.map((e) => e.dept));
    return [...deptNames.filter((d) => used.has(d)), ...[...used].filter((d) => !deptNames.includes(d))];
  }, [deptNames, events]);

  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
  const sortedEvents = useMemo(() => [...events].sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0)), [events]);
  const byDate = useMemo(() => {
    const map = new Map<string, SchoolEvent[]>();
    for (const e of sortedEvents) if (!hidden.includes(e.dept)) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [sortedEvents, hidden]);

  // 입력 창 목록: 부서 목록 + 이번 달에 쓰인 다른 부서
  const depts = useMemo(() => [...new Set([...deptNames, ...events.map((e) => e.dept)])], [deptNames, events]);

  function move(delta: number) {
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  }

  const canEdit = (e: SchoolEvent) => isAdmin || e.createdBy === myUid;

  const card = (e: SchoolEvent) => {
    const c = deptColor(e.dept, deptNames);
    return (
      <button key={e.id} className="ev-card" style={{ background: c.soft, borderLeftColor: c.strong }} onClick={() => setOpened(e)}>
        <span className="ev-dept" style={{ color: c.strong }}>
          {e.dept}
        </span>
        <span className="ev-text">{e.content}</span>
      </button>
    );
  };

  const band = (key: string) =>
    lanes.get(key)?.map((x, i) => {
      if (!x) return isPhone ? null : <span key={i} className="sc-band none" />;
      const start = isPhone || x.from === key;
      const end = isPhone || x.to === key;
      const label = x.c.length ? `${x.name} (${x.c.map(courseLabel).join('·')})` : x.name;
      const first = start || new Date(`${key}T00:00`).getDay() === 0;
      return (
        <span key={i} className={`sc-band${start ? ' start' : ''}${end ? ' end' : ''}`} title={label}>
          {first ? label : '\u00a0'}
        </span>
      );
    });

  const filterButton = (name: string, color: string) => (
    <button
      key={name}
      type="button"
      aria-pressed={!hidden.includes(name)}
      onClick={() => setHidden((h) => (h.includes(name) ? h.filter((x) => x !== name) : [...h, name]))}
    >
      <i style={{ background: color }} />
      {name}
    </button>
  );

  const addButton = (date: string, label: string) => {
    return (
      <button className="ev-add" onClick={() => setAdding(date)} aria-label={`${label} 월중행사 입력하기`}>
        <IconPlus size={16} />
      </button>
    );
  };

  const inMonth = (d: Date) => d.getMonth() === cursor.month;
  const dayLabel = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`;

  // 홈 달력에서 일정이 여러 개인 날: 부서 이름과 회색 일정 내용을 한 줄씩(최대 3개, 넘치면 ...) 보여 주고, 누르면 모달로 연다.
  const compact = (key: string, d: Date, list: SchoolEvent[]) => (
    <button className="ev-more" onClick={() => setDayOpen(key)} aria-label={`${dayLabel(d)} 월중행사 ${list.length}건 보기`}>
      {list.slice(0, 3).map((e) => {
        const c = deptColor(e.dept, deptNames);
        return (
          <span key={e.id} className="ev-mini" style={{ color: c.strong, background: c.soft, borderLeftColor: c.strong }}>
            <strong>{e.dept}</strong> <span className="ev-mini-text">{e.content}</span>
          </span>
        );
      })}
      {list.length > 3 && <span className="ev-mini-more">+{list.length - 3}건</span>}
    </button>
  );
  const dayList = dayOpen ? (byDate.get(dayOpen) ?? []) : [];
  const dayDate = dayOpen ? new Date(+dayOpen.slice(0, 4), +dayOpen.slice(5, 7) - 1, +dayOpen.slice(8, 10)) : null;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className={home ? 'home-block stack' : 'stack'} style={{ gap: 14 }}>
      <CalHead
        small={`${cursor.year}년`}
        title={`${cursor.month + 1}월${head ? '' : ' 월중행사'}`}
        unit="달"
        onMove={move}
        onToday={() => setCursor({ year: today.getFullYear(), month: today.getMonth() })}
      >
        {head}
        {!home && (
          <button type="button" className="btn btn-secondary" disabled={holidayFrom !== from} onClick={() => setSheet(true)}>
            월중행사표
          </button>
        )}
      </CalHead>
      {holidayFail && <p className="muted">공휴일을 불러오지 못했습니다.</p>}

      {!home && bands.length + shownDepts.length > 0 && (
        <div className="sc-filter" role="group" aria-label="보이는 일정">
          {bands.length > 0 && filterButton(SCHEDULE, '#8d83b5')}
          {shownDepts.map((d) => filterButton(d, deptColor(d, deptNames).strong))}
        </div>
      )}

      {isPhone ? (
        <ul className="ev-agenda">
          {days.filter(inMonth).map((d) => {
            const key = ymd(d);
            const list = byDate.get(key) ?? [];
            return (
              <li key={key} className={key === todayKey ? 'today' : ''} ref={key === todayKey ? todayRow : undefined}>
                <div className={`ev-agenda-day wd-${d.getDay()}${holidays.has(key) ? ' holiday' : ''}`}>
                  <strong>{d.getDate()}</strong>
                  <span>{WEEKDAYS[d.getDay()]}</span>
                </div>
                <div className="ev-agenda-list">
                  {holidays.has(key) && <span className="ev-holiday">{holidays.get(key)}</span>}
                  {band(key)}
                  {list.map(card)}
                </div>
                {addButton(key, dayLabel(d))}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="ev-grid" role="grid" aria-label={`${cursor.year}년 ${cursor.month + 1}월 달력`}>
          {WEEKDAYS.map((w, i) => (
            <div key={w} className={`ev-weekday wd-${i}`} role="columnheader">
              {w}
            </div>
          ))}
          {days.map((d) => {
            const key = ymd(d);
            const list = byDate.get(key) ?? [];
            return (
              <div key={key} role="gridcell" className={`ev-cell${inMonth(d) ? '' : ' out'}${key === todayKey ? ' today' : ''}`}>
                <div className="ev-cell-head">
                  <span className={`ev-daynum wd-${d.getDay()}${holidays.has(key) ? ' holiday' : ''}`}>{d.getDate()}</span>
                  {holidays.has(key) && (
                    <span className="ev-holiday" title={holidays.get(key)}>
                      {holidays.get(key)}
                    </span>
                  )}
                  {addButton(key, dayLabel(d))}
                </div>
                {band(key)}
                {home && list.length > 1 ? compact(key, d, list) : list.map(card)}
              </div>
            );
          })}
        </div>
      )}
      </div>

      {dayOpen && dayDate && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-label={`${dayLabel(dayDate)} 월중행사`} onClick={() => setDayOpen(null)}>
          <div className="card dialog stack" onClick={(e) => e.stopPropagation()} style={{ gap: 12 }}>
            <div className="spread">
              <h2 className="card-title" style={{ margin: 0 }}>
                {dayLabel(dayDate)} ({WEEKDAYS[dayDate.getDay()]}) 월중행사 {dayList.length}건
              </h2>
              <button type="button" className="icon-btn" onClick={() => setDayOpen(null)} aria-label="닫기">
                <IconClose size={20} />
              </button>
            </div>
            <div className="stack" style={{ gap: 6 }} onClick={() => setDayOpen(null)}>
              {dayList.map(card)}
            </div>
            <button
              className="btn btn-secondary"
              onClick={() => {
                setAdding(dayOpen);
                setDayOpen(null);
              }}
            >
              <IconPlus size={16} /> 이 날 입력하기
            </button>
          </div>
        </div>
      )}

      {sheet && (
        <MonthSheet
          data={{ month: monthKey, school: school?.name ?? '', events: sortedEvents.filter((e) => e.date.startsWith(monthKey)), bands, holidays }}
          schedule={SCHEDULE}
          names={[...(bands.length ? [SCHEDULE] : []), ...shownDepts]}
          hidden={hidden}
          holidayFail={holidayFail}
          onClose={() => setSheet(false)}
        />
      )}
      {adding && <EventDialog schoolId={schoolId} date={adding} depts={depts} onClose={() => setAdding(null)} />}
      {opened &&
        (canEdit(opened) ? (
          <EventDialog schoolId={schoolId} date={opened.date} event={opened} depts={depts} onClose={() => setOpened(null)} />
        ) : (
          <EventDetail event={opened} color={deptColor(opened.dept, deptNames)} onClose={() => setOpened(null)} />
        ))}
    </div>
  );
}
