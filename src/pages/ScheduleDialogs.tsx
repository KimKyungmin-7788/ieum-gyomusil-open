import { PrivacyError } from '../components/PrivacyError';
import { privateIn } from '../lib/privacy';
import { useState, type FormEvent } from 'react';
import { useToast } from '../components/Toast';
import {
  applyDiffs,
  courseList,
  isHoliday,
  newItem,
  updateSchedule,
  weekdayOf,
  yearEnd,
  yearStart,
  type Diff,
  type Draft,
  type Schedule,
  type ScheduleItem,
} from '../lib/schedule';
import { COURSES, courseLabel, type CourseId } from '../lib/timetable';
import { Dialog } from './TimetableDialogs';

export const COURSE_NAMES: Record<CourseId, string> = { elem: '초등', middle: '중학', high: '고등', major: '전공과' };

const day = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;

/** 바뀐 날짜만 표시한다 */
function Side({ x, other }: { x?: Draft; other?: Draft }) {
  if (!x) return <span className="none">없음</span>;
  const mark = (on: boolean, s: string) => (on ? <mark>{s}</mark> : s);
  const from = !!other && other.from !== x.from;
  const to = !!other && other.to !== x.to;
  return (
    <>
      <span className="d">
        {x.from === x.to ? (
          mark(from || to, `${day(x.from)} (${weekdayOf(x.from)})`)
        ) : (
          <>
            {mark(from, day(x.from))}~{mark(to, day(x.to))}
          </>
        )}
      </span>
      {mark(!!other && other.name !== x.name, x.name)}
      {(x.c.length > 0 || !!other?.c.length) && <small> {mark(!!other && String(other.c) !== String(x.c), x.c.map(courseLabel).join('·') || '모든 과정')}</small>}
    </>
  );
}

function kindOf({ kind, mine, theirs }: Diff, source: string) {
  if (kind === 'added') return `${source}에만 있음`;
  if (kind === 'missing') return `${source}에 없음`;
  if (mine!.from !== theirs!.from || mine!.to !== theirs!.to) return '날짜 바뀜';
  return mine!.name === theirs!.name ? '과정 바뀜' : '이름 바뀜';
}

