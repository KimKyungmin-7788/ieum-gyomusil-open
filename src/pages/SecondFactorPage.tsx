import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { TotpSecret, User } from 'firebase/auth';
import qrcode from 'qrcode-generator';
import { Brand } from '../components/Brand';
import { FactorInput } from '../components/SecondFactorCode';
import { enroll, factorError, isEnrolled, newSecret } from '../lib/secondFactor';
import { useSession } from '../lib/session';

// 2차 인증을 켠 학교에서, 아직 등록하지 않은 계정이 인증 앱을 잇는 화면
export function SecondFactorPage({ user }: { user: User }) {
  const { refresh, leave } = useSession();
  const [secret, setSecret] = useState<TotpSecret | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(() => isEnrolled(user)); // 등록은 했는데 그 전에 로그인한 상태

  useEffect(() => {
    if (again) return;
    let on = true;
    newSecret(user).then((s) => on && setSecret(s), (e) => on && setError(factorError(e)));
    return () => {
      on = false;
    };
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // QR은 이 화면에서 그린다. 비밀 열쇠를 다른 곳으로 보내지 않는다.
  const link = secret?.generateQrCodeUrl(user.email ?? '', '이음 교무실') ?? '';
  const qr = useMemo(() => {
    if (!link) return '';
    const q = qrcode(0, 'M');
    q.addData(link);
    q.make();
    return q.createDataURL(6, 12);
  }, [link]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!secret) return;
    setBusy(true);
    setError('');
    try {
      await enroll(user, secret, code);
      setAgain(true); // 로그인 증표에 표시가 붙었으면 refresh에서 바로 들어간다
      await refresh();
    } catch (err) {
      setError(factorError(err));
      setCode('');
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <Brand sub="2차 인증" />
      {again ? (
        <div className="card center-card stack">
          <div>
            <h2 className="card-title">다시 로그인</h2>
            <p className="card-sub">인증 앱이 등록되어 있습니다. 다시 로그인하고 인증 앱의 숫자를 넣어 주세요.</p>
          </div>
          <button className="btn btn-primary btn-block" onClick={() => leave()}>
            로그인 화면으로 가기
          </button>
        </div>
      ) : (
        <form className="card center-card stack" onSubmit={submit} noValidate>
          <div>
            <h2 className="card-title">인증 앱 등록</h2>
            <p className="card-sub">온라인교무실은 2차 인증을 마친 계정만 들어옵니다. 처음 한 번만 등록합니다.</p>
          </div>
          <p className="signed-as">{user.email}</p>
          <ol className="factor-steps">
            <li>휴대전화에 인증 앱(Google Authenticator 등)을 설치합니다.</li>
            <li>앱에서 더하기를 누르고 아래 QR 코드를 찍습니다.</li>
            <li>앱에 나온 6자리 숫자를 넣습니다.</li>
          </ol>
          {qr && <img className="factor-qr" src={qr} alt="인증 앱 등록 QR 코드" />}
          {secret && (
            <details>
              <summary>QR 코드를 찍을 수 없을 때</summary>
              <p className="muted">
                <a href={link}>이 휴대전화의 인증 앱 열기</a> 또는 앱에서 설정 키 입력을 골라 아래 글자를 넣습니다.
              </p>
              <p className="factor-key">{secret.secretKey}</p>
            </details>
          )}
          <FactorInput value={code} onChange={setCode} error={error} />
          <button className="btn btn-primary btn-block" disabled={busy || !secret || code.length !== 6}>
            {busy ? '확인하는 중' : '등록하기'}
          </button>
          <button type="button" className="btn-text" onClick={() => leave()}>
            로그아웃하기
          </button>
        </form>
      )}
    </main>
  );
}
