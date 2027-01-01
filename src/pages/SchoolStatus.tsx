import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { version as latest } from '../../package.json';
import { db } from '../firebase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { ACTIVE_DAYS, checkInstall, hostOf, isOlder, listInstalls, removeInstall, stateOf, type Install, type State } from '../lib/installs';
import type { Roles, School } from '../lib/types';

const LABEL: Record<State, string> = { active: '운영 중', opened: '최근 사용 없음', installed: '개설 전', down: '응답 없음' };
const day = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
type Seen = { manager?: string; down?: boolean; failed?: boolean };
type Ours = { id: string; school: School; roles: Roles };

// 운영자 화면의 학교 현황: 우리 사이트의 학교와 자기 서버에 설치한 학교를 한 목록으로 보인다.
export function SchoolStatus({ ours }: { ours: Ours[] }) {
  const toast = useToast();
  const [rows, setRows] = useState<Install[] | null>(null);
  const [seen, setSeen] = useState<Record<string, Seen>>({});
  const [used, setUsed] = useState<Record<string, string>>({});
  const [address, setAddress] = useState('');
  const [target, setTarget] = useState<Install | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const list = await listInstalls();
      if (!alive.current) return;
      setRows(list);
      await Promise.all(
        list.map(async (x) => {
          const found = await checkInstall(x.host, x).catch(() => undefined);
          if (!alive.current) return;
          if (found) setRows((now) => now && now.map((r) => (r.host === x.host ? found.install : r)));
          setSeen((now) => ({ ...now, [x.host]: found === undefined ? { failed: true } : found ? { manager: found.manager } : { down: true } }));
        }),
      );
    } catch {
      if (alive.current) toast('학교 현황을 불러오지 못했습니다.');
    }
  }, [toast]);
  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  useEffect(() => {
    ours.forEach((x) =>
      getDoc(doc(db, `directory/${x.id}`)).then((s) => setUsed((now) => ({ ...now, [x.id]: String(s.data()?.usedOn ?? '') })), () => undefined),
    );
  }, [ours]);

  async function register(e: FormEvent) {
    e.preventDefault();
    const host = hostOf(address);
    if (!host) return toast('학교 주소를 확인해 주세요. 예: https://haneul-school.pages.dev');
    if (host === window.location.hostname || rows?.some((r) => r.host === host)) return toast('이미 목록에 있는 학교입니다.');
    setBusy(true);
    try {
      const found = await checkInstall(host);
      if (!found) return toast('이음 교무실을 설치한 주소가 아니거나 응답이 없습니다.');
      setRows((now) => [...(now ?? []), found.install]);
      setSeen((now) => ({ ...now, [host]: { manager: found.manager } }));
      setAddress('');
      toast(`${found.install.name} 등록을 마쳤습니다.`);
    } catch {
      toast('등록하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!target) return;
    setBusy(true);
    try {
      await removeInstall(target.host);
      setRows((now) => now && now.filter((r) => r.host !== target.host));
      setTarget(null);
      toast('등록을 지웠습니다.');
    } catch {
      toast('처리하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const list = [
    ...ours.map((x) => ({
      key: x.id,
      name: x.school.name,
      host: window.location.host,
      state: stateOf({ opened: true, usedOn: used[x.id] ?? '' }, false),
      usedOn: used[x.id],
      version: latest,
      manager: `${x.roles.ownerName} (${x.roles.ownerEmail})`,
      note: '',
      install: undefined as Install | undefined,
    })),
    ...(rows ?? []).map((x) => {
      const s = seen[x.host];
      return {
        key: x.host,
        name: x.name,
        host: x.host,
        state: stateOf(x, !!s?.down),
        usedOn: x.usedOn,
        version: x.version,
        manager: s?.manager ?? '',
        note: s?.down ? `${day(x.checkedOn)}에 마지막으로 응답` : s?.failed ? '지금 상태를 확인하지 못함' : s ? '' : '확인하는 중',
        install: x as Install | undefined,
      };
    }),
  ];
  const count = (...states: State[]) => list.filter((x) => states.includes(x.state)).length;
  // 응답이 없는 학교도 개설한 적이 있으면 개설한 학교로 센다
  const opened = list.filter((x) => (x.install ? x.install.opened : true)).length;

  return (
    <section className="card center-card wide stack">
      <div>
        <h2 className="card-title">학교 현황</h2>
        <p className="card-sub">최근 {ACTIVE_DAYS}일 안에 교직원이 쓴 학교를 운영 중으로 셉니다. 등록한 학교는 1.3.0부터 내교실에서 교육과정 자료를 받습니다.</p>
      </div>
      <dl className="ss-sum">
        {[
          ['개설한 학교', opened],
          ['운영 중', count('active')],
          ['개설 전', count('installed')],
          ['응답 없음', count('down')],
        ].map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{rows ? n : '-'}</dd>
          </div>
        ))}
      </dl>
      <form className="oc-form" onSubmit={register}>
        <input className="input" aria-label="학교 주소" placeholder="학교 주소" inputMode="url" maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !rows || !address.trim()}>
          학교 등록
        </button>
      </form>
      {rows === null && <p className="empty">불러오는 중입니다.</p>}
      <ul className="list ss-list">
        {list.map((x) => (
          <li key={x.key}>
            <div>
              <div className="row">
                <span className="title">{x.name}</span>
                <span className={`chip ss-${x.state}`}>{LABEL[x.state]}</span>
              </div>
              <div className="muted">
                <a href={`https://${x.host}`} target="_blank" rel="noreferrer">
                  {x.host}
                </a>
                {' · '}
                버전 {x.version}
                {isOlder(x.version, latest) && ' (이전 버전)'}
              </div>
              <div className="muted">{[x.usedOn ? `마지막 사용 ${day(x.usedOn)}` : '사용 기록 없음', x.note].filter(Boolean).join(' · ')}</div>
              {x.manager && <div className="muted">관리자 {x.manager}</div>}
            </div>
            {x.install && (
              <button className="btn btn-secondary btn-sm" onClick={() => setTarget(x.install!)}>
                등록 지우기
              </button>
            )}
          </li>
        ))}
      </ul>
      {target && (
        <ConfirmDialog title="학교 등록 지우기" confirmLabel="등록 지우기" cancelLabel="닫기" danger busy={busy} onCancel={() => setTarget(null)} onConfirm={remove}>
          {target.name} 등록을 지웁니다. 그 학교의 내교실에는 교육과정 자료가 더 나오지 않습니다. 학교 사이트와 자료는 그대로입니다.
        </ConfirmDialog>
      )}
    </section>
  );
}
