import { useEffect, useRef, useState, type FormEvent } from "react";
import { readToken } from "@/storage";

type ConnectModalProps = {
  open: boolean;
  busy: boolean;
  error: string | null;
  canDisconnect: boolean;
  onClose: () => void;
  onDisconnect: () => void;
  onSubmit: (token: string, remember: boolean) => void;
};

export function ConnectModal({
  open,
  busy,
  error,
  canDisconnect,
  onClose,
  onDisconnect,
  onSubmit,
}: ConnectModalProps) {
  const [token, setToken] = useState("");
  const [remember, setRemember] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const stored = readToken();
    setToken(stored?.token ?? "");
    setRemember(stored?.remember ?? true);
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit(token, remember);
  }

  return (
    <div className="lp-backdrop" onMouseDown={() => { if (!busy) onClose(); }}>
      <div
        className="lp-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lp-connect-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <p className="lp-kicker">Connection</p>
        <h2 id="lp-connect-title" className="lp-section-title">
          Admin token
        </h2>
        <p className="lp-section-copy">Your developer sets the API address. You only paste the token.</p>
        <form onSubmit={submit}>
          <div className="lp-field">
            <label htmlFor="lp-token">Token</label>
            <input
              id="lp-token"
              ref={inputRef}
              className="lp-input"
              type="password"
              autoComplete="off"
              value={token}
              data-testid="token"
              onChange={(event) => setToken(event.target.value)}
            />
          </div>
          <label className="lp-check">
            <input
              type="checkbox"
              checked={remember}
              data-testid="remember"
              onChange={(event) => setRemember(event.target.checked)}
            />
            Remember on this device
          </label>
          {error ? (
            <div className="lp-errors" role="alert" data-testid="connect-error">
              {error}
            </div>
          ) : null}
          <div className="lp-modal-actions">
            <button type="submit" className="lp-btn lp-btn-primary" disabled={busy} data-testid="save-token">
              {busy ? "Testing…" : "Save & test"}
            </button>
            <button type="button" className="lp-btn lp-btn-ghost" onClick={onClose} disabled={busy}>
              Close
            </button>
            {canDisconnect ? (
              <button type="button" className="lp-btn lp-btn-danger" onClick={onDisconnect} disabled={busy}>
                Disconnect
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
