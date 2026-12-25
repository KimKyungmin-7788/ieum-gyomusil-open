import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { signInAnonymously, signOut } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Brand } from '../components/Brand';
import { CodeInput } from '../components/CodeInput';
import { SchoolPicker } from '../components/SchoolPicker';
import { CODE_LENGTH } from '../lib/code';
import { isPermissionDenied } from '../lib/format';
import { school as config } from '../lib/school';
import { rememberSchool, rememberedSchool, useSession } from '../lib/session';
import type { DirectoryEntry } from '../lib/types';

export function EnterPage() {
  const { access, refresh } = useSession();
  const navigate = useNavigate();
  const remembered = rememberedSchool();
  const [school, setSchool] = useState<DirectoryEntry | null>(
    remembered ? { id: remembered.id, name: remembered.name, officeName: '' } : null,
  );
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [errors, setErrors] = useState<{ school?: string; code?: string; deviceName?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  if (access.kind === 'device' || access.kind === 'admin') return <Navigate to="/app" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!school) next.school = '목록에서 학교를 골라 주세요.';
    if (code.length !== CODE_LENGTH) next.code = '코드 6자리를 모두 입력해 주세요.';
    if (!deviceName.trim()) next.deviceName = '이 기기를 알아볼 이름을 적어 주세요.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !school) return;

    setBusy(true);
    try {
      // 구글로 로그인한 상태라면 먼저 나가고, 이 기기용 익명 아이디로 들어간다.
      if (auth.currentUser && !auth.currentUser.isAnonymous) await signOut(auth);
      const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
      await setDoc(doc(db, `schools/${school.id}/devices/${user.uid}`), {
        code,
        deviceName: deviceName.trim(),
        enteredAt: serverTimestamp(),
      });
      rememberSchool(school.id, school.name);
      await refresh();
      navigate('/app', { replace: true });
    } catch (err) {
      if (isPermissionDenied(err)) setErrors({ code: '코드가 맞지 않습니다. 다시 확인해 주세요.' });
      else setErrors({ form: '입장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <Brand />
      <form className="card center-card stack" onSubmit={submit} noValidate>
        <div>
          <h2 className="card-title">교직원 입장</h2>
          <p className="card-sub">학교 이름과 대표 선생님께 받은 6자리 코드를 입력해 주세요.</p>
        </div>
        {access.kind === 'none' && access.expired && (
          <p className="chip" style={{ alignSelf: 'flex-start' }}>
            학교 코드가 바뀌었거나 입장이 해제되었습니다. 새 코드로 다시 입장해 주세요.
          </p>
        )}
        <SchoolPicker
          value={school}
          onChange={(v) => {
            setSchool(v);
            if (v) setErrors((e) => ({ ...e, school: undefined }));
          }}
          error={errors.school}
        />
        <div className="field">
          <label id="code-label">학교 코드</label>
          <CodeInput value={code} onChange={setCode} invalid={!!errors.code} describedBy="code-err" />
          {errors.code ? (
            <span id="code-err" className="error">
              {errors.code}
            </span>
          ) : (
            <span className="hint">숫자 6자리입니다. 예: 000-000</span>
          )}
        </div>
        <div className="field">
          <label htmlFor="device-name">기기 이름</label>
          <input
            id="device-name"
            className="input"
            value={deviceName}
            maxLength={40}
            placeholder="예: 3층 교무실 PC, 김교사 휴대폰"
            aria-invalid={errors.deviceName ? 'true' : undefined}
            onChange={(e) => setDeviceName(e.target.value)}
          />
          {errors.deviceName ? (
            <span className="error">{errors.deviceName}</span>
          ) : (
            <span className="hint">관리 화면의 기기 목록에 이 이름으로 보입니다.</span>
          )}
        </div>
        {errors.form && <p className="error">{errors.form}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? '확인하는 중' : '입장하기'}
        </button>
        <p className="muted" style={{ textAlign: 'center' }}>
          한 번 입장한 기기는 다음부터 자동으로 들어갑니다.
        </p>
        <div className="spread">
          <Link className="btn-text" to="/request-code">
            코드 요청하기
          </Link>
          <Link className="btn-text" to="/admin">
            대표교사 로그인
          </Link>
        </div>
      </form>
      <p className="legal-links">
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관</a>
        <a href={`mailto:${config.operatorEmail}`}>문의</a>
      </p>
    </main>
  );
}
