import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { EventDetail, EventDialog } from '../components/EventDialog';
import { IconPlus } from '../components/Icons';
import { useCollects, useSent } from '../lib/collects';
import { deptColor } from '../lib/dept';
import { useSession } from '../lib/session';
import type { WeeklyItem } from '../lib/types';
import { ymd } from '../lib/weekly';
import { DueTag } from './CollectPage';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
type Item = WeeklyItem & { fromEvents: boolean };

// 홈: 오늘의 일정. 오늘 날짜의 월중행사와 주간업무를 함께 보여 준다. '입력하기'는 월중행사로 넣는다.
export function TodayBox() {
  const { access } = useSession();
  const signed = access.kind === 'admin' || access.kind === 'device';
  const schoolId = signed ? access.schoolId : '';
  const myUid = signed ? access.user.uid : '';
  const isAdmin = access.kind === 'admin';
  const today = new Date();
  const todayKey = ymd(today);
  const [events, setEvents] = useState<Item[]>([]);
  const [weekly, setWeekly] = useState<Item[]>([]);
  const [deptNames, setDeptNames] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<Item | null>(null);

  useEffect(() => {
    if (!schoolId) return;
    const read = (c: string, set: (v: Item[]) => void, fromEvents: boolean) =>
      onSnapshot(
        query(collection(db, `schools/${schoolId}/${c}`), where('date', '==', todayKey)),
        (s) => set(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WeeklyItem, 'id'>), fromEvents }))),
        () => set([]),
      );
    const offE = read('events', setEvents, true);
    const offW = read('weekly', setWeekly, false);
    const offD = onSnapshot(
      doc(db, `schools/${schoolId}/config/departments`),
      (s) => setDeptNames((s.data()?.names as string[] | undefined) ?? []),
      () => setDeptNames([]),
    );
    return () => {
      offE();
      offW();
      offD();
    };
  }, [schoolId, todayKey]);

  const collects = useCollects(schoolId, 'soon', todayKey);
  const { sent } = useSent(myUid);
  // 제출함으로 표시한 취합은 홈에서 뺀다
  const dues = Array.isArray(collects) ? collects.filter((c) => !sent.includes(c.id)) : [];

  const byCreated = (a: Item, b: Item) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
  const list = useMemo(() => [...[...events].sort(byCreated), ...[...weekly].sort(byCreated)], [events, weekly]);
  const depts = useMemo(() => [...new Set([...deptNames, ...list.map((e) => e.dept)])], [deptNames, list]);

  return (
    <section className="today-box" aria-label="오늘의 일정">
      <div className="spread">
        <h2 className="today-title">
          TODAY
          <span className="today-date">
            {today.getMonth() + 1}월 {today.getDate()}일 ({WEEKDAYS[today.getDay()]})
          </span>
        </h2>
        <button className="btn-text" onClick={() => setAdding(true)}>
          <IconPlus size={14} /> 입력하기
        </button>
      </div>
      {list.length === 0 ? (
        <p className="muted">오늘은 등록된 일정이 없습니다.</p>
      ) : (
        <div className="today-list">
          {list.map((e) => {
            const c = deptColor(e.dept, deptNames);
            return (
              <button key={e.id} className="ev-card" style={{ background: c.soft, borderLeftColor: c.strong }} onClick={() => setOpened(e)}>
                <span className="ev-dept" style={{ color: c.strong }}>
                  {e.dept}
                </span>
                <span className="ev-text">{e.content}</span>
              </button>
            );
          })}
        </div>
      )}
      {dues.length > 0 && (
        <div className="co-today">
          <h3>취합 마감</h3>
          {dues.map((c) => (
            <div key={c.id}>
              <DueTag due={c.due} today={todayKey} />
              <span className="co-dept" style={{ color: deptColor(c.dept, deptNames).strong }}>
                {c.dept}
              </span>
              <strong>{c.title}</strong>
              <a href={c.url} target="_blank" rel="noopener noreferrer" aria-label={`${c.title} 시트 열기`}>
                시트 열기
              </a>
            </div>
          ))}
        </div>
      )}
      {adding && <EventDialog schoolId={schoolId} date={todayKey} depts={depts} onClose={() => setAdding(false)} />}
      {opened &&
        (!opened.fromEvents || isAdmin || opened.createdBy === myUid ? (
          <EventDialog
            weekly={!opened.fromEvents}
            canDelete={isAdmin || opened.createdBy === myUid}
            schoolId={schoolId}
            date={opened.date}
            event={opened}
            depts={depts}
            onClose={() => setOpened(null)}
          />
        ) : (
          <EventDetail weekly={!opened.fromEvents} event={opened} color={deptColor(opened.dept, deptNames)} onClose={() => setOpened(null)} />
        ))}
    </section>
  );
}
