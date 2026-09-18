import React, { useEffect } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

export function SplashScreen({ onComplete }: SplashScreenProps) {
  useEffect(() => {
    const timer = setTimeout(() => onComplete(), 1500);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <div
          style={{
            width: '72px',
            height: '72px',
            borderRadius: '50%',
            overflow: 'hidden',
            flexShrink: 0,
            background: '#FFFFFF',
            border: '1px solid #EFF3F4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <img
            src="/lokips-logo.jpg"
            alt="Lokips"
            style={{
              width: '60%',
              height: '60%',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        </div>

        <p
          style={{
            fontSize: '20px',
            fontWeight: 600,
            color: '#0F1419',
            margin: 0,
          }}
        >
          Lokips
        </p>
      </div>
    </div>
  );
}
