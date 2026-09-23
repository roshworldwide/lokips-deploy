import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Mail,
  Phone,
  Hash,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Hourglass,
  XCircle,
} from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { getAuthToken, setAuthToken, clearAuthState, apiErrorMessage } from "@/lib/apiClient";
import * as authApi from "@/lib/api/auth";

export const HELP_URL = "https://skywork.ai/help";
const LOKIPS_URL = "https://lokips.com";

// ─── Auth helpers ─────────────────────────────────────────────────────────────
// Real session against the shared Lokips backend (../Lokips/backend) — signing
// in/up here is signing in/up to the user's actual Lokips account.
export function isAuthed() {
  return !!getAuthToken();
}

export async function signOut() {
  await authApi.logout();
  clearAuthState();
}

function persistSession(token: string, user: authApi.ApiUser) {
  setAuthToken(token);
  localStorage.setItem(
    "dh_user",
    JSON.stringify({ name: user.name, email: user.email, phone: user.phone ?? "" }),
  );
}

// ─── Booking type ─────────────────────────────────────────────────────────────
export type Booking = {
  id: string;
  bookingId: string;
  kind: "existing" | "new" | "enterprise";
  status: "requested" | "ongoing" | "completed" | "canceled";
  name: string;
  email: string;
  phone: string;
  bookedDate: string;
  requestedAt?: string;
  acceptedAt?: string;
  canceledAt?: string;
  completedDate?: string;
  price: string;
  timeline: string;
  excerptSource: string;
  // enterprise fields
  companyName?: string;
  companyIndustry?: string;
  companyCountry?: string;
  contactPhone?: string;
  companyEmail?: string;
  projectDescription?: string;
  representativeName?: string;
  representativeEmail?: string;
  // existing-project fields
  techStacks?: string[];
  framework?: string;
  issueType?: string;
  otherIssue?: string;
  severity?: string;
  issue?: string;
  instructions?: string;
  altPhone?: string;
  // new-project fields
  age?: string;
  industry?: string;
  projectDetails?: string;
  background?: string;
  helpArea?: string;
};

// ─── Bookings storage helpers ─────────────────────────────────────────────────
const BOOKINGS_KEY = "dh_bookings";

export function getBookings(): Booking[] {
  if (typeof window === "undefined") return [];
  const stored = localStorage.getItem(BOOKINGS_KEY);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? (parsed as Booking[]) : [];
  } catch {
    return [];
  }
}

export function saveBookings(bookings: Booking[]) {
  localStorage.setItem(BOOKINGS_KEY, JSON.stringify(bookings));
}

// ─── Style tokens (dark theme) ────────────────────────────────────────────────
const card: React.CSSProperties = {
  background: "#141414",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 16,
  padding: "20px 22px",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 46,
  padding: "0 14px",
  border: "1.5px solid rgba(255,255,255,0.12)",
  borderRadius: 12,
  fontSize: 14,
  color: "#ffffff",
  background: "#1a1a1a",
  outline: "none",
  fontFamily: "inherit",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  color: "#d1d5db",
  marginBottom: 6,
};

const primaryBtn: React.CSSProperties = {
  width: "100%",
  height: 48,
  background: "#0ea5e9",
  color: "#ffffff",
  border: "none",
  borderRadius: 24,
  fontSize: 15,
  fontWeight: 700,
  cursor: "pointer",
  letterSpacing: 0.2,
};

const errStyle: React.CSSProperties = {
  fontSize: 12,
  color: "#ef4444",
  fontWeight: 500,
  marginTop: 6,
};

const helperStyle: React.CSSProperties = {
  fontSize: 11,
  color: "#6b7280",
  marginTop: 8,
  textAlign: "center",
};

// ─── Responsive hook ──────────────────────────────────────────────────────────
function useMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth <= breakpoint : false,
  );
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= breakpoint);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return isMobile;
}

// ─── Main component ───────────────────────────────────────────────────────────
type Screen = "login" | "dashboard";

