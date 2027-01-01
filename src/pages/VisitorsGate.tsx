import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconCheck, IconChevronLeft, IconChevronRight } from '../components/Icons';
import { useToast } from '../components/Toast';
import { authorLabel } from '../lib/author';
import { hideAuthor } from '../lib/privacy';
import { parseYmd, schoolWeek, ymd } from '../lib/rooms';
import { checkIn, undoCheckIn, useCheckins, visitsByDate, WEEKDAYS, type Visit } from '../lib/visitors';
import type { Checkin, Visitor } from '../lib/types';

type Mode = 'day' | 'week' | 'month';
type Props = { schoolId: string; visitors: Visitor[]; onOpen: (v: Visitor) => void };

const MODES: { id: Mode; label: string }[] = [
  { id: 'day', label: '하루' },
  { id: 'week', label: '한 주' },
  { id: 'month', label: '한 달' },
];

function datesOf(mode: Mode, date: string) {
  const d = parseYmd(date);
  if (mode === 'day') return [date];
  if (mode === 'week') return schoolWeek(d).map(ymd);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return Array.from({ length: last }, (_, i) => ymd(new Date(d.getFullYear(), d.getMonth(), i + 1)));
}

// 하루 이동은 주말을 건너뛴다.
function shift(mode: Mode, date: string, step: number) {
  const d = parseYmd(date);
  if (mode === 'month') return ymd(new Date(d.getFullYear(), d.getMonth() + step, 1));
  if (mode === 'week') return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * step));
  do d.setDate(d.getDate() + step);
  while (d.getDay() === 0 || d.getDay() === 6);
  return ymd(d);
}

const dayLabel = (k: string) => {
  const d = parseYmd(k);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
};

function rangeLabel(mode: Mode, dates: string[]) {
  if (mode === 'day') return dayLabel(dates[0]);
  const a = parseYmd(dates[0]);
  const b = parseYmd(dates[dates.length - 1]);
  if (mode === 'month') return `${a.getFullYear()}년 ${a.getMonth() + 1}월`;
  return `${a.getMonth() + 1}월 ${a.getDate()}일 ~ ${b.getMonth() === a.getMonth() ? '' : `${b.getMonth() + 1}월 `}${b.getDate()}일`;
}

