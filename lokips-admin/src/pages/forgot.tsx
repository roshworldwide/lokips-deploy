import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import { Button, inputClass } from "@/components/kit";
import { AuthShell } from "@/pages/auth-shell";

/**
 * Forgot password — spec section 10.4.
 *
 * The confirmation never says whether the address was found, because the
 * server never says either (section 2.5: `/admin/auth/forgot` always returns
 * 200). A screen that showed "no such account" would turn a page needing no
 * password into a way to enumerate who is on the team.
 */
export function ForgotPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await getApi().forgotPassword({ email });
      setSent(true);
    } catch (err) {
      // Only a network or rate-limit failure can land here.
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell subtitle="Reset your password">
      {sent ? (
        <div className="grid gap-3">
          <p className="text-sm font-semibold">Check your email.</p>
          <p className="text-sm text-muted">
            If <span className="font-semibold text-fg">{email}</span> is on the team, a reset link
            is on its way. It expires in 30 minutes.
          </p>
          <p className="text-xs text-muted">
            You'll still need your authenticator code or a passkey to sign in afterwards.
          </p>
          <Link to="/login" search={{}} className="text-sm underline">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form className="grid gap-3" onSubmit={onSubmit}>
          <label className="text-sm font-medium" htmlFor="email">
            Email
            <input
              id="email"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              className={`${inputClass} mt-1`}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          {error ? <p className="text-sm text-down">{error}</p> : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send a reset link"}
          </Button>
          <Link to="/login" search={{}} className="text-center text-sm underline">
            Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
