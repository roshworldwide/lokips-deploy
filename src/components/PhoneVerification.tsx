import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import type { User } from '@/lib/index';
import { CountryCodePicker } from '@/components/CountryCodePicker';
import { COUNTRIES, DEFAULT_COUNTRY, isValidLengthFor, lengthHint, type Country } from '@/lib/phoneCountries';

const GRACE_HOURS = 24;
const MS_PER_HOUR = 60 * 60 * 1000;

function hoursSinceSignup(joined: string | number | undefined): number {
  if (!joined) return 0;
  const start = new Date(joined).getTime();
  if (Number.isNaN(start)) return 0;
  return Math.floor((Date.now() - start) / MS_PER_HOUR);
}

export function PhoneVerifyBanner() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem('phone_verify_dismissed') === 'true',
  );
  const [showModal, setShowModal] = useState(false);

  const hours = hoursSinceSignup(user?.joinedDate);
  const hoursLeft = Math.max(0, GRACE_HOURS - hours);
  const isExpired = hoursLeft <= 0;
  const phoneVerified = (user as { phoneVerified?: boolean } | null)?.phoneVerified ?? false;
  const shouldShow = !!user?.id && !phoneVerified && !isExpired && !dismissed;

  useEffect(() => {
    if (!shouldShow) return;
    const timer = setTimeout(() => setShowModal(true), 1000);
    return () => clearTimeout(timer);
  }, [shouldShow]);

  if (!shouldShow) return null;

  const handleDismiss = () => {
    setShowModal(false);
    setTimeout(() => {
      setDismissed(true);
      sessionStorage.setItem('phone_verify_dismissed', 'true');
    }, 300);
  };

  const urgent = hoursLeft <= 6;

  return (
    <AnimatePresence>
      {showModal && (
        <div
          // Bumped to z-[9999] and added explicit click handlers so clicks in
          // the padding zone never reach the post cards underneath.
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
          style={{ pointerEvents: 'auto' }}
          onClick={handleDismiss}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={handleDismiss}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: { type: 'spring', damping: 25, stiffness: 300, duration: 0.3 } }}
            exit={{ opacity: 0, scale: 0.9, y: 20, transition: { duration: 0.2 } }}
            className="relative w-full max-w-md bg-background rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={handleDismiss}
              className="absolute top-4 right-4 p-2 hover:bg-muted rounded-full transition-colors z-10"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <div className="p-6 pt-8">
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                  <span className="text-4xl">{urgent ? '⚠️' : '📱'}</span>
                </div>
              </div>
              <h2 className="text-2xl font-bold text-center mb-3">
                {urgent ? 'Verify Your Phone Number' : 'Phone Verification Required'}
              </h2>
              <p className="text-center text-muted-foreground mb-6">
                {urgent
                  ? `Only ${hoursLeft} hour${hoursLeft !== 1 ? 's' : ''} left to verify your phone number. Your account will be locked after the grace period.`
                  : `Add and verify your phone number within ${hoursLeft} hours to keep your account active.`}
              </p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    handleDismiss();
                    navigate('/settings');
                  }}
                  className="w-full py-3 px-4 bg-primary text-primary-foreground rounded-full font-semibold hover:bg-primary/90 transition-colors"
                >
                  Verify Now
                </button>
                <button
                  onClick={handleDismiss}
                  className="w-full py-3 px-4 bg-muted text-foreground rounded-full font-medium hover:bg-muted/80 transition-colors"
                >
                  Remind Me Later
                </button>
              </div>
              <p className="text-xs text-center text-muted-foreground mt-4">
                You can verify your phone number anytime from Settings
              </p>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function PhoneVerificationBlock() {
  const { user, updateProfile } = useAuth();

  // Hooks first — never conditional. Render-gating happens at the bottom.
  const [step, setStep] = useState<'phone' | 'otp' | 'done'>('phone');
  const [country, setCountry] = useState<Country>(() => {
    // Try to recover the previously-selected country from the user's existing phone (if any)
    const phone = (user as { phone?: string | null } | null)?.phone;
    if (phone) {
      const match = COUNTRIES.find((c) => phone.startsWith(c.dialCode));
      if (match) return match;
    }
    return DEFAULT_COUNTRY;
  });
  const [local, setLocal] = useState('');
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

  const phoneVerified = (user as { phoneVerified?: boolean } | null)?.phoneVerified ?? false;
  const hours = hoursSinceSignup(user?.joinedDate);
  const expired = hours >= GRACE_HOURS;
  const shouldRender = !!user?.id && !phoneVerified && expired;

  if (!shouldRender) return null;

  const e164 = `${country.dialCode}${local}`;

  async function sendOtp() {
    setError('');
    if (!isValidLengthFor(country, local)) {
      setError(`Enter a valid ${country.name} number (${lengthHint(country)}).`);
      return;
    }
    setBusy(true);
    try {
      // Phone-uniqueness check is a Phase 4 deferred item — the local Fastify
      // backend doesn't yet enforce a UNIQUE INDEX on verified phones. Skip
      // the pre-check and rely on the backend's PATCH /users/me to reject
      // duplicates once that endpoint is enhanced.
      console.log(`[dev] OTP for ${e164}: 123123`);
      setStep('otp');
    } catch (err) {
      setError((err as Error).message || 'Failed to send code');
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    const code = otp.join('');
    if (code !== '123123') {
      setError('Invalid OTP. (Hint: use 123123)');
      return;
    }
    setError('');
    setBusy(true);
    try {
      // Persist the verified phone to the local Fastify backend.
      // PATCH /users/me accepts `phone`; backend currently doesn't enforce
      // verified-phone uniqueness (Phase 4 deferred item).
      try {
        await updateProfile({ phone: e164, phoneVerified: true } as Partial<User>);
      } catch (err) {
        const msg = (err as { message?: string }).message;
        if (msg?.toLowerCase().includes('phone')) {
          setError(msg);
          setStep('phone');
        } else {
          setError(msg || 'Failed to verify');
        }
        return;
      }
      setStep('done');
      window.dispatchEvent(new Event('lokips-user-updated'));
      // Full reload to /#/social guarantees:
      //   - the latest bundle is loaded (no stale HMR / cached JS)
      //   - the user state resyncs from /auth/me with phoneVerified=true,
      //     so the gate doesn't re-engage
      //   - any leftover splash / portal nodes are torn down cleanly
      // We use replace so the back button doesn't return to the gate.
      if (typeof window !== 'undefined') {
        window.location.replace(window.location.origin + window.location.pathname + '#/social');
        window.location.reload();
      }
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
        background: '#FFFFFF', zIndex: 99999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
    >
      <div style={{ maxWidth: 420, width: '100%', textAlign: 'center' }}>
        {step === 'phone' && (
          <>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📱</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', marginBottom: 4 }}>
              Verify your phone number
            </h2>
            <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
              Your 24-hour grace period has ended. Please verify your phone number to continue using Lokips.
            </p>

            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
              <CountryCodePicker value={country} onChange={(c) => { setCountry(c); setError(''); }} disabled={busy} />
              <input
                type="tel"
                inputMode="numeric"
                placeholder={`${lengthHint(country)} (digits only)`}
                value={local}
                onChange={(e) => {
                  // Strip non-digits and clamp to the max valid length for the picked country.
                  const digits = e.target.value.replace(/\D/g, '');
                  const max = Array.isArray(country.length) ? country.length[1] : country.length;
                  setLocal(digits.slice(0, max));
                  setError('');
                }}
                disabled={busy}
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${error ? '#F4212E' : '#CFD9DE'}`,
                  fontSize: 16,
                  outline: 'none',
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
          </>
        )}

        {step === 'otp' && (
          <>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🔐</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Enter OTP</h2>
            <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
              Code sent to {e164}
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
              style={{
                background: 'none', border: 'none', color: '#536471',
                fontSize: 14, cursor: 'pointer', marginTop: 12,
              }}
            >
              ← Change number
            </button>
          </>
        )}

        {step === 'done' && (
          <>
            <div style={{ fontSize: 64, marginBottom: 16, color: '#1D9BF0' }}>✅</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419' }}>Phone Verified!</h2>
            <p style={{ fontSize: 14, color: '#1D9BF0' }}>Redirecting you to Lokips…</p>
          </>
        )}
      </div>
    </div>
  );
}
