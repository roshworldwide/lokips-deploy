/**
 * A guess at the name of the device a passkey is being added on.
 *
 * Only ever a label in the Account list, so the person can tell "iPhone" from
 * "Windows PC" when revoking one. Nothing depends on it being right, and it is
 * deliberately coarse — a full user-agent string would be unreadable and more
 * fingerprint than this needs to store.
 *
 * In `lib/`, not in the invite page, because both the invite flow and the
 * Account screen enrol passkeys.
 */
export function deviceName(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android phone";
  if (/Macintosh/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows PC";
  return "This device";
}
