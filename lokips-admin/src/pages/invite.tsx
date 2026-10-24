import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import QRCode from "qrcode";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import { Button, inputClass } from "@/components/kit";
import { AuthShell } from "@/pages/auth-shell";
import { setSessionUser } from "@/lib/session";
import { deviceName } from "@/lib/device";

/** Must match the server's policy (`MIN_PASSWORD_LENGTH` in admin/password.ts). */
const MIN_PASSWORD = 12;

const homeSearch = {
  range: "30d" as const,
  platform: "all" as const,
  compare: true,
  tab: "templates" as const,
};

/**
 * Accepting an invite — spec section 10.3.
 *
 * Three steps, because an account should not exist until the person has both a
 * password and a working authenticator:
 *
 *   1. name and password (typed twice);
 *   2. the QR code for an authenticator app;
 *   3. the 6-digit code it produces.
 *
 * The QR is drawn **locally**, with the `qrcode` package, and that is a
 * requirement rather than a preference (10.3): sending the `otpauth://` URL to
 * an outside QR service would hand the TOTP secret to a third party, which is
 * the entire second factor.
 */
export function InvitePage() {
  const navigate = useNavigate();
  const { token } = useSearch({ from: "/invite" });

  const [step, setStep] = useState<"loading" | "details" | "scan" | "code" | "done">("loading");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [secret, setSecret] = useState("");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);
  const [addingPasskey, setAddingPasskey] = useState(false);

  // Guards the check-on-mount against React 18's double-invoked effects in
  // development, which would otherwise burn two requests per load.
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    if (!token) {
      setFatal("That invite link is incomplete. Ask a team member for a new one.");
      return;
    }
    void (async () => {
      try {
        const result = await getApi().checkInvite({ token });
        setEmail(result.email);
        setStep("details");
      } catch (err) {
        setFatal(errorText(err));
      }
    })();
  }, [token]);

  async function onDetails(event: FormEvent) {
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
      const setup = await getApi().startInvite({ token: token!, name, password });
      setSecret(setup.secret);
      // toDataURL, not toCanvas: no ref timing to get wrong, and the image
      // survives a re-render without being redrawn.
      setQr(await QRCode.toDataURL(setup.otpauthUrl, { width: 240, margin: 1 }));
      setStep("scan");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(next: string) {
    setBusy(true);
    setError("");
    try {
      const result = await getApi().finishInvite({ token: token!, code: next });
      setSessionUser(result.user);
      // Signed in. Offer a passkey before leaving, per 10.3 — this is the one
      // moment the person is certain to be on the device they use.
      setStep("done");
    } catch (err) {
      setError(errorText(err));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function addPasskey() {
    setAddingPasskey(true);
    setError("");
    try {
      await getApi().addPasskey(deviceName());
      await navigate({ to: "/", search: homeSearch });
    } catch (err) {
      // A dismissed system sheet is not a failure worth blocking on; the
      // person can add one later from Account.
      setError(errorText(err));
    } finally {
      setAddingPasskey(false);
    }
  }

  if (fatal) {
    return (
      <AuthShell subtitle="Invite">
        <p className="text-sm text-down">{fatal}</p>
        <Button className="mt-3 w-full" variant="outline" onClick={() => void navigate({ to: "/login", search: {} })}>
          Go to sign in
        </Button>
      </AuthShell>
    );
  }

  if (step === "loading") {
    return (
      <AuthShell subtitle="Invite">
        <p className="text-sm text-muted">Checking your invite…</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell subtitle="Set up your account">
      {step === "details" ? (
        <form className="grid gap-3" onSubmit={onDetails}>
          <p className="text-sm text-muted">
            Setting up <span className="font-semibold text-fg">{email}</span>.
          </p>
          <label className="text-sm font-medium" htmlFor="name">
            Your name
            <input
              id="name"
              className={`${inputClass} mt-1`}
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={80}
            />
          </label>
          <label className="text-sm font-medium" htmlFor="password">
            Password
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
            Password again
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
          <p className="text-xs text-muted">At least {MIN_PASSWORD} characters.</p>
          {error ? <p className="text-sm text-down">{error}</p> : null}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Continue"}
          </Button>
        </form>
      ) : null}

      {step === "scan" ? (
        <div className="grid gap-3">
          <p className="text-sm">
            Scan this with an authenticator app — Google Authenticator, 1Password, or the one you
            already use.
          </p>
          {qr ? (
            <img
              src={qr}
              alt="QR code for your authenticator app"
              width={240}
              height={240}
              className="mx-auto rounded-lg bg-white p-2"
            />
          ) : null}
          <div>
            <div className="text-xs text-muted">Or type this in by hand</div>
            {/* break-all, so a 32-character base32 secret does not push the
                card wider than a phone screen. */}
            <div className="num mt-1 break-all rounded-lg border border-line bg-bg p-2 text-sm">
              {secret}
            </div>
          </div>
          <Button onClick={() => setStep("code")}>I've scanned it</Button>
        </div>
      ) : null}

      {step === "code" ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length === 6) void submitCode(code);
          }}
        >
          <label className="text-sm font-medium" htmlFor="code">
            Enter the 6-digit code
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className={`${inputClass} num mt-1 tracking-[0.3em]`}
              value={code}
              onChange={(event) => {
                const next = event.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(next);
                if (next.length === 6) void submitCode(next);
              }}
            />
          </label>
          {error ? <p className="text-sm text-down">{error}</p> : null}
          <Button type="submit" disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : "Finish"}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setStep("scan")}>
            Back to the QR code
          </Button>
        </form>
      ) : null}

      {step === "done" ? (
        <div className="grid gap-3">
          <p className="text-sm font-semibold">You're in.</p>
          <p className="text-sm text-muted">
            Add a passkey and you can sign in with Face ID or your fingerprint instead of a
            password and a code.
          </p>
          {error ? <p className="text-sm text-down">{error}</p> : null}
          <Button disabled={addingPasskey} onClick={() => void addPasskey()}>
            {addingPasskey ? "Adding…" : "Add a passkey"}
          </Button>
          <Button variant="outline" onClick={() => void navigate({ to: "/", search: homeSearch })}>
            Not now
          </Button>
        </div>
      ) : null}
    </AuthShell>
  );
}
