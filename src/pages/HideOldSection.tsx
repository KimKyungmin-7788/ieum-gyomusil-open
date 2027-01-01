import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconRoster } from '../components/Icons';
import { SectionHead } from '../components/SectionHead';
import { useToast } from '../components/Toast';
import { findOld, hideOld } from '../lib/hideOld';

const tally = (groups: string[]) => [...new Set(groups)].map((g) => `${g} ${groups.filter((x) => x === g).length}건`).join(', ');

/** 관리 화면(대표교사): 예전에 실명으로 저장한 자료를 찾아 가린다 */
export function HideOldSection({ schoolId }: { schoolId: string }) {
  const toast = useToast();
  const [found, setFound] = useState<Awaited<ReturnType<typeof findOld>> | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function look() {
    setBusy(true);
    try {
      setFound(await findOld(schoolId));
    } catch {
      toast('자료를 확인하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.');
    }
    setBusy(false);
  }

  async function hide() {
    if (!found) return;
    setBusy(true);
    try {
      const failed = await hideOld(found.fixes);
      toast(failed ? `${failed}건은 가리지 못했습니다.` : '예전 이름을 가렸습니다.');
      setFound(await findOld(schoolId));
    } catch {
      toast('모두 가리지 못했습니다. 다시 확인해 주세요.');
      setFound(null);
    }
    setAsking(false);
    setBusy(false);
  }

  return (
    <section className="section stack" aria-label="예전 이름 가리기">
      <SectionHead icon={<IconRoster size={20} />} title="예전 이름 가리기" sub="이름을 가리기 전에 저장한 자료를 찾습니다." />
      {found && (
        <div className="bk-state">
          <small>가릴 자료</small>
          <strong>{found.fixes.length ? `${found.fixes.length}건` : '없음'}</strong>
        </div>
      )}
      {found && found.fixes.length > 0 && <p className="muted">{tally(found.fixes.map((f) => f.group))}</p>}
      {found && found.texts.length > 0 && (
        <div>
          <p className="muted">글에 전화번호나 학생 이름이 있습니다. 그 화면에서 직접 고쳐 주세요.</p>
          <ul className="tt-problems">
            {found.texts.map((t, i) => (
              <li key={i}>
                {t.group} {t.date}: {t.title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {found?.fixes.length ? (
        <button className="btn btn-primary" onClick={() => setAsking(true)} disabled={busy}>
          {found.fixes.length}건 가리기
        </button>
      ) : (
        <button className="btn btn-secondary" onClick={look} disabled={busy}>
          {busy ? '확인하는 중' : '자료 확인하기'}
        </button>
      )}
      {asking && found && (
        <ConfirmDialog title="예전 이름을 가릴까요?" confirmLabel="가리기" cancelLabel="그대로 두기" danger busy={busy} onConfirm={hide} onCancel={() => setAsking(false)}>
          {found.fixes.length}건의 이름과 차량번호를 가려 저장합니다. 가린 글자는 되돌릴 수 없습니다.
        </ConfirmDialog>
      )}
    </section>
  );
}
