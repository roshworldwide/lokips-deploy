/**
 * Email provider abstraction. Dev impl logs; Resend impl sends real mail.
 * Selected by env: EMAIL_ENABLED + RESEND_API_KEY + EMAIL_FROM → Resend, else dev.
 */
import { env } from '../env.js';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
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
        html: msg.html,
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
