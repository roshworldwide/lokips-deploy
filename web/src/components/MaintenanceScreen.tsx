export function MaintenanceScreen() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483647,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        textAlign: 'center',
        background: '#0b0b0f',
        color: '#fff',
        font: '400 15px/1.5 system-ui,-apple-system,sans-serif',
      }}
    >
      <h1 style={{ font: '600 22px/1.3 system-ui,-apple-system,sans-serif', margin: 0 }}>
        We'll be right back
      </h1>
      <p style={{ margin: 0, maxWidth: 360, opacity: 0.75 }}>
        Lokips is temporarily down for maintenance. Please check back shortly.
      </p>
    </div>
  );
}
