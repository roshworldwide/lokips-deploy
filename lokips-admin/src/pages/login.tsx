import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { getApi, isMockMode } from "@/api/client";
import { ApiError, errorText } from "@/api/errors";
import { Button, inputClass, MockBanner } from "@/components/kit";
import { LokipsMark } from "@/components/lokips-mark";
import { setSessionUser } from "@/lib/session";

const homeSearch = { range: "30d" as const, platform: "all" as const, compare: true, tab: "templates" as const };

export function LoginPage() {
  const navigate = useNavigate();
  const { redirect } = useSearch({ from: "/login" });
  const [step, setStep] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onPassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await getApi().login({ email, password });
      setChallengeId(result.challengeId);
      setStep("code");
      setCode("");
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
      const result = await getApi().verify2fa({ challengeId, code: next });
      setSessionUser(result.user);
      await finish(navigate, redirect);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : errorText(err));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function onPasskey() {
    setBusy(true);
    setError("");
    try {
      const result = await getApi().passkeyLogin();
      setSessionUser(result.user);
      await finish(navigate, redirect);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-bg">
      {isMockMode() ? <MockBanner /> : null}
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col justify-center px-4 py-10">
        <div className="mb-6 flex items-center gap-3">
          <LokipsMark className="size-12" />
          <div>
            <div className="text-xl font-semibold">Lokips Admin</div>
            <div className="text-sm text-muted">Internal</div>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-card p-4">
          {step === "password" ? (
            <form className="grid gap-3" onSubmit={onPassword}>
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
              <label className="text-sm font-medium" htmlFor="password">
                Password
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  className={`${inputClass} mt-1`}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              {error ? <p className="text-sm text-down">{error}</p> : null}
              {isMockMode() ? (
                <p className="text-xs text-muted">Sample: email test, password test, then code 123456. Or use a passkey.</p>
              ) : null}
              <Button type="submit" disabled={busy}>
                {busy ? "Checking…" : "Continue"}
              </Button>
            </form>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (code.length === 6) void submitCode(code);
              }}
            >
              <label className="text-sm font-medium" htmlFor="code">
                6-digit code
                <input
                  id="code"
                  inputMode="text"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className={`${inputClass} num mt-1 tracking-[0.3em]`}
                  value={code}
                  onChange={(event) => {
                    const raw = event.target.value.trim();
                    if (raw.toLowerCase() === "test") {
                      setCode("123456");
                      void submitCode("123456");
                      return;
                    }
                    const next = raw.replace(/\D/g, "").slice(0, 6);
                    setCode(next);
                    if (next.length === 6) void submitCode(next);
                  }}
                />
              </label>
              {isMockMode() ? <p className="text-xs text-muted">Sample code: 123456</p> : null}
              {error ? <p className="text-sm text-down">{error}</p> : null}
              <Button type="submit" disabled={busy || (code.length !== 6 && code.toLowerCase() !== "test")}>
                {busy ? "Signing in…" : "Sign in"}
              </Button>
            </form>
          )}
          {step === "password" ? (
            <>
              <Button className="mt-3 w-full" variant="outline" disabled={busy} onClick={() => void onPasskey()}>
                {busy ? "Signing in…" : "Use a passkey"}
              </Button>
              {/* Spec 10.4. Outside the signed-in layout, so a 401 here never
                  redirects (see PUBLIC_PATHS in api/http.ts). */}
              <Link to="/forgot" className="mt-3 block text-center text-sm underline">
                Forgot password?
              </Link>
            </>
          ) : (
            <Button className="mt-3 w-full" variant="outline" disabled={busy} onClick={() => setStep("password")}>
              Back
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

async function finish(navigate: ReturnType<typeof useNavigate>, redirect?: string) {
  if (redirect && redirect.startsWith("/") && !redirect.startsWith("//") && !redirect.startsWith("/login")) {
    const url = new URL(redirect, "http://local");
    const search = Object.fromEntries(url.searchParams.entries());
    try {
      await navigate({ to: url.pathname, search });
      return;
    } catch {
      // Fall through to the home screen if the saved path is not a page.
    }
  }
  await navigate({ to: "/", search: homeSearch });
}
