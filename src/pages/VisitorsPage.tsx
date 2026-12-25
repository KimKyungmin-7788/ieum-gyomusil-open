import { useState } from 'react';
import { IconExport, IconPlus, IconSearch, IconVisitor } from '../components/Icons';
import { ymd } from '../lib/rooms';
import { useSession } from '../lib/session';
import { COURSES, PURPOSES, shortDate, slotsLabel, STATUS_LABEL, useDeptNames, useVisitors, visitStatus } from '../lib/visitors';
import type { Visitor } from '../lib/types';
import { VisitorDialog } from './VisitorDialog';
import { VisitorsGate } from './VisitorsGate';
import { VisitorsStats } from './VisitorsStats';
import { VisitorImport } from './VisitorImport';
import { useToast } from '../components/Toast';
import { downloadVisitorList } from '../lib/visitorsExcel';

// 방문자: 출입 현황, 방문자 목록, 통계 탭
export function VisitorsPage() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const isAdmin = access.kind === 'admin';
  const isOwner = isAdmin && access.role === 'owner';
  const adminName = isAdmin ? (access.user.displayName ?? '') : '';
  const visitors = useVisitors(schoolId);
  const depts = useDeptNames(schoolId);
  const today = ymd(new Date());

  const toast = useToast();
  const [tab, setTab] = useState<'gate' | 'list' | 'stats'>('gate');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<'new' | Visitor | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [purpose, setPurpose] = useState('');
  const [course, setCourse] = useState('');
  const [dept, setDept] = useState('');
  const [hideEnded, setHideEnded] = useState(true);

  const deptOptions = [...new Set([...depts, ...(visitors ?? []).map((v) => v.dept ?? '').filter(Boolean)])];
  const words = q.trim();
  const shown = (visitors ?? []).filter(
    (v) =>
      (!words || [v.name, v.org, v.staff, v.spec].some((t) => t?.includes(words))) &&
      (!kind || v.kind === kind) &&
      (!purpose || (purpose === '기타' ? !PURPOSES.slice(0, 3).includes(v.purpose) : v.purpose === purpose)) &&
      (!course || v.course === course) &&
      (!dept || v.dept === dept) &&
      (!hideEnded || visitStatus(v, today) !== 'ended'),
  );
  const filtering = !!(words || kind || purpose || course || dept);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="spread">
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            방문자
          </h1>
          <p className="muted">외부강사와 방문자를 등록하고 함께 봅니다.</p>
        </div>
        <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
          {isOwner && visitors && <VisitorImport schoolId={schoolId} visitors={visitors} />}
          <button className="btn btn-primary btn-sm" onClick={() => setForm('new')}>
            <IconPlus size={15} /> 방문자 등록
          </button>
        </div>
      </div>

      {visitors?.length === 0 && (
        <div className="soon">
          <div className="soon-icon">
            <IconVisitor size={30} />
          </div>
          <h2>아직 등록된 방문자가 없습니다</h2>
          <p>외부강사, 업무·봉사 방문자를 등록하면 모든 교직원이 함께 보고 입실을 확인할 수 있습니다.</p>
          <button className="btn btn-primary" onClick={() => setForm('new')}>
            <IconPlus size={16} /> 첫 방문자 등록
          </button>
        </div>
      )}

      {visitors && visitors.length > 0 && (
        <div className="vp-tabs" role="tablist" aria-label="방문자 보기">
          {(
            [
              ['gate', '출입 현황'],
              ['list', '방문자 목록'],
              ['stats', '통계'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {visitors && visitors.length > 0 && tab === 'gate' && (
        <VisitorsGate schoolId={schoolId} visitors={visitors} adminName={adminName} onOpen={setForm} />
      )}

      {visitors && visitors.length > 0 && tab === 'stats' && <VisitorsStats visitors={visitors} schoolId={schoolId} onOpen={setForm} />}

      {visitors && visitors.length > 0 && tab === 'list' && (
        <>
          <div className="vl-filters">
            <label className="vl-search">
              <IconSearch size={16} />
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름, 소속, 담당자, 교육 내용 찾기" aria-label="방문자 찾기" />
            </label>
            <select className="select" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="유형">
              <option value="">모든 유형</option>
              <option value="short">단기</option>
              <option value="regular">정기</option>
            </select>
            <select className="select" value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="목적">
              <option value="">모든 목적</option>
              {PURPOSES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select className="select" value={course} onChange={(e) => setCourse(e.target.value)} aria-label="과정">
              <option value="">모든 과정</option>
              {COURSES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select className="select" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="담당 부서">
              <option value="">모든 부서</option>
              {deptOptions.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <label className="vl-check">
              <input type="checkbox" checked={hideEnded} onChange={(e) => setHideEnded(e.target.checked)} /> 끝난 방문 숨기기
            </label>
          </div>

          <div className="spread vl-count-row">
            <p className="muted vl-count">
              {shown.length}명{filtering || hideEnded ? ` (전체 ${visitors.length}명)` : ''}
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={saving || shown.length === 0}
              onClick={async () => {
                setSaving(true);
                try {
                  await downloadVisitorList(shown, today);
                } catch {
                  toast('엑셀 파일을 만들지 못했습니다.');
                }
                setSaving(false);
              }}
            >
              <IconExport size={15} /> {saving ? '만드는 중' : '보이는 목록 엑셀로'}
            </button>
          </div>

          {shown.length === 0 ? (
            <p className="muted vl-empty">조건에 맞는 방문자가 없습니다.</p>
          ) : (
            <ul className="vl-list">
              {shown.map((v) => (
                <VisitorRow key={v.id} v={v} today={today} onOpen={() => setForm(v)} />
              ))}
            </ul>
          )}
        </>
      )}

      {form && (
        <VisitorDialog
          schoolId={schoolId}
          visitor={form === 'new' ? undefined : form}
          depts={deptOptions}
          isAdmin={isAdmin}
          adminName={adminName}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

function VisitorRow({ v, today, onOpen }: { v: Visitor; today: string; onOpen: () => void }) {
  const status = visitStatus(v, today);
  const when =
    v.kind === 'short'
      ? `${shortDate(v.from)}${v.time ? ` ${v.time}` : ''}`
      : `${shortDate(v.from)} ~ ${shortDate(v.to)} · ${slotsLabel(v.slots)}`;
  return (
    <li>
      <button type="button" className={`vl-row${status === 'ended' ? ' ended' : ''}`} onClick={onOpen}>
        <span className="vl-main">
          <span className="vl-tags">
            <span className={`chip${v.kind === 'regular' ? '' : ' chip-gray'}`}>{v.kind === 'regular' ? '정기' : '단기'}</span>
            <span className={`vl-status ${status}`}>{STATUS_LABEL[status]}</span>
          </span>
          <strong className="vl-name">{v.name}</strong>
          {v.org && <span className="vl-org">{v.org}</span>}
        </span>
        <span className="vl-what">
          {v.purpose}
          {v.course ? ` · ${v.course}` : ''}
          {v.spec ? ` · ${v.spec}` : ''}
          {v.hours ? ` (${v.hours}시수)` : ''}
        </span>
        <span className="vl-when">{when}</span>
        <span className="vl-who">
          {[v.dept, v.staff].filter(Boolean).join(' ') || '담당 없음'}
          {v.car && <span className="vl-car">차량 {v.car}</span>}
        </span>
      </button>
    </li>
  );
}
