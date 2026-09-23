import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Upload,
  CheckCircle2,
  Shield,
  Clock,
  Lock,
  X,
  Plus,
  ChevronDown,
  AlertCircle,
  HelpCircle,
  Hash,
  Settings,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { isAuthed, getBookings, saveBookings } from "@/pages/manage/Index";
import type { Booking } from "@/pages/manage/Index";
import { sendFormSubmitNotification } from "@/lib/formsubmit";

// ─── Data ───────────────────────────────────────────────────────────────────

const TECH_STACKS = [
  "React", "Next.js", "Vue.js", "Angular", "Svelte",
  "Node.js", "Express", "Deno", "Python", "Django",
  "FastAPI", "Java", "Spring Boot", "Go", "Rust",
  "TypeScript", "JavaScript", "C#", ".NET", "PHP",
  "Laravel", "Ruby", "Rails", "Swift", "Kotlin",
  "Flutter", "React Native", "iOS", "Android",
  "PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite",
  "AWS", "Azure", "GCP", "Docker", "Kubernetes",
  "GraphQL", "REST API", "WebSockets",
];

const ISSUE_TYPES = [
  { value: "bug-fixing", label: "Bug Fixing" },
  { value: "version-issue", label: "Version Issue" },
  { value: "syntax-error", label: "Syntax Error" },
  { value: "ai-cant-fix", label: "AI Agent Couldn't Fix It" },
  { value: "code-review", label: "Code Review" },
  { value: "performance", label: "Performance Issue" },
  { value: "integration", label: "Integration Problem" },
  { value: "architecture", label: "Architecture Help" },
  { value: "other", label: "Other" },
];

const SEVERITY_LEVELS = [
  { value: "low", label: "Low", dot: "#22c55e" },
  { value: "medium", label: "Medium", dot: "#eab308" },
  { value: "high", label: "High", dot: "#f97316" },
  { value: "urgent", label: "Urgent", dot: "#ef4444" },
];

const INDUSTRIES = [
  "E-commerce / Retail", "Fintech / Banking", "Healthcare / MedTech",
  "Education / EdTech", "SaaS / B2B Software", "Social / Community",
  "Media / Entertainment", "Travel / Hospitality", "Real Estate / PropTech",
  "Logistics / Supply Chain", "Food / Delivery", "Gaming",
  "AI / Machine Learning", "Marketing / AdTech", "Productivity / Tools",
  "Non-profit / Social Impact", "Manufacturing / IoT", "Agriculture / AgriTech",
  "Legal / LegalTech", "Other",
];

const BACKGROUNDS = [
  { value: "technical", label: "Technical" },
  { value: "non-technical", label: "Non-technical" },
];

const HELP_AREAS = [
  { value: "frontend", label: "Front-end" },
  { value: "backend", label: "Back-end" },
  { value: "both", label: "Both" },
];

// Age options 11–199
const AGE_OPTIONS = Array.from({ length: 199 - 11 + 1 }, (_, i) => 11 + i);

// Top 15 countries by developer population, India first
const COUNTRY_CODES = [
  { code: "+91",  flag: "🇮🇳", name: "India",          digits: 10 },
  { code: "+1",   flag: "🇺🇸", name: "USA / Canada",   digits: 10 },
  { code: "+44",  flag: "🇬🇧", name: "UK",             digits: 10 },
  { code: "+61",  flag: "🇦🇺", name: "Australia",      digits: 9  },
  { code: "+49",  flag: "🇩🇪", name: "Germany",        digits: 10 },
  { code: "+33",  flag: "🇫🇷", name: "France",         digits: 9  },
  { code: "+55",  flag: "🇧🇷", name: "Brazil",         digits: 11 },
  { code: "+86",  flag: "🇨🇳", name: "China",          digits: 11 },
  { code: "+81",  flag: "🇯🇵", name: "Japan",          digits: 10 },
  { code: "+82",  flag: "🇰🇷", name: "South Korea",    digits: 10 },
  { code: "+65",  flag: "🇸🇬", name: "Singapore",      digits: 8  },
  { code: "+971", flag: "🇦🇪", name: "UAE",            digits: 9  },
  { code: "+27",  flag: "🇿🇦", name: "South Africa",   digits: 9  },
  { code: "+234", flag: "🇳🇬", name: "Nigeria",        digits: 10 },
  { code: "+92",  flag: "🇵🇰", name: "Pakistan",       digits: 10 },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function CircularProgress({ progress, size = 140, strokeWidth = 8 }: { progress: number; size?: number; strokeWidth?: number }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg width={size} height={size} className="transform -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={radius} stroke="#333" strokeWidth={strokeWidth} fill="none" opacity={0.15} />
      <circle cx={size / 2} cy={size / 2} r={radius} stroke="#EAB308" strokeWidth={strokeWidth} fill="none"
        strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} strokeLinecap="round"
        className="transition-all duration-1000 ease-linear" />
    </svg>
  );
}

function generateBookingId(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  return `DH-${new Date().getFullYear()}-${suffix}`;
}

