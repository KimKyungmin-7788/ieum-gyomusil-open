import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { school } from './lib/school';

const config = school.firebase;
const app = initializeApp(config);

export const auth = getAuth(app);
export const db = getFirestore(app);
// 내교실 로그인. 온라인교무실 로그인과 섞이지 않게 연결을 따로 둔다.
const myClassApp = initializeApp(config, 'myclass');
export const myClassAuth = getAuth(myClassApp);
export const myClassDb = getFirestore(myClassApp);

// 개발 서버(npm run dev)에서만 에뮬레이터에 붙는다. 배포 빌드에는 이 블록이 들어가지 않는다.
if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectAuthEmulator(myClassAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFirestoreEmulator(myClassDb, '127.0.0.1', 8080);
  // 내 PC 시험 모드 전용: 팝업을 못 여는 브라우저에서 시험용 구글 계정으로 로그인한다.
  const testSignIn = (target: Auth) => (email: string, name = email) =>
    signInWithCredential(
      target,
      GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name })),
    );
  Object.assign(window, { __ieumTestSignIn: testSignIn(auth), __ieumTestSignInMyClass: testSignIn(myClassAuth) });
}
