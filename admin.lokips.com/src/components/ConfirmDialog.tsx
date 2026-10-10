type ConfirmDialogProps = {
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ title, body, confirmLabel, busy, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <div className="lp-backdrop" onMouseDown={onCancel}>
      <div
        className="lp-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lp-confirm-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="lp-confirm-title" className="lp-section-title">
          {title}
        </h2>
        <p className="lp-section-copy">{body}</p>
        <div className="lp-modal-actions">
          <button type="button" className="lp-btn lp-btn-danger" onClick={onConfirm} disabled={busy} data-testid="confirm-takedown">
            {busy ? "Taking down…" : confirmLabel}
          </button>
          <button type="button" className="lp-btn lp-btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
