import { useRef, useState } from 'react';
import { IconPlus } from '../components/Icons';
import { useToast } from '../components/Toast';
import { YearSwitch } from '../components/YearSwitch';
import { deptColor } from '../lib/dept';
import { useNextYear } from '../lib/newYear';
import { useSession } from '../lib/session';
import { byDept, compareStaff, updateStaff, useStaff, type Staff, type StaffDiff } from '../lib/staff';
import { downloadStaffForm, readStaffFile } from '../lib/staffExcel';
import { DeptDialog, StaffCompare, StaffDialog } from './StaffDialogs';

// 업무분장과 교직원 명단. 모두 보고, 고치는 사람은 대표교사와 부관리자. 부서 이름은 대표교사만 고친다.
export function StaffPage() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const isAdmin = access.kind === 'admin';
  const isOwner = access.kind === 'admin' && access.role === 'owner';
  const toast = useToast();
  // 새 학년도 준비 명단은 시작하기 전까지 대표교사와 부관리자만 본다
  const { year, next: wantNext, setNext } = useNextYear();
  const next = isAdmin && wantNext;
  const { items: state, depts } = useStaff(schoolId, next);
  const { items: thisYear } = useStaff(next ? schoolId : '');
  const items = state === 'fail' ? null : state;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Staff | 'new' | null>(null);
  const [dept, setDept] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ diffs: StaffDiff[]; problems: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const q = query.trim();
  const found = (items ?? []).filter((x) => !q || [x.dept, x.name, x.role, x.duty].some((s) => s.includes(q)));
  // 사람이 없는 부서는 대표교사에게만 보인다(이름을 고치거나 지울 수 있게)
  const groups = byDept(found, depts).filter((g) => g.list.length || (isOwner && !q && !next));

  const empty = next && !!items && !items.length;
  const copy = () =>
    run(async () => {
      await updateStaff(schoolId, (now) => (now.length ? now : (thisYear as Staff[])), undefined, true);
      toast('올해 업무분장을 복사했습니다.');
    }, '복사하지 못했습니다. 다시 시도해 주세요.');

  async function run(job: () => Promise<void>, fail: string) {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : fail);
    }
    setBusy(false);
  }
  const upload = (file?: File) =>
    run(async () => {
      if (!items || !file) return;
      const { items: theirs, problems } = await readStaffFile(file);
      if (!theirs.length && !problems.length) return toast('파일에 교직원이 없습니다.');
      const diffs = compareStaff(items, theirs);
      if (!diffs.length && !problems.length) return toast('지금 업무분장과 모두 같습니다.');
      setCompare({ diffs, problems });
    }, '파일을 읽지 못했습니다.');

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="cal-head">
        <h1 className="cal-head-title">
          <small>{items ? `교직원 ${items.length}명` : '\u00a0'}</small>
          <span>업무분장</span>
        </h1>
        {isAdmin && (
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        )}
        {isAdmin && !empty && (
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-secondary" disabled={busy || !items} onClick={() => fileRef.current?.click()}>
              엑셀 올리기
            </button>
            <button type="button" className="btn btn-primary" disabled={!items} onClick={() => setEditing('new')}>
              <IconPlus size={18} /> 교직원 추가
            </button>
          </div>
        )}
      </div>

      {isAdmin && year && <YearSwitch year={year} next={next} note="대표교사와 부관리자에게만 보입니다." onChange={setNext} />}

      {!empty && <div className="sc-bar">
        <input className="input sf-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름, 부서, 업무 찾기" aria-label="이름, 부서, 업무 찾기" />
        {isAdmin && (
          <button type="button" className="btn-text" disabled={busy || !items} onClick={() => run(() => downloadStaffForm(byDept(items!, depts).flatMap((g) => g.list)), '엑셀 파일을 만들지 못했습니다.')}>
            엑셀 양식 내려받기
          </button>
        )}
      </div>}

      {state === null && <p className="muted">업무분장을 불러오고 있습니다.</p>}
      {state === 'fail' && <p className="muted">업무분장을 불러오지 못했습니다. 새로 고쳐 주세요.</p>}
      {items && !items.length && !next && <p className="muted">등록된 교직원이 아직 없습니다.</p>}
      {empty && (
        <div className="ny-empty">
          <h2>{year}학년도 업무분장 없음</h2>
          <div className="row" style={{ justifyContent: 'center' }}>
            {Array.isArray(thisYear) && thisYear.length > 0 && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={copy}>
                올해 업무분장 복사
              </button>
            )}
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
              엑셀 올리기
            </button>
          </div>
        </div>
      )}
      {items && items.length > 0 && !found.length && <p className="muted">찾는 교직원이 없습니다.</p>}

      {items && (
        <div className="sf-grid">
          {groups.map((g) => (
            <section key={g.dept} className="sf-dept">
              <h2>
                <i style={{ background: deptColor(g.dept, depts).strong }} />
                {g.dept}
                <small>{g.list.length}명</small>
                {isOwner && (
                  <button type="button" className="btn-text" onClick={() => setDept(g.dept)} aria-label={`${g.dept} 부서 수정`}>
                    부서 수정
                  </button>
                )}
              </h2>
              <ul>
                {g.list.map((x) => {
                  const body = (
                    <>
                      <span>
                        <strong>{x.name}</strong>
                        {x.role && <small>{x.role}</small>}
                      </span>
                      <span className={`sf-duty${x.duty ? '' : ' none'}`}>{x.duty || '-'}</span>
                    </>
                  );
                  return (
                    <li key={x.id}>
                      {isAdmin ? (
                        <button type="button" className="sf-row" onClick={() => setEditing(x)}>
                          {body}
                        </button>
                      ) : (
                        <div className="sf-row">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {editing && items && <StaffDialog schoolId={schoolId} next={next} person={editing === 'new' ? undefined : editing} depts={byDept(items, depts).map((g) => g.dept)} onClose={() => setEditing(null)} />}
      {dept !== null && items && <DeptDialog schoolId={schoolId} next={next} dept={dept} count={items.filter((x) => x.dept === dept).length} onClose={() => setDept(null)} />}
      {compare && <StaffCompare schoolId={schoolId} next={next} {...compare} onClose={() => setCompare(null)} />}
    </div>
  );
}
