import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { IconBackup } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { ymd } from '../lib/rooms';
import { checkBackup, daysSince, downloadBackup, LATE_DAYS, openBackup, restoreRows } from '../lib/schoolBackup';
import { Dialog } from './TimetableDialogs';

export type BackupStep = 'save' | 'open' | null;
const longDay = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const reason = (e: unknown, other: string) => (e instanceof Error && /[가-힣]/.test(e.message) ? e.message : other);

/** 마지막 백업 뒤 30일이 지나면 관리 화면 맨 위에 보인다 */
export function BackupLate({ on, onSave }: { on: string | null; onSave: () => void }) {
  const days = on ? daysSince(on, ymd(new Date())) : 0;
  if (!on || days <= LATE_DAYS) return null;
  return (
    <div className="bk-late">
      <p>
        마지막 백업 뒤 {days}일 지남<small>{longDay(on)}에 받았습니다.</small>
      </p>
      <button className="btn btn-primary" onClick={onSave}>
        백업 받기
      </button>
    </div>
  );
}

export function BackupSection({ on, onStep }: { on: string | null; onStep: (step: BackupStep) => void }) {
  const days = on ? daysSince(on, ymd(new Date())) : 0;
  return (
    <section className="section stack" aria-label="학교 자료 백업">
      <SectionHead icon={<IconBackup size={20} />} title="학교 자료 백업" sub="한 달에 한 번 받아 학교 드라이브에 넣어 두세요." />
      {on !== null && (
        <div className={`bk-state${days > LATE_DAYS ? ' late' : ''}`}>
          <small>마지막 백업</small>
          <strong>{on ? longDay(on) : '없음'}</strong>
          {on && <span>{days < 1 ? '오늘' : days > LATE_DAYS ? `${days}일 지남` : `${days}일 전`}</span>}
        </div>
      )}
      <button className="btn btn-primary" onClick={() => onStep('save')}>
        백업 받기
      </button>
      <button className="btn btn-secondary" onClick={() => onStep('open')}>
        자료 되살리기
      </button>
    </section>
  );
}

export function BackupDialog({ step, schoolId, by, onClose }: { step: 'save' | 'open'; schoolId: string; by: string; onClose: () => void }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  if (step === 'save') return <SaveDialog schoolId={schoolId} onClose={onClose} />;
  if (!opened) return <OpenDialog schoolId={schoolId} onOpened={setOpened} onClose={onClose} />;
  return <PickDialog opened={opened} schoolId={schoolId} by={by} onChange={setOpened} onClose={onClose} />;
}

function SaveDialog({ schoolId, onClose }: { schoolId: string; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = password.length >= 8 && password === again;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      const { noted } = await downloadBackup(schoolId, password);
      noted.catch(() => toast('파일은 받았지만 마지막 백업 날짜를 적지 못했습니다.'));
      toast('백업 파일을 받았습니다.');
      onClose();
    } catch {
      toast('백업을 마치지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.');
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="백업 받기"
      className="ny-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            그만두기
          </button>
          <button type="submit" form="bk-form" className="btn btn-primary" disabled={!ready || busy}>
            {busy ? '받는 중' : '파일 받기'}
          </button>
        </>
      }
    >
      <form id="bk-form" className="stack" style={{ gap: 16 }} onSubmit={submit}>
        <dl className="bk-what">
          <dt>담는 것</dt>
          <dd>월중행사, 주간업무, 학사일정, 시간표, 업무분장과 부서 목록, 학적현황 인원수, 특별실과 고정 시간표, 하루 교시, 교실 위치, 취합·서식, 매뉴얼의 글</dd>
          <dt>빼는 것</dt>
          <dd>방문자, 고장신고, 특별실 예약과 PIN, 새 학년도 준비 자료, 시간표의 이전 사본, 학교 코드, 교직원 계정, 내교실</dd>
        </dl>
        <div className="field">
          <label htmlFor="bk-pw">백업 비밀번호</label>
          <input id="bk-pw" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="bk-hint" autoFocus />
        </div>
        <div className="field">
          <label htmlFor="bk-pw2">비밀번호 확인</label>
          <input id="bk-pw2" className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} onBlur={() => setLeft(true)} onFocus={() => setLeft(false)} aria-describedby="bk-hint" />
          {again && (left ? password !== again : !password.startsWith(again)) && (
            <span className="error" role="alert">
              비밀번호가 서로 다릅니다.
            </span>
          )}
          <span className="hint" id="bk-hint">
            8자 이상으로 정해 주세요. 비밀번호를 잊으면 파일을 열 수 없고, 다시 알려 드릴 방법도 없습니다.
          </span>
        </div>
      </form>
    </Dialog>
  );
}

type Opened = Awaited<ReturnType<typeof checkBackup>>;

