import React, { useState } from 'react';
import { apiPost, apiErrorMessage } from '@/lib/apiClient';

/**
 * Deactivate / delete / reactivate account (client spec 2026-08-24).
 *
 * The Settings control used to be a browser `confirm()` in front of
 * `DELETE /users/me` — irreversible, with no reason and no password. These are
 * the real flows: a consequence list, a required reason, password
 * re-confirmation, and (for delete) a second confirmation.
 *
 * Styling follows the spec's own markup — dark panel, amber for the reversible
 * action, red for the permanent one — so the modals read as part of the
 * existing theme rather than a new design.
 */

export const DEACTIVATE_REASONS: [string, string][] = [
  ['taking_break', 'Just taking a break'],
  ['too_many_notifications', 'Too many notifications'],
  ['privacy', 'Privacy concerns'],
  ['not_working', "Something isn't working properly"],
  ['alternative', 'Found a similar service I prefer'],
  ['other', 'Other'],
];

export const DELETE_REASONS: [string, string][] = [
  ['privacy', 'I have privacy concerns'],
  ['no_value', "I'm not getting value"],
  ['too_many_accounts', 'I have too many accounts'],
  ['no_people', "I couldn't find people I know"],
  ['not_working', "Something isn't working properly"],
  ['start_fresh', 'I want to start fresh with a new account'],
  ['other', 'Other'],
];

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  zIndex: 9999, padding: 20,
};
const panel: React.CSSProperties = {
  maxWidth: 480, width: '100%', background: '#0F1419', color: '#FFFFFF',
  borderRadius: 16, padding: 24, border: '1px solid rgba(255,255,255,0.1)',
  maxHeight: '90vh', overflow: 'auto',
};
const field: React.CSSProperties = {
  width: '100%', padding: '10px 12px', borderRadius: 10,
  background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)',
  color: '#FFFFFF', fontSize: 13, marginBottom: 12,
};
const label: React.CSSProperties = {
  fontSize: 12, fontWeight: 600, opacity: 0.7, display: 'block', marginBottom: 6,
};

