import React, { useState, useEffect, useRef } from 'react';
import {
  requestEmailVerification,
  confirmEmailVerification,
  type EmailVerifyConfirmResponse,
} from '@/lib/api/auth';
import { apiErrorMessage } from '@/lib/apiClient';

interface EmailVerificationProps {
  email: string;
  onVerified: (result: EmailVerifyConfirmResponse) => void | Promise<void>;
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

  useEffect(() => {
    if (resendTimer > 0) {
      const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      setCanResend(true);
    }
  }, [resendTimer]);

  const isAddingAccount = (() => {
    try {
      return sessionStorage.getItem('lokips_adding_account') === '1';
    } catch {
      return false;
    }
  })();

  useEffect(() => {
    setCode(['', '', '', '', '', '']);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      inputRefs[0].current?.focus();
    }, 300);
    return () => clearTimeout(t);
  }, []);

  function handleChange(index: number, value: string) {
    if (value.length > 1) value = value[value.length - 1];
    if (!/^\d*$/.test(value)) return;
    
    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);
    setError('');
    
    if (value && index < 5) {
      inputRefs[index + 1].current?.focus();
    }
    
    if (value && index === 5) {
      const fullCode = newCode.join('');
      if (fullCode.length === 6) {
        verifyCode(fullCode);
      }
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      inputRefs[index - 1].current?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      setCode(pasted.split(''));
      inputRefs[5].current?.focus();
      verifyCode(pasted);
    }
  }

  async function verifyCode(fullCode: string) {
    setIsVerifying(true);
    setError('');
    try {
      const result = await confirmEmailVerification(email, fullCode);
      await onVerified(result);
      setIsVerifying(false);
    } catch (err) {
      setIsVerifying(false);
      setError(apiErrorMessage(err) || 'Invalid code. Please try again.');
      setCode(['', '', '', '', '', '']);
      inputRefs[0].current?.focus();
    }
  }

  async function resendCode() {
    if (!canResend) return;
    setCanResend(false);
    setResendTimer(30);
    try {
      await requestEmailVerification(email);
    } catch (err) {
      setError(apiErrorMessage(err) || 'Could not resend the code.');
    }
  }

  const maskedEmail = email
    ? email.replace(/(.{2})(.*)(@.*)/, (_, a, b, c) => a + '*'.repeat(Math.min(b.length, 5)) + c)
    : '';

  return (
    <div style={{ textAlign: 'center', padding: '20px 0' }}>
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
            name={`otp-${i}`}
            autoComplete={isAddingAccount ? 'off' : i === 0 ? 'one-time-code' : 'off'}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            style={{
              width: 48, height: 56, textAlign: 'center' as const,
              fontSize: 22, fontWeight: 700, color: '#0F1419',
              border: `2px solid ${error ? '#F4212E' : digit ? '#1D9BF0' : '#CFD9DE'}`,
              borderRadius: 10, outline: 'none',
              transition: 'border-color 0.2s',
              WebkitUserSelect: 'text' as const,
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = '#1D9BF0'; }}
            onBlur={(e) => { if (!digit) e.currentTarget.style.borderColor = '#CFD9DE'; }}
          />
        ))}
      </div>
      
      {error && (
        <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 12 }}>{error}</p>
      )}
      
      {isVerifying && (
        <p style={{ fontSize: 14, color: '#1D9BF0', marginBottom: 12 }}>Verifying...</p>
      )}
      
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
      
      <button onClick={onBack} style={{
        background: 'none', border: 'none', color: '#536471',
        fontSize: 14, cursor: 'pointer',
      }}>
        ← Go back
      </button>
    </div>
  );
}