function validatePhone(digits: string, countryCode: string): boolean {
  const country = COUNTRY_CODES.find((c) => c.code === countryCode);
  if (!country) return false;
  return digits.replace(/\D/g, "").length === country.digits;
}

// ─── Style tokens ────────────────────────────────────────────────────────────

const inputBase = (err?: boolean): React.CSSProperties => ({
  width: "100%", height: 44, padding: "0 12px",
  border: `1.5px solid ${err ? "#ef4444" : "#e5e7eb"}`,
  borderRadius: 12, fontSize: 14, color: "#111827",
  background: err ? "#fff5f5" : "#ffffff", outline: "none",
  fontFamily: "inherit", boxSizing: "border-box",
  transition: "border-color 0.2s, background 0.2s",
});

const textareaBase = (err?: boolean): React.CSSProperties => ({
  width: "100%", padding: "10px 12px",
  border: `1.5px solid ${err ? "#ef4444" : "#e5e7eb"}`,
  borderRadius: 12, fontSize: 14, color: "#111827",
  background: err ? "#fff5f5" : "#ffffff", outline: "none",
  fontFamily: "inherit", resize: "none", boxSizing: "border-box",
  lineHeight: 1.6, transition: "border-color 0.2s, background 0.2s",
});

const labelBase: React.CSSProperties = {
  display: "block", fontSize: 13, fontWeight: 600, color: "#374151", marginBottom: 6,
};

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}>
      <AlertCircle style={{ width: 12, height: 12, color: "#ef4444", flexShrink: 0 }} />
      <span style={{ fontSize: 11, color: "#ef4444", fontWeight: 500 }}>{message}</span>
    </div>
  );
}

