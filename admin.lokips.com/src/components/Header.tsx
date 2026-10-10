type HeaderProps = {
  email: string | null;
  checking: boolean;
  onSettings: () => void;
};

export function Header({ email, checking, onSettings }: HeaderProps) {
  const pillClass = checking ? "lp-pill lp-pill-wait" : email ? "lp-pill lp-pill-ok" : "lp-pill lp-pill-bad";
  const pillText = checking ? "Checking…" : email ? `Connected · ${email}` : "Not connected";

  return (
    <header className="lp-header">
      <div className="lp-brand">
        <span className="lp-mark" aria-hidden="true">
          L
        </span>
        <div>
          <p className="lp-brand-name">Lokips</p>
          <p className="lp-brand-sub">Hero cards</p>
        </div>
      </div>
      <div className="lp-header-actions">
        <button type="button" className={pillClass} onClick={onSettings} data-testid="connect-pill">
          {pillText}
        </button>
        <button type="button" className="lp-btn lp-btn-ghost" onClick={onSettings}>
          Settings
        </button>
      </div>
    </header>
  );
}
