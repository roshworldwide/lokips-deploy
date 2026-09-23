/**
 * Best-effort email notification via FormSubmit (https://formsubmit.co) — no
 * backend endpoint exists for these lead-gen forms (book/enterprise requests
 * are otherwise only saved to localStorage), so FormSubmit is the delivery
 * mechanism that actually gets a submission into an inbox.
 *
 * The first submission to a new destination address requires a one-time
 * activation click from an email FormSubmit sends to that address.
 */
const FORMSUBMIT_EMAIL = "airdotin@gmail.com";

export async function sendFormSubmitNotification(
  subject: string,
  data: Record<string, string | number | undefined>,
): Promise<void> {
  const payload: Record<string, string> = { _subject: subject, _template: "table", _captcha: "false" };
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && value !== "") payload[key] = String(value);
  }

  try {
    await fetch(`https://formsubmit.co/ajax/${FORMSUBMIT_EMAIL}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // best-effort — the request is already saved locally regardless of email delivery
  }
}
