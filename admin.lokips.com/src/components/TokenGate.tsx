import { useEffect, useRef, useState, type FormEvent } from "react";

type TokenGateProps = {
  /** A saved token is being checked against the API. */
  checking: boolean;
  busy: boolean;
  error: string | null;
  onSubmit: (token: string, remember: boolean) => void;
};

/**
 * The whole panel until an admin token checks out (`GET /admin/me`). Nothing
 * else renders before that — no form, no preview, no live cards. The token is
 * the access control: the API accepts only tokens listed in the backend's
 * `ADMIN_TOKENS`, and only from this site's origin.
 */
export function TokenGate({ checking, busy, error, onSubmit }: TokenGateProps) {
  const [token, setToken] = useState("");
  const [remember, setRemember] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!checking) inputRef.current?.focus();
  }, [checking]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit(token, remember);
  }

  return (
    <div className="lp-gate">
      <section className="lp-card lp-gate-card" aria-labelledby="lp-gate-title">
        <div className="lp-brand">
          <span className="lp-mark" aria-hidden="true">
            L
          </span>
          <div>
            <p className="lp-brand-name">Lokips</p>
            <p className="lp-brand-sub">Hero cards · admin</p>
          </div>
        </div>

        {checking ? (
          <p className="lp-section-copy lp-gate-status" role="status">
            Checking your saved token…
          </p>
        ) : (
          <form onSubmit={submit}>
            <h1 id="lp-gate-title" className="lp-section-title lp-gate-title">
              Sign in with your admin token
            </h1>
            <p className="lp-section-copy">
              Only people your developer has issued a token can use this panel.
            </p>
            <div className="lp-field">
              <label htmlFor="lp-gate-token">Admin token</label>
              <input
                id="lp-gate-token"
                ref={inputRef}
                className="lp-input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={token}
                data-testid="gate-token"
                onChange={(event) => setToken(event.target.value)}
              />
            </div>
            <label className="lp-check">
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              Remember on this device
            </label>
            {error ? (
              <div className="lp-errors" role="alert" data-testid="gate-error">
                {error}
              </div>
            ) : null}
            <button type="submit" className="lp-btn lp-btn-primary lp-gate-submit" disabled={busy || !token.trim()}>
              {busy ? "Checking…" : "Connect"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