// 나이스나 엑셀과 다른 일정만 보여 주고, 하나씩 고른 것만 반영한다.
export function CompareDialog({
  source,
  diffs,
  problems,
  kept,
  onSave,
  onClose,
}: {
  source: '나이스' | '엑셀';
  diffs: Diff[];
  problems: string[];
  kept: string[];
  onSave: (change: (now: Schedule) => Schedule) => Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  // 새 자료에 없는 일정은 학교가 직접 넣은 것일 수 있어 그대로 두기로 시작한다.
  const [picked, setPicked] = useState(
    () => new Set(diffs.filter((d) => d.kind !== 'missing' && !(source === '나이스' && kept.includes(d.key))).map((d) => d.key)),
  );
  const [busy, setBusy] = useState(false);
  const choose = (key: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
  const chosen = diffs.filter((d) => picked.has(d.key));

  async function save() {
    setBusy(true);
    try {
      await onSave((now) => ({
        items: applyDiffs(now.items, chosen),
        kept: source === '나이스' ? diffs.filter((d) => !picked.has(d.key)).map((d) => d.key) : now.kept,
      }));
      toast(chosen.length ? `${chosen.length}건을 반영했습니다.` : '모두 그대로 두었습니다.');
      onClose();
    } catch {
      toast('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={source === '나이스' ? `나이스와 다른 일정 ${diffs.length}건` : `엑셀과 다른 일정 ${diffs.length}건`}
      className="sc-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            그만두기
          </button>
          {diffs.length > 0 && (
            <button type="button" className="btn btn-primary event-save" onClick={save} disabled={busy}>
              {chosen.length ? `${chosen.length}건 반영하기` : '모두 그대로 두기'}
            </button>
          )}
        </>
      }
    >
      {problems.length > 0 && (
        <ul className="tt-problems">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {diffs.length > 0 && (
        <table className="sc-diff">
          <thead>
            <tr>
              <th>구분</th>
              <th>지금</th>
              <th>{source}</th>
              <th aria-label="고르기" />
            </tr>
          </thead>
          <tbody>
            {diffs.map((d) => {
              const on = picked.has(d.key);
              return (
                <tr key={d.key}>
                  <td className="sc-kind">{kindOf(d, source)}</td>
                  <td data-t="지금">
                    <Side x={d.mine} />
                  </td>
                  <td data-t={source}>
                    <Side x={d.theirs} other={d.mine} />
                  </td>
                  <td>
                    <div className="seg" role="group" aria-label={`${(d.mine ?? d.theirs)!.name} 고르기`}>
                      <button type="button" className={on ? '' : 'on'} aria-pressed={!on} onClick={() => choose(d.key, false)}>
                        그대로 두기
                      </button>
                      <button type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => choose(d.key, true)}>
                        {d.kind === 'missing' ? '지우기' : '반영'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Dialog>
  );
}

export function ItemDialog({ schoolId, year, item, today, onClose }: { schoolId: string; year: number; item?: ScheduleItem; today: string; onClose: () => void }) {
  const toast = useToast();
  const min = yearStart(year);
  const max = yearEnd(year);
  const first = item?.from ?? (today >= min && today <= max ? today : min);
  const [name, setName] = useState(item?.name ?? '');
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(item?.to ?? first);
  const [courses, setCourses] = useState<CourseId[]>(item?.c.length ? item.c : COURSES.map((c) => c.id));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ready = !!name.trim() && !!from && to >= from && courses.length > 0 && !privateIn(name);

  async function write(change: (now: Schedule) => Schedule, done: string) {
    setBusy(true);
    try {
      await updateSchedule(schoolId, year, change);
      toast(done);
      onClose();
    } catch {
      toast('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    const moved = !item || item.from !== from || item.to !== to;
    const next: Draft = { name: name.trim(), from, to, c: courseList(courses), h: moved ? isHoliday(from, to) : item.h };
    write(
      (now) => ({ ...now, items: item ? now.items.map((x) => (x.id === item.id ? { id: x.id, ...next } : x)) : [...now.items, newItem(next)] }),
      item ? '일정을 고쳤습니다.' : '일정을 추가했습니다.',
    );
  }

  return (
    <Dialog
      title={item ? '일정 수정' : '일정 추가'}
      busy={busy}
      onClose={onClose}
      foot={
        confirmDelete ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)} disabled={busy}>
              그만두기
            </button>
            <button
              type="button"
              className="btn btn-danger event-save"
              disabled={busy}
              onClick={() => write((now) => ({ ...now, items: now.items.filter((x) => x.id !== item!.id) }), '일정을 지웠습니다.')}
            >
              이 일정 지우기
            </button>
          </>
        ) : (
          <>
            {item && (
              <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                지우기
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              그만두기
            </button>
            <button type="submit" form="sc-form" className="btn btn-primary event-save" disabled={!ready || busy}>
              저장하기
            </button>
          </>
        )
      }
    >
      <form id="sc-form" className="stack" onSubmit={save}>
        <div className="field">
          <label htmlFor="sc-name">행사 이름</label>
          <input id="sc-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required autoFocus={!item} />
          <PrivacyError text={name} />
        </div>
        <div className="sc-two">
          <div className="field">
            <label htmlFor="sc-from">시작일</label>
            <input
              id="sc-from"
              className="input"
              type="date"
              min={min}
              max={max}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (to < e.target.value || to === from) setTo(e.target.value);
              }}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="sc-to">끝나는 날</label>
            <input id="sc-to" className="input" type="date" min={from || min} max={max} value={to} onChange={(e) => setTo(e.target.value)} required />
          </div>
        </div>
        <div className="field" role="group" aria-labelledby="sc-course">
          <label id="sc-course">과정</label>
          <div className="sc-courses">
            {COURSES.map(({ id }) => (
              <label key={id}>
                <input type="checkbox" checked={courses.includes(id)} onChange={(e) => setCourses(e.target.checked ? [...courses, id] : courses.filter((c) => c !== id))} />
                {COURSE_NAMES[id]}
              </label>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
