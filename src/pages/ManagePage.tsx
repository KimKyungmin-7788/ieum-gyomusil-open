import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconBell, IconCalendar, IconDevice, IconKey, IconRefresh, IconSwap, IconTrash, IconUserPlus } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { formatCode, generateCode } from '../lib/code';
import { formatDateTime, isPermissionDenied } from '../lib/format';
import { useSession } from '../lib/session';
import type { CodeRequest, Device, Roles } from '../lib/types';
import { PeriodsSection, RoomsSection } from './RoomsManage';

export function ManagePage() {
  const { access } = useSession();
  const navigate = useNavigate();
  if (access.kind !== 'admin') return null;
  const isOwner = access.role === 'owner';

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="spread">
        <div>
          <h1 className="page-title">관리</h1>
          <p className="muted">
            {isOwner ? '학교 코드, 입장 기기, 관리자, 월중행사 부서 목록, 특별실과 교시를 관리합니다.' : '부관리자는 코드 요청 알림함과 학교 코드를 볼 수 있습니다.'}
          </p>
        </div>
        {access.isOperator && (
          <button className="btn btn-secondary" onClick={() => navigate('/operator')}>
            운영자 화면
          </button>
        )}
      </div>
      <div className="grid-2">
        <CodeSection schoolId={access.schoolId} isOwner={isOwner} currentYear={access.school.academicYear} />
        <RequestsSection schoolId={access.schoolId} />
        <DevicesSection schoolId={access.schoolId} isOwner={isOwner} />
        <AdminsSection schoolId={access.schoolId} isOwner={isOwner} myEmail={access.user.email ?? ''} />
        <DeptSection schoolId={access.schoolId} isOwner={isOwner} />
        <RoomsSection schoolId={access.schoolId} isOwner={isOwner} />
        <PeriodsSection schoolId={access.schoolId} isOwner={isOwner} />
      </div>
    </div>
  );
}

function CodeSection({ schoolId, isOwner, currentYear }: { schoolId: string; isOwner: boolean; currentYear: number }) {
  const toast = useToast();
  const { refresh } = useSession();
  const [code, setCode] = useState<{ code: string; academicYear: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [year, setYear] = useState(String(currentYear));
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onSnapshot(doc(db, `schools/${schoolId}/private/code`), (s) =>
        setCode(s.data() as { code: string; academicYear: number }),
      ),
    [schoolId],
  );

  async function reissue() {
    const y = Number(year);
    if (!Number.isInteger(y) || y < 2020 || y > 2100) return;
    setBusy(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, `schools/${schoolId}/private/code`), {
        code: generateCode(),
        academicYear: y,
        issuedAt: serverTimestamp(),
      });
      if (y !== currentYear) batch.update(doc(db, `schools/${schoolId}`), { academicYear: y });
      await batch.commit();
      // 이전 코드로 입장한 기기 기록을 정리한다. (기록이 남아도 규칙상 이미 입장이 풀린 상태)
      const devices = (await getDocs(collection(db, `schools/${schoolId}/devices`))).docs.map((d) => d.id);
      for (let i = 0; i < devices.length; i += 400) {
        const b = writeBatch(db);
        devices.slice(i, i + 400).forEach((id) => b.delete(doc(db, `schools/${schoolId}/devices/${id}`)));
        await b.commit();
      }
      setAsking(false);
      toast('새 학교 코드를 발급했습니다. 모든 기기가 다시 입장해야 합니다.');
      await refresh();
    } catch {
      toast('재발급하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section stack">
      <SectionHead icon={<IconKey size={20} />} title="학교 코드" sub="교직원에게 교내 메신저 등으로 직접 전해 주세요." />
      <div className="spread">
        <div>
          <div className="code-view" aria-label="학교 코드">
            {code?.code ? formatCode(code.code) : '···-···'}
          </div>
          <div className="muted">{code?.academicYear}학년도 코드</div>
        </div>
        <button
          className="btn btn-secondary"
          onClick={async () => {
            if (!code) return;
            await navigator.clipboard.writeText(code.code);
            toast('코드를 복사했습니다.');
          }}
        >
          복사하기
        </button>
      </div>
      {isOwner && (
        <button className="btn btn-secondary" onClick={() => setAsking(true)}>
          <IconRefresh size={18} />
          코드 재발급하기
        </button>
      )}
      {asking && (
        <ConfirmDialog
          title="학교 코드를 재발급할까요?"
          confirmLabel="재발급하기"
          danger
          busy={busy}
          onConfirm={reissue}
          onCancel={() => setAsking(false)}
        >
          <p style={{ marginBottom: 12 }}>
            지금 코드는 바로 쓸 수 없게 되고, 입장해 있던 모든 기기가 새 코드로 다시 입장해야 합니다.
          </p>
          <div className="field">
            <label htmlFor="reissue-year">학년도</label>
            <input id="reissue-year" className="input" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} />
          </div>
        </ConfirmDialog>
      )}
    </section>
  );
}

