import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Brand } from '../components/Brand';
import { CodeInput } from '../components/CodeInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GoogleButton } from '../components/GoogleButton';
import { IconRefresh, IconRepair } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { CODE_LENGTH, formatCode } from '../lib/code';
import { isPermissionDenied } from '../lib/format';
import { accountRef, apply, removeAccount, type Account } from '../lib/members';
import { hideName, privateIn } from '../lib/privacy';
import { issueRepairCode, useRepairs } from '../lib/repairs';
import { useSession } from '../lib/session';
import { AccountList } from './AccountsSection';
import { RepairBoard } from './RepairsPage';

// 외부업체 화면(/repair/학교). 구글 계정으로 신청하고 승인받으면 고장신고만 보고 처리 결과를 적는다.
export function RepairGate() {
  const { schoolId = '' } = useParams();
  const { access, leave } = useSession();
  const user = 'user' in access && access.user && !access.user.isAnonymous ? access.user : null;
  const uid = user?.uid;
  const [school, setSchool] = useState('');
  // null은 확인하는 중, 빈 글자는 아직 신청하지 않음
  const [status, setStatus] = useState<Account['status'] | '' | null>(null);

  useEffect(() => {
    getDoc(doc(db, `directory/${schoolId}`)).then((s) => setSchool(String(s.data()?.name ?? '')), () => undefined);
  }, [schoolId]);
  // 내보내면 열려 있던 목록도 바로 닫히게 내 기록을 지켜본다.
  useEffect(() => {
    setStatus(null);
    if (!uid) return;
    return onSnapshot(accountRef(schoolId, 'repairers', uid), (s) => {
      // 아직 서버가 받지 않은 신청은 세지 않는다. 틀린 코드면 곧 거절된다.
      if (!s.metadata.hasPendingWrites) setStatus(s.data()?.status ?? '');
    }, () => setStatus(''));
  }, [schoolId, uid]);

  if (user && status === null) return null;
  if (user && status === 'approved') return <VendorBoard schoolId={schoolId} school={school} uid={user.uid} onLeave={leave} />;
  return (
    <main className="center-page">
      <Brand sub={school || undefined} />
      {!user ? (
        <div className="card center-card stack">
          <div>
            <h2 className="card-title">고장신고 업체 입장</h2>
            <p className="card-sub">구글 계정으로 로그인합니다. 처음이면 업체 코드로 신청하고 승인받습니다.</p>
          </div>
          <GoogleButton auth={auth} chooseAccount />
        </div>
      ) : status === 'waiting' ? (
        <div className="card center-card stack">
          <div>
            <h2 className="card-title">승인 대기</h2>
            <p className="card-sub">학교에서 승인하면 이 화면에서 바로 들어갑니다.</p>
          </div>
          <p className="signed-as">{user.email}</p>
          <div className="row">
            <button className="btn btn-secondary" onClick={() => leave()}>
              로그아웃하기
            </button>
            <button className="btn-text" onClick={() => removeAccount(schoolId, 'repairers', user.uid).catch(() => undefined)}>
              신청 취소하기
            </button>
          </div>
        </div>
      ) : (
        <RepairApply schoolId={schoolId} user={user} onOther={leave} />
      )}
      <p className="legal-links">
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관</a>
      </p>
    </main>
  );
}

function VendorBoard({ schoolId, school, uid, onLeave }: { schoolId: string; school: string; uid: string; onLeave: () => void }) {
  const list = useRepairs(schoolId);

  return (
    <main className="rp-vendor">
      <div className="spread">
        <strong>{school}</strong>
        <button className="btn-text" onClick={onLeave}>
          로그아웃하기
        </button>
      </div>
      <section className="tab-panel">
        <RepairBoard schoolId={schoolId} uid={uid} role="vendor" list={list} />
      </section>
      <p className="legal-links">
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관</a>
      </p>
    </main>
  );
}

