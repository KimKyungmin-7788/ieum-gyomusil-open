import type { ReactNode } from 'react';

type Props = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ title, children, confirmLabel, cancelLabel = '취소하기', danger, busy, onConfirm, onCancel }: Props) {
  return (
    <div className="dialog-back" role="dialog" aria-modal="true" aria-label={title} onClick={onCancel}>
      <div className="card dialog stack" onClick={(e) => e.stopPropagation()}>
        <h2 className="card-title">{title}</h2>
        <div className="muted">{children}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
