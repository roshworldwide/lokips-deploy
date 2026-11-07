/**
 * Email provider abstraction. Dev impl logs; Resend impl sends real mail.
 * Selected by env: EMAIL_ENABLED + RESEND_API_KEY + EMAIL_FROM → Resend, else dev.
 */
import { env } from '../env.js';

export interface EmailMessage {
  to: string;
  subject: string;
  /**
   * Optional since the admin portal's invite and reset emails are plain text
   * by requirement ("plain text and English, with no tracking pixels" — admin
   * spec 2.5), and an HTML part is the thing a tracking pixel arrives in.
   * At least one of `html` / `text` must be present; `send()` enforces it.
   */
  html?: string;
  text?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(msg: EmailMessage): Promise<void>;
}

class DevEmailProvider implements EmailProvider {
  readonly name = 'dev';
  async send(msg: EmailMessage): Promise<void> {
    console.log(`[email:dev] to=${msg.to} subject=${JSON.stringify(msg.subject)}`);
  }
}

class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend';
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}
  async send(msg: EmailMessage): Promise<void> {
    if (!msg.html && !msg.text) {
      throw new Error('email must have an html or a text body');
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: msg.to,
        subject: msg.subject,
        // Resend requires at least one body part and accepts text-only.
        ...(msg.html ? { html: msg.html } : {}),
        ...(msg.text ? { text: msg.text } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Resend send failed: ${res.status} ${body}`);
    }
  }
}

let _provider: EmailProvider | null = null;
export function emailProvider(): EmailProvider {
  if (_provider) return _provider;
  if (env.EMAIL_ENABLED && env.RESEND_API_KEY && env.EMAIL_FROM) {
    _provider = new ResendEmailProvider(env.RESEND_API_KEY, env.EMAIL_FROM);
  } else {
    _provider = new DevEmailProvider();
  }
  return _provider;
}

// ─── Plain, clean templates ────────────────────────────────────────────────
const shell = (heading: string, body: string) => `<!doctype html><html><body style="margin:0;background:#f5f7fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:480px;margin:0 auto;padding:32px 24px">
    <div style="background:#fff;border:1px solid #e6e9ef;border-radius:14px;padding:28px">
      <p style="font-size:20px;font-weight:800;color:#0f1419;margin:0 0 4px">Lokips</p>
      <h1 style="font-size:18px;color:#0f1419;margin:16px 0 8px">${heading}</h1>
      ${body}
    </div>
    <p style="font-size:12px;color:#8a94a6;text-align:center;margin:16px 0 0">If you didn't request this, you can ignore this email.</p>
  </div>
</body></html>`;

export function verificationEmail(code: string): EmailMessage & { to: string } {
  return {
    to: '', // filled by caller
    subject: 'Your Lokips verification code',
    html: shell(
      'Verify your email',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hello,</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Thank you for signing up with Lokips.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 12px">Your One-Time Password (OTP) for email verification is:</p>
       <p style="font-size:30px;font-weight:800;letter-spacing:6px;color:#1d9bf0;margin:0 0 16px">${code}</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">This OTP is valid for 10 minutes only.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Please do not share this code with anyone.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">If you are facing any issues with the Lokips app or services, please contact our support team through the in-app support section.</p>
       <p style="font-size:14px;color:#536471;margin:0">Thank you,<br/>Team Lokips</p>`,
    ),
    text: `Hello,

Thank you for signing up with Lokips.

Your One-Time Password (OTP) for email verification is:

${code}

This OTP is valid for 10 minutes only.

Please do not share this code with anyone.

If you are facing any issues with the Lokips app or services, please contact our support team through the in-app support section.

Thank you,
Team Lokips`,
  };
}

export function passwordResetEmail(link: string, code?: string): EmailMessage & { to: string } {
  const codeBlock = code
    ? `<p style="font-size:14px;color:#536471;margin:20px 0 4px">Or enter this code in the app:</p>
       <p style="font-size:28px;font-weight:800;letter-spacing:6px;color:#1d9bf0;margin:0">${code}</p>`
    : '';
  return {
    to: '',
    subject: 'Reset your Lokips password',
    html: shell(
      'Reset your password',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Click the button to choose a new password. This link expires in 30 minutes.</p>
       <a href="${link}" style="display:inline-block;background:#1d9bf0;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:9999px">Reset password</a>
       <p style="font-size:12px;color:#8a94a6;margin:16px 0 0;word-break:break-all">${link}</p>
       ${codeBlock}`,
    ),
    text: `Reset your Lokips password: ${link}${code ? ` (or use code ${code})` : ''} — expires in 30 minutes.`,
  };
}

// ─── Account lifecycle (deactivate / delete) ─────────────────────────────────

/** Formats an epoch-ms instant as "24 September 2026" for email copy. */
function longDate(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** Refer & User Fest C9: the code the team bought for someone's gift. */
export function giftCodeEmail(name: string, gift: string, code: string, redeemBy?: string): EmailMessage & { to: string } {
  const redeem = redeemBy ? ` Redeem it by ${redeemBy}.` : '';
  return {
    to: '',
    subject: `Your ${gift} code from Lokips`,
    html: shell(
      `Your ${escapeHtml(gift)} code`,
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${escapeHtml(name)},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 12px">Your ${escapeHtml(gift)} code from Lokips:</p>
       <p style="font-size:22px;font-weight:800;color:#1d9bf0;margin:0 0 16px">${escapeHtml(code)}</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Please don't share it with anyone.${escapeHtml(redeem)}</p>
       <p style="font-size:14px;color:#536471;margin:0">Thank you,<br/>Team Lokips</p>`,
    ),
    text: `Hi ${name},\n\nYour ${gift} code from Lokips: ${code}\n\nPlease don't share it with anyone.${redeem}\n\nThank you,\nTeam Lokips`,
  };
}