function RepairApply({ schoolId, user, onOther }: { schoolId: string; user: User; onOther: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (code.length !== CODE_LENGTH) return setError('코드 6자리를 모두 입력해 주세요.');
    if (!name.trim()) return setError('이름을 적어 주세요.');
    const why = privateIn(hideName(name));
    if (why) return setError(why);
    setBusy(true);
    try {
      await apply(schoolId, 'repairers', user, { code, name: name.trim() });
    } catch (err) {
      setError(isPermissionDenied(err) ? '코드가 맞지 않습니다. 다시 확인해 주세요.' : '신청하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
      setBusy(false);
    }
  }

  return (
      <form className="card center-card stack" onSubmit={submit} noValidate>
        <div>
          <h2 className="card-title">업체 입장 신청</h2>
          <p className="card-sub">처음 한 번만 적습니다. 학교 관리자가 이메일과 이름을 보고 승인합니다.</p>
        </div>
        <div className="spread signed-as">
          <span>{user.email}</span>
          <button type="button" className="btn-text" onClick={onOther}>
            다른 계정
          </button>
        </div>
        <div className="field">
          <label>업체 코드</label>
          <CodeInput value={code} onChange={setCode} label="업체 코드" />
        </div>
        <div className="field">
          <label htmlFor="rp-name">이름</label>
          <input id="rp-name" className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <span className="hint">학교 관리 화면에 끝 글자를 가려 보입니다.</span>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? '확인하는 중' : '신청하기'}
        </button>
      </form>
  );
}

/** 관리 화면의 업체 코드 칸 */
export function RepairCodeSection({ schoolId, isOwner }: { schoolId: string; isOwner: boolean }) {
  const toast = useToast();
  // undefined는 불러오는 중, 빈 글자는 아직 없음
  const [code, setCode] = useState<string>();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => onSnapshot(doc(db, `schools/${schoolId}/private/repairCode`), (s) => setCode(s.data()?.code ?? ''), () => undefined), [schoolId]);
  async function issue() {
    setBusy(true);
    try {
      await issueRepairCode(schoolId);
      toast('새 업체 코드를 발급했습니다.');
      setAsking(false);
    } catch {
      toast('발급하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!code) return;
    await navigator.clipboard.writeText(`고장신고 처리 화면\n${location.origin}/repair/${schoolId}\n업체 코드: ${formatCode(code)}`);
    toast('주소와 코드를 복사했습니다.');
  }

  return (
    <section className="section stack">
      <SectionHead icon={<IconRepair size={20} />} title="고장신고 업체 코드" sub="승인받은 업체 담당자는 고장신고만 볼 수 있습니다." />
      {code === '' && !isOwner && <p className="empty">대표교사가 아직 코드를 발급하지 않았습니다.</p>}
      {code && (
        <>
          <div className="spread">
            <div className="code-view" aria-label="업체 코드">
              {formatCode(code)}
            </div>
            <button className="btn btn-secondary" onClick={copy}>
              주소와 코드 복사
            </button>
          </div>
          <AccountList schoolId={schoolId} kind="repairers" empty="입장을 신청한 업체 담당자가 없습니다." />
        </>
      )}
      {isOwner && code !== undefined && (
        <button className="btn btn-secondary" disabled={busy} onClick={() => (code ? setAsking(true) : issue())}>
          <IconRefresh size={18} />
          {code ? '업체 코드 재발급' : '업체 코드 발급'}
        </button>
      )}
      {asking && (
        <ConfirmDialog title="업체 코드를 재발급할까요?" confirmLabel="재발급하기" danger busy={busy} onConfirm={issue} onCancel={() => setAsking(false)}>
          지금 코드로는 더 신청할 수 없습니다. 승인한 담당자는 그대로 들어오며, 담당자가 바뀌면 목록에서 내보내 주세요. 학교 코드는 바뀌지 않습니다.
        </ConfirmDialog>
      )}
    </section>
  );
}
