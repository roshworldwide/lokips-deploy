import React, { useState, useEffect, useRef } from 'react';
import {
  requestEmailVerification,
  confirmEmailVerification,
  type EmailVerifyConfirmResponse,
} from '@/lib/api/auth';
import { apiErrorMessage } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';

interface EmailVerificationProps {
  email: string;
  /**
   * Receives the raw confirm response. For a pending signup it carries
   * `{ token, user }` — the caller establishes the session from it. May throw
   * / reject to surface a failure back into this step.
   */
  onVerified: (result: EmailVerifyConfirmResponse) => void | Promise<void>;
  onBack: () => void;
  /**
   * A pending signup doesn't hold its username, so someone may have verified
   * with it first; confirm then 409s naming the username. Given this, the step
   * hands that over (to send the user back to pick another) instead of showing
   * it under the code boxes.
   */
  onUsernameTaken?: (message: string) => void;
}

export function EmailVerificationStep({ email, onVerified, onBack, onUsernameTaken }: EmailVerificationProps) {
  const { t } = useLanguage();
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

  // In the "add another account" flow a stale OTP from the previous account
  // (A) must never be offered/autofilled into B's boxes, so turn off
  // autocomplete for the whole flow.
  const isAddingAccount = (() => {
    try {
      return sessionStorage.getItem('lokips_adding_account') === '1';
    } catch {
      return false;
    }
  })();

  // Clear the code on mount so nothing carries over from a previous mount.
  useEffect(() => {
    setCode(['', '', '', '', '', '']);
  }, []);

  // Auto-focus first input on mount — use a short delay so the DOM is ready
  // This ensures the mobile keyboard pops up on iOS/Android
  useEffect(() => {
    const t = setTimeout(() => {
      inputRefs[0].current?.focus();
    }, 300);
    return () => clearTimeout(t);
  }, []);

  // NOTE: we deliberately do NOT request a code on mount. POST /auth/signup
  // already sends one as part of creating the pending signup, so firing
  // /auth/email-verify/request here would email a SECOND code and invalidate
  // the first. It stays wired to the explicit "Resend code" button only.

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

  // Verify code against the backend. On a pending signup this is the call that
  // actually creates the account and returns the session.
  async function verifyCode(fullCode: string) {
    setIsVerifying(true);
    setError('');
    try {
      const result = await confirmEmailVerification(email, fullCode);
      await onVerified(result);
      setIsVerifying(false);
    } catch (err) {
      setIsVerifying(false);
      const message = apiErrorMessage(err);
      if (onUsernameTaken && (err as { status?: number })?.status === 409 && /username/i.test(message)) {
        onUsernameTaken(message);
        return;
      }
      setError(message || 'Invalid code. Please try again.');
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
        {t('auth.verify', 'Verify your email')}
      </h2>
      <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
        {t('auth.enter_otp', 'We sent a 6-digit code to')} <strong>{maskedEmail}</strong>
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
            // Normal editable inputs: Backspace / clearing works as expected.
            // No `readOnly`-until-touch hack (it broke clearing) and no OTP
            // autofill in the add-account flow (it leaked A's code into B).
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
      
      {/* Error */}
      {error && (
        <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 12 }}>{error}</p>
      )}
      
      {/* Verifying spinner */}
      {isVerifying && (
        <p style={{ fontSize: 14, color: '#1D9BF0', marginBottom: 12 }}>{t('common.loading', 'Verifying...')}</p>
      )}
      
      {/* Resend code */}
      <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
        {t('auth.didnt_receive_code', "Didn't receive the code?")}{' '}
        {canResend ? (
          <button onClick={resendCode} style={{
            background: 'none', border: 'none', color: '#1D9BF0',
            fontWeight: 600, cursor: 'pointer', fontSize: 14,
          }}>
            {t('auth.resend_otp', 'Resend code')}
          </button>
        ) : (
          <span>{t('auth.resend_in', 'Resend in')} {resendTimer}s</span>
        )}
      </p>
      
      {/* Back button */}
      <button onClick={onBack} style={{
        background: 'none', border: 'none', color: '#536471',
        fontSize: 14, cursor: 'pointer',
      }}>
        ← {t('common.back', 'Go back')}
      </button>
    </div>
  );
}