/** Refer & User Fest C9: a Developer Help gift, to be booked. */
export function developerHelpEmail(name: string, detail: string): EmailMessage & { to: string } {
  const url = 'https://developerhelp.lokips.com/?utm_source=lokips_app&utm_medium=refer&utm_campaign=gift';
  return {
    to: '',
    subject: 'Book your Developer Help session',
    html: shell(
      'Book your Developer Help session',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${escapeHtml(name)},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">You've got Developer Help from Lokips (${escapeHtml(detail)}): a team of experienced engineers to consult and help you.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px"><a href="${url}" style="color:#1d9bf0">Book your session</a>, or reply to this email, and mention this gift.</p>
       <p style="font-size:14px;color:#536471;margin:0">Thank you,<br/>Team Lokips</p>`,
    ),
    text: `Hi ${name},\n\nYou've got Developer Help from Lokips (${detail}): a team of experienced engineers to consult and help you.\n\nBook your session at ${url}, or reply to this email, and mention this gift.\n\nThank you,\nTeam Lokips`,
  };
}

export function accountDeactivatedEmail(name: string): EmailMessage & { to: string } {
  return {
    to: '',
    subject: 'Your Lokips account has been deactivated',
    html: shell(
      'Account deactivated',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${name},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Your Lokips account is now deactivated. Your profile and content are hidden.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">To reactivate, simply log in anytime with your username and password.</p>
       <p style="font-size:14px;color:#536471;margin:0">Thank you,<br/>Team Lokips</p>`,
    ),
    text: `Hi ${name},

Your Lokips account is now deactivated. Your profile and content are hidden.

To reactivate, simply log in anytime with your username and password.

Thank you,
Team Lokips`,
  };
}

export function deletionScheduledEmail(name: string, scheduledAt: number, days: number): EmailMessage & { to: string } {
  const when = longDate(scheduledAt);
  return {
    to: '',
    subject: 'Your Lokips account is scheduled for deletion',
    html: shell(
      'Deletion scheduled',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${name},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Your Lokips account is scheduled for permanent deletion on <strong>${when}</strong> (${days} days from now).</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">If you change your mind, log in before then to cancel.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">After ${when}, all your data will be permanently removed and cannot be recovered.</p>
       <p style="font-size:14px;color:#536471;margin:0">Thank you,<br/>Team Lokips</p>`,
    ),
    text: `Hi ${name},

Your Lokips account is scheduled for permanent deletion on ${when} (${days} days from now).

If you change your mind, log in before then to cancel.

After ${when}, all your data will be permanently removed and cannot be recovered.

Thank you,
Team Lokips`,
  };
}

export function deletionReminderEmail(name: string, scheduledAt: number, days: number): EmailMessage & { to: string } {
  const when = longDate(scheduledAt);
  return {
    to: '',
    subject: `${days} ${days === 1 ? 'day' : 'days'} until your Lokips account is deleted`,
    html: shell(
      'Deletion reminder',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${name},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">This is a reminder that your account will be permanently deleted in ${days} ${days === 1 ? 'day' : 'days'}, on <strong>${when}</strong>.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">If you want to keep your account, log in before then.</p>
       <p style="font-size:14px;color:#536471;margin:0">Thank you,<br/>Team Lokips</p>`,
    ),
    text: `Hi ${name},

This is a reminder that your account will be permanently deleted in ${days} ${days === 1 ? 'day' : 'days'}, on ${when}.

If you want to keep your account, log in before then.

Thank you,
Team Lokips`,
  };
}

export function accountReactivatedEmail(name: string): EmailMessage & { to: string } {
  return {
    to: '',
    subject: 'Welcome back to Lokips!',
    html: shell(
      'Welcome back',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${name},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Your account has been fully restored. Your profile, posts, and connections are all back.</p>
       <p style="font-size:14px;color:#536471;margin:0">Have a great time on Lokips,<br/>Team Lokips</p>`,
    ),
    text: `Hi ${name},

Your account has been fully restored. Your profile, posts, and connections are all back.

Have a great time on Lokips,
Team Lokips`,
  };
}

export function accountDeletedEmail(name: string): EmailMessage & { to: string } {
  return {
    to: '',
    subject: 'Your Lokips account has been deleted',
    html: shell(
      'Account deleted',
      `<p style="font-size:14px;color:#536471;margin:0 0 16px">Hi ${name},</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Your Lokips account has been permanently deleted as requested. All your data has been removed from our platform.</p>
       <p style="font-size:14px;color:#536471;margin:0 0 16px">Thank you for being part of Lokips. If you'd like to return in the future, you're welcome to create a new account with a different username.</p>
       <p style="font-size:14px;color:#536471;margin:0">Team Lokips</p>`,
    ),
    text: `Hi ${name},

Your Lokips account has been permanently deleted as requested. All your data has been removed from our platform.

Thank you for being part of Lokips. If you'd like to return in the future, you're welcome to create a new account with a different username.

Team Lokips`,
  };
}