function ConsequenceBox({ tint, title, items }: { tint: string; title: string; items: string[] }) {
  return (
    <div style={{
      padding: 14, borderRadius: 10, marginBottom: 20,
      background: `${tint}0D`, border: `1px solid ${tint}26`,
    }}>
      <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: tint }}>{title}</p>
      <ul style={{ fontSize: 12, opacity: 0.85, margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}

/** Shared body: reason (required, with "Other" free text) + password. */
function ReasonAndPassword({
  reasons, reason, setReason, otherText, setOtherText, password, setPassword, prompt,
}: {
  reasons: [string, string][];
  reason: string; setReason: (v: string) => void;
  otherText: string; setOtherText: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  prompt: string;
}) {
  return (
    <>
      <label style={label} htmlFor="lokips-reason">{prompt} *</label>
      <select id="lokips-reason" value={reason} onChange={(e) => setReason(e.target.value)} style={field}>
        <option value="">Select a reason...</option>
        {reasons.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>

      {reason === 'other' && (
        <textarea
          value={otherText}
          onChange={(e) => setOtherText(e.target.value)}
          placeholder="Tell us more..."
          style={{ ...field, minHeight: 60, resize: 'vertical' }}
        />
      )}

      <label style={label} htmlFor="lokips-password">Confirm your password *</label>
      <input
        id="lokips-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Enter your password"
        style={{ ...field, marginBottom: 8 }}
      />
      <a href="#/forgot-password" style={{ fontSize: 12, color: '#1D9BF0', display: 'inline-block', marginBottom: 20 }}>
        Forgot your password?
      </a>
    </>
  );
}

function Actions({
  onCancel, onConfirm, confirmLabel, tint, disabled, busy,
}: {
  onCancel: () => void; onConfirm: () => void; confirmLabel: string;
  tint: string; disabled: boolean; busy: boolean;
}) {
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      <button
        onClick={onCancel}
        style={{
          flex: 1, minHeight: 44, borderRadius: 10, background: 'transparent',
          border: '1px solid rgba(255,255,255,0.15)', color: '#FFFFFF',
          fontSize: 14, fontWeight: 600, cursor: 'pointer',
        }}
      >Cancel</button>
      <button
        onClick={onConfirm}
        disabled={disabled || busy}
        style={{
          flex: 1, minHeight: 44, borderRadius: 10, background: tint, border: 'none',
          color: tint === '#FFA500' ? '#0F1419' : '#FFFFFF',
          fontSize: 14, fontWeight: 700, cursor: disabled || busy ? 'not-allowed' : 'pointer',
          opacity: disabled || busy ? 0.5 : 1,
        }}
      >{busy ? 'Please wait…' : confirmLabel}</button>
    </div>
  );
}

export function DeactivateAccountModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [otherText, setOtherText] = useState('');
  const [password, setPassword] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = !!reason && !!password && (reason !== 'other' || !!otherText.trim());

  async function submit() {
    setBusy(true); setError(null);
    try {
      await apiPost('/account/deactivate', {
        password, reason, reasonOtherText: reason === 'other' ? otherText : undefined,
      });
      onDone();
    } catch (e) {
      setError(apiErrorMessage(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={overlay} onClick={onClose}>
      <div style={panel} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 8px' }}>Deactivate your Lokips account?</h2>
        <p style={{ fontSize: 13, opacity: 0.6, margin: '0 0 20px' }}>
          Your account will be hidden until you log back in.
        </p>

        <ConsequenceBox
          tint="#FFA500"
          title="What happens when you deactivate:"
          items={[
            'Your profile, posts, tools & projects become hidden',
            'Your @username is preserved',
            'Your comments show as "Deactivated User"',
            "You disappear from followers' lists",
            'Active ad campaigns will pause',
            'You can reactivate anytime by logging in',
          ]}
        />

        <ReasonAndPassword
          reasons={DEACTIVATE_REASONS} prompt="Why are you deactivating?"
          reason={reason} setReason={setReason}
          otherText={otherText} setOtherText={setOtherText}
          password={password} setPassword={setPassword}
        />

        {error && <p style={{ color: '#EF4444', fontSize: 13, margin: '0 0 12px' }}>{error}</p>}

        {confirming ? (
          <>
            <p style={{ fontSize: 13, margin: '0 0 12px' }}>Are you sure? You can reactivate anytime.</p>
            <Actions
              onCancel={() => setConfirming(false)} onConfirm={submit}
              confirmLabel="Yes, Deactivate" tint="#FFA500" disabled={false} busy={busy}
            />
          </>
        ) : (
          <Actions
            onCancel={onClose} onConfirm={() => setConfirming(true)}
            confirmLabel="Deactivate" tint="#FFA500" disabled={!ready} busy={false}
          />
        )}
      </div>
    </div>
  );
}

export function DeleteAccountModal({ onClose, onDone }: { onClose: () => void; onDone: (scheduledAt?: number) => void }) {
  const [reason, setReason] = useState('');
  const [otherText, setOtherText] = useState('');
  const [password, setPassword] = useState('');
  // Two confirmations, as the spec requires: one tap is never enough here.
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = !!reason && !!password && (reason !== 'other' || !!otherText.trim());

  async function submit() {
    setBusy(true); setError(null);
    try {
      const res = await apiPost<{ deletionScheduledAt?: number }>('/account/delete', {
        password, reason, reasonOtherText: reason === 'other' ? otherText : undefined,
      });
      onDone(res?.deletionScheduledAt);
    } catch (e) {
      setError(apiErrorMessage(e));
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={overlay} onClick={onClose}>
      <div style={{ ...panel, border: '1px solid rgba(239,68,68,0.4)' }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 8px' }}>Delete your Lokips account permanently?</h2>

        <ConsequenceBox
          tint="#EF4444"
          title="This action is PERMANENT after 31 days"
          items={[
            'You have 31 days to change your mind',
            'During the grace period, your account behaves as deactivated',
            'After 31 days, all data is permanently deleted',
            'Your @username will NEVER be reusable',
            'You will lose all posts and comments',
            'You will lose all tools you published',
            'You will lose all followers and followings',
            'You will lose all ad campaigns and their data',
          ]}
        />

        <ReasonAndPassword
          reasons={DELETE_REASONS} prompt="Why are you deleting your account?"
          reason={reason} setReason={setReason}
          otherText={otherText} setOtherText={setOtherText}
          password={password} setPassword={setPassword}
        />

        {error && <p style={{ color: '#EF4444', fontSize: 13, margin: '0 0 12px' }}>{error}</p>}

        {step === 0 && (
          <Actions
            onCancel={onClose} onConfirm={() => setStep(1)}
            confirmLabel="Delete My Account" tint="#EF4444" disabled={!ready} busy={false}
          />
        )}
        {step === 1 && (
          <>
            <p style={{ fontSize: 13, margin: '0 0 12px' }}>
              This will permanently delete your account in 31 days. Continue?
            </p>
            <Actions
              onCancel={() => setStep(0)} onConfirm={() => setStep(2)}
              confirmLabel="Yes, Delete" tint="#EF4444" disabled={false} busy={false}
            />
          </>
        )}
        {step === 2 && (
          <>
            <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 12px' }}>Are you absolutely sure?</p>
            <Actions
              onCancel={() => setStep(0)} onConfirm={submit}
              confirmLabel="Yes, delete my account" tint="#EF4444" disabled={false} busy={busy}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** Long-form date for the lifecycle copy ("26 September 2026"). */
export function formatLifecycleDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Raised after login when the account is deactivated or inside its deletion
 * grace period (Flow 3). The user IS signed in at this point — that is what
 * lets them restore — so this covers the app until they choose.
 */
export function ReactivationModal({
  status, deactivatedAt, deletionScheduledAt, onRestored, onLogout,
}: {
  status: 'deactivated' | 'pending_deletion';
  deactivatedAt?: number | null;
  deletionScheduledAt?: number | null;
  onRestored: () => void;
  onLogout: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = status === 'pending_deletion';
  const days = deletionScheduledAt
    ? Math.max(0, Math.ceil((deletionScheduledAt - Date.now()) / 86_400_000))
    : null;

  async function restore() {
    setBusy(true); setError(null);
    try {
      await apiPost(pending ? '/account/cancel-deletion' : '/account/reactivate', {});
      onRestored();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ ...overlay, background: 'rgba(0,0,0,0.85)' }}>
      <div style={{ ...panel, maxWidth: 440, padding: 28, textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>{pending ? '⏰' : '👋'}</div>
        <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>Welcome back!</h2>

        {pending ? (
          <>
            <p style={{ fontSize: 14, opacity: 0.7, margin: '0 0 8px' }}>
              Your account is scheduled for permanent deletion on:
            </p>
            <p style={{ fontSize: 18, fontWeight: 800, color: '#EF4444', margin: '0 0 4px' }}>
              {deletionScheduledAt ? formatLifecycleDate(deletionScheduledAt) : '—'}
            </p>
            <p style={{ fontSize: 13, opacity: 0.6, margin: '0 0 20px' }}>
              {days === 1 ? '1 day remaining' : `${days ?? 0} days remaining`}
            </p>
          </>
        ) : (
          <p style={{ fontSize: 14, opacity: 0.7, margin: '0 0 20px' }}>
            {deactivatedAt
              ? `Your account was deactivated on ${formatLifecycleDate(deactivatedAt)}. Would you like to restore it?`
              : 'Your account is deactivated. Would you like to restore it?'}
          </p>
        )}

        {error && <p style={{ color: '#EF4444', fontSize: 13, margin: '0 0 12px' }}>{error}</p>}

        <button
          onClick={restore}
          disabled={busy}
          style={{
            width: '100%', minHeight: 48, borderRadius: 12, border: 'none',
            background: pending ? '#10B981' : '#1D9BF0', color: '#FFFFFF',
            fontSize: 15, fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer',
            marginBottom: 10, opacity: busy ? 0.6 : 1,
          }}
        >
          {busy ? 'Restoring…' : pending ? 'Cancel Deletion & Restore Account' : 'Reactivate My Account'}
        </button>

        <button
          onClick={onLogout}
          style={{
            width: '100%', minHeight: 44, borderRadius: 12, background: 'transparent',
            border: '1px solid rgba(255,255,255,0.15)', color: '#FFFFFF',
            fontSize: 13, fontWeight: 600, cursor: 'pointer',
          }}
        >
          Log Out (Keep account deactivated)
        </button>
      </div>
    </div>
  );
}