export default function ManagePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useMobile();

  const redirectTarget = new URLSearchParams(location.search).get("redirect");

  const [screen, setScreen] = useState<Screen>(() =>
    isAuthed() ? "dashboard" : "login"
  );
  const [busy, setBusy] = useState(false);

  // Bookings loaded from localStorage on mount
  const [bookings, setBookings] = useState<Booking[]>(() => getBookings());

  // Reload bookings when navigating back to dashboard
  useEffect(() => {
    if (screen === "dashboard") {
      setBookings(getBookings());
    }
  }, [screen]);

  function afterSignedIn() {
    setBookings(getBookings());
    if (redirectTarget === "book") navigate("/book");
    else if (redirectTarget === "enterprise") navigate("/enterprise");
    else setScreen("dashboard");
  }

  // sign-in state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    if (!identifier.trim() || !password) {
      setLoginError("Enter your email/username and password");
      return;
    }
    setBusy(true);
    try {
      const { token, user } = await authApi.login({ identifier: identifier.trim(), password });
      persistSession(token, user);
      afterSignedIn();
    } catch (err) {
      setLoginError(apiErrorMessage(err, "Invalid credentials"));
    } finally {
      setBusy(false);
    }
  }

  function resetToLogin() {
    setScreen("login");
    setPassword("");
    setLoginError("");
    setShowPassword(false);
  }

  async function handleSignOut() {
    setBusy(true);
    await signOut();
    setBusy(false);
    resetToLogin();
  }

  const ongoing = bookings.filter((b) => b.status === "requested" || b.status === "ongoing");
  const previous = bookings.filter((b) => b.status === "completed" || b.status === "canceled");

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#ffffff", fontFamily: "inherit" }}>
      {/* Top bar */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          background: "rgba(10,10,10,0.95)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          padding: "14px 20px",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <button
          onClick={() => {
            if (screen === "dashboard") navigate("/");
            else if (screen === "login") navigate(-1);
            else resetToLogin();
          }}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            color: "#9ca3af",
            background: "none",
            border: "none",
            cursor: "pointer",
            fontSize: 14,
            fontWeight: 500,
            padding: "12px 14px",
            minWidth: 44,
            minHeight: 44,
            borderRadius: 8,
          }}
        >
          <ArrowLeft style={{ width: 16, height: 16 }} />
          {screen === "dashboard" ? "Home" : "Back"}
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: "#6b7280", fontWeight: 600 }}>Manage Bookings</span>
        {screen === "dashboard" && (
          <>
            <div style={{ flex: 1 }} />
            <button
              onClick={handleSignOut}
              disabled={busy}
              style={{
                color: "#9ca3af",
                background: "none",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 8,
                cursor: busy ? "default" : "pointer",
                fontSize: 13,
                fontWeight: 600,
                padding: "8px 14px",
              }}
            >
              Sign out
            </button>
          </>
        )}
      </div>

      {screen === "dashboard" ? (
        <Dashboard ongoing={ongoing} previous={previous} onPick={(b) => navigate(`/manage/${b.id}`)} />
      ) : (
        <div style={{ maxWidth: isMobile ? "none" : 420, margin: "0 auto", padding: isMobile ? "28px 16px 60px" : "48px 20px 80px" }}>
          {/* Redirect context banner */}
          {(redirectTarget === "book" || redirectTarget === "enterprise") && screen === "login" && (
            <div style={{
              background: "rgba(14,165,233,0.12)",
              border: "1px solid rgba(14,165,233,0.3)",
              borderRadius: 12,
              padding: "12px 16px",
              marginBottom: 20,
              fontSize: 13,
              color: "#38bdf8",
              textAlign: "center",
            }}>
              {redirectTarget === "enterprise"
                ? "Log in to your Lokips account to submit an enterprise request."
                : "Log in to your Lokips account to book a meet."}
            </div>
          )}

          {screen === "login" && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, textAlign: "center" }}>
                Manage Your Bookings
              </h1>
              <p style={{ fontSize: 14, color: "#9ca3af", marginTop: 8, marginBottom: 24, textAlign: "center" }}>
                Sign in to your Lokips account
              </p>

              <form onSubmit={handleLoginSubmit} style={{ ...card }}>
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Email or Username</label>
                  <input
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setLoginError("");
                    }}
                    placeholder="you@example.com"
                    style={inputStyle}
                  />
                </div>

                <div style={{ marginBottom: 6 }}>
                  <label style={labelStyle}>Password</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      style={{ ...inputStyle, paddingRight: 44 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "#6b7280",
                        display: "flex",
                        alignItems: "center",
                        padding: 4,
                      }}
                      tabIndex={-1}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword
                        ? <EyeOff style={{ width: 16, height: 16 }} />
                        : <Eye style={{ width: 16, height: 16 }} />
                      }
                    </button>
                  </div>
                </div>

                {loginError && <div style={errStyle}>{loginError}</div>}

                <button type="submit" disabled={busy} style={{ ...primaryBtn, marginTop: 18, opacity: busy ? 0.7 : 1 }}>
                  {busy ? "Signing in…" : "Sign In"}
                </button>

                <p style={helperStyle}>
                  New to Lokips?{" "}
                  <a href={LOKIPS_URL} target="_blank" rel="noreferrer" style={{ color: "#0ea5e9" }}>
                    Create an account at lokips.com
                  </a>.
                </p>
              </form>
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
function Dashboard({
  ongoing,
  previous,
  onPick,
}: {
  ongoing: Booking[];
  previous: Booking[];
  onPick: (b: Booking) => void;
}) {
  const isMobile = useMobile();
  const [activeTab, setActiveTab] = useState<"ongoing" | "previous">("ongoing");

  const displayedBookings = activeTab === "ongoing" ? ongoing : previous;
  const emptyText = activeTab === "ongoing" ? "No ongoing meetings." : "No previous meetings yet.";

  return (
    <div style={{ maxWidth: 700, margin: "0 auto", padding: isMobile ? "20px 16px 60px" : "32px 20px 80px" }}>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>Your Bookings</h1>
        <p style={{ fontSize: 14, color: "#9ca3af", marginTop: 6, marginBottom: 20 }}>
          Track your ongoing meetings and revisit your completed ones.
        </p>

        {/* Tab pill row */}
        <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
          {(["ongoing", "previous"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                padding: "8px 20px",
                borderRadius: 999,
                border: "1px solid",
                borderColor: activeTab === tab ? "#ffffff" : "rgba(255,255,255,0.15)",
                background: activeTab === tab ? "#ffffff" : "transparent",
                color: activeTab === tab ? "#000000" : "#9ca3af",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {tab === "ongoing" ? (
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Clock style={{ width: 13, height: 13, color: activeTab === tab ? "#000" : "#eab308" }} />
                  Ongoing
                  {ongoing.length > 0 && (
                    <span style={{
                      background: activeTab === tab ? "#000000" : "rgba(234,179,8,0.2)",
                      color: activeTab === tab ? "#fff" : "#eab308",
                      fontSize: 10,
                      fontWeight: 700,
                      borderRadius: 999,
                      padding: "1px 6px",
                    }}>{ongoing.length}</span>
                  )}
                </span>
              ) : (
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 style={{ width: 13, height: 13, color: activeTab === tab ? "#000" : "#22c55e" }} />
                  Previous
                  {previous.length > 0 && (
                    <span style={{
                      background: activeTab === tab ? "#000000" : "rgba(34,197,94,0.2)",
                      color: activeTab === tab ? "#fff" : "#22c55e",
                      fontSize: 10,
                      fontWeight: 700,
                      borderRadius: 999,
                      padding: "1px 6px",
                    }}>{previous.length}</span>
                  )}
                </span>
              )}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Booking list */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {displayedBookings.length === 0 ? (
          <p style={{ fontSize: 13, color: "#6b7280" }}>{emptyText}</p>
        ) : (
          displayedBookings.map((b) => <BookingCard key={b.id} booking={b} onPick={onPick} />)
        )}
      </div>
    </div>
  );
}

export function KindTag({ kind }: { kind: Booking["kind"] }) {
  const isExisting = kind === "existing";
  const isEnterprise = kind === "enterprise";
  return (
    <span
      style={{
        display: "inline-block",
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        color: "#fff",
        background: isEnterprise ? "#0369a1" : isExisting ? "#0ea5e9" : "#8b5cf6",
      }}
    >
      {isEnterprise ? "Enterprise" : isExisting ? "For Existing Project" : "For New Project"}
    </span>
  );
}

export function StatusTag({ status }: { status: Booking["status"] }) {
  if (status === "canceled") {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, color: "#f87171", background: "rgba(239,68,68,0.15)" }}>
        <XCircle style={{ width: 11, height: 11 }} /> Meeting Canceled
      </span>
    );
  }
  if (status === "requested") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: "3px 10px",
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 700,
          color: "#60a5fa",
          background: "#1e3a5f",
        }}
      >
        <Hourglass style={{ width: 11, height: 11 }} />
        Requested
      </span>
    );
  }
  if (status === "ongoing") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: "3px 10px",
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 700,
          color: "#eab308",
          background: "rgba(234,179,8,0.15)",
        }}
      >
        <Clock style={{ width: 11, height: 11 }} />
        Ongoing
      </span>
    );
  }
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        color: "#22c55e",
        background: "rgba(34,197,94,0.15)",
      }}
    >
      <CheckCircle2 style={{ width: 11, height: 11 }} />
      Completed
    </span>
  );
}

