import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { CountryCodePicker } from '@/components/CountryCodePicker';
import { requestPhoneVerification, confirmPhoneVerification } from '@/lib/api/auth';
import { apiErrorMessage } from '@/lib/apiClient';
import { COUNTRIES, DEFAULT_COUNTRY, isValidLengthFor, lengthHint, type Country } from '@/lib/phoneCountries';

interface PhoneVerifyModalProps {
  onClose: () => void;
}

function inferCountry(phone: string | null | undefined): Country {
  if (!phone) return DEFAULT_COUNTRY;
  const match = COUNTRIES.find((c) => phone.startsWith(c.dialCode));
  return match ?? DEFAULT_COUNTRY;
}

function inferLocal(phone: string | null | undefined, c: Country): string {
  if (!phone) return '';
  if (phone.startsWith(c.dialCode)) return phone.slice(c.dialCode.length).replace(/\D/g, '');
  return phone.replace(/\D/g, '');
}

export function PhoneVerifyModal({ onClose }: PhoneVerifyModalProps) {
  const { user } = useAuth();
  const existingPhone = (user as { phone?: string | null } | null)?.phone ?? '';
  const initialCountry = inferCountry(existingPhone);

  const [step, setStep] = useState<'phone' | 'otp' | 'done'>(existingPhone ? 'otp' : 'phone');
  const [country, setCountry] = useState<Country>(initialCountry);
  const [local, setLocal] = useState(inferLocal(existingPhone, initialCountry));
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  const e164 = `${country.dialCode}${local}`;

  // If the modal opens straight to the OTP step (the user already has a phone on
  // file), send a real code once on mount.
  const autoSentRef = useRef(false);
  useEffect(() => {
    if (step === 'otp' && !autoSentRef.current && existingPhone) {
      autoSentRef.current = true;
      requestPhoneVerification(existingPhone).catch((err) => setError(apiErrorMessage(err) || 'Failed to send code'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function sendOtp() {
    setError('');
    if (!isValidLengthFor(country, local)) {
      setError(`Enter a valid ${country.name} number (${lengthHint(country)}).`);
      return;
    }
    setBusy(true);
    try {
      await requestPhoneVerification(e164);
      setStep('otp');
    } catch (err) {
      setError(apiErrorMessage(err) || 'Failed to send code');
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    const code = otp.join('');
    if (code.length !== 6) {
      setError('Enter the 6-digit code.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      try {
        await confirmPhoneVerification(e164 || existingPhone, code);
      } catch (err) {
        const msg = apiErrorMessage(err);
        if (msg?.toLowerCase().includes('phone') || msg?.toLowerCase().includes('in use')) {
          setError(msg);
          setStep('phone');
        } else {
          setError(msg || 'Failed to verify');
        }
        return;
      }
      setStep('done');
      setTimeout(() => {
        onClose();
        window.dispatchEvent(new Event('lokips-user-updated'));
      }, 1500);
    } finally {
      setBusy(false);
    }
  }

  function handleOtpChange(index: number, value: string) {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);
    setError('');
    if (value && index < 5) inputRefs[index + 1].current?.focus();
  }

  return (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0,0,0,0.5)', zIndex: 9999,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{ background: '#FFFFFF', borderRadius: 16, padding: 24, maxWidth: 420, width: '100%', textAlign: 'center' }}
        onClick={(e) => e.stopPropagation()}
      >
        {step === 'phone' && (
          <>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📱</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', marginBottom: 4 }}>
              Verify your phone number
            </h2>
            <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
              Pick your country and enter your number to receive a verification code.
            </p>

            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
              <CountryCodePicker value={country} onChange={(c) => { setCountry(c); setError(''); }} disabled={busy} />
              <input
                type="tel"
                inputMode="numeric"
                placeholder={`${lengthHint(country)} (digits only)`}
                value={local}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  const max = Array.isArray(country.length) ? country.length[1] : country.length;
                  setLocal(digits.slice(0, max));
                  setError('');
                }}
                disabled={busy}
                style={{
                  flex: 1, padding: '10px 12px', borderRadius: 8,
                  border: `1px solid ${error ? '#F4212E' : '#CFD9DE'}`,
                  fontSize: 16, outline: 'none',
                }}
              />
            </div>

            {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8, textAlign: 'left' }}>{error}</p>}

            <button
              onClick={sendOtp}
              disabled={busy}
              style={{
                width: '100%', padding: '12px', borderRadius: 9999,
                background: '#1D9BF0', color: '#FFFFFF', fontSize: 15,
                fontWeight: 700, border: 'none', cursor: busy ? 'not-allowed' : 'pointer',
                marginTop: 8, opacity: busy ? 0.7 : 1,
              }}
            >
              {busy ? 'Sending…' : 'Send Verification Code'}
            </button>

            <button
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: '#536471', fontSize: 14, cursor: 'pointer', marginTop: 12 }}
            >
              Cancel
            </button>
          </>
        )}

        {step === 'otp' && (
          <>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🔐</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Enter OTP</h2>
            <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
              Code sent to {e164 || existingPhone}
            </p>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 16 }}>
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={inputRefs[i]}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  style={{
                    width: 48, height: 56, textAlign: 'center', fontSize: 22,
                    fontWeight: 700, border: '2px solid #CFD9DE', borderRadius: 10, outline: 'none',
                  }}
                />
              ))}
            </div>

            {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8 }}>{error}</p>}

            <button
              onClick={verifyOtp}
              disabled={busy}
              style={{
                width: '100%', padding: '12px', borderRadius: 9999,
                background: '#1D9BF0', color: '#FFFFFF', fontSize: 15,
                fontWeight: 700, border: 'none', cursor: busy ? 'not-allowed' : 'pointer',
                opacity: busy ? 0.7 : 1,
              }}
            >
              {busy ? 'Verifying…' : 'Verify'}
            </button>

            <button
              onClick={() => setStep('phone')}
              style={{ background: 'none', border: 'none', color: '#536471', fontSize: 14, cursor: 'pointer', marginTop: 12 }}
            >
              ← Change number
            </button>
          </>
        )}

        {step === 'done' && (
          <>
            <div style={{ fontSize: 64, marginBottom: 16, color: '#1D9BF0' }}>✅</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419' }}>Phone Verified!</h2>
            <p style={{ fontSize: 14, color: '#1D9BF0' }}>Updating your account…</p>
          </>
        )}
      </div>
    </div>
  );
}
