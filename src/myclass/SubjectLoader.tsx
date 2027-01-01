// 로그인한 사람에게 교과 하나의 자료를 받아 준다. 별도 사이트(plan-site/Door.tsx)와 이음교무실(MyClassGate.tsx)이 함께 쓴다.
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DoorProps } from './App';
import { loadSubject } from './data';

export function SubjectLoader({ subject, done, user }: DoorProps & { user: User }) {
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true;
    setErr('');
    loadSubject(subject, () => user.getIdToken()).then((d) => { if (on) done(d); }, (e) => { if (on) setErr(e.message); });
    return () => { on = false; };
  }, [user, again]);

  if (!err) return <div className="loading">{subject} 자료를 불러오는 중…</div>;
  return (
    <div className="door"><div className="card">
      <h1 className="card-title">{subject} 양식을 열지 못했어요</h1>
      <p className="card-sub" role="alert">{err}</p>
      <button className="btn btn-secondary btn-block" onClick={() => setAgain((n) => n + 1)}>다시 시도하기</button>
    </div></div>
  );
}
