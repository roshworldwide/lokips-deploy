import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import { Button, inputClass } from "@/components/kit";
import { AuthShell } from "@/pages/auth-shell";

/** Must match the server's policy (`MIN_PASSWORD_LENGTH` in admin/password.ts). */
const MIN_PASSWORD = 12;

/**
 * Set a new password from a reset link — spec section 10.4.
 *
 * It deliberately does **not** sign the person in afterwards. Section 2.3:
 * "Both factors are always needed." A reset link arrives by email, so treating
 * it as a way in would make an inbox the only thing standing between someone
 * and the whole product's analytics.
 */
export function ResetPage() {
  const navigate = useNavigate();
  const { token } = useSearch({ from: "/reset" });

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError("Those passwords don't match.");
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await getApi().resetPassword({ token: token!, password });
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthShell subtitle="Reset your password">
        <p className="text-sm text-down">
          That reset link is incomplete. Ask for a new one.
        </p>
        <Button className="mt-3 w-full" variant="outline" onClick={() => void navigate({ to: "/forgot" })}>
          Send a new link
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell subtitle="Reset your password">
      {done ? (
        <div className="grid gap-3">
          <p className="text-sm font-semibold">Password changed.</p>
          <p className="text-sm text-muted">
            You've been signed out everywhere. Sign in with your new password and your
            authenticator code, or use a passkey.
          </p>
          <Button onClick={() => void navigate({ to: "/login", search: {} })}>Sign in</Button>
        </div>
      ) : (
        <form className="grid gap-3" onSubmit={onSubmit}>
          <label className="text-sm font-medium" htmlFor="password">
            New password
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              className={`${inputClass} mt-1`}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={MIN_PASSWORD}
            />
          </label>
          <label className="text-sm font-medium" htmlFor="confirm">
            New password again
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              className={`${inputClass} mt-1`}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
            />
          </label>
          <p className="text-xs text-muted">
            At least {MIN_PASSWORD} characters. This signs out every device.
          </p>
          {error ? <p className="text-sm text-down">{error}</p> : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Change password"}
          </Button>
          <Link to="/login" search={{}} className="text-center text-sm underline">
            Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
