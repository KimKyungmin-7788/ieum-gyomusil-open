import { privateIn } from '../lib/privacy';
import { useEffect, useState, type ChangeEvent } from 'react';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconMapPin } from '../components/Icons';
import { useToast } from '../components/Toast';
import { authorLabel } from '../lib/author';
import { useSession } from '../lib/session';
import type { FloorPlan } from '../lib/types';

// 그림을 긴 변 2000px 안쪽으로 줄이고, 글자 수가 한도(900,000)를 넘지 않을 때까지 화질·크기를 낮춘다.
const MAX_CHARS = 900_000;
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error('그림 파일을 읽지 못했습니다.'));
      i.src = url;
    });
    let side = 2000;
    for (let tries = 0; tries < 8; tries++) {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff'; // 투명한 부분은 흰 바탕으로
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of [0.85, 0.7]) {
        const data = canvas.toDataURL('image/webp', q);
        if (data.startsWith('data:image/webp') && data.length <= MAX_CHARS) return data;
        const jpg = canvas.toDataURL('image/jpeg', q);
        if (jpg.length <= MAX_CHARS) return jpg;
      }
      side = Math.round(side * 0.8);
    }
    throw new Error('그림이 너무 큽니다. 더 작은 그림으로 올려 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 교실 위치: 층마다 평면도 그림. 입장한 교직원과 관리자 누구나 올리고 고친다.
export function FloorsPage() {
  const { access } = useSession();
  const schoolId = access.kind === 'admin' || access.kind === 'device' ? access.schoolId : '';
  const canEdit = access.kind === 'admin' || access.kind === 'device';
  const by = authorLabel();
  const toast = useToast();
  const [floors, setFloors] = useState<FloorPlan[] | null>(null);
  const [cur, setCur] = useState('');
  const [zoom, setZoom] = useState(false);
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      onSnapshot(collection(db, `schools/${schoolId}/floors`), (snap) =>
        setFloors(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FloorPlan, 'id'>) })).sort((a, b) => a.order - b.order)),
      ),
    [schoolId],
  );

  const floor = floors?.find((f) => f.id === cur) ?? floors?.[0];

  async function move(dir: -1 | 1) {
    if (!floors || !floor) return;
    const i = floors.indexOf(floor);
    const other = floors[i + dir];
    if (!other) return;
    const b = writeBatch(db);
    b.update(doc(db, `schools/${schoolId}/floors/${floor.id}`), { order: other.order });
    b.update(doc(db, `schools/${schoolId}/floors/${other.id}`), { order: floor.order });
    await b.commit().catch(() => toast('순서를 바꾸지 못했습니다.'));
  }

  async function remove() {
    if (!floor) return;
    setBusy(true);
    try {
      await deleteDoc(doc(db, `schools/${schoolId}/floors/${floor.id}`));
      setCur('');
      toast(`'${floor.name}'을 지웠습니다.`);
    } catch {
      toast('지우지 못했습니다. 다시 시도해 주세요.');
    }
    setBusy(false);
    setAsking(false);
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="spread">
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            교실 위치
          </h1>
          <p className="muted">층을 고르면 학교 평면도가 나옵니다. 그림을 누르면 크게 볼 수 있습니다.</p>
        </div>
        {canEdit && (
          <button className="btn btn-primary btn-sm" onClick={() => setForm('new')}>
            층 추가
          </button>
        )}
      </div>

      {floors === null && <p className="muted">불러오고 있습니다.</p>}

      {floors?.length === 0 && (
        <div className="soon">
          <div className="soon-icon">
            <IconMapPin size={30} />
          </div>
          <h2>아직 올린 평면도가 없습니다</h2>
          <p>'층 추가'를 눌러 층 이름과 평면도 그림을 올려 주세요.</p>
        </div>
      )}

      {floors && floor && (
        <>
          <div className="vp-tabs" role="tablist" aria-label="층">
            {floors.map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={f.id === floor.id} className={f.id === floor.id ? 'on' : ''} onClick={() => setCur(f.id)}>
                {f.name}
              </button>
            ))}
          </div>
          {canEdit && (
            <div className="row floor-tools">
              <button className="btn btn-secondary btn-sm" onClick={() => setForm('edit')}>
                이름·그림 바꾸기
              </button>
              <button className="btn btn-secondary btn-sm" disabled={floors.indexOf(floor) === 0} onClick={() => move(-1)}>
                앞으로
              </button>
              <button className="btn btn-secondary btn-sm" disabled={floors.indexOf(floor) === floors.length - 1} onClick={() => move(1)}>
                뒤로
              </button>
              <button className="btn btn-danger btn-sm" onClick={() => setAsking(true)}>
                이 층 지우기
              </button>
            </div>
          )}
          <button type="button" className={`floor-img${zoom ? ' zoom' : ''}`} onClick={() => setZoom((z) => !z)} aria-label={zoom ? '그림 작게 보기' : '그림 크게 보기'}>
            <img src={floor.image} alt={`${floor.name} 평면도`} />
          </button>
        </>
      )}

      {form && (
        <FloorForm
          schoolId={schoolId}
          by={by}
          floor={form === 'edit' ? floor : undefined}
          nextOrder={Math.max(0, ...(floors ?? []).map((f) => f.order + 1))}
          onDone={(id) => {
            setForm(null);
            if (id) setCur(id);
          }}
        />
      )}
      {asking && floor && (
        <ConfirmDialog title="이 층 지우기" confirmLabel="지우기" danger busy={busy} onConfirm={remove} onCancel={() => setAsking(false)}>
          '{floor.name}' 평면도를 지웁니다. 되돌릴 수 없습니다.
        </ConfirmDialog>
      )}
    </div>
  );
}

