import { getMultiFactorResolver, GoogleAuthProvider, signInWithPopup, type Auth, type MultiFactorError, type MultiFactorResolver } from 'firebase/auth';
import { useState } from 'react';
import { SecondFactorCode } from './SecondFactorCode';

// 구글 로그인 버튼. G 로고는 구글 로그인 버튼 안내에 따른 표시이다.
// auth: 어느 쪽 로그인인지, chooseAccount: 누를 때마다 계정을 고르게 한다.
type Props = { label?: string; auth: Auth; chooseAccount?: boolean };
export function GoogleButton({ label = '구글 계정으로 로그인하기', auth, chooseAccount }: Props) {
  const [error, setError] = useState('');
  // 2차 인증을 등록한 계정이면 구글 로그인 뒤에 인증 앱 숫자를 묻는다
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  if (resolver) return <SecondFactorCode resolver={resolver} onCancel={() => setResolver(null)} />;
  return (
    <>
      <button
        className="btn btn-secondary btn-block"
        onClick={async () => {
          setError('');
          try {
            const provider = new GoogleAuthProvider();
            if (chooseAccount) provider.setCustomParameters({ prompt: 'select_account' });
            await signInWithPopup(auth, provider);
          } catch (e) {
            const code = (e as { code?: string }).code;
            if (code === 'auth/multi-factor-auth-required') setResolver(getMultiFactorResolver(auth, e as MultiFactorError));
            else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request')
              setError('로그인하지 못했습니다. 다시 시도해 주세요.');
          }
        }}
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        {label}
      </button>
      {error && <p className="error">{error}</p>}
    </>
  );
}
