import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { CalHead } from '../components/CalHead';
import { EventDetail, EventDialog } from '../components/EventDialog';
import { IconDownload, IconExport, IconPlus } from '../components/Icons';
import { PrivacyError } from '../components/PrivacyError';
import { useToast } from '../components/Toast';
import { savedRoom } from '../lib/author';
import { deptColor } from '../lib/dept';
import { privateIn } from '../lib/privacy';
import { useSession } from '../lib/session';
import type { SchoolEvent, WeeklyItem } from '../lib/types';
import { addDays, downloadWeekly, mondayOf, WEEKDAY_NAMES, weekDays, weekInfo, weekTitle, ymd, type DayRow } from '../lib/weekly';

const byCreated = (a: SchoolEvent, b: SchoolEvent) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);

// 넓은 화면의 2열에서 글이 두 줄이 되는 일정에 표시를 달아 한 줄을 다 쓰게 한다(styles.css의 data-long).
function markLong(list: HTMLElement) {
  const cards = [...list.querySelectorAll<HTMLElement>('.wk-card')];
  for (const c of cards) c.removeAttribute('data-long');
  const long = cards.filter((c) => {
    const [dept, ...texts] = [...c.children] as HTMLElement[];
    return texts.some((t) => t.offsetHeight > dept.offsetHeight * 1.6);
  });
  for (const c of long) c.setAttribute('data-long', '');
}

