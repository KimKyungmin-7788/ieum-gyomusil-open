import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { issueOpenCode, listOpenCodes, openCodeMail, removeOpenCode, type OpenCode } from '../lib/openCode';
import { formatOpenCode } from '../lib/openCodeText';

// 운영자 화면의 개설 코드 칸. 도입 문의를 확인한 학교에 코드를 하나씩 내준다.
export function OpenCodes() {
  const toast = useToast();
  const [rows, setRows] = useState<OpenCode[] | null>(null);
  const [school, setSchool] = useState('');
  const [target, setTarget] = useState<OpenCode | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await listOpenCodes());
    } catch {
      toast('개설 코드를 불러오지 못했습니다.');
    }
  }, [toast]);
  useEffect(() => void load(), [load]);

  const live = (r: OpenCode) => r.expiresAt.toMillis() > Date.now();

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await work();
      toast(done);
      await load();
      return true;
    } catch {
      toast('처리하지 못했습니다. 다시 시도해 주세요.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function issue(e: FormEvent) {
    e.preventDefault();
    const name = school.trim();
    if (!name) return;
    if (rows?.some((r) => r.school === name && live(r))) {
      toast('이미 발급한 코드가 있습니다. 새로 내려면 먼저 취소해 주세요.');
      return;
    }
    if (await run(() => issueOpenCode(name), `${name} 개설 코드를 발급했습니다.`)) setSchool('');
  }

  async function copy(row: OpenCode) {
    try {
      await navigator.clipboard.writeText(openCodeMail(row));
      toast('안내문을 복사했습니다.');
    } catch {
      toast('복사하지 못했습니다.');
    }
  }

  return (
    <section className="card center-card wide stack">
      <div>
        <h2 className="card-title">개설 코드</h2>
        <p className="card-sub">도입 문의를 확인한 학교에 발급합니다. 30일 동안 쓸 수 있습니다.</p>
      </div>
      <form className="oc-form" onSubmit={issue}>
        <input className="input" aria-label="학교 이름" placeholder="학교 이름" maxLength={40} value={school} onChange={(e) => setSchool(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !rows || !school.trim()}>
          코드 발급
        </button>
      </form>
      {rows === null && <p className="empty">불러오는 중입니다.</p>}
      {rows?.length === 0 && <p className="empty">발급한 코드가 없습니다.</p>}
      {rows && rows.length > 0 && (
        <ul className="list">
          {rows.map((r) => (
            <li key={r.code}>
              <div>
                <div className="title">{r.school}</div>
                <div className="muted">
                  <b className="oc-code">{formatOpenCode(r.code)}</b>{' '}
                  {live(r) ? `${r.expiresAt.toDate().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}까지` : '기간 지남'}
                </div>
              </div>
              <div className="row">
                {live(r) && (
                  <button className="btn btn-secondary btn-sm" onClick={() => copy(r)}>
                    안내문 복사
                  </button>
                )}
                <button className="btn btn-secondary btn-sm" onClick={() => setTarget(r)}>
                  {live(r) ? '코드 취소' : '지우기'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {target && (
        <ConfirmDialog
          title="개설 코드 취소"
          confirmLabel="코드 취소"
          cancelLabel="닫기"
          danger
          busy={busy}
          onCancel={() => setTarget(null)}
          onConfirm={async () => {
            if (await run(() => removeOpenCode(target.code), '개설 코드를 취소했습니다.')) setTarget(null);
          }}
        >
          {target.school}의 코드로 더는 설치 페이지를 열 수 없습니다. 이미 설치한 학교에는 영향이 없습니다.
        </ConfirmDialog>
      )}
    </section>
  );
}
