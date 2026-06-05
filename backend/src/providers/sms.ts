/**
 * SMS provider abstraction. Dev impl logs; MSG91 impl sends real SMS.
 * Selected by env: SMS_ENABLED + MSG91_AUTH_KEY → MSG91, else dev.
 *
 * MSG91 in production requires a DLT-approved template (see deploy/RUNBOOK.md).
 * We send the OTP through the v5 flow endpoint with the template's variable.
 */
import { env } from '../env.js';

export interface SmsProvider {
  readonly name: string;
  sendOtp(toE164: string, code: string): Promise<void>;
}

class DevSmsProvider implements SmsProvider {
  readonly name = 'dev';
  async sendOtp(toE164: string, code: string): Promise<void> {
    console.log(`[sms:dev] to=${toE164} otp=${code}`);
  }
}

class Msg91SmsProvider implements SmsProvider {
  readonly name = 'msg91';
  constructor(
    private readonly authKey: string,
    private readonly templateId?: string,
    private readonly sender?: string,
  ) {}

  async sendOtp(toE164: string, code: string): Promise<void> {
    // E.164 like +9198… → MSG91 expects digits with country code, no '+'.
    const mobile = toE164.replace(/[^\d]/g, '');
    if (this.templateId) {
      const res = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: { authkey: this.authKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: this.templateId,
          short_url: '0',
          recipients: [{ mobiles: mobile, OTP: code, otp: code }],
          ...(this.sender ? { sender: this.sender } : {}),
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`MSG91 flow send failed: ${res.status} ${body}`);
      }
      return;
    }
    // Fallback: MSG91 OTP endpoint (generates its own message body).
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('mobile', mobile);
    url.searchParams.set('otp', code);
    if (this.sender) url.searchParams.set('sender', this.sender);
    const res = await fetch(url, { method: 'POST', headers: { authkey: this.authKey } });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`MSG91 otp send failed: ${res.status} ${body}`);
    }
  }
}

let _provider: SmsProvider | null = null;
export function smsProvider(): SmsProvider {
  if (_provider) return _provider;
  if (env.SMS_ENABLED && env.MSG91_AUTH_KEY) {
    _provider = new Msg91SmsProvider(env.MSG91_AUTH_KEY, env.MSG91_DLT_TEMPLATE_ID, env.MSG91_SENDER_ID);
  } else {
    _provider = new DevSmsProvider();
  }
  return _provider;
}