// 주간업무계획: 학교 서식(요일, 월/일, 업무 계획, 주관, 비고, 공지사항)과 같은 표.
// 그 주의 월중행사가 먼저 자동으로 나오고, 주간업무에만 넣은 일이 이어진다.
// head: 홈에서 주간·월간 전환 단추를 제목 줄에 넣을 때 쓴다.
export function WeeklyPage({ head }: { head?: ReactNode }) {
  const { access } = useSession();
  const toast = useToast();
  const signed = access.kind === 'admin' || access.kind === 'device';
  const schoolId = signed ? access.schoolId : '';
  const schoolName = signed ? access.school.name : '';
  const myUid = signed ? access.user.uid : '';
  const isAdmin = access.kind === 'admin';

  const todayKey = ymd(new Date());
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const days = useMemo(() => weekDays(monday), [monday]);
  const from = ymd(days[0]);
  const to = ymd(days[4]);
  const { year, label } = weekInfo(monday);
  const [titleYear, titleWeek] = weekTitle(monday).split('년 ');
  const range = `${days[0].getMonth() + 1}/${days[0].getDate()}~${days[4].getMonth() + 1}/${days[4].getDate()}`;
  const school = signed ? access.school : null;
  const [holidays, setHolidays] = useState<Map<string, string>>(new Map());
  const [holidayFail, setHolidayFail] = useState(false);

  // 공휴일: 월중행사 달력과 같이 NEIS 학사일정에서 그 주만 가져온다.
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
      })
      .catch(() => {
        if (!alive) return;
        setHolidays(new Map());
        setHolidayFail(true);
      });
    return () => {
      alive = false;
    };
  }, [school, from, to]);

  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [weekly, setWeekly] = useState<WeeklyItem[]>([]);
  const [deptNames, setDeptNames] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [noticeEdit, setNoticeEdit] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ item: WeeklyItem; fromEvents: boolean } | null>(null);

  useEffect(() => {
    if (!schoolId) return;
    const range = (c: string) => query(collection(db, `schools/${schoolId}/${c}`), where('date', '>=', from), where('date', '<=', to), orderBy('date'));
    const offE = onSnapshot(
      range('events'),
      (s) => setEvents(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolEvent, 'id'>) }))),
      () => setEvents([]),
    );
    const offW = onSnapshot(
      range('weekly'),
      (s) => setWeekly(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WeeklyItem, 'id'>) }))),
      () => setWeekly([]),
    );
    const offN = onSnapshot(
      doc(db, `schools/${schoolId}/weeklyNotes/${from}`),
      (s) => setNotice((s.data()?.text as string | undefined) ?? ''),
      () => setNotice(''),
    );
    setNoticeEdit(null);
    return () => {
      offE();
      offW();
      offN();
    };
  }, [schoolId, from, to]);

  useEffect(() => {
    if (!schoolId) return;
    return onSnapshot(
      doc(db, `schools/${schoolId}/config/departments`),
      (s) => setDeptNames((s.data()?.names as string[] | undefined) ?? []),
      () => setDeptNames([]),
    );
  }, [schoolId]);

  const rows: DayRow[] = useMemo(
    () =>
      days.map((d) => {
        const key = ymd(d);
        return {
          date: key,
          items: [
            ...events.filter((e) => e.date === key).sort(byCreated).map((e) => ({ ...e, fromEvents: true })),
            ...weekly.filter((e) => e.date === key).sort(byCreated).map((e) => ({ ...e, fromEvents: false })),
          ],
        };
      }),
    [days, events, weekly],
  );

  const listRef = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (listRef.current) markLong(listRef.current);
  }, [rows]);
  // 창 너비가 바뀌거나 글꼴이 늦게 와서 줄 수가 달라지면 다시 잰다
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const ro = new ResizeObserver(() => markLong(list));
    ro.observe(list);
    void document.fonts.ready.then(() => markLong(list));
    return () => ro.disconnect();
  }, []);

  const depts = useMemo(() => [...new Set([...deptNames, ...events.map((e) => e.dept), ...weekly.map((e) => e.dept)])], [deptNames, events, weekly]);
  const canEdit = (e: SchoolEvent) => isAdmin || e.createdBy === myUid;

  async function saveNotice() {
    if (noticeEdit === null || privateIn(noticeEdit)) return;
    try {
      await setDoc(doc(db, `schools/${schoolId}/weeklyNotes/${from}`), {
        text: noticeEdit.trim().slice(0, 1000),
        by: savedRoom(),
        updatedAt: serverTimestamp(),
      });
      setNoticeEdit(null);
      toast('공지사항을 저장했습니다.');
    } catch {
      toast('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
  }

  function print() {
    document.body.classList.add('printing-weekly');
    const done = () => {
      document.body.classList.remove('printing-weekly');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  }

  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const noticeEditor = (
    <div className="stack" style={{ gap: 6 }}>
      <textarea
        className="input"
        rows={4}
        maxLength={1000}
        value={noticeEdit ?? ''}
        onChange={(e) => setNoticeEdit(e.target.value)}
        aria-label="공지사항"
        autoFocus
      />
      <PrivacyError text={noticeEdit ?? ''} />
      <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
        <button className="btn btn-secondary" onClick={() => setNoticeEdit(null)}>
          취소
        </button>
        <button className="btn btn-primary" onClick={saveNotice} disabled={!!privateIn(noticeEdit ?? '')}>
          저장하기
        </button>
      </div>
    </div>
  );

  return (
    <div className="stack" style={{ gap: 14 }}>
      <CalHead
        small={`${Number(titleYear)}년`}
        title={titleWeek}
        sub={range}
        unit="주"
        onMove={(n) => setMonday(addDays(monday, 7 * n))}
        onToday={() => setMonday(mondayOf(new Date()))}
      >
        <button className="btn btn-secondary wk-btn" onClick={print} aria-label="인쇄" title="인쇄">
          <IconExport size={16} />
        </button>
        <button
          className="btn btn-secondary wk-btn"
          onClick={() => downloadWeekly(monday, rows, notice, schoolName).catch(() => toast('엑셀 파일을 만들지 못했습니다.'))}
        >
          <IconDownload size={16} /> 엑셀
        </button>
        {head}
      </CalHead>
      {holidayFail && <p className="muted">공휴일을 불러오지 못했습니다.</p>}

      {/* 화면용: 월중행사 달력과 같은 부서 색 태그 */}
      <ul className="wk-days" ref={listRef}>
        {rows.map((day, i) => {
          const d = days[i];
          const hol = holidays.get(day.date);
          return (
            <li key={day.date} className={day.date === todayKey ? 'today' : ''}>
              <div className={`wk-dayhead${hol ? ' holiday' : ''}`}>
                <span className="ev-daynum">{d.getDate()}</span>
                <span className="wk-wd">{WD[d.getDay()]}</span>
              </div>
              <div className="wk-items">
                {hol && <span className="ev-holiday">{hol}</span>}
                {day.items.map((it) => {
                  const c = deptColor(it.dept, deptNames);
                  return (
                    <button key={it.id} className="wk-card" onClick={() => setOpened({ item: it, fromEvents: it.fromEvents })}>
                      <span className="wk-dept-name">
                        <span className="wk-dot" style={{ background: c.strong }} aria-hidden="true" />
                        {it.dept}
                      </span>
                      <span className="wk-card-text">
                        {it.fromEvents && <span className="wk-tag">월중</span>}
                        {it.content}
                      </span>
                      {it.note && <span className="wk-card-note">{it.note}</span>}
                    </button>
                  );
                })}
              </div>
              <button className="ev-add" onClick={() => setAdding(day.date)} aria-label={`${d.getMonth() + 1}월 ${d.getDate()}일 주간업무 넣기`}>
                <IconPlus size={16} />
              </button>
            </li>
          );
        })}
      </ul>

      <section className="wk-notice-box" aria-label="공지사항">
        <h2 className="wk-notice-title">공지사항</h2>
        {noticeEdit === null ? (
          <button className="wk-notice-btn" onClick={() => setNoticeEdit(notice)} aria-label="공지사항 고치기">
            {notice || <span className="muted">눌러서 이번 주 공지사항을 적어 주세요.</span>}
          </button>
        ) : (
          noticeEditor
        )}
      </section>

      {/* 인쇄용: 학교 서식(요일, 월/일, 업무 계획, 주관, 비고, 공지사항). 화면에는 보이지 않는다. */}
      <div className="wk-sheet">
        <h2 className="wk-title">주간업무계획</h2>
        <div className="wk-info">
          <span>{year}학년도</span>
          <strong>{label}</strong>
          <span>{schoolName}</span>
        </div>
        <table className="wk-table">
          <colgroup>
            <col style={{ width: '13mm' }} />
            <col style={{ width: '15mm' }} />
            <col />
            <col style={{ width: '30mm' }} />
            <col style={{ width: '38mm' }} />
          </colgroup>
          <thead>
            <tr>
              <th>요일</th>
              <th>월/일</th>
              <th>업 무 계 획</th>
              <th>주 관</th>
              <th>비 고</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((day, i) => {
              const n = Math.max(day.items.length, 3);
              return Array.from({ length: n }, (_, r) => {
                const it = day.items[r];
                return (
                  <tr key={`${day.date}-${r}`} className={r === 0 ? 'wk-first' : ''}>
                    {r === 0 && (
                      <>
                        <th rowSpan={n} className="wk-day">
                          {WEEKDAY_NAMES[i]}
                        </th>
                        <td rowSpan={n} className="wk-date">
                          {days[i].getDate()}
                        </td>
                      </>
                    )}
                    <td className="wk-content">{it?.content}</td>
                    <td className="wk-dept">{it?.dept}</td>
                    <td className="wk-note">{it?.note}</td>
                  </tr>
                );
              });
            })}
            <tr className="wk-first wk-notice">
              <th colSpan={2}>공지사항</th>
              <td colSpan={3} className="wk-notice-text">
                {notice}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {adding && <EventDialog weekly schoolId={schoolId} date={adding} depts={depts} onClose={() => setAdding(null)} />}
      {opened &&
        (!opened.fromEvents || canEdit(opened.item) ? (
          <EventDialog
            weekly={!opened.fromEvents}
            canDelete={canEdit(opened.item)}
            schoolId={schoolId}
            date={opened.item.date}
            event={opened.item}
            depts={depts}
            onClose={() => setOpened(null)}
          />
        ) : (
          <EventDetail weekly={!opened.fromEvents} event={opened.item} color={deptColor(opened.item.dept, deptNames)} onClose={() => setOpened(null)} />
        ))}
    </div>
  );
}
