import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiPost, apiErrorMessage } from '@/lib/apiClient';

type Mode = 'deactivate' | 'delete';

interface AccountLifecycleModalProps {
  mode: Mode;
  onClose: () => void;
  /** Called after the API call succeeds; caller is responsible for logging out / redirecting. */
  onSuccess: () => void;
}

/** (value, display) reason options — mirrors the Android app's dropdown exactly. */
const DEACTIVATE_REASONS: [string, string][] = [
  ['taking_break', 'Just taking a break'],
  ['too_many_notifications', 'Too many notifications'],
  ['privacy', 'Privacy concerns'],
  ['not_working', "Something isn't working properly"],
  ['alternative', 'Found a similar service I prefer'],
  ['other', 'Other'],
];

const DELETE_REASONS: [string, string][] = [
  ['privacy', 'I have privacy concerns'],
  ['not_getting_value', "I'm not getting value"],
  ['too_many_accounts', 'I have too many accounts'],
  ['cant_find_people', "I couldn't find people I know"],
  ['not_working', "Something isn't working properly"],
  ['start_fresh', 'I want to start fresh with a new account'],
  ['other', 'Other'],
];

const COPY: Record<Mode, {
  endpoint: string;
  title: string;
  subtitle: string;
  whatHappensTitle: string;
  whatHappensBullets: string[];
  destructive: boolean;
  reasonLabel: string;
  reasonOptions: [string, string][];
  confirmLabel: string;
  finalConfirmTitle: string;
  finalConfirmBody: string;
  finalConfirmLabel: string;
}> = {
  deactivate: {
    endpoint: '/users/me/deactivate',
    title: 'Deactivate your account?',
    subtitle: 'Your account will be hidden until you log back in.',
    whatHappensTitle: 'What happens when you deactivate:',
    whatHappensBullets: [
      'Your profile, posts, tools & projects become hidden',
      'Your @username is preserved',
      'Your comments show as "Deactivated User"',
      "You disappear from followers' lists",
      'Active ad campaigns will pause',
      'You can reactivate anytime by logging in',
    ],
    destructive: false,
    reasonLabel: 'Why are you deactivating?',
    reasonOptions: DEACTIVATE_REASONS,
    confirmLabel: 'Deactivate',
    finalConfirmTitle: 'Are you sure?',
    finalConfirmBody: 'You can reactivate anytime by logging back in.',
    finalConfirmLabel: 'Yes, deactivate',
  },
  delete: {
    endpoint: '/users/me/schedule-deletion',
    title: 'Delete your account permanently?',
    subtitle: 'This action is PERMANENT after 31 days. You have 31 days to change your mind — during the grace period your account behaves as deactivated.',
    whatHappensTitle: 'After 31 days you will permanently lose:',
    whatHappensBullets: [
      'All posts and comments',
      'All tools you published',
      'All projects and pull requests',
      'All followers and followings',
      'All earned Lokips Credits (if any)',
      'All ad campaigns and their data',
      'All consultation history',
      'Your @username — it will never be reusable',
    ],
    destructive: true,
    reasonLabel: 'Why are you deleting your account?',
    reasonOptions: DELETE_REASONS,
    confirmLabel: 'Delete My Account',
    finalConfirmTitle: 'Are you absolutely sure?',
    finalConfirmBody: 'This will permanently delete your account in 31 days. Until then you can cancel by logging back in.',
    finalConfirmLabel: 'Yes, delete my account',
  },
};

export function AccountLifecycleModal({ mode, onClose, onSuccess }: AccountLifecycleModalProps) {
  const copy = COPY[mode];
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [reason, setReason] = useState('');
  const [reasonOtherText, setReasonOtherText] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

  const canSubmit =
    reason.length > 0 &&
    (reason !== 'other' || reasonOtherText.trim().length > 0) &&
    password.length > 0;

  const accentColor = copy.destructive ? '#F4212E' : '#0F1419';

  async function handleFinalConfirm() {
    setIsProcessing(true);
    setError('');
    try {
      await apiPost(copy.endpoint, {
        password,
        reason,
        reasonOtherText: reason === 'other' ? reasonOtherText.trim() : undefined,
      });
      onSuccess();
    } catch (e) {
      setError(apiErrorMessage(e));
      setStep('form');
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', zIndex: 9999, padding: 16,
      }}
      onClick={(e) => { if (e.target === e.currentTarget && !isProcessing) onClose(); }}
    >
      <div
        style={{
          background: '#FFFFFF', borderRadius: 16, padding: 24,
          width: '100%', maxWidth: 440, maxHeight: '85vh', overflowY: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {step === 'form' ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: accentColor }}>{copy.title}</h3>
              <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#536471' }}>✕</button>
            </div>
            <p style={{ fontSize: 13, color: '#536471', marginBottom: 16 }}>{copy.subtitle}</p>

            <div style={{ fontSize: 13, fontWeight: 700, color: '#0F1419', marginBottom: 8 }}>{copy.whatHappensTitle}</div>
            <ul style={{ margin: '0 0 20px', paddingLeft: 18, fontSize: 13, color: '#536471', lineHeight: 1.7 }}>
              {copy.whatHappensBullets.map((b) => <li key={b}>{b}</li>)}
            </ul>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              {copy.reasonLabel} *
            </label>
            <select
              value={reason}
              onChange={(e) => { setReason(e.target.value); setError(''); }}
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 8,
                border: '1px solid #CFD9DE', fontSize: 14, marginBottom: 12, background: '#fff',
              }}
            >
              <option value="" disabled>Select a reason...</option>
              {copy.reasonOptions.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>

            {reason === 'other' && (
              <textarea
                value={reasonOtherText}
                onChange={(e) => { setReasonOtherText(e.target.value); setError(''); }}
                placeholder="Tell us more..."
                rows={3}
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 8,
                  border: '1px solid #CFD9DE', fontSize: 14, marginBottom: 12, resize: 'vertical',
                }}
              />
            )}

            <label style={{ fontSize: 12, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Confirm your password *
            </label>
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                style={{
                  width: '100%', padding: '10px 40px 10px 12px', borderRadius: 8,
                  border: '1px solid #CFD9DE', fontSize: 14, outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: '#536471', display: 'flex', alignItems: 'center',
                }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8 }}>{error}</p>}

            <button
              disabled={!canSubmit}
              onClick={() => setStep('confirm')}
              style={{
                width: '100%', padding: '12px', borderRadius: 9999,
                background: canSubmit ? accentColor : '#CFD9DE',
                color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none',
                cursor: canSubmit ? 'pointer' : 'not-allowed', marginTop: 8,
              }}
            >
              {copy.confirmLabel}
            </button>
          </>
        ) : (
          <>
            <h3 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 12px', color: accentColor }}>
              {copy.finalConfirmTitle}
            </h3>
            <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>{copy.finalConfirmBody}</p>
            {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 12 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                onClick={() => setStep('form')}
                disabled={isProcessing}
                style={{
                  flex: 1, padding: '12px', borderRadius: 9999, border: '1px solid #CFD9DE',
                  background: '#FFFFFF', color: '#0F1419', fontSize: 14, fontWeight: 700, cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleFinalConfirm}
                disabled={isProcessing}
                style={{
                  flex: 1, padding: '12px', borderRadius: 9999, border: 'none',
                  background: accentColor, color: '#FFFFFF', fontSize: 14, fontWeight: 700,
                  cursor: isProcessing ? 'default' : 'pointer', opacity: isProcessing ? 0.7 : 1,
                }}
              >
                {isProcessing ? 'Please wait…' : copy.finalConfirmLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
