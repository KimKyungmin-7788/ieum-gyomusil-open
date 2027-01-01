// 내교실 문: 구글 로그인을 해야 열리고, 로그인한 계정의 자료만 보여 준다. 온라인교무실 로그인과는 따로다.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  setPersistence,
  signOut,
  type User,
} from 'firebase/auth';
import { AccountMenu } from '../components/AccountMenu';
import { GoogleButton } from '../components/GoogleButton';
import { myClassAuth } from '../firebase';
import { myClassCloud } from '../lib/myclassCloud';
import { openAccount } from '../myclass/account';
import MyClass, { type DoorProps } from '../myclass/App';
import { SubjectLoader } from '../myclass/SubjectLoader';
import { saved } from '../myclass/store';
import { CalendarImport, TimetableImport } from './MyClassImport';
import { flushSync } from '../myclass/useSync';

/** 교과 자료는 연간계획 사이트의 서버 함수가 내교실 로그인을 확인하고 준다. 시험 모드는 plan-data를 바로 읽으므로 없다. */
const DOOR = import.meta.env.VITE_DATA_BASE ? (p: DoorProps) => <SubjectLoader {...p} user={myClassAuth.currentUser!} /> : undefined;

const IMPORTS = { Timetable: TimetableImport, Calendar: CalendarImport };

/** 이 창에서 연 계정. 로그아웃하거나 계정이 바뀌면 화면을 새로 열어 메모리에 남은 자료와 잠금 열쇠를 비운다. */
let opened = '';
onAuthStateChanged(myClassAuth, (user) => {
  if (opened && user?.uid !== opened) saved().then(() => location.reload());
});

export default function MyClassGate({ tabs, officeAccount }: { tabs: ReactNode; officeAccount: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  useEffect(() => onAuthStateChanged(myClassAuth, setUser), []);
  const uid = user?.uid;
  const cloud = useMemo(() => (uid ? myClassCloud(uid) : undefined), [uid]);

  if (user === undefined || (opened && user?.uid !== opened)) return null;
  if (!user) {
    return (
      <div className="mc shell shell-bare">
        <div className="shell-main">
          <div className="topbar">
            {tabs}
            {officeAccount}
          </div>
          <section className="tab-panel myclass-login" role="tabpanel">
            <Login />
          </section>
        </div>
      </div>
    );
  }
  if (!opened) {
    opened = user.uid;
    openAccount(user.uid);
  }
  const mine = { name: user.displayName ?? '', email: user.email ?? '' };
  // 남은 것을 계정에 보내고 나간다. 인터넷이 느리면 3초만 기다린다(보내지 못한 것은 이 기기에 남는다).
  const onLeave = async () => {
    await Promise.race([flushSync(), new Promise((r) => setTimeout(r, 3000))]);
    await signOut(myClassAuth);
  };
  return (
    <MyClass
      tabs={tabs}
      cloud={cloud}
      imports={IMPORTS}
      door={DOOR}
      side={<AccountMenu className="account-side" mine={mine} onLeave={onLeave} />}
      top={<AccountMenu className="account-top" mine={mine} onLeave={onLeave} />}
    />
  );
}

function Login() {
  const [keep, setKeep] = useState(false);
  // 버튼을 누른 뒤에 기다리면 브라우저가 로그인 창을 막을 수 있어 미리 정해 둔다.
  useEffect(() => {
    setPersistence(myClassAuth, keep ? browserLocalPersistence : browserSessionPersistence);
  }, [keep]);
  return (
    <div className="card">
      <h1 className="card-title">내교실 로그인</h1>
      <p className="card-sub">내교실 자료는 로그인한 계정으로만 열려요.</p>
      <GoogleButton auth={myClassAuth} chooseAccount />
      <label className="myclass-keep">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />이 기기에서 로그인 유지
      </label>
      <p className="legal-links">
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관</a>
      </p>
    </div>
  );
}
