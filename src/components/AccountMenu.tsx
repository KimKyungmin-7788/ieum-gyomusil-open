import { useEffect, useRef, useState } from 'react';
import { IconLogout } from './Icons';
import { savedAuthor } from '../lib/author';
import { useSession } from '../lib/session';

// 왼쪽 메뉴 맨 아래 계정 버튼. 누르면 이름·학교·역할과 로그아웃이 뜬다.
// mine: 내교실에서 쓸 때 로그인한 구글 계정. 학교·역할 대신 이 계정을 보인다.
type Props = { onLeave: () => void; className?: string; mine?: { name: string; email: string } };
export function AccountMenu({ onLeave, className = '', mine }: Props) {
  const { access } = useSession();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (access.kind !== 'admin' && access.kind !== 'device') return null;
  const officeName = savedAuthor() || (access.kind === 'admin' ? (access.user.displayName ?? '') : '') || '이름 없음';
  const role = access.kind === 'admin' ? (access.role === 'owner' ? '대표교사' : '부관리자') : '교직원';
  const officeSub = access.kind === 'admin' ? (access.user.email ?? '') : access.deviceName;
  const name = mine ? mine.name || mine.email : officeName;
  const sub = mine ? mine.email : officeSub;

  return (
    <div className={`account ${className}`} ref={box}>
      <button
        className="account-btn"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name} 계정 메뉴`}
      >
        <span className="avatar">{name.slice(0, 1)}</span>
      </button>
      {open && (
        <div className="account-pop" role="menu">
          <div className="account-head">
            <span className="avatar lg">{name.slice(0, 1)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="account-name">{name}</div>
              {sub && <div className="account-sub">{sub}</div>}
            </div>
          </div>
          {!mine && (
            <div className="account-row">
              <span>{access.school.name}</span>
              <span className="chip">{role}</span>
            </div>
          )}
          <button className="account-item" role="menuitem" onClick={() => { setOpen(false); onLeave(); }}>
            <IconLogout size={16} />
            {mine ? '내교실 로그아웃' : access.kind === 'admin' ? '로그아웃하기' : '나가기'}
          </button>
        </div>
      )}
    </div>
  );
}