// Shared contact block (full name, email, phone with country code) — used by both forms.
// Values may be pre-seeded from the signed-in Lokips profile, but every field stays editable.
function ContactFields({
  data, setData, errors, countryCode, setCountryCode, ccOpen, setCcOpen, ccRef,
}: {
  data: any; setData: (d: any) => void; errors: any;
  countryCode: string; setCountryCode: (c: string) => void;
  ccOpen: boolean; setCcOpen: (b: boolean) => void;
  ccRef: React.RefObject<HTMLDivElement | null>;
}) {
  const selectedCountry = COUNTRY_CODES.find((c) => c.code === countryCode) ?? COUNTRY_CODES[0];

  return (
    <>
      {/* Full Name */}
      <div>
        <label style={labelBase}>Full Name <span style={{ color: "#ef4444" }}>*</span></label>
        <input
          placeholder="Enter your full name"
          value={data.name}
          onChange={(e) => setData({ ...data, name: e.target.value })}
          style={inputBase(!!errors.name)}
        />
        <FieldError message={errors.name} />
      </div>

      {/* Email */}
      <div>
        <label style={labelBase}>Email Address <span style={{ color: "#ef4444" }}>*</span></label>
        <input
          type="email"
          placeholder="you@example.com"
          value={data.email}
          onChange={(e) => setData({ ...data, email: e.target.value })}
          style={inputBase(!!errors.email)}
        />
        <FieldError message={errors.email} />
      </div>

      {/* Phone with country code (stacked) */}
      <div>
        <label style={labelBase}>Phone Number <span style={{ color: "#ef4444" }}>*</span></label>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div ref={ccRef} style={{ position: "relative", width: "100%" }}>
            <button type="button" onClick={() => setCcOpen(!ccOpen)}
              style={{ width: "100%", height: 44, padding: "0 12px", border: `1.5px solid ${errors.phone ? "#ef4444" : "#e5e7eb"}`, borderRadius: 12, background: errors.phone ? "#fff5f5" : "#fff", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#111827", fontWeight: 600, whiteSpace: "nowrap", justifyContent: "space-between" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 18 }}>{selectedCountry.flag}</span>
                <span>{selectedCountry.name}</span>
                <span style={{ color: "#6b7280" }}>{selectedCountry.code}</span>
              </span>
              <ChevronDown style={{ width: 13, height: 13, color: "#9ca3af", marginLeft: 2 }} />
            </button>
            <AnimatePresence>
              {ccOpen && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                  style={{ position: "absolute", top: "100%", left: 0, right: 0, marginTop: 4, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, boxShadow: "0 8px 32px rgba(0,0,0,0.14)", zIndex: 50, maxHeight: 260, overflowY: "auto" }}>
                  {COUNTRY_CODES.map((c) => (
                    <button key={c.code} type="button" onClick={() => { setCountryCode(c.code); setCcOpen(false); }}
                      style={{ width: "100%", padding: "9px 14px", display: "flex", alignItems: "center", gap: 10, background: countryCode === c.code ? "#f0f9ff" : "transparent", border: "none", cursor: "pointer", textAlign: "left", borderBottom: "1px solid #f9fafb" }}>
                      <span style={{ fontSize: 20 }}>{c.flag}</span>
                      <span style={{ flex: 1, fontSize: 13, color: "#111827", fontWeight: 500 }}>{c.name}</span>
                      <span style={{ fontSize: 12, color: "#6b7280", fontWeight: 600 }}>{c.code}</span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <input type="tel" placeholder={`Enter ${selectedCountry.digits}-digit phone number`} value={data.phone}
            onChange={(e) => setData({ ...data, phone: e.target.value.replace(/\D/g, "") })}
            maxLength={selectedCountry.digits + 2} style={inputBase(!!errors.phone)} />
        </div>
        <FieldError message={errors.phone} />
        {!errors.phone && data.phone && validatePhone(data.phone, countryCode) && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}>
            <CheckCircle2 style={{ width: 12, height: 12, color: "#22c55e" }} />
            <span style={{ fontSize: 11, color: "#22c55e", fontWeight: 500 }}>Valid number</span>
          </div>
        )}
      </div>

      {/* Alternative Phone Number (always editable) */}
      <div>
        <label style={labelBase}>Alternative Phone Number <span style={{ fontSize: 11, color: "#9ca3af", fontWeight: 400 }}>(optional)</span></label>
        <input
          type="tel"
          placeholder="Enter alternative phone (optional)"
          value={data.altPhone ?? ""}
          onChange={(e) => setData({ ...data, altPhone: e.target.value })}
          style={inputBase(false)}
        />
      </div>
    </>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function BookPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [mode, setMode] = useState<"existing" | "new">("existing");

  // shared contact
  const [countryCode, setCountryCode] = useState("+91");
  const [ccOpen, setCcOpen] = useState(false);
  const ccRef = useRef<HTMLDivElement>(null);

  // Auth gate: redirect to login (with redirect=book) if not authenticated
  useEffect(() => {
    if (!isAuthed()) {
      navigate("/manage?redirect=book", { replace: true });
      return;
    }
    // Seed contact fields from the signed-in profile — a starting point only,
    // every field (including these) stays fully editable.
    try {
      const stored = localStorage.getItem("dh_user");
      if (stored) {
        const profile = JSON.parse(stored) as { name: string; email: string; phone: string };
        const country = COUNTRY_CODES.find((c) => c.code === countryCode) ?? COUNTRY_CODES[0];
        const digits = (profile.phone || "").replace(/\D/g, "");
        const phone = digits.length > country.digits ? digits.slice(-country.digits) : digits;
        setExistingData((prev) => ({ ...prev, name: profile.name, email: profile.email, phone }));
        setNewData((prev) => ({ ...prev, name: profile.name, email: profile.email, phone }));
      }
    } catch {
      // ignore malformed stored data
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // existing project state
  const [selectedStacks, setSelectedStacks] = useState<string[]>([]);
  const [stackSearchOpen, setStackSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [existingData, setExistingData] = useState({
    name: "", email: "", phone: "", altPhone: "", framework: "",
    issueType: "", otherIssue: "", severity: "", issue: "", instructions: "",
  });
  const [existingErrors, setExistingErrors] = useState<any>({});

  // new project state
  const [newData, setNewData] = useState({
    name: "", email: "", phone: "", altPhone: "", age: "",
    industry: "", projectDetails: "", background: "", helpArea: "",
  });
  const [newErrors, setNewErrors] = useState<any>({});
  const [tipOpen, setTipOpen] = useState(false);

  const [submitted, setSubmitted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(900); // 15 minutes
  const [bookingId, setBookingId] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Timer (15 min)
  useEffect(() => {
    if (step === "confirm" && timeLeft > 0) {
      const timer = setInterval(() => {
        setTimeLeft((prev) => { if (prev <= 1) { clearInterval(timer); return 0; } return prev - 1; });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [step, timeLeft]);

  useEffect(() => { if (stackSearchOpen && searchRef.current) searchRef.current.focus(); }, [stackSearchOpen]);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ccRef.current && !ccRef.current.contains(e.target as Node)) setCcOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  function validateContact(d: any) {
    const e: any = {};
    if (!d.name.trim()) e.name = "Full Name is required";
    if (!d.email.trim()) e.email = "Email Address is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) e.email = "Email Address is invalid";
    if (!d.phone.trim()) e.phone = "Phone Number is required";
    else if (!validatePhone(d.phone, countryCode)) {
      const c = COUNTRY_CODES.find((x) => x.code === countryCode);
      e.phone = `Phone Number must be ${c?.digits} digits for ${c?.name}`;
    }
    return e;
  }

  function validateExisting() {
    const e: any = validateContact(existingData);
    if (!existingData.issueType) e.issueType = "Issue Type is required";
    if (existingData.issueType === "other" && !existingData.otherIssue.trim()) e.otherIssue = "Please describe your issue type";
    if (!existingData.severity) e.severity = "Severity Level is required";
    if (!existingData.issue.trim()) e.issue = "Issue Description is required";
    return e;
  }

  function validateNew() {
    const e: any = validateContact(newData);
    if (!newData.age) e.age = "Age is required";
    if (!newData.industry) e.industry = "Project Industry is required";
    if (!newData.projectDetails.trim()) e.projectDetails = "Please explain about your project";
    if (!newData.background) e.background = "Your Background is required";
    if (!newData.helpArea) e.helpArea = "Please select the help area";
    return e;
  }

  // live re-validate
  useEffect(() => { if (submitted) { if (mode === "existing") setExistingErrors(validateExisting()); else setNewErrors(validateNew()); } }, [existingData, newData, countryCode, submitted, mode]);

  const toggleStack = (stack: string) =>
    setSelectedStacks((prev) => prev.includes(stack) ? prev.filter((s) => s !== stack) : [...prev, stack]);
  const filteredStacks = searchQuery ? TECH_STACKS.filter((s) => s.toLowerCase().includes(searchQuery.toLowerCase())) : TECH_STACKS;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploaded = Array.from(e.target.files || []);
    setFiles((prev) => [...prev, ...uploaded]);
    setPreviewUrls((prev) => [...prev, ...uploaded.map((f) => URL.createObjectURL(f))]);
  };
  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setPreviewUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = mode === "existing" ? validateExisting() : validateNew();
    if (mode === "existing") setExistingErrors(errs); else setNewErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const newId = generateBookingId();
    setBookingId(newId);

    // Persist the new booking to localStorage as "requested"
    const data = mode === "existing" ? existingData : newData;
    const excerptRaw = mode === "existing"
      ? (existingData.issue || "")
      : (newData.projectDetails || "");
    const now = new Date();
    const bookedDate = now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

    const newBooking: Booking = {
      id: newId.toLowerCase().replace(/[^a-z0-9]/g, "-"),
      bookingId: newId,
      kind: mode === "existing" ? "existing" : "new",
      status: "requested",
      name: data.name,
      email: data.email,
      phone: `${countryCode} ${data.phone}`,
      altPhone: data.altPhone || undefined,
      bookedDate,
      price: "—",
      timeline: "—",
      excerptSource: excerptRaw.slice(0, 120),
      // existing fields
      techStacks: mode === "existing" ? selectedStacks : undefined,
      framework: mode === "existing" ? existingData.framework : undefined,
      issueType: mode === "existing" ? existingData.issueType : undefined,
      otherIssue: mode === "existing" ? existingData.otherIssue : undefined,
      severity: mode === "existing" ? existingData.severity : undefined,
      issue: mode === "existing" ? existingData.issue : undefined,
      instructions: mode === "existing" ? existingData.instructions : undefined,
      // new project fields
      age: mode === "new" ? newData.age : undefined,
      industry: mode === "new" ? newData.industry : undefined,
      projectDetails: mode === "new" ? newData.projectDetails : undefined,
      background: mode === "new" ? newData.background : undefined,
      helpArea: mode === "new" ? newData.helpArea : undefined,
    };

    const existing = getBookings();
    saveBookings([newBooking, ...existing]);

    setStep("confirm");
    setTimeLeft(900);

    void sendFormSubmitNotification(
      `New booking request (${mode === "existing" ? "existing project" : "new project"}) — ${newBooking.name}`,
      mode === "existing"
        ? {
            bookingId: newId,
            name: existingData.name,
            email: existingData.email,
            phone: newBooking.phone,
            altPhone: existingData.altPhone,
            techStacks: selectedStacks.join(", "),
            framework: existingData.framework,
            issueType: existingData.issueType,
            otherIssue: existingData.otherIssue,
            severity: existingData.severity,
            issue: existingData.issue,
            instructions: existingData.instructions,
          }
        : {
            bookingId: newId,
            name: newData.name,
            email: newData.email,
            phone: newBooking.phone,
            altPhone: newData.altPhone,
            age: newData.age,
            industry: newData.industry,
            projectDetails: newData.projectDetails,
            background: newData.background,
            helpArea: newData.helpArea,
          },
    );
  };

  const selectedCountry = COUNTRY_CODES.find((c) => c.code === countryCode) ?? COUNTRY_CODES[0];
  const activePhone = mode === "existing" ? existingData.phone : newData.phone;

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#ffffff", fontFamily: "inherit" }}>
      {/* Top Bar */}
      <div style={{ position: "sticky", top: 0, zIndex: 10, background: "rgba(10,10,10,0.95)", backdropFilter: "blur(12px)", borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "14px 20px", display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={() => navigate("/")}
          style={{ display: "flex", alignItems: "center", gap: 6, color: "#9ca3af", background: "none", border: "none", cursor: "pointer", fontSize: 14, fontWeight: 500, padding: "6px 10px", borderRadius: 8 }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#ffffff")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#9ca3af")}>
          <ArrowLeft style={{ width: 16, height: 16 }} /> Back
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: "#6b7280" }} className="hidden sm:inline">Free booking · pricing starts at ₹199</span>
        <button
          onClick={() => navigate("/manage")}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 999, border: "1px solid #ffffff", background: "#ffffff", color: "#000000", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "#e5e7eb")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "#ffffff")}
        >
          <Settings style={{ width: 14, height: 14, color: "#000000" }} /> Manage
        </button>
      </div>

      <div style={{ maxWidth: 640, margin: "0 auto", padding: "32px 20px 80px" }}>
        {step === "form" ? (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <div style={{ marginBottom: 24 }}>
              <h1 style={{ fontSize: 26, fontWeight: 700, color: "#ffffff", margin: 0, lineHeight: 1.3 }}>Book a Meet</h1>
              <p style={{ fontSize: 14, color: "#6b7280", marginTop: 8, lineHeight: 1.6 }}>
                Booking is free. A verified developer reaches out within 15 minutes. Pick your path below.
              </p>
            </div>

            {/* Tab switcher */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 24, background: "#141414", padding: 6, borderRadius: 14, border: "1px solid rgba(255,255,255,0.06)" }}>
              {([
                { key: "existing", label: "For Existing Project", sub: "Stuck on a bug or issue" },
                { key: "new", label: "For New Project", sub: "Starting a fresh idea" },
              ] as const).map((tab) => (
                <button key={tab.key} type="button" onClick={() => { setMode(tab.key); setSubmitted(false); }}
                  style={{ padding: "12px 10px", borderRadius: 10, border: "none", cursor: "pointer", textAlign: "center", background: mode === tab.key ? "#0ea5e9" : "transparent", transition: "background 0.2s" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: mode === tab.key ? "#fff" : "#d1d5db" }}>{tab.label}</div>
                  <div style={{ fontSize: 11, color: mode === tab.key ? "rgba(255,255,255,0.8)" : "#6b7280", marginTop: 2 }}>{tab.sub}</div>
                </button>
              ))}
            </div>

            {/* Form Card */}
            <div style={{ background: "#ffffff", borderRadius: 20, padding: "28px 24px", boxShadow: "0 4px 40px rgba(0,0,0,0.4)" }}>
              {mode === "existing" ? (
                <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  <ContactFields data={existingData} setData={setExistingData} errors={existingErrors}
                    countryCode={countryCode} setCountryCode={setCountryCode} ccOpen={ccOpen} setCcOpen={setCcOpen} ccRef={ccRef} />

                  {/* Tech Stack */}
                  <div>
                    <label style={labelBase}>Primary Tech Stack</label>
                    <div style={{ position: "relative" }}>
                      <div onClick={() => setStackSearchOpen(!stackSearchOpen)}
                        style={{ minHeight: 44, border: "1.5px solid #e5e7eb", borderRadius: 12, padding: "8px 12px", display: "flex", flexWrap: "wrap", gap: 6, cursor: "pointer", background: "#fff", alignItems: "center" }}>
                        {selectedStacks.length === 0 && <span style={{ color: "#9ca3af", fontSize: 14, lineHeight: "28px" }}>Select tech stacks...</span>}
                        {selectedStacks.map((stack) => (
                          <span key={stack} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", background: "#f0f9ff", color: "#0369a1", fontSize: 12, fontWeight: 600, borderRadius: 8, border: "1px solid #bae6fd" }}>
                            {stack}
                            <button type="button" onClick={(e) => { e.stopPropagation(); toggleStack(stack); }} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: "#0369a1", display: "flex" }}>
                              <X style={{ width: 12, height: 12 }} />
                            </button>
                          </span>
                        ))}
                        {selectedStacks.length < 8 && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); setStackSearchOpen(true); }}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px", border: "1px dashed #d1d5db", color: "#9ca3af", fontSize: 12, fontWeight: 500, borderRadius: 8, background: "none", cursor: "pointer" }}>
                            <Plus style={{ width: 12, height: 12 }} /> Add
                          </button>
                        )}
                      </div>
                      <AnimatePresence>
                        {stackSearchOpen && (
                          <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                            style={{ position: "absolute", top: "100%", left: 0, right: 0, marginTop: 6, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, boxShadow: "0 8px 32px rgba(0,0,0,0.12)", zIndex: 30, maxHeight: 220, overflowY: "auto" }}>
                            <div style={{ position: "sticky", top: 0, background: "#fff", padding: 8, borderBottom: "1px solid #f3f4f6" }}>
                              <input ref={searchRef} placeholder="Search tech stacks..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} style={{ ...inputBase(), height: 36, fontSize: 13 }} />
                            </div>
                            <div style={{ padding: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {filteredStacks.map((stack) => (
                                <button key={stack} type="button" onClick={() => toggleStack(stack)}
                                  style={{ padding: "4px 10px", fontSize: 12, fontWeight: 500, borderRadius: 8, border: "none", cursor: "pointer", background: selectedStacks.includes(stack) ? "#0ea5e9" : "#f3f4f6", color: selectedStacks.includes(stack) ? "#fff" : "#374151" }}>
                                  {stack}
                                </button>
                              ))}
                            </div>
                            <div style={{ position: "sticky", bottom: 0, background: "#fff", padding: 8, borderTop: "1px solid #f3f4f6", textAlign: "center" }}>
                              <button type="button" onClick={() => { setStackSearchOpen(false); setSearchQuery(""); }} style={{ fontSize: 13, color: "#0ea5e9", fontWeight: 600, background: "none", border: "none", cursor: "pointer" }}>Done</button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Framework */}
                  <div>
                    <label style={labelBase}>Specific Framework / Library <span style={{ color: "#9ca3af", fontWeight: 400 }}>(Optional)</span></label>
                    <input placeholder="e.g., React Query, Tailwind CSS, Prisma" value={existingData.framework}
                      onChange={(e) => setExistingData({ ...existingData, framework: e.target.value })} style={inputBase()} />
                  </div>

                  {/* Issue Type & Severity */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    <div>
                      <label style={labelBase}>Issue Type <span style={{ color: "#ef4444" }}>*</span></label>
                      <select value={existingData.issueType} onChange={(e) => setExistingData({ ...existingData, issueType: e.target.value, otherIssue: "" })}
                        style={{ ...inputBase(!!existingErrors.issueType), appearance: "none", cursor: "pointer" }}>
                        <option value="" disabled>Select type</option>
                        {ISSUE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                      <FieldError message={existingErrors.issueType} />
                    </div>
                    <div>
                      <label style={labelBase}>Severity Level <span style={{ color: "#ef4444" }}>*</span></label>
                      <div style={{ display: "flex", gap: 6, height: 44 }}>
                        {SEVERITY_LEVELS.map((level) => (
                          <label key={level.value} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, border: `1.5px solid ${existingErrors.severity ? "#ef4444" : existingData.severity === level.value ? "#0ea5e9" : "#e5e7eb"}`, borderRadius: 10, cursor: "pointer", background: existingData.severity === level.value ? "#f0f9ff" : existingErrors.severity ? "#fff5f5" : "#fff", padding: "4px 2px" }}>
                            <input type="radio" name="severity" value={level.value} checked={existingData.severity === level.value} onChange={() => setExistingData({ ...existingData, severity: level.value })} style={{ display: "none" }} />
                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: level.dot }} />
                            <span style={{ fontSize: 10, fontWeight: 600, color: existingData.severity === level.value ? "#0369a1" : "#6b7280" }}>{level.label}</span>
                          </label>
                        ))}
                      </div>
                      <FieldError message={existingErrors.severity} />
                    </div>
                  </div>

                  {/* Other issue */}
                  <AnimatePresence>
                    {existingData.issueType === "other" && (
                      <motion.div initial={{ opacity: 0, height: 0, marginTop: -12 }} animate={{ opacity: 1, height: "auto", marginTop: 0 }} exit={{ opacity: 0, height: 0, marginTop: -12 }} style={{ overflow: "hidden" }}>
                        <label style={labelBase}>Describe Your Issue Type <span style={{ color: "#ef4444" }}>*</span></label>
                        <input placeholder="e.g., WebSocket drops, CORS misconfiguration, CI/CD pipeline error..." value={existingData.otherIssue}
                          onChange={(e) => setExistingData({ ...existingData, otherIssue: e.target.value })} style={inputBase(!!existingErrors.otherIssue)} />
                        <FieldError message={existingErrors.otherIssue} />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Issue Description */}
                  <div>
                    <label style={labelBase}>Describe Your Issue in Detail <span style={{ color: "#ef4444" }}>*</span></label>
                    <textarea placeholder="Describe your problem, what you've tried, error messages, expected behavior, etc." rows={5} value={existingData.issue}
                      onChange={(e) => setExistingData({ ...existingData, issue: e.target.value })} style={textareaBase(!!existingErrors.issue)} />
                    <FieldError message={existingErrors.issue} />
                  </div>

                  {/* Screenshots */}
                  <div>
                    <label style={labelBase}>Upload Screenshots <span style={{ color: "#9ca3af", fontWeight: 400 }}>(Optional)</span></label>
                    <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleFileUpload} style={{ display: "none" }} />
                    <div onClick={() => fileInputRef.current?.click()}
                      style={{ border: "2px dashed #e5e7eb", borderRadius: 12, padding: "24px 16px", textAlign: "center", cursor: "pointer", background: "#fafafa" }}>
                      <Upload style={{ width: 28, height: 28, color: "#9ca3af", margin: "0 auto 8px" }} />
                      <p style={{ fontSize: 13, color: "#6b7280", fontWeight: 500, margin: 0 }}>Click to upload or drag and drop</p>
                      <p style={{ fontSize: 12, color: "#9ca3af", margin: "4px 0 0" }}>PNG, JPG, or GIF up to 5MB each</p>
                    </div>
                    {previewUrls.length > 0 && (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 12 }}>
                        {previewUrls.map((url, index) => (
                          <div key={index} style={{ position: "relative", borderRadius: 10, overflow: "hidden", border: "1px solid #e5e7eb" }}>
                            <img src={url} alt={`Screenshot ${index + 1}`} style={{ width: "100%", height: 80, objectFit: "cover", display: "block" }} />
                            <button type="button" onClick={() => removeFile(index)} style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: "50%", background: "rgba(0,0,0,0.6)", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <X style={{ width: 11, height: 11, color: "#fff" }} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Instructions */}
                  <div>
                    <label style={labelBase}>Any Specific Instructions? <span style={{ color: "#9ca3af", fontWeight: 400 }}>(Optional)</span></label>
                    <textarea placeholder="e.g., Preferred time to reach out, areas to focus on, environment details..." rows={3} value={existingData.instructions}
                      onChange={(e) => setExistingData({ ...existingData, instructions: e.target.value })} style={textareaBase()} />
                  </div>

                  <SafetyNote />
                  {submitted && Object.keys(existingErrors).length > 0 && <ErrorSummary errors={existingErrors} />}
                  <SubmitButton />
                </form>
              ) : (
                /* ── NEW PROJECT FORM ── */
                <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  <ContactFields data={newData} setData={setNewData} errors={newErrors}
                    countryCode={countryCode} setCountryCode={setCountryCode} ccOpen={ccOpen} setCcOpen={setCcOpen} ccRef={ccRef} />

                  {/* Age */}
                  <div>
                    <label style={labelBase}>Age <span style={{ color: "#ef4444" }}>*</span></label>
                    <select value={newData.age} onChange={(e) => setNewData({ ...newData, age: e.target.value })}
                      style={{ ...inputBase(!!newErrors.age), appearance: "none", cursor: "pointer" }}>
                      <option value="" disabled>Select your age</option>
                      {AGE_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                    <FieldError message={newErrors.age} />
                  </div>

                  {/* Project Industry */}
                  <div>
                    <label style={labelBase}>Project Industry <span style={{ color: "#ef4444" }}>*</span></label>
                    <select value={newData.industry} onChange={(e) => setNewData({ ...newData, industry: e.target.value })}
                      style={{ ...inputBase(!!newErrors.industry), appearance: "none", cursor: "pointer" }}>
                      <option value="" disabled>Select industry</option>
                      {INDUSTRIES.map((ind) => <option key={ind} value={ind}>{ind}</option>)}
                    </select>
                    <FieldError message={newErrors.industry} />
                  </div>

                  {/* Explain about your project + tooltip */}
                  <div>
                    <label style={{ ...labelBase, display: "flex", alignItems: "center", gap: 6 }}>
                      Explain About Your Project <span style={{ color: "#ef4444" }}>*</span>
                      <span style={{ position: "relative", display: "inline-flex" }}>
                        <button type="button" onClick={() => setTipOpen(!tipOpen)} onMouseEnter={() => setTipOpen(true)} onMouseLeave={() => setTipOpen(false)}
                          style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex" }}>
                          <HelpCircle style={{ width: 14, height: 14, color: "#9ca3af" }} />
                        </button>
                        <AnimatePresence>
                          {tipOpen && (
                            <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }}
                              style={{ position: "absolute", top: "100%", right: 0, marginTop: 6, width: 240, background: "#111827", color: "#fff", fontSize: 11, fontWeight: 400, lineHeight: 1.5, padding: "8px 10px", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,0.25)", zIndex: 40 }}>
                              Tell us briefly about what you want to build / the idea you want to work on.
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                    </label>
                    <textarea placeholder="Tell us briefly about what you want to build / the idea you want to work on." rows={4} value={newData.projectDetails}
                      onChange={(e) => setNewData({ ...newData, projectDetails: e.target.value })} style={textareaBase(!!newErrors.projectDetails)} />
                    <FieldError message={newErrors.projectDetails} />
                  </div>

                  {/* Your Background */}
                  <div>
                    <label style={labelBase}>Your Background <span style={{ color: "#ef4444" }}>*</span></label>
                    <select value={newData.background} onChange={(e) => setNewData({ ...newData, background: e.target.value })}
                      style={{ ...inputBase(!!newErrors.background), appearance: "none", cursor: "pointer" }}>
                      <option value="" disabled>Select your background</option>
                      {BACKGROUNDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                    <FieldError message={newErrors.background} />
                  </div>

                  {/* Help area */}
                  <div>
                    <label style={labelBase}>Need Developer Help / Assistance For? <span style={{ color: "#ef4444" }}>*</span></label>
                    <select value={newData.helpArea} onChange={(e) => setNewData({ ...newData, helpArea: e.target.value })}
                      style={{ ...inputBase(!!newErrors.helpArea), appearance: "none", cursor: "pointer" }}>
                      <option value="" disabled>Select area</option>
                      {HELP_AREAS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
                    </select>
                    <FieldError message={newErrors.helpArea} />
                  </div>

                  <SafetyNote />
                  {submitted && Object.keys(newErrors).length > 0 && <ErrorSummary errors={newErrors} />}
                  <SubmitButton />
                </form>
              )}
            </div>
          </motion.div>
        ) : (
          /* ── Confirmation + 15-min Timer (shared) ── */
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
            style={{ textAlign: "center", maxWidth: 480, margin: "0 auto" }}>
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", damping: 20, stiffness: 200, delay: 0.1 }}
              style={{ width: 80, height: 80, borderRadius: "50%", background: "rgba(34,197,94,0.15)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px" }}>
              <CheckCircle2 style={{ width: 40, height: 40, color: "#22c55e" }} />
            </motion.div>
            <motion.h2 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
              style={{ fontSize: 24, fontWeight: 700, color: "#ffffff", margin: "0 0 8px" }}>
              Booking Request Sent!
            </motion.h2>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
              style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 999, background: "rgba(14,165,233,0.15)", border: "1px solid rgba(14,165,233,0.3)", color: "#38bdf8", fontSize: 13, fontWeight: 700, letterSpacing: 0.3 }}>
                <Hash style={{ width: 14, height: 14 }} /> Booking ID: {bookingId}
              </span>
            </motion.div>
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
              style={{ fontSize: 14, color: "#9ca3af", lineHeight: 1.6, marginBottom: 32 }}>
              Booking is free. Our developer will reach out on {selectedCountry.code} {activePhone} within 15 minutes to understand {mode === "existing" ? "your issue" : "your project idea"}. You only pay after the meet, once pricing is decided together.
            </motion.p>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5 }}
              style={{ position: "relative", width: 140, height: 140, margin: "0 auto 32px" }}>
              <div style={{ position: "absolute", inset: 0, background: "#1a1a1a", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 2 }}>
                <Clock style={{ width: 20, height: 20, color: "#eab308" }} />
                <span style={{ fontSize: 26, fontWeight: 700, color: "#eab308", fontFamily: "monospace" }}>{formatTime(timeLeft)}</span>
                <span style={{ fontSize: 10, color: "#6b7280" }}>min remaining</span>
              </div>
              <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <CircularProgress progress={1 - timeLeft / 900} size={140} strokeWidth={6} />
              </div>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}
              style={{ background: "#1a1a1a", borderRadius: 16, padding: "20px 24px", marginBottom: 24, textAlign: "left" }}>
              <h4 style={{ fontSize: 14, fontWeight: 600, color: "#ffffff", margin: "0 0 14px" }}>What Happens Next?</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {[
                  "A verified developer reaches out within 15 minutes",
                  "They understand your " + (mode === "existing" ? "issue" : "idea") + " and the scope of work",
                  "You decide pricing together — you only pay after the meet",
                ].map((text, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <span style={{ width: 22, height: 22, borderRadius: "50%", background: "rgba(234,179,8,0.2)", color: "#eab308", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>{i + 1}</span>
                    <span style={{ fontSize: 13, color: "#d1d5db", lineHeight: 1.6 }}>{text}</span>
                  </div>
                ))}
              </div>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
              style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 20px" }}>
              {[
                { icon: <Lock style={{ width: 14, height: 14 }} />, label: "Your code is safe" },
                { icon: <Shield style={{ width: 14, height: 14 }} />, label: "Free booking" },
                { icon: <CheckCircle2 style={{ width: 14, height: 14 }} />, label: "Verified developer" },
              ].map((badge, i) => (
                <span key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#6b7280" }}>
                  <span style={{ color: "#22c55e" }}>{badge.icon}</span> {badge.label}
                </span>
              ))}
            </motion.div>
            {timeLeft === 0 && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                style={{ marginTop: 24, background: "#1a1a1a", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, padding: "16px 20px" }}>
                <p style={{ fontSize: 13, color: "#9ca3af", lineHeight: 1.6, margin: "0 0 12px" }}>
                  Still waiting? Our developer might be on another meet. They'll reach out as soon as possible.
                </p>
                <Button onClick={() => navigate("/")} className="bg-primary hover:bg-primary/90 text-white rounded-full px-6">Back to Home</Button>
              </motion.div>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}

// ─── Small shared sub-components ──────────────────────────────────────────────

function SafetyNote() {
  return (
    <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 12, padding: "14px 16px", display: "flex", gap: 12, alignItems: "flex-start" }}>
      <Shield style={{ width: 18, height: 18, color: "#0ea5e9", marginTop: 1, flexShrink: 0 }} />
      <p style={{ fontSize: 13, color: "#374151", lineHeight: 1.6, margin: 0 }}>
        <strong>Booking is free.</strong> You only pay once, after the meet, when pricing is decided together based on scope — starting at ₹199. Your code and data remain strictly private.
      </p>
    </div>
  );
}

function ErrorSummary({ errors }: { errors: any }) {
  return (
    <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "flex-start" }}>
      <AlertCircle style={{ width: 16, height: 16, color: "#ef4444", flexShrink: 0, marginTop: 1 }} />
      <div>
        <p style={{ fontSize: 13, color: "#dc2626", fontWeight: 600, margin: "0 0 4px" }}>Please fix the following fields:</p>
        <ul style={{ margin: 0, padding: "0 0 0 16px", fontSize: 12, color: "#dc2626", lineHeight: 1.8 }}>
          {Object.values(errors).map((msg: any, i) => <li key={i}>{msg}</li>)}
        </ul>
      </div>
    </div>
  );
}

function SubmitButton() {
  return (
    <button type="submit"
      style={{ width: "100%", height: 52, background: "#0ea5e9", color: "#ffffff", border: "none", borderRadius: 26, fontSize: 16, fontWeight: 700, cursor: "pointer", marginTop: 4, letterSpacing: 0.2 }}
      onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "#0284c7")}
      onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "#0ea5e9")}>
      Send Booking Request
    </button>
  );
}
