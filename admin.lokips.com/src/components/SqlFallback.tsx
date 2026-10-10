type SqlFallbackProps = {
  sql: string | null;
  onCopy: () => void;
};

export function SqlFallback({ sql, onCopy }: SqlFallbackProps) {
  return (
    <section className="lp-card lp-sql">
      <details>
        <summary>SQL fallback (if the API is down)</summary>
        {sql ? (
          <>
            <pre className="lp-sql-pre">{sql}</pre>
            <div className="lp-actions">
              <button type="button" className="lp-btn lp-btn-ghost" onClick={onCopy}>
                Copy SQL
              </button>
            </div>
          </>
        ) : (
          <p className="lp-status-line">Fill a valid card to generate SQL.</p>
        )}
      </details>
    </section>
  );
}