function FloorForm({ schoolId, by, floor, nextOrder, onDone }: { schoolId: string; by: string; floor?: FloorPlan; nextOrder: number; onDone: (id?: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState(floor?.name ?? '');
  const [image, setImage] = useState(floor?.image ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    setBusy(true);
    try {
      setImage(await shrinkImage(file));
    } catch (x) {
      setErr(x instanceof Error ? x.message : '그림을 읽지 못했습니다.');
    }
    setBusy(false);
  }

  async function save() {
    if (!name.trim()) return setErr('층 이름을 적어 주세요.');
    if (privateIn(name)) return setErr(privateIn(name));
    if (!image) return setErr('평면도 그림을 골라 주세요.');
    setBusy(true);
    try {
      const data = { name: name.trim().slice(0, 30), image, updatedBy: by, updatedAt: serverTimestamp() };
      if (floor) {
        await updateDoc(doc(db, `schools/${schoolId}/floors/${floor.id}`), data);
        onDone(floor.id);
      } else {
        const ref = doc(collection(db, `schools/${schoolId}/floors`));
        await setDoc(ref, { ...data, order: nextOrder });
        onDone(ref.id);
      }
      toast('저장했습니다.');
    } catch {
      setErr('저장하지 못했습니다. 다시 시도해 주세요.');
      setBusy(false);
    }
  }

  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label="층 평면도" onClick={() => onDone()}>
      <div className="card dialog stack" onClick={(e) => e.stopPropagation()}>
        <h2 className="card-title">{floor ? '이름·그림 바꾸기' : '층 추가'}</h2>
        <div className="field">
          <label htmlFor="floor-name">층 이름</label>
          <input id="floor-name" className="input" value={name} maxLength={30} placeholder="예: 본관 1층" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="floor-file">평면도 그림</label>
          <input id="floor-file" type="file" accept="image/*" onChange={pick} />
          <span className="hint">사진이나 캡처한 그림을 고르면 앱이 알맞은 크기로 줄여 저장합니다. PDF는 그림으로 캡처해 올려 주세요. 학생 이름이 적힌 그림은 올리지 마세요.</span>
        </div>
        {image && <img className="floor-preview" src={image} alt="고른 평면도 미리보기" />}
        {err && <p className="error">{err}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={() => onDone()} disabled={busy}>
            취소하기
          </button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? '처리하는 중' : '저장하기'}
          </button>
        </div>
      </div>
    </div>
  );
}
