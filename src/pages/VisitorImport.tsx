import { useEffect, useRef, useState } from 'react';
import { IconClose } from '../components/Icons';
import { useToast } from '../components/Toast';
import { importVisitors, shortDate, slotsLabel } from '../lib/visitors';
import { readOldSheet, type ImportRow } from '../lib/visitorsImport';
import type { Visitor } from '../lib/types';

// 대표교사: 예전 구글 시트(방문자 등록)를 엑셀로 올려 한 번에 옮긴다. 미리 보기를 거친다.
export function VisitorImport({ schoolId, visitors }: { schoolId: string; visitors: Visitor[] }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!rows) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !busy && setRows(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [rows, busy]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      setRows(await readOldSheet(file, visitors));
    } catch (e) {
      toast(e instanceof Error ? e.message : '파일을 읽지 못했습니다.');
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  const ready = rows?.filter((r) => !r.problem && !r.duplicate) ?? [];

  async function save() {
    setBusy(true);
    try {
      await importVisitors(schoolId, ready.map((r) => r.input));
      toast(`${ready.length}명을 옮겼습니다.`);
      setRows(null);
    } catch {
      toast('옮기지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
        예전 시트 옮겨 오기
      </button>
      <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={(e) => pick(e.target.files?.[0])} />

      {rows && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-label="예전 시트 옮겨 오기" onClick={() => !busy && setRows(null)}>
          <div className="card dialog event-dialog vi-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="event-dialog-head">
              <h2 className="card-title">예전 시트 옮겨 오기</h2>
              <button type="button" className="icon-btn" onClick={() => setRows(null)} aria-label="닫기" disabled={busy}>
                <IconClose size={20} />
              </button>
            </div>
            <div className="event-dialog-body stack" style={{ gap: 10 }}>
              <p className="muted vi-sum">
                모두 {rows.length}줄 · 옮길 사람 <strong>{ready.length}명</strong> · 이미 있음 {rows.filter((r) => r.duplicate).length}명 · 못 옮김{' '}
                {rows.filter((r) => r.problem && !r.duplicate).length}명. 입실 확인 기록은 옮기지 않습니다.
              </p>
              <div className="vs-table-wrap">
                <table className="vs-table vi-table">
                  <thead>
                    <tr>
                      <th>줄</th>
                      <th>유형</th>
                      <th>이름</th>
                      <th>목적</th>
                      <th>날짜·요일</th>
                      <th>결과</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const v = r.input;
                      const result = r.duplicate ? '이미 있음' : r.problem ? `못 옮김 · ${r.problem}` : '옮김';
                      return (
                        <tr key={r.line} className={r.duplicate || r.problem ? 'skip' : ''}>
                          <td>{r.line}</td>
                          <td>{v.kind === 'regular' ? '정기' : '단기'}</td>
                          <td>
                            <strong>{v.name}</strong>
                            {v.org && <div className="vg-sub">{v.org}</div>}
                          </td>
                          <td>
                            {v.purpose || '-'}
                            {v.spec && <div className="vg-sub">{v.spec}</div>}
                          </td>
                          <td>
                            {v.from ? (v.kind === 'regular' ? `${shortDate(v.from)} ~ ${v.to ? shortDate(v.to) : '?'}` : `${shortDate(v.from)} ${v.time ?? ''}`) : '-'}
                            {v.kind === 'regular' && <div className="vg-sub">{slotsLabel(v.slots) || '요일 없음'}</div>}
                          </td>
                          <td>
                            <span className={`vi-result${r.duplicate || r.problem ? ' bad' : ''}`}>{result}</span>
                            {r.notes.map((n) => (
                              <div key={n} className="vg-sub">
                                {n}
                              </div>
                            ))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="event-dialog-foot">
              <button type="button" className="btn btn-secondary" onClick={() => setRows(null)} disabled={busy}>
                그만두기
              </button>
              <button type="button" className="btn btn-primary event-save" onClick={save} disabled={busy || ready.length === 0}>
                {busy ? '옮기는 중' : `${ready.length}명 옮기기`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