function RequestsSection({ schoolId }: { schoolId: string }) {
  const toast = useToast();
  const [items, setItems] = useState<CodeRequest[] | null>(null);
  useEffect(
    () =>
      onSnapshot(query(collection(db, `schools/${schoolId}/codeRequests`), orderBy('createdAt', 'desc')), (s) =>
        setItems(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CodeRequest, 'id'>) }))),
      ),
    [schoolId],
  );
  const newCount = items?.filter((r) => r.status === 'new').length ?? 0;

  return (
    <section className="section stack">
      <SectionHead
        icon={<IconBell size={20} />}
        title={
          <>
            코드 요청 알림함 {newCount > 0 && <span className="badge">{newCount}</span>}
          </>
        }
        sub="본인이 맞는지 확인한 뒤 코드를 직접 전하고 처리 완료로 바꿔 주세요."
      />
      {items?.length === 0 && <p className="empty">받은 코드 요청이 없습니다.</p>}
      {items && items.length > 0 && (
        <ul className="list">
          {items.map((r) => (
            <li key={r.id}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div className="row">
                  <span className="title">{r.name}</span>
                  {r.dept && <span className="muted">{r.dept}</span>}
                  {r.status === 'new' ? <span className="chip">새 요청</span> : <span className="chip chip-gray">처리 완료</span>}
                </div>
                <p style={{ whiteSpace: 'pre-wrap' }}>{r.intro}</p>
                <div className="muted">{formatDateTime(r.createdAt)}</div>
              </div>
              {r.status === 'new' && (
                <button
                  className="btn btn-secondary"
                  onClick={async () => {
                    await updateDoc(doc(db, `schools/${schoolId}/codeRequests/${r.id}`), { status: 'done' });
                    toast('처리 완료로 바꿨습니다.');
                  }}
                >
                  처리 완료하기
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DevicesSection({ schoolId, isOwner }: { schoolId: string; isOwner: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<Device[] | null>(null);
  const [target, setTarget] = useState<Device | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onSnapshot(query(collection(db, `schools/${schoolId}/devices`), orderBy('enteredAt', 'desc')), (s) =>
        setItems(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Device, 'id'>) }))),
      ),
    [schoolId],
  );

  async function kick() {
    if (!target) return;
    setBusy(true);
    try {
      const b = writeBatch(db);
      b.delete(doc(db, `schools/${schoolId}/devices/${target.id}`));
      await b.commit();
      toast(`${target.realName ? target.realName + '(' + target.deviceName + ')' : target.deviceName}을(를) 내보냈습니다.`);
      setTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section stack">
      <SectionHead
        icon={<IconDevice size={20} />}
        title={`입장한 기기 ${items ? items.length + '대' : ''}`}
        sub={isOwner ? '모르는 기기가 있으면 내보내 주세요.' : undefined}
      />
      {items?.length === 0 && <p className="empty">아직 코드로 입장한 기기가 없습니다.</p>}
      {items && items.length > 0 && (
        <ul className="list">
          {items.map((d) => (
            <li key={d.id}>
              <div>
                <div className="title">
                  {d.realName ?? '실명 미입력'} <span className="muted">· {d.deviceName}</span>
                </div>
                <div className="muted">{formatDateTime(d.enteredAt)} 입장</div>
              </div>
              {isOwner && (
                <button className="btn btn-danger" onClick={() => setTarget(d)}>
                  내보내기
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {target && (
        <ConfirmDialog
          title="이 기기를 내보낼까요?"
          confirmLabel="내보내기"
          danger
          busy={busy}
          onConfirm={kick}
          onCancel={() => setTarget(null)}
        >
          {target.realName ? `${target.realName}(${target.deviceName})` : target.deviceName}은(는) 학교 코드를 다시 입력해야 들어올 수 있습니다.
        </ConfirmDialog>
      )}
    </section>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AdminsSection({ schoolId, isOwner, myEmail }: { schoolId: string; isOwner: boolean; myEmail: string }) {
  const toast = useToast();
  const { refresh } = useSession();
  const [roles, setRoles] = useState<Roles | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Roles['subAdmins'][number] | null>(null);
  const [transferTarget, setTransferTarget] = useState<Roles['subAdmins'][number] | null>(null);
  const rolesRef = doc(db, `schools/${schoolId}/admin/roles`);

  useEffect(() => onSnapshot(rolesRef, (s) => setRoles(s.data() as Roles)), [schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!roles) return;
    const em = email.trim().toLowerCase();
    if (!name.trim()) return setError('이름을 적어 주세요.');
    if (!EMAIL.test(em)) return setError('구글 계정 이메일을 정확히 적어 주세요.');
    if (em === roles.ownerEmail || roles.subAdminEmails.includes(em)) return setError('이미 관리자로 등록된 계정입니다.');
    setBusy(true);
    setError('');
    try {
      const b = writeBatch(db);
      b.update(rolesRef, {
        subAdmins: [...roles.subAdmins, { email: em, name: name.trim() }],
        subAdminEmails: [...roles.subAdminEmails, em],
      });
      b.set(doc(db, `adminIndex/${em}`), { schoolId, role: 'sub' });
      await b.commit();
      setName('');
      setEmail('');
      toast('부관리자를 지정했습니다.');
    } catch (err) {
      setError(isPermissionDenied(err) ? '다른 학교에 관리자로 등록된 계정입니다.' : '지정하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!roles || !removeTarget) return;
    setBusy(true);
    try {
      const b = writeBatch(db);
      b.update(rolesRef, {
        subAdmins: roles.subAdmins.filter((s) => s.email !== removeTarget.email),
        subAdminEmails: roles.subAdminEmails.filter((s) => s !== removeTarget.email),
      });
      b.delete(doc(db, `adminIndex/${removeTarget.email}`));
      await b.commit();
      toast('부관리자 지정을 해제했습니다.');
      setRemoveTarget(null);
    } finally {
      setBusy(false);
    }
  }

  async function transfer() {
    if (!roles || !transferTarget) return;
    setBusy(true);
    try {
      const others = roles.subAdmins.filter((s) => s.email !== transferTarget.email);
      const me = { email: roles.ownerEmail, name: roles.ownerName };
      const b = writeBatch(db);
      b.update(rolesRef, {
        ownerEmail: transferTarget.email,
        ownerName: transferTarget.name,
        subAdmins: [...others, me],
        subAdminEmails: [...others.map((s) => s.email), me.email],
      });
      b.update(doc(db, `adminIndex/${transferTarget.email}`), { role: 'owner' });
      b.set(doc(db, `adminIndex/${me.email}`), { schoolId, role: 'sub' });
      await b.commit();
      toast(`${transferTarget.name} 선생님께 대표 권한을 넘겼습니다.`);
      setTransferTarget(null);
      await refresh();
    } catch {
      toast('넘기지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section stack">
      <SectionHead icon={<IconUserPlus size={20} />} title="관리자" sub="부관리자는 코드 요청 알림을 함께 받습니다." />
      {roles && (
        <ul className="list">
          <li>
            <div>
              <div className="row">
                <span className="title">{roles.ownerName}</span>
                <span className="chip">대표교사</span>
                {roles.ownerEmail === myEmail && <span className="muted">나</span>}
              </div>
              <div className="muted">{roles.ownerEmail}</div>
            </div>
          </li>
          {roles.subAdmins.map((s) => (
            <li key={s.email}>
              <div>
                <div className="row">
                  <span className="title">{s.name}</span>
                  <span className="chip chip-gray">부관리자</span>
                  {s.email === myEmail && <span className="muted">나</span>}
                </div>
                <div className="muted">{s.email}</div>
              </div>
              {isOwner && (
                <div className="row">
                  <button className="btn btn-secondary" onClick={() => setTransferTarget(s)}>
                    <IconSwap size={18} />
                    대표 넘기기
                  </button>
                  <button className="btn btn-danger" onClick={() => setRemoveTarget(s)} aria-label={`${s.name} 부관리자 해제하기`}>
                    <IconTrash size={18} />
                    해제하기
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {isOwner && (
        <form className="stack" onSubmit={add} noValidate style={{ gap: 10 }}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: '1 1 120px' }}>
              <label htmlFor="sub-name">이름</label>
              <input id="sub-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field" style={{ flex: '2 1 200px' }}>
              <label htmlFor="sub-email">구글 계정 이메일</label>
              <input id="sub-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>
            부관리자 지정하기
          </button>
        </form>
      )}
      {removeTarget && (
        <ConfirmDialog title="부관리자 지정을 해제할까요?" confirmLabel="해제하기" danger busy={busy} onConfirm={remove} onCancel={() => setRemoveTarget(null)}>
          {removeTarget.name}({removeTarget.email}) 선생님은 더 이상 관리 화면에 들어올 수 없습니다.
        </ConfirmDialog>
      )}
      {transferTarget && (
        <ConfirmDialog title="대표 권한을 넘길까요?" confirmLabel="넘기기" busy={busy} onConfirm={transfer} onCancel={() => setTransferTarget(null)}>
          {transferTarget.name} 선생님이 대표교사가 되고, 나는 부관리자가 됩니다. 되돌리려면 새 대표교사가 다시 넘겨 주어야
          합니다.
        </ConfirmDialog>
      )}
    </section>
  );
}

function DeptSection({ schoolId, isOwner }: { schoolId: string; isOwner: boolean }) {
  const toast = useToast();
  const ref = doc(db, `schools/${schoolId}/config/departments`);
  const [saved, setSaved] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(
    () =>
      onSnapshot(ref, (s) => {
        const names = (s.data()?.names as string[] | undefined) ?? [];
        setSaved(names);
        setText(names.join('\n'));
      }),
    [schoolId], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const names = [...new Set(text.split('\n').map((t) => t.trim().slice(0, 30)).filter(Boolean))];
  const changed = saved !== null && names.join('\n') !== saved.join('\n');

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await setDoc(ref, { names: names.slice(0, 60) });
      toast('부서 목록을 저장했습니다.');
    } catch {
      toast('저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section stack">
      <SectionHead
        icon={<IconCalendar size={20} />}
        title="월중행사 부서 목록"
        sub="월중행사 입력 창의 주관 부서 목록입니다. 교직원이 직접 쓴 새 부서는 목록 끝에 자동으로 더해집니다."
      />
      {isOwner ? (
        <form className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="dept-list">부서 (한 줄에 하나, 위에서부터 색이 정해집니다)</label>
            <textarea
              id="dept-list"
              className="textarea"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'교무부\n학생복지부\n연구체육부'}
            />
            <span className="hint">{names.length}개 부서 (최대 60개)</span>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" disabled={!changed || busy}>
              저장하기
            </button>
          </div>
        </form>
      ) : saved && saved.length > 0 ? (
        <div className="row">
          {saved.map((n) => (
            <span key={n} className="chip chip-gray">
              {n}
            </span>
          ))}
        </div>
      ) : (
        <p className="empty">아직 등록된 부서가 없습니다.</p>
      )}
    </section>
  );
}
