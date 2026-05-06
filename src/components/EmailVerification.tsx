import React, { useState, useEffect, useRef } from 'react';

interface EmailVerificationProps {
  email: string;
  onVerified: () => void;
  onBack: () => void;
}

export function EmailVerificationStep({ email, onVerified, onBack }: EmailVerificationProps) {
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [resendTimer, setResendTimer] = useState(30);
  const [canResend, setCanResend] = useState(false);
  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null)
  ];

  // Countdown timer for resend
  useEffect(() => {
    if (resendTimer > 0) {
      const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      setCanResend(true);
    }
  }, [resendTimer]);

  // Auto-focus first input on mount — use a short delay so the DOM is ready
  // This ensures the mobile keyboard pops up on iOS/Android
  useEffect(() => {
    const t = setTimeout(() => {
      const el = inputRefs[0].current;
      if (el) {
        el.removeAttribute('readonly');
        el.focus();
      }
    }, 300);
    return () => clearTimeout(t);
  }, []);

  // Handle input change — auto-advance to next box
  function handleChange(index: number, value: string) {
    if (value.length > 1) value = value[value.length - 1]; // Take last char if pasted
    if (!/^\d*$/.test(value)) return; // Only digits
    
    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);
    setError('');
    
    // Auto-advance to next input
    if (value && index < 5) {
      inputRefs[index + 1].current?.focus();
    }
    
    // Auto-submit when all 6 digits entered
    if (value && index === 5) {
      const fullCode = newCode.join('');
      if (fullCode.length === 6) {
        verifyCode(fullCode);
      }
    }
  }

  // Handle backspace — go to previous input
  function handleKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      inputRefs[index - 1].current?.focus();
    }
  }

  // Handle paste — fill all 6 boxes
  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      setCode(pasted.split(''));
      inputRefs[5].current?.focus();
      verifyCode(pasted);
    }
  }

  // Verify code
  function verifyCode(fullCode: string) {
    setIsVerifying(true);
    setError('');
    
    // MOCK: Accept "123123" as valid code until backend is connected
    setTimeout(() => {
      if (fullCode === '123123') {
        // Success
        const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
        currentUser.emailVerified = true;
        currentUser.emailVerifiedAt = Date.now();
        localStorage.setItem('lokips_current_user', JSON.stringify(currentUser));
        
        // Update in all users
        const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
        const idx = allUsers.findIndex((u: any) => u.id === currentUser.id);
        if (idx >= 0) {
          allUsers[idx].emailVerified = true;
          allUsers[idx].emailVerifiedAt = Date.now();
          localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
        }
        
        setIsVerifying(false);
        onVerified();
      } else {
        setIsVerifying(false);
        setError('Invalid code. Please try again. (Hint: use 123123)');
        setCode(['', '', '', '', '', '']);
        inputRefs[0].current?.focus();
      }
    }, 1000);
  }

  function resendCode() {
    if (!canResend) return;
    setCanResend(false);
    setResendTimer(30);
    // MOCK: Just reset timer. Backend would send actual email.
    console.log('Resending verification code to:', email);
  }

  // Mask email: ba***@gmail.com
  const maskedEmail = email
    ? email.replace(/(.{2})(.*)(@.*)/, (_, a, b, c) => a + '*'.repeat(Math.min(b.length, 5)) + c)
    : '';

  return (
    <div style={{ textAlign: 'center', padding: '20px 0' }}>
      {/* Icon */}
      <div style={{
        width: 64, height: 64, borderRadius: '50%', background: '#EFF3F4',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 28, margin: '0 auto 16px',
      }}>
        📧
      </div>
      
      <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', marginBottom: 4 }}>
        Verify your email
      </h2>
      <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
        We sent a 6-digit code to <strong>{maskedEmail}</strong>
      </p>
      
      {/* 6-digit code input boxes */}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 16 }}
        onPaste={handlePaste}
      >
        {code.map((digit, i) => (
          <input
            key={i}
            ref={inputRefs[i]}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={1}
            value={digit}
            // All boxes start readOnly — iOS won't show keyboard on a readOnly input
            // We remove it immediately on any interaction so the keyboard opens reliably
            readOnly
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onTouchStart={(e) => {
              // iOS: remove readOnly then focus to force keyboard to appear
              const el = e.currentTarget;
              el.removeAttribute('readonly');
              setTimeout(() => { el.focus(); }, 0);
            }}
            onTouchEnd={(e) => {
              // Double-ensure keyboard stays open after touch ends
              const el = e.currentTarget;
              el.removeAttribute('readonly');
            }}
            onClick={(e) => {
              // Android / desktop: remove readOnly on click too
              const el = e.currentTarget;
              el.removeAttribute('readonly');
              el.focus();
            }}
            style={{
              width: 48, height: 56, textAlign: 'center' as const,
              fontSize: 22, fontWeight: 700, color: '#0F1419',
              border: `2px solid ${error ? '#F4212E' : digit ? '#1D9BF0' : '#CFD9DE'}`,
              borderRadius: 10, outline: 'none',
              transition: 'border-color 0.2s',
              WebkitUserSelect: 'text' as const,
            }}
            onFocus={(e) => { e.currentTarget.removeAttribute('readonly'); e.currentTarget.style.borderColor = '#1D9BF0'; }}
            onBlur={(e) => { if (!digit) e.currentTarget.style.borderColor = '#CFD9DE'; }}
          />
        ))}
      </div>
      
      {/* Error */}
      {error && (
        <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 12 }}>{error}</p>
      )}
      
      {/* Verifying spinner */}
      {isVerifying && (
        <p style={{ fontSize: 14, color: '#1D9BF0', marginBottom: 12 }}>Verifying...</p>
      )}
      
      {/* Resend code */}
      <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
        Didn't receive the code?{' '}
        {canResend ? (
          <button onClick={resendCode} style={{
            background: 'none', border: 'none', color: '#1D9BF0',
            fontWeight: 600, cursor: 'pointer', fontSize: 14,
          }}>
            Resend code
          </button>
        ) : (
          <span>Resend in {resendTimer}s</span>
        )}
      </p>
      
      {/* Back button */}
      <button onClick={onBack} style={{
        background: 'none', border: 'none', color: '#536471',
        fontSize: 14, cursor: 'pointer',
      }}>
        ← Go back
      </button>
    </div>
  );
}