// 출입 현황: 고른 기간에 오는 방문자와 입실 확인
export function VisitorsGate({ schoolId, visitors, onOpen }: Props) {
  const toast = useToast();
  const today = ymd(new Date());
  const [mode, setMode] = useState<Mode>('day');
  const [date, setDate] = useState(today);
  const [undo, setUndo] = useState<Visit | null>(null);
  const [busy, setBusy] = useState('');

  const dates = datesOf(mode, date);
  const groups = visitsByDate(visitors, dates);
  const ids = [...new Set(groups.flatMap((g) => g.visits.map((x) => x.v.id)))];
  const checkins = useCheckins(schoolId, ids);
  const total = groups.reduce((n, g) => n + g.visits.length, 0);
  const checked = groups.reduce((n, g) => n + g.visits.filter((x) => checkins[x.v.id]?.[x.date]).length, 0);
  const shown = mode === 'month' ? groups.filter((g) => g.visits.length > 0) : groups;
  const isNow = dates.includes(today);

  async function check(x: Visit) {
    const key = `${x.v.id}_${x.date}`;
    setBusy(key);
    try {
      await checkIn(schoolId, x.v.id, x.date, authorLabel());
      toast(`${x.v.name} 님 입실을 확인했습니다.`);
    } catch {
      toast('입실 확인을 저장하지 못했습니다.');
    }
    setBusy('');
  }

  async function doUndo() {
    if (!undo) return;
    setBusy(`${undo.v.id}_${undo.date}`);
    try {
      await undoCheckIn(schoolId, undo.v.id, undo.date);
      toast('입실 확인을 되돌렸습니다.');
    } catch {
      toast('되돌리지 못했습니다.');
    }
    setBusy('');
    setUndo(null);
  }

  return (
    <div className="stack vg" style={{ gap: 12 }}>
      <div className="vg-bar">
        <div className="vg-modes" role="radiogroup" aria-label="보기">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="vg-nav">
          <button type="button" className="icon-btn" onClick={() => setDate(shift(mode, date, -1))} aria-label="이전">
            <IconChevronLeft size={18} />
          </button>
          <strong className="vg-range">{rangeLabel(mode, dates)}</strong>
          <button type="button" className="icon-btn" onClick={() => setDate(shift(mode, date, 1))} aria-label="다음">
            <IconChevronRight size={18} />
          </button>
          {!isNow && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDate(today)}>
              오늘
            </button>
          )}
          <input type="date" className="input vg-date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜 고르기" />
        </div>
      </div>

      <p className="muted vg-sum">
        방문 {total}건 · 입실 확인 {checked}건
      </p>

      {total === 0 && <p className="muted vl-empty">이 기간에 오는 방문자가 없습니다.</p>}

      {total > 0 &&
        shown.map((g) => (
          <section key={g.date} className="vg-day">
            {mode !== 'day' && (
              <h3 className={`vg-day-head${g.date === today ? ' today' : ''}`}>
                {dayLabel(g.date)}
                {g.date === today && <span className="chip">오늘</span>}
              </h3>
            )}
            {g.visits.length === 0 ? (
              <p className="muted vg-none">방문 없음</p>
            ) : (
              <ul className="vg-list">
                {g.visits.map((x) => (
                  <GateRow
                    key={x.v.id}
                    x={x}
                    today={today}
                    record={checkins[x.v.id]?.[x.date]}
                    busy={busy === `${x.v.id}_${x.date}`}
                    onOpen={() => onOpen(x.v)}
                    onCheck={() => check(x)}
                    onUndo={() => setUndo(x)}
                  />
                ))}
              </ul>
            )}
          </section>
        ))}

      {undo && (
        <ConfirmDialog title="입실 확인을 되돌릴까요?" confirmLabel="되돌리기" cancelLabel="그대로 두기" busy={!!busy} onConfirm={doUndo} onCancel={() => setUndo(null)}>
          {undo.v.name} 님의 {dayLabel(undo.date)} 입실 확인 기록을 지웁니다.
        </ConfirmDialog>
      )}
    </div>
  );
}

type RowProps = { x: Visit; today: string; record?: Checkin; busy: boolean; onOpen: () => void; onCheck: () => void; onUndo: () => void };

function GateRow({ x, today, record, busy, onOpen, onCheck, onUndo }: RowProps) {
  const { v } = x;
  const at = record?.at?.toDate();
  const atLabel = at ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : '';
  return (
    <li className={`vg-row${record ? ' done' : ''}`}>
      <span className="vg-time">{x.time || '시간 미정'}</span>
      <button type="button" className="vg-info" onClick={onOpen}>
        <span className="vg-who">
          <span className={`chip${v.kind === 'regular' ? '' : ' chip-gray'}`}>{v.kind === 'regular' ? '정기' : '단기'}</span>
          <strong>{v.name}</strong>
          {v.org && <span className="vg-sub">{v.org}</span>}
        </span>
        <span className="vg-sub">
          {[v.purpose + (v.spec ? ` · ${v.spec}` : ''), [v.dept, v.staff].filter(Boolean).join(' '), v.car && `차량 ${v.car}`].filter(Boolean).join('  |  ')}
        </span>
      </button>
      <span className="vg-check">
        {record ? (
          <button type="button" className="vg-done" onClick={onUndo} disabled={busy} aria-label={`${v.name} 입실 확인됨, 되돌리기`}>
            <IconCheck size={15} /> 입실{atLabel && ` ${atLabel}`}
            <small>{hideAuthor(record.by)}</small>
          </button>
        ) : x.date > today ? (
          <span className="vg-later">예정</span>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCheck} disabled={busy}>
            입실 확인
          </button>
        )}
      </span>
    </li>
  );
}