function OpenDialog({ schoolId, onOpened, onClose }: { schoolId: string; onOpened: (o: Opened) => void; onClose: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || !password || busy) return;
    setBusy(true);
    setError('');
    try {
      onOpened(await checkBackup(schoolId, await openBackup(file, password, schoolId)));
    } catch (x) {
      setError(reason(x, '파일을 열지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.'));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="백업 파일 열기"
      className="ny-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            그만두기
          </button>
          <button type="submit" form="bk-form" className="btn btn-primary" disabled={!file || !password || busy}>
            {busy ? '여는 중' : '파일 열기'}
          </button>
        </>
      }
    >
      <form id="bk-form" className="stack" style={{ gap: 16 }} onSubmit={submit}>
        <div className="bk-file">
          <span>{file ? file.name : '고른 파일 없음'}</span>
          <button type="button" className="btn btn-secondary" onClick={() => picker.current?.click()} disabled={busy}>
            {file ? '다른 파일' : '파일 고르기'}
          </button>
          <input
            ref={picker}
            type="file"
            hidden
            aria-label="백업 파일"
            onChange={(e) => {
              if (e.target.files?.[0]) setFile(e.target.files[0]);
              setError('');
              e.target.value = '';
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="bk-pw">백업 비밀번호</label>
          <input id="bk-pw" className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby="bk-error" />
          {error && (
            <span className="error" id="bk-error" role="alert">
              {error}
            </span>
          )}
        </div>
        <p className="bk-sum">파일을 열어도 지금 자료는 바뀌지 않습니다. 다음 화면에서 되살릴 것을 고릅니다.</p>
      </form>
    </Dialog>
  );
}

function PickDialog({ opened, schoolId, by, onChange, onClose }: { opened: Opened; schoolId: string; by: string; onChange: (o: Opened) => void; onClose: () => void }) {
  const toast = useToast();
  const { backup, lost, changed, year } = opened;
  const top = useRef<HTMLParagraphElement>(null);
  const [error, setError] = useState('');
  useEffect(() => top.current?.focus(), []); // 창이 바뀐 것을 화면 읽기 프로그램이 알 수 있게
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => [...new Set(lost.map((r) => r.group))].map((name) => ({ name, rows: lost.filter((r) => r.group === name) })), [lost]);
  const chosen = lost.filter((r) => picked.has(r.key));

  const mark = (keys: string[], on: boolean) => {
    const next = new Set(picked);
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
    setPicked(next);
  };

  async function restore() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const put = await restoreRows(schoolId, backup, chosen, by);
      toast(`${put}건을 되살렸습니다.${put < chosen.length ? ` ${chosen.length - put}건은 그사이 다시 생겨 그대로 두었습니다.` : ''}`);
      onClose();
    } catch (e) {
      setError(reason(e, '다 되살리지 못했습니다. 남은 것을 확인하고 다시 해 주세요.'));
      // 나눠 넣다 멈췄을 수 있으므로 남은 것을 다시 견준다
      await checkBackup(schoolId, backup).then(onChange, () => undefined);
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="되살릴 자료"
      className="ny-dialog"
      busy={busy}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            {lost.length ? '그만두기' : '닫기'}
          </button>
          {lost.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={restore} disabled={!chosen.length || busy}>
              {busy ? '되살리는 중' : chosen.length ? `${chosen.length}건 되살리기` : '되살리기'}
            </button>
          )}
        </>
      }
    >
      <p className="bk-sum" ref={top} tabIndex={-1}>
        {lost.length ? `${longDay(backup.savedOn)} 백업에는 있고 지금은 없는 자료입니다.` : `${longDay(backup.savedOn)} 백업에서 지워진 자료가 없습니다.`}
        {changed > 0 && ` 그 뒤에 고친 자료 ${changed}건은 지금 것을 그대로 둡니다.`}
        {backup.year !== year && ` ${backup.year}학년도 백업이라 업무분장, 시간표, 학적현황은 되살리지 않습니다.`}
      </p>
      {groups.length > 0 && (
        <ul className="bk-list">
          {groups.map(({ name, rows }) => {
            const n = rows.filter((r) => picked.has(r.key)).length;
            const open = unfolded.includes(name);
            return (
              <li key={name}>
                <div className="bk-row">
                  <label>
                    <Check all={n === rows.length} some={n > 0} disabled={busy} onChange={(on) => mark(rows.map((r) => r.key), on)} />
                    {name}
                  </label>
                  <em>
                    {rows.length}건 중 {n}건
                  </em>
                  <button type="button" className="btn-text" aria-expanded={open} aria-label={`${name} ${open ? '접기' : '펼치기'}`} onClick={() => setUnfolded(open ? unfolded.filter((x) => x !== name) : [...unfolded, name])}>
                    {open ? '접기' : '펼치기'}
                  </button>
                </div>
                {open && (
                  <ul className="bk-items">
                    {rows.map((r) => (
                      <li key={r.key}>
                        <label>
                          <input type="checkbox" checked={picked.has(r.key)} disabled={busy} onChange={(e) => mark([r.key], e.target.checked)} />
                          {r.date && <span>{r.date.slice(0, 4) === backup.savedOn.slice(0, 4) ? longDay(r.date).split('년 ')[1] : r.date.replaceAll('-', '.')}</span>}
                          <b>{r.title}</b>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {chosen.some((r) => r.docs?.[0].startsWith('rooms/') && !r.docs[0].endsWith('/current')) && <p className="bk-sum">되살린 특별실은 관리 화면의 특별실에서 담당자 PIN을 새로 정해 주세요.</p>}
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </Dialog>
  );
}

/** 일부만 골랐으면 가운데 줄로 보이는 칸 */
function Check({ all, some, disabled, onChange }: { all: boolean; some: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some && !all;
  }, [all, some]);
  return <input ref={ref} type="checkbox" checked={all} disabled={disabled} onChange={() => onChange(!all)} />;
}