function BookingCard({ booking, onPick }: { booking: Booking; onPick: (b: Booking) => void }) {
  const excerpt =
    booking.excerptSource.length > 38 ? booking.excerptSource.slice(0, 38).trimEnd() + "…" : booking.excerptSource;
  const dateLabel =
    booking.status === "completed" && booking.completedDate
      ? `Completed on ${booking.completedDate}`
      : booking.status === "canceled" && booking.canceledAt
        ? `Canceled on ${new Date(booking.canceledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
        : `Booked on ${booking.bookedDate}`;

  return (
    <motion.button
      whileHover={{ y: -2 }}
      onClick={() => onPick(booking)}
      style={{
        background: "#141414",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 16,
        padding: "20px 22px",
        textAlign: "left",
        cursor: "pointer",
        width: "100%",
        display: "block",
        fontFamily: "inherit",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <KindTag kind={booking.kind} />
        <StatusTag status={booking.status} />
      </div>

      <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>{booking.name}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 6 }}>
        <InfoRow icon={<Mail style={ic} />} text={booking.email} />
        <InfoRow icon={<Phone style={ic} />} text={booking.phone} />
        <InfoRow icon={<Hash style={ic} />} text={booking.bookingId} accent />
      </div>

      <div
        style={{
          marginTop: 12,
          paddingTop: 12,
          borderTop: "1px solid rgba(255,255,255,0.07)",
          fontSize: 13,
          color: "#9ca3af",
          lineHeight: 1.5,
        }}
      >
        {excerpt}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 12, color: "#6b7280" }}>
        <Calendar style={{ width: 12, height: 12 }} /> {dateLabel}
      </div>
    </motion.button>
  );
}

const ic: React.CSSProperties = { width: 13, height: 13, color: "#6b7280", flexShrink: 0 };

function InfoRow({ icon, text, accent }: { icon: React.ReactNode; text: string; accent?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color: accent ? "#38bdf8" : "#9ca3af" }}>
      {icon}
      <span style={{ fontWeight: accent ? 700 : 500 }}>{text}</span>
    </div>
  );
}

// ─── Shared detail components ─────────────────────────────────────────────────
export function DetailGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 20 }}>
      <h3
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "#6b7280",
          marginBottom: 10,
        }}
      >
        {title}
      </h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{children}</div>
    </div>
  );
}

export function DetailRow({ label, value, block }: { label: string; value: string; block?: boolean }) {
  if (block) {
    return (
      <div>
        <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>{label}</div>
        <div style={{ fontSize: 13.5, color: "#d1d5db", lineHeight: 1.6 }}>{value}</div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
      <span style={{ fontSize: 13, color: "#6b7280", flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 13.5, color: "#e5e7eb", fontWeight: 600, textAlign: "right" }}>{value}</span>
    </div>
  );
}
