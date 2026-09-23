import { useState, useEffect, useRef, useId, useMemo } from "react";
import { askJagguAI } from "./lib/jaggu-ai";
import { computeAtsReport } from "./ats";
import { fetchLokipsProfile, fetchResumeFile, parseShareToken, parseUsername, resolveShareToken, type ProfileData } from "./lib/lokipsData";
import { fetchCompanyInfo, knownOrgDomain, type CompanyInfo } from "./lib/companyData";
import { companyLogoCandidates, resolveSkillLogo } from "./lib/logos";

const jagguAiLogo = "/jaggu-ai-logo.png";

// @section: pdf-runtime
// The vendored html2pdf bundle carries jsPDF; we only want the jsPDF half, so
// it is loaded on demand rather than shipped in the main chunk.
const HTML2PDF_SCRIPT_URL = "/vendor/html2pdf.bundle.min.js";
let html2PdfLoader: Promise<any> | null = null;

function loadHtml2Pdf() {
  if (typeof window === "undefined") return Promise.reject(new Error("PDF rendering is only available in the browser"));
  if ((window as any).html2pdf) return Promise.resolve((window as any).html2pdf);
  if (html2PdfLoader) return html2PdfLoader;

  html2PdfLoader = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${HTML2PDF_SCRIPT_URL}"]`);
    const script = existing || document.createElement("script");
    script.addEventListener("load", () => ((window as any).html2pdf ? resolve((window as any).html2pdf) : reject(new Error("PDF renderer failed to initialise"))), { once: true });
    script.addEventListener("error", () => reject(new Error("PDF renderer failed to load")), { once: true });
    if (!existing) {
      script.src = HTML2PDF_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return html2PdfLoader;
}

/** A URL as a person reads it: no scheme, no "www.", no trailing slash. */
function displayUrl(url: string): string {
  return url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
}

function makeVerificationCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const values = Array.from({ length: 16 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]);
  return [0, 1, 2, 3].map(group => values.slice(group * 4, group * 4 + 4).join("")).join("-");
}

// @section: pdf-text-writer
// Flow-layout writer over a jsPDF instance. Draws real selectable text rather
// than a rasterised canvas, so the report stays copy/paste- and parser-friendly.
function createPdfTextWriter(pdf: any, margin = 18, lineHeight = 5.2) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const w = {
    pdf,
    pageWidth,
    pageHeight,
    margin,
    contentWidth: pageWidth - margin * 2,
    y: margin,
    paintPage() {
      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, pageWidth, pageHeight, "F");
      pdf.setTextColor(0, 0, 0);
      w.y = margin;
    },
    ensureSpace(height: number) {
      if (w.y + height > pageHeight - margin) {
        pdf.addPage("a4", "portrait");
        w.paintPage();
      }
    },
    text(text: string, size = 10.5, bold = false, italic = false, after = 0, rgb: [number, number, number] = [0, 0, 0]) {
      pdf.setFont("helvetica", bold ? "bold" : italic ? "italic" : "normal");
      pdf.setFontSize(size);
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
      const wrapped = pdf.splitTextToSize(text, w.contentWidth);
      w.ensureSpace(wrapped.length * lineHeight + after);
      pdf.text(wrapped, margin, w.y);
      w.y += wrapped.length * lineHeight + after;
    },
    heading(text: string) {
      w.ensureSpace(12);
      w.y += 4;
      w.text(text, 13.5, true, false, 2);
    },
    rule(gapBefore = 0, gapAfter = 4) {
      w.y += gapBefore;
      w.ensureSpace(gapAfter + 3);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.25);
      pdf.line(margin, w.y, pageWidth - margin, w.y);
      w.y += gapAfter;
    },
  };
  return w;
}
const LOGO_URL = "https://skyagent-artifacts.skywork.ai/router/agent/2026-06-20/prod_agent_1e13f9ef-0550-437c-95a6-efda3310aa99/70e81f54318ff98caac4a0f6e6d4d260_exif_2392840e00b344558e38de68af5c8246.jpg";

function useMobile() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth <= 640);
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth <= 640);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  return isMobile;
}

/**
 * First letter to stand in for a company with no logo. Skips punctuation and
 * whitespace so "  @acme" still yields "A" rather than a stray symbol, and
 * falls back to the supplied hint before giving up.
 */
function initialFor(companyName: string, hint?: string): string {
  const letter = (companyName || "").match(/[\p{L}\p{N}]/u);
  if (letter) return letter[0].toUpperCase();
  if (hint) return hint.toUpperCase();
  return "?";
}

// CompanyLogo — shows a logo ONLY for a company whose domain we have actually
// verified; every other name renders that company's own initial. "For Tech
// Private Limited" with no entry in the database is a "T" tile, not a guess.
// The source list (and why it is so short) lives in companyLogoCandidates.
function CompanyLogo({ companyName, fallbackLetter, size = 44 }: { companyName: string; fallbackLetter: string; size?: number }) {
  const [attempt, setAttempt] = useState(0);

  // A stale attempt index from the previously rendered company would start
  // the next one mid-cascade, since these tiles are reused across list items.
  useEffect(() => { setAttempt(0); }, [companyName]);

  const px = Math.min(Math.max(Math.round(size), 16), 800);
  const candidates = companyLogoCandidates(companyName, px);
  const initial = initialFor(companyName, fallbackLetter);

  if (attempt >= candidates.length || !companyName.trim()) {
    return (
      <div
        aria-label={companyName || undefined}
        style={{ width: size, height: size, borderRadius: 10, background: "#EFF3F4", display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.round(size * 0.42), fontWeight: 700, color: "#536471", flexShrink: 0, border: "1px solid #EFF3F4", lineHeight: 1, userSelect: "none" }}
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      key={attempt}
      className="img-fade"
      src={candidates[attempt]}
      alt={companyName}
      onError={() => setAttempt(a => a + 1)}
      style={{ width: size, height: size, borderRadius: 10, objectFit: "contain", background: "#F7F9FA", padding: 4, border: "1px solid #EFF3F4", flexShrink: 0 }}
    />
  );
}

function UniLogo({ name, size = 56, fallback }: { name: string; size?: number; fallback: string }) {
  return <CompanyLogo companyName={name} fallbackLetter={fallback} size={size} />;
}

// The profile shape starts empty — real data replaces it only after a real
// Lokips username is fetched (see src/lib/lokipsData.ts). Nothing fake is
// ever rendered before a real fetch succeeds.
const EMPTY_PROFILE: ProfileData = {
  name: "",
  username: "",
  avatar: null,
  role: "",
  company: "",
  openStatus: null,
  isVerified: false,
  userType: "individual",
  subscriptionTier: "free",
  industry: "",
  location: "",
  about: "",
  topSkills: [],
  experience: [],
  education: [],
  certs: [],
  skills: [],
  projects: [],
  others: { website: "", awards: [] },
};

const CHAT_SUGGESTIONS = [
  "What are this professional's strongest technical skills?",
  "How would this person contribute to an AI-focused team?",
  "What industries align best with this professional's experience?",
  "What type of role would this person excel in?",
];

// Maps the fetched profile shape onto the "Profile Data Structure to Send"
// JSON schema from the spec (Section 7). Only fields we actually have real
// data for are included — Jaggu AI's own system prompt forbids fabricating
// details, and that applies to what we feed it too.
function totalExperienceLabel(exp: ProfileData["experience"]): string {
  let months = 0;
  exp.forEach(e => {
    const m = e.dur.match(/(\d+)\s*yr[s]?\s*(?:(\d+)\s*mo[s]?)?/);
    const m2 = e.dur.match(/(\d+)\s*mo[s]?/);
    if (m) months += parseInt(m[1]) * 12 + (m[2] ? parseInt(m[2]) : 0);
    else if (m2) months += parseInt(m2[1]);
  });
  const yrs = Math.floor(months / 12);
  return yrs > 0 ? `${yrs}+ years` : `${months} months`;
}

function buildJagguProfileData(profile: ProfileData) {
  return {
    name: profile.name,
    currentTitle: profile.role,
    currentCompany: profile.company,
    location: profile.location,
    totalExperience: totalExperienceLabel(profile.experience),
    openToWork: profile.openStatus === "open_to_work",
    experience: profile.experience.map(e => ({
      title: e.role,
      company: e.company,
      period: e.period,
      duration: e.dur,
      description: e.desc,
      impactMetric: e.keyMetric,
      techStack: e.techStack,
    })),
    education: profile.education.map(ed => ({
      degree: ed.degree,
      institution: ed.school,
      period: ed.period,
    })),
    skills: {
      expert: profile.skills.filter(s => s.tier === "expert").map(s => s.name),
      proficient: profile.skills.filter(s => s.tier === "proficient").map(s => s.name),
      familiar: profile.skills.filter(s => s.tier === "familiar").map(s => s.name),
    },
    certifications: profile.certs.map(c => c.name),
    achievements: profile.others.awards,
    lokipsActivity: {
    },
  };
}

function renderReply(text: string) {
  return text.split('\n').map((line, li) => {
    if (!line.trim()) return <div key={li} style={{ height: 8 }} />;
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={li} style={{ margin: "0 0 2px", lineHeight: 1.75, fontSize: 13, color: "#444" }}>
        {parts.map((part, pi) =>
          part.startsWith('**') && part.endsWith('**')
            ? <strong key={pi} style={{ color: "#111", fontWeight: 700 }}>{part.slice(2, -2)}</strong>
            : <span key={pi}>{part}</span>
        )}
      </p>
    );
  });
}

function Typer() {
  const [txt, setTxt] = useState("");
  const [ci, setCi] = useState(0);
  useEffect(() => {
    const full = CHAT_SUGGESTIONS[ci];
    let ch = 0;
    setTxt("");
    const iv = setInterval(() => {
      ch++;
      if (ch <= full.length) setTxt(full.slice(0, ch));
      else { clearInterval(iv); setTimeout(() => setCi((p) => (p + 1) % CHAT_SUGGESTIONS.length), 2200); }
    }, 30);
    return () => clearInterval(iv);
  }, [ci]);
  return <span style={{ color: "#888" }}>{txt}<span style={{ display: "inline-block", width: 2, height: 14, background: "#bbb", marginLeft: 2, verticalAlign: "middle", animation: "blink 1s step-end infinite" }} /></span>;
}

function Badge() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ display: "inline", verticalAlign: "middle", marginLeft: 6 }}><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

// Instagram-style verified tick — mirrors lokips' VerifiedBadge
// (../lokips/lokips/src/components/VerifiedBadge.tsx): blue for individual/
// club accounts, gold for company accounts. Only ever rendered when the
// fetched profile's real `isVerified` flag (backend users.is_verified) is
// true — never shown unconditionally as decoration.
function VerifiedTick({ size = 18, userType }: { size?: number; userType?: string }) {
  const fill = userType === "company" ? "#F5A623" : "#0095F6";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" style={{ marginLeft: 6, display: "inline", verticalAlign: "middle", flexShrink: 0 }} xmlns="http://www.w3.org/2000/svg">
      <path d="M20 2C10.059 2 2 10.059 2 20s8.059 18 18 18 18-8.059 18-18S29.941 2 20 2z" fill={fill} />
      <path d="M28.5 14.5L17.5 26.5L12 21" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Subscription tier insignia (hexagon plate + crown) — ported from lokips'
// SubscriptionBadge (../lokips/lokips/src/components/VerifiedBadge.tsx) so
// Corporate View renders the exact same 24x24 geometry and hex values as the
// main app and Android client for a user's real subscriptionTier. Crimson
// for Bureaucrat, cobalt for Portfolio; free-tier profiles render nothing.
const TIER_SKIN = {
  portfolio: {
    label: "Portfolio",
    top: "#8FD1FF", mid: "#2E7FF0", bottom: "#0F4EA8",
    edge: "#073C82", crown: "#052A5C", rim: "#D9EEFF", spark: "#F2FAFF",
  },
  bureaucrat: {
    label: "Bureaucrat",
    top: "#FF9C86", mid: "#DC2F2A", bottom: "#8A1014",
    edge: "#64090D", crown: "#45080A", rim: "#FFD9CD", spark: "#FFF1EB",
  },
} as const;

function SubscriptionBadge({ tier, size = 18 }: { tier: "portfolio" | "bureaucrat"; size?: number }) {
  const uid = useId();
  const skin = TIER_SKIN[tier];
  const gradientId = `tier-grad-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={`${skin.label} tier insignia`}
      style={{ marginLeft: 6, flexShrink: 0, display: "inline-block", verticalAlign: "middle" }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.top} />
          <stop offset=".5" stopColor={skin.mid} />
          <stop offset="1" stopColor={skin.bottom} />
        </linearGradient>
      </defs>
      <path d="M12 1 L21.5 6.5 L21.5 17.5 L12 23 L2.5 17.5 L2.5 6.5 Z" fill={`url(#${gradientId})`} stroke={skin.edge} strokeWidth=".7" strokeLinejoin="round" />
      <path
        d="M7.3 15.2 L7.3 8 L10.15 10.9 L12 6.8 L13.85 10.9 L16.7 8 L16.7 15.2 Z M7.3 16.4 h9.4 v1.7 h-9.4 z"
        fill={skin.crown}
      />
      <path d="M12 1.8 L20.83 6.9 L20.83 17.1 L12 22.2 L3.17 17.1 L3.17 6.9 Z" fill="none" stroke={skin.rim} strokeWidth=".7" opacity=".18" strokeLinejoin="round" />
    </svg>
  );
}

function Av({ letter, size = 48 }: { letter: string; size?: number }) {
  return <div style={{ width: size, height: size, borderRadius: 12, background: "#0f1419", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: size * 0.38, color: "#fff", flexShrink: 0 }}>{letter}</div>;
}

function Chip({ t }: { t: string }) {
  return <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 6, border: "1px solid #d0d0d0", fontSize: 10, fontWeight: 500, color: "#555", marginRight: 6, marginTop: 4 }}>{t}</span>;
}

function Box({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 16, padding: 24, ...style }}>{children}</div>;
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 60 76" width="38" height="48" xmlns="http://www.w3.org/2000/svg">
      {/* Shadow */}
      <ellipse cx="30" cy="74" rx="12" ry="2.5" fill="#999" opacity="0.35"/>
      {/* Base bottom tier */}
      <rect x="11" y="61" width="38" height="9" rx="1.5" fill="#2A2A2A" stroke="#111" strokeWidth="1.5"/>
      {/* Base top tier */}
      <rect x="15" y="52" width="30" height="11" rx="1.5" fill="#333" stroke="#111" strokeWidth="1.5"/>
      {/* Plaque */}
      <rect x="19" y="55.5" width="22" height="5.5" rx="1" fill="#EDD98A" stroke="#111" strokeWidth="0.8"/>
      <line x1="20.5" y1="57" x2="39.5" y2="57" stroke="#fff" strokeWidth="0.8" opacity="0.55"/>
      {/* Stem */}
      <path d="M23 49 L23 54 L37 54 L37 49 Z" fill="#B8860B" stroke="#111" strokeWidth="1.5"/>
      {/* Cup body */}
      <path d="M7 13 C7 29 17 46 20 50 L40 50 C43 46 53 29 53 13 Z" fill="#FDCF5B" stroke="#111" strokeWidth="2"/>
      {/* Cup highlight stripe */}
      <path d="M15 16 C13 27 15 39 17 47" fill="none" stroke="#FFE87C" strokeWidth="4.5" strokeLinecap="round" opacity="0.45"/>
      {/* Left handle */}
      <path d="M7 19 C -4 19 -4 34 8 39" fill="none" stroke="#C8961F" strokeWidth="3" strokeLinecap="round"/>
      <path d="M7 19 C -4 19 -4 34 8 39" fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round" opacity="0.18"/>
      {/* Right handle */}
      <path d="M53 19 C 64 19 64 34 52 39" fill="none" stroke="#C8961F" strokeWidth="3" strokeLinecap="round"/>
      <path d="M53 19 C 64 19 64 34 52 39" fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round" opacity="0.18"/>
      {/* Rim */}
      <ellipse cx="30" cy="13" rx="23" ry="4.5" fill="#C09531" stroke="#111" strokeWidth="1.5"/>
      <ellipse cx="30" cy="11.5" rx="18" ry="2.2" fill="#FFE87C" opacity="0.38"/>
      {/* Left eye */}
      <ellipse cx="24" cy="29" rx="2.5" ry="2.2" fill="#111"/>
      {/* Right eye */}
      <ellipse cx="36" cy="29" rx="2.5" ry="2.2" fill="#111"/>
      {/* Left blush */}
      <ellipse cx="19.5" cy="35.5" rx="3.8" ry="2.2" fill="#FFB0AA" opacity="0.78"/>
      {/* Right blush */}
      <ellipse cx="40.5" cy="35.5" rx="3.8" ry="2.2" fill="#FFB0AA" opacity="0.78"/>
      {/* Smile */}
      <path d="M22 37 Q30 45.5 38 37" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round"/>
    </svg>
  );
}

function CertModal({ cert, issuedTo, onClose }: { cert: ProfileData["certs"][number]; issuedTo: string; onClose: () => void }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div style={{ background: "#fff", borderRadius: 20, maxWidth: 640, width: "100%", overflow: "hidden", boxShadow: "0 24px 80px rgba(0,0,0,0.25)" }} onClick={e => e.stopPropagation()}>
        <div style={{ background: "linear-gradient(135deg,#0f0f0f,#1a1a2e,#0f0f0f)", padding: "32px 24px", position: "relative" }}>
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundImage: "radial-gradient(circle at 20% 50%, rgba(255,255,255,0.03) 0%, transparent 60%), radial-gradient(circle at 80% 20%, rgba(255,255,255,0.04) 0%, transparent 50%)", pointerEvents: "none" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 3, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>Certificate of Completion</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "#fff", lineHeight: 1.2 }}>{cert.name}</div>
            </div>
            <div style={{ width: 52, height: 52, borderRadius: 12, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden" }}>
              <CompanyLogo companyName={cert.issuer} fallbackLetter={cert.letter} size={52} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 20, marginBottom: 24, flexWrap: "wrap" }}>
            <div><div style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 2, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Issued To</div><div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{issuedTo}</div></div>
            <div><div style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 2, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Issued By</div><div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{cert.issuer}</div></div>
            <div><div style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: 2, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Date</div><div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>{cert.date}</div></div>
          </div>
          <div style={{ borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            {cert.credentialId && <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", fontFamily: "monospace", wordBreak: "break-all" }}>Credential ID: {cert.credentialId}</div>}
            {cert.verified && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)" }}>
                <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#10b981", display: "inline-block" }} />
                <span style={{ fontSize: 9, fontWeight: 700, color: "#10b981", textTransform: "uppercase", letterSpacing: 1 }}>Verified by Lokips</span>
              </div>
            )}
          </div>
        </div>
        <div style={{ padding: "16px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f0f0f0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <img src={LOGO_URL} alt="Lokips" style={{ width: 20, height: 20, borderRadius: "50%", objectFit: "cover" }} />
            <span style={{ fontSize: 11, color: "#999" }}>Uploaded via <span style={{ color: "#111", fontWeight: 600 }}>Lokips</span> · PDF Certificate</span>
          </div>
          <button onClick={onClose} style={{ padding: "6px 16px", borderRadius: 8, border: "1px solid #e5e5e5", fontSize: 12, fontWeight: 500, color: "#111", background: "#fff", cursor: "pointer" }}>Close</button>
        </div>
      </div>
    </div>
  );
}

function ExperienceDetailView({ exp, onBack, isMobile, isCurrent }: { exp: ProfileData["experience"][number]; onBack: () => void; isMobile: boolean; isCurrent: boolean }) {
  // Company info state — real data via src/lib/companyData.ts
  const [companyInfo, setCompanyInfo] = useState<CompanyInfo | null>(null);
  const [companyLoading, setCompanyLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setCompanyInfo(null);
    setCompanyLoading(true);
    fetchCompanyInfo(exp.company).then(info => {
      if (!cancelled) {
        setCompanyInfo(info);
        setCompanyLoading(false);
      }
    }).catch(() => { if (!cancelled) setCompanyLoading(false); });
    return () => { cancelled = true; };
  }, [exp.company]);

  const aboutText = companyInfo?.description || null;
  const showAbout = !companyLoading && !!aboutText;

  return (
    <div style={{ animation: "tabFadeIn 0.25s ease" }}>
      {/* Back button */}
      <button
        onClick={onBack}
        style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: isMobile ? 16 : 20, padding: "7px 14px", borderRadius: 999, border: "1px solid #e5e5e5", background: "#fff", fontSize: 12, fontWeight: 600, color: "#555", cursor: "pointer" }}
        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#f5f5f5"; }}
        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "#fff"; }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
        Back to Experience
      </button>

      {/* Detail card */}
      <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 20, overflow: "hidden" }}>

        {/* Hero header */}
        <div style={{ padding: isMobile ? "28px 22px 24px" : "44px 44px 36px", borderBottom: "1px solid #f0f0f0", position: "relative" }}>

          {/* CURRENT badge — top right */}
          {isCurrent && (
            <div style={{ position: "absolute", top: isMobile ? 20 : 26, right: isMobile ? 18 : 28, padding: "3px 10px", borderRadius: 999, background: "rgba(29,155,240,0.1)", border: "1px solid rgba(29,155,240,0.3)", fontSize: 10, fontWeight: 700, color: "#1D9BF0", letterSpacing: 0.6 }}>
              CURRENT
            </div>
          )}

          {/* Company logo + name + location */}
          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 16 : 20, marginBottom: isMobile ? 24 : 32 }}>
            <div style={{ width: isMobile ? 72 : 84, height: isMobile ? 72 : 84, borderRadius: "50%", overflow: "hidden", border: "2px solid #efefef", background: "#f7f7f7", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px rgba(0,0,0,0.08)" }}>
              <CompanyLogo companyName={exp.company} fallbackLetter={exp.letter} size={isMobile ? 72 : 84} />
            </div>
            <div>
              <div style={{ fontSize: isMobile ? 18 : 20, fontWeight: 700, color: "#111", lineHeight: 1.2 }}>{exp.company}</div>
              <div style={{ fontSize: 13, color: "#999", marginTop: 5, fontWeight: 400 }}>{exp.loc}</div>
            </div>
          </div>

          {/* Role */}
          <h2 style={{ fontSize: isMobile ? 24 : 30, fontWeight: 800, color: "#111", letterSpacing: -0.6, lineHeight: 1.2, margin: "0 0 20px" }}>{exp.role}</h2>

          {/* Timeline pills */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 16px", background: "#f5f5f5", borderRadius: 999, border: "1px solid #e8e8e8" }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2" strokeLinecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span style={{ fontSize: 12, color: "#555", fontWeight: 600 }}>{exp.period}</span>
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 16px", background: "#f5f5f5", borderRadius: 999, border: "1px solid #e8e8e8" }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span style={{ fontSize: 12, color: "#555", fontWeight: 600 }}>{exp.dur}</span>
            </div>
          </div>
        </div>

        <div style={{ padding: isMobile ? "28px 22px" : "40px 44px", display: "flex", flexDirection: "column", gap: isMobile ? 28 : 36 }}>

          {/* About the Company */}
          {(companyLoading || showAbout) && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#aaa", marginBottom: 12 }}>About the Company</div>
              <div style={{ background: "#fafafa", border: "1px solid #eeeeee", borderRadius: 14, padding: isMobile ? "14px 16px" : "18px 22px" }}>
                {companyLoading ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 16, height: 16, borderRadius: "50%", border: "2px solid #e0e0e0", borderTopColor: "#1D9BF0", animation: "spinBorder 0.8s linear infinite", flexShrink: 0 }} />
                    <span style={{ fontSize: 12, color: "#bbb" }}>Loading company info…</span>
                  </div>
                ) : (
                  <>
                    <p style={{ fontSize: 13, color: "#555", lineHeight: 1.85, margin: "0 0 10px" }}>{aboutText}</p>
                    {companyInfo?.wikiUrl && (
                      <a href={companyInfo.wikiUrl} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "#1D9BF0", textDecoration: "none", fontWeight: 500 }}
                        onMouseEnter={e => (e.currentTarget as HTMLAnchorElement).style.textDecoration = "underline"}
                        onMouseLeave={e => (e.currentTarget as HTMLAnchorElement).style.textDecoration = "none"}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20"/></svg>
                        Wikipedia · {companyInfo.wikiTitle || exp.company}
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                      </a>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* What I did */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#aaa", marginBottom: 16 }}>Role & Responsibilities</div>
            <p style={{ fontSize: 14, color: "#444", lineHeight: 2.1, margin: 0, letterSpacing: 0.1 }}>{exp.desc}</p>
          </div>

          {/* Skills Used */}
          {exp.techStack && exp.techStack.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#aaa", marginBottom: 14 }}>Skills Used</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {exp.techStack.map((tech, ti) => (
                  <div key={ti} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 16px", background: "#fafafa", borderRadius: 10, border: "1px solid #ececec", flexShrink: 0 }}>
                    {resolveSkillLogo(tech) ? (
                      <img className="img-fade" src={resolveSkillLogo(tech) as string} alt={tech} width={18} height={18} style={{ objectFit: "contain" }} onError={e2 => { (e2.target as HTMLImageElement).style.display = "none"; }} />
                    ) : (
                      <div style={{ width: 18, height: 18, borderRadius: 4, background: "#1D9BF0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 700, color: "#fff" }}>{tech[0]}</div>
                    )}
                    <span style={{ fontSize: 12, fontWeight: 600, color: "#333" }}>{tech}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// URL <-> username plumbing
//
// The canonical shape of a profile URL is corporateview.lokips.com/@{username}
// — that's what the share button, the QR code and api/profile-meta.ts all
// speak. The older shapes the main app has linked out with (/{username},
// /profile/{username}, /u/{username}) still resolve; they're just rewritten to
// the canonical one in the address bar so anything copied out of it is the
// good link.
// ---------------------------------------------------------------------------

const PROFILE_PATH_PREFIXES = new Set(["profile", "u"]);

/** The Lokips username a path points at, or null for the landing page. */
export function usernameFromPath(pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  let raw: string;
  try {
    raw = decodeURIComponent(segments[0]);
  } catch {
    raw = segments[0]; // malformed %-escape — take it literally
  }

  if (PROFILE_PATH_PREFIXES.has(raw.toLowerCase())) {
    if (!segments[1]) return null;
    try {
      raw = decodeURIComponent(segments[1]);
    } catch {
      raw = segments[1];
    }
  }

  return raw.replace(/^@/, "").trim() || null;
}

/** The canonical in-app path for a username: /@{username}. */
function profilePath(username: string): string {
  return `/@${encodeURIComponent(username)}`;
}

/**
 * Magic-link sharing: `/s/{token}`. This is the URL the Share button, QR
 * code and web app's Professional Details page hand out now — it never
 * reveals the username, unlike `profilePath` above.
 */
function shareTokenPath(token: string): string {
  return `/s/${encodeURIComponent(token)}`;
}

/** The share token a `/s/{token}` path points at, or null. */
export function tokenFromPath(pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length !== 2 || segments[0].toLowerCase() !== "s") return null;
  return /^[A-Za-z0-9]{20}$/.test(segments[1]) ? segments[1] : null;
}

/** Origin for absolute share URLs — falls back to prod under SSR/prerender. */
function siteOrigin(): string {
  return typeof window === "undefined" ? "https://corporateview.lokips.com" : window.location.origin;
}

/**
 * Keeps the tab title and the social tags in step with what's on screen.
 *
 * Crawlers never get here — they're served pre-filled tags by
 * api/profile-meta.ts — but a human who shares from the browser's own UI
 * (or from an in-app navigation that never round-tripped the server) should
 * still get the right card, so the client mirrors the same values.
 */
function applySocialMeta(opts: { title: string; description: string; url: string }) {
  if (typeof document === "undefined") return;
  document.title = opts.title;

  const set = (selector: string, attribute: "content" | "href", value: string) => {
    const el = document.head.querySelector(selector);
    if (el) el.setAttribute(attribute, value);
  };

  set('meta[name="description"]', "content", opts.description);
  set('meta[property="og:title"]', "content", opts.title);
  set('meta[property="og:description"]', "content", opts.description);
  set('meta[property="og:url"]', "content", opts.url);
  set('link[rel="canonical"]', "href", opts.url);
  set('meta[name="twitter:title"]', "content", opts.title);
  set('meta[name="twitter:description"]', "content", opts.description);
}

const LANDING_META = {
  title: "Corporate View — Professional profiles on Lokips",
  description:
    "Paste a Lokips profile link to see the full professional profile: experience, education, certifications, skills and projects.",
};

export default function App() {
  const isMobile = useMobile();

  // The profile actually on screen. Starts empty and is filled only with
  // real fetched data — see loadUsername() below and src/lib/lokipsData.ts.
  // Naming it "P" (rather than e.g. "profile") keeps every existing P.xxx
  // reference throughout this file working unchanged; they now read
  // component state instead of a module-level constant.
  const [P, setP] = useState<ProfileData>(EMPTY_PROFILE);
  const [profileStatus, setProfileStatus] = useState<"idle" | "loading" | "ready" | "not-found" | "error">("idle");
  const [searchError, setSearchError] = useState("");

  // @section: downloads
  // Both downloads read the live fetched profile in `P` — there is no static
  // fallback, so nothing can be exported for a profile that did not load.
  const [servicesOpen, setServicesOpen] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState<"score" | "resume" | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const servicesRef = useRef<HTMLDivElement>(null);
  const [reportCode] = useState(makeVerificationCode);
  const atsReport = useMemo(() => (profileStatus === "ready" ? computeAtsReport(P) : null), [P, profileStatus]);
  const atsScoreColor = !atsReport ? "#999"
    : atsReport.overall >= 85 ? "#107A57"
    : atsReport.overall >= 70 ? "#1D9BF0"
    : atsReport.overall >= 55 ? "#C17E14" : "#C63737";

  const [tab, setTab] = useState("experience");
  const [openExp, setOpenExp] = useState(0);
  const [viewCert, setViewCert] = useState<typeof P.certs[0] | null>(null);
  const [selectedExp, setSelectedExp] = useState<typeof P.experience[0] | null>(null);

  // Jaggu AI state
  const [activeQuery, setActiveQuery] = useState<string | null>(null);
  const [displayedReply, setDisplayedReply] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [replyDone, setReplyDone] = useState(false);
  const [liked, setLiked] = useState<"up" | "down" | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareDropdown, setShareDropdown] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatFocused, setChatFocused] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const replyRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const requestIdRef = useRef(0);
  const shareRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [searchUrl, setSearchUrl] = useState("");

  // QR Code state
  const [showQR, setShowQR] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);

  // Compare state
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [profile1, setProfile1] = useState<typeof P | null>(null);
  const [profile2, setProfile2] = useState<typeof P | null>(null);
  const [profile1Input, setProfile1Input] = useState("");
  const [profile2Input, setProfile2Input] = useState("");
  const [profile1Loading, setProfile1Loading] = useState(false);
  const [profile2Loading, setProfile2Loading] = useState(false);
  const [compareAiInput, setCompareAiInput] = useState("");

  // suppress unused variable warning
  void openExp;

  const tabs = ["experience", "education", "certifications", "skills", "projects", "others"];

  const ringColor = P.openStatus === "hiring" ? "#8B5CF6" : P.openStatus === "open_to_work" ? "#10b981" : "transparent";
  const statusLabel = P.openStatus === "hiring" ? "Hiring" : P.openStatus === "open_to_work" ? "Open to Work" : null;
  const statusBg = P.openStatus === "hiring" ? "#8B5CF6" : "#10b981";

  async function askQuestion(q: string) {
    if (timerRef.current) clearInterval(timerRef.current);
    const requestId = ++requestIdRef.current;
    setActiveQuery(q);
    setDisplayedReply("");
    setReplyDone(false);
    setLiked(null);
    setIsTyping(true);

    // Compare mode has no two-profile request format in the spec (Section 7
    // only defines a single-profile request) — Jaggu AI answers about the
    // first loaded profile in that case.
    const subjectProfile = isCompareMode ? (profile1 ?? P) : P;
    const result = await askJagguAI(buildJagguProfileData(subjectProfile), q);
    if (requestId !== requestIdRef.current) return; // superseded by a newer question

    const full = result.success ? result.answer : result.message;
    // Real replies already cost real network latency (~1-3s per the spec),
    // so the cosmetic reveal only needs to feel snappy, not simulate typing
    // speed — reveal in small chunks instead of one character at a time.
    const REVEAL_CHUNK = Math.max(1, Math.ceil(full.length / 120));
    let i = 0;
    timerRef.current = setInterval(() => {
      i += REVEAL_CHUNK;
      if (i < full.length) {
        setDisplayedReply(full.slice(0, i));
      } else {
        setDisplayedReply(full);
        if (timerRef.current) clearInterval(timerRef.current);
        setIsTyping(false);
        setReplyDone(true);
      }
    }, 6);
  }

  function clearQuery() {
    if (timerRef.current) clearInterval(timerRef.current);
    setActiveQuery(null);
    setDisplayedReply("");
    setIsTyping(false);
    setReplyDone(false);
    setLiked(null);
  }

  function copyReply() {
    navigator.clipboard.writeText(displayedReply).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  /** The person's original uploaded resume file. Nothing is generated. */
  async function downloadResume() {
    if (profileStatus !== "ready" || downloadBusy) return;
    setDownloadError(null);
    setDownloadBusy("resume");
    let objectUrl: string | null = null;
    try {
      const file = await fetchResumeFile(P.username);
      if (!file) throw new Error("No resume has been uploaded to this profile.");
      const { blob, filename } = file;
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "Resume download failed.");
    } finally {
      if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl as string), 1000);
      setDownloadBusy(null);
    }
  }

  /**
   * Detailed ATS scorecard: weighted category breakdown, the checks behind
   * every score, ranked fixes and keyword coverage. Scored from the live
   * profile by src/ats.ts and drawn as real PDF text.
   */
  async function downloadAtsScore() {
    const report = atsReport;
    if (!report || downloadBusy) return;
    setDownloadError(null);
    setDownloadBusy("score");
    let host: HTMLDivElement | null = null;
    let objectUrl: string | null = null;
    try {
      const renderer = await loadHtml2Pdf();

      // html2pdf only hands back its bundled jsPDF through a render pass, so
      // seed it from a blank sheet and repaint every page below.
      host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;z-index:-2147483647;pointer-events:none;";
      host.innerHTML = '<div style="width:210mm;height:297mm;background:#ffffff"></div>';
      document.body.appendChild(host);
      const worker = renderer().set({
        margin: 0,
        html2canvas: { scale: 1, backgroundColor: "#ffffff", logging: false },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      } as any).from(host.firstElementChild as HTMLElement).toPdf();
      const pdf = await worker.get("pdf");
      while (pdf.internal.getNumberOfPages() > 1) pdf.deletePage(pdf.internal.getNumberOfPages());

      const doc = createPdfTextWriter(pdf);
      const tone = (pct: number): [number, number, number] =>
        pct >= 0.85 ? [16, 122, 87] : pct >= 0.7 ? [29, 155, 240] : pct >= 0.55 ? [193, 126, 20] : [198, 55, 55];

      const drawBar = (pct: number, height = 3.2, after = 4) => {
        doc.ensureSpace(height + after);
        pdf.setFillColor(234, 234, 234);
        pdf.rect(doc.margin, doc.y, doc.contentWidth, height, "F");
        if (pct > 0) {
          const [r, g, b] = tone(pct);
          pdf.setFillColor(r, g, b);
          pdf.rect(doc.margin, doc.y, doc.contentWidth * Math.min(1, pct), height, "F");
        }
        doc.y += height + after;
      };

      const drawSplitRow = (left: string, right: string, size = 10.5, bold = false) => {
        doc.ensureSpace(size * 0.6 + 3);
        pdf.setFont("helvetica", bold ? "bold" : "normal");
        pdf.setFontSize(size);
        pdf.setTextColor(17, 17, 17);
        pdf.text(left, doc.margin, doc.y);
        pdf.text(right, doc.pageWidth - doc.margin, doc.y, { align: "right" });
        doc.y += size * 0.44 + 2.6;
      };

      const drawCheck = (item: { label: string; got: number; max: number; detail: string }) => {
        const pct = item.max ? item.got / item.max : 0;
        const [r, g, b] = tone(pct);
        const detail = pdf.splitTextToSize(item.detail, doc.contentWidth - 4.6);
        // Measured up front so a label never page-breaks away from its detail.
        doc.ensureSpace(4.6 + detail.length * 4 + 3);
        pdf.setFillColor(r, g, b);
        pdf.rect(doc.margin, doc.y - 2.2, 2.2, 2.2, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9.8);
        pdf.setTextColor(17, 17, 17);
        pdf.text(item.label, doc.margin + 4.6, doc.y);
        pdf.setFont("helvetica", "normal");
        pdf.setTextColor(r, g, b);
        pdf.text(`${item.got} / ${item.max}`, doc.pageWidth - doc.margin, doc.y, { align: "right" });
        doc.y += 4.6;
        pdf.setFontSize(8.8);
        pdf.setTextColor(112, 112, 112);
        pdf.text(detail, doc.margin + 4.6, doc.y);
        doc.y += detail.length * 4 + 3;
      };

      doc.paintPage();
      doc.text("ATS SCORE ANALYSIS", 9, true, false, 2, [130, 130, 130]);
      doc.text(P.name, 20, true, false, 1);
      doc.text(`${P.role} · ${P.company} · ${P.location} · corporateview.lokips.com/${P.username}`, 9.5, false, false, 2);
      doc.rule();

      const overallPct = report.overall / 100;
      const [hr, hg, hb] = tone(overallPct);
      doc.ensureSpace(26);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(44);
      pdf.setTextColor(hr, hg, hb);
      pdf.text(String(report.overall), doc.margin, doc.y + 12);
      pdf.setFontSize(13);
      pdf.setTextColor(140, 140, 140);
      pdf.text("/ 100", doc.margin + 26, doc.y + 12);
      pdf.setFontSize(15);
      pdf.setTextColor(hr, hg, hb);
      pdf.text(report.band.toUpperCase(), doc.pageWidth - doc.margin, doc.y + 12, { align: "right" });
      doc.y += 17;
      drawBar(overallPct, 4.4, 5);
      doc.text(report.bandNote, 10, false, false, 3, [70, 70, 70]);

      const indexed = report.matchedKeywords.length + report.missingKeywords.length;
      doc.text(
        `Experience: ${report.experienceLabel}   ·   Skills indexed: ${report.matchedKeywords.length}/${indexed}   ·   Certifications: ${P.certs.length}   ·   Roles: ${P.experience.length}`,
        9, false, false, 1, [110, 110, 110]);
      doc.text(
        `Generated ${new Date().toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}   ·   Report ID ${reportCode}`,
        9, false, false, 2, [110, 110, 110]);

      doc.heading("Category Breakdown");
      report.categories.forEach(category => {
        doc.ensureSpace(20);
        drawSplitRow(category.name, `${category.got} / ${category.max} pts  ·  ${Math.round(category.pct * 100)}%  ·  weight ${category.weight}`, 11, true);
        drawBar(category.pct, 2.6, 3.4);
        category.checks.forEach(drawCheck);
        doc.y += 2;
      });

      doc.heading("Priority Fixes");
      if (report.priorityFixes.length === 0) {
        doc.text("Every check passes at full marks. Nothing to fix.", 10, false, false, 2, [70, 70, 70]);
      } else {
        doc.text("Ordered by the points each gap costs the overall score.", 9, false, true, 3, [120, 120, 120]);
        report.priorityFixes.forEach((fix, index) => {
          drawSplitRow(`${index + 1}. ${fix.label}`, `+${fix.lost} pts`, 10.5, true);
          doc.text(`${fix.category} — ${fix.detail}`, 9, false, false, 3, [90, 90, 90]);
        });
      }

      doc.heading("Keyword Coverage");
      doc.text(
        "ATS ranking counts a keyword where it appears in context — in a role description or project — not only in the skills list.",
        9, false, false, 3, [90, 90, 90]);
      doc.text(`Backed by experience or project copy (${report.matchedKeywords.length})`, 10, true, false, 1);
      doc.text(report.matchedKeywords.join(", ") || "None.", 9.5, false, false, 3, [70, 70, 70]);
      doc.text(`Declared but unevidenced (${report.missingKeywords.length})`, 10, true, false, 1);
      doc.text(report.missingKeywords.join(", ") || "None — every declared skill appears in context.", 9.5, false, false, 3, [70, 70, 70]);
      if (report.gaps.length) {
        doc.text("Employment gaps detected", 10, true, false, 1);
        doc.text(report.gaps.join("; "), 9.5, false, false, 3, [70, 70, 70]);
      }

      doc.heading("How this score is calculated");
      doc.text(
        `Eight categories are scored independently and combined by weight: ${report.categories.map(c => `${c.name} ${c.weight}`).join(", ")}. Each check awards partial credit against the profile data published on Lokips, so the score moves as the profile is updated. It models the parsing and keyword-ranking behaviour common to enterprise ATS platforms; it is not affiliated with, and does not reproduce, any specific vendor's algorithm. Use it to find gaps, not as a guarantee of shortlisting.`,
        8.8, false, false, 2, [110, 110, 110]);

      pdf.setProperties({
        title: `${P.name} — ATS Score Analysis`,
        author: "Lokips",
        subject: `ATS score analysis for ${P.name}`,
        keywords: "ATS, score, analysis, resume, Lokips, Corporate View",
        creator: "Lokips Corporate View",
      });

      const pageCount = pdf.internal.getNumberOfPages();
      const footerY = pdf.internal.pageSize.getHeight() - 7;
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.setTextColor(153, 153, 153);
        pdf.text(`ATS Score Analysis · corporateview.lokips.com/${P.username}`, doc.margin, footerY);
        pdf.text(`Page ${page} of ${pageCount}`, doc.pageWidth - doc.margin, footerY, { align: "right" });
      }

      const blob = await pdf.output("blob");
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `${P.name.replace(/\s+/g, "_")}_ATS_Score_Analysis.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      console.error("ATS score analysis download failed", error);
      setDownloadError(error instanceof Error ? error.message : "Could not build the score report.");
    } finally {
      if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl as string), 1000);
      host?.remove();
      setDownloadBusy(null);
    }
  }

  function shareProfile() {
    if (isMobile && navigator.share) {
      // window.location.href is the canonical /@{username} form by now — the
      // router normalises the address bar before the profile finishes loading.
      navigator.share({ title: document.title, url: window.location.href }).catch(() => {});
    } else {
      setShareDropdown(d => !d);
    }
  }

  function copyShareLink() {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setShareCopied(true);
      setShareDropdown(false);
      setTimeout(() => setShareCopied(false), 2500);
    });
  }

  function toggleMic() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const recognition = new SR();
    recognitionRef.current = recognition;
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results as any[])
        .map((r: any) => r[0].transcript)
        .join("");
      setChatInput(transcript);
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.start();
  }

  useEffect(() => {
    if (!shareDropdown) return;
    function handleOutside(e: MouseEvent) {
      if (shareRef.current && !shareRef.current.contains(e.target as Node)) {
        setShareDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [shareDropdown]);

  // QR outside click
  useEffect(() => {
    if (!showQR) return;
    function handleQROutside(e: MouseEvent) {
      if (qrRef.current && !qrRef.current.contains(e.target as Node)) {
        setShowQR(false);
      }
    }
    document.addEventListener("mousedown", handleQROutside);
    return () => document.removeEventListener("mousedown", handleQROutside);
  }, [showQR]);

  useEffect(() => {
    if (!servicesOpen) return;
    function handleServicesOutside(e: MouseEvent) {
      if (servicesRef.current && !servicesRef.current.contains(e.target as Node)) {
        setServicesOpen(false);
      }
    }
    document.addEventListener("mousedown", handleServicesOutside);
    return () => document.removeEventListener("mousedown", handleServicesOutside);
  }, [servicesOpen]);

  // Resolves whatever was typed into a "paste a Lokips profile link" box
  // (main search, or either Compare slot) to a real fetched profile — looks
  // the person up against the live Lokips API.
  function loadProfile(input: string): Promise<ProfileData | null> {
    const username = parseUsername(input);
    if (!username) return Promise.resolve(null);
    return fetchLokipsProfile(username);
  }

  // Loads the profile this whole page is for. Called on mount with whatever
  // username is in the URL path (the real flow: ProfessionalDetailsWorkspace
  // in the main app links here as corporateview.lokips.com/@{username}), on
  // browser back/forward, and from the landing search box for someone who
  // lands on the bare domain and pastes a link.
  //
  // `historyMode` says what to do with the address bar: "replace" for a URL the
  // browser is already sitting on (mount, popstate — it only normalises the
  // shape), "push" for a lookup the user just triggered, so Back returns them
  // to the landing page rather than leaving the site.
  async function loadUsername(username: string, historyMode: "push" | "replace" | "none" = "replace") {
    setProfileStatus("loading");
    setSearchError("");

    if (historyMode !== "none" && typeof window !== "undefined") {
      const target = profilePath(username);
      if (window.location.pathname !== target) {
        const state = { username };
        if (historyMode === "push") window.history.pushState(state, "", target);
        else window.history.replaceState(state, "", target);
      }
    }

    const data = await fetchLokipsProfile(username);
    if (!data) {
      setProfileStatus("not-found");
      setProfileLoaded(false);
      applySocialMeta({
        title: `Profile not found — Corporate View`,
        description: `No Lokips profile is available at @${username}.`,
        url: `${siteOrigin()}${profilePath(username)}`,
      });
      return;
    }
    setP(data);
    setProfileStatus("ready");
    setProfileLoaded(true);

    const headline = data.role && data.company ? `${data.role} at ${data.company}` : data.role || data.company || "";
    applySocialMeta({
      title: headline ? `${data.name} — ${headline} · Corporate View` : `${data.name} (${data.username}) · Corporate View`,
      description:
        data.about ||
        `${data.name}'s professional profile on Corporate View — experience, education, certifications, skills and projects.`,
      url: `${siteOrigin()}${profilePath(username)}`,
    });
  }

  // Loads a profile from its magic-link token instead of a username. Unlike
  // loadUsername, the address bar is kept at /s/{token} rather than rewritten
  // to /@{username} — the whole point of the token is that the URL never
  // shows the username, and shareProfile()/copyShareLink() below just read
  // window.location.href, so this is also what "Share" hands out from here.
  async function loadToken(token: string, historyMode: "push" | "replace" | "none" = "replace") {
    setProfileStatus("loading");
    setSearchError("");

    if (historyMode !== "none" && typeof window !== "undefined") {
      const target = shareTokenPath(token);
      if (window.location.pathname !== target) {
        const state = { token };
        if (historyMode === "push") window.history.pushState(state, "", target);
        else window.history.replaceState(state, "", target);
      }
    }

    const username = await resolveShareToken(token);
    const data = username ? await fetchLokipsProfile(username) : null;
    if (!data) {
      setProfileStatus("not-found");
      setProfileLoaded(false);
      applySocialMeta({
        title: `Profile not found — Corporate View`,
        description: `This Corporate View link is invalid or has expired.`,
        url: `${siteOrigin()}${shareTokenPath(token)}`,
      });
      return;
    }
    setP(data);
    setProfileStatus("ready");
    setProfileLoaded(true);

    const headline = data.role && data.company ? `${data.role} at ${data.company}` : data.role || data.company || "";
    applySocialMeta({
      title: headline ? `${data.name} — ${headline} · Corporate View` : `${data.name} (${data.username}) · Corporate View`,
      description:
        data.about ||
        `${data.name}'s professional profile on Corporate View — experience, education, certifications, skills and projects.`,
      url: `${siteOrigin()}${shareTokenPath(token)}`,
    });
  }

  // Drops back to the landing search page and puts the address bar back at the
  // bare domain, so the URL never advertises a profile that isn't on screen.
  function showLanding(historyMode: "push" | "replace" | "none" = "push") {
    setProfileLoaded(false);
    setProfileStatus("idle");
    setP(EMPTY_PROFILE);
    setSearchUrl("");
    setSearchError("");

    if (historyMode !== "none" && typeof window !== "undefined" && window.location.pathname !== "/") {
      if (historyMode === "push") window.history.pushState({}, "", "/");
      else window.history.replaceState({}, "", "/");
    }
    applySocialMeta({ ...LANDING_META, url: `${siteOrigin()}/` });
  }

  // Deep link from the main app: corporateview.lokips.com/@{username}. The
  // older /{username}, /profile/{username} and /u/{username} forms resolve too
  // and get normalised to /@{username}. A bare domain leaves profileLoaded
  // false so the landing search box shows instead.
  //
  // The same handler runs on popstate so browser Back/Forward moves between
  // profiles (and back to the landing page) instead of doing nothing.
  useEffect(() => {
    function syncFromUrl() {
      const token = tokenFromPath(window.location.pathname);
      if (token) { loadToken(token, "replace"); return; }
      const username = usernameFromPath(window.location.pathname);
      if (username) loadUsername(username, "replace");
      else showLanding("none");
    }
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  // Landing search box submit — resolves the magic link (or bare token)
  // someone pasted in and loads that person's Corporate View.
  function submitSearch() {
    const token = parseShareToken(searchUrl);
    if (!token) {
      setSearchError("That doesn't look like a Corporate View magic link.");
      return;
    }
    loadToken(token, "push");
  }


  useEffect(() => {
    if (replyDone && replyRef.current) {
      replyRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [replyDone]);



  return (
    <div style={{ minHeight: "100vh", background: "#f7f8fa", color: "#0f1419", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif", WebkitFontSmoothing: "antialiased" }}>
      <style>{`
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
        @keyframes micPulse{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,0.4)}50%{box-shadow:0 0 0 6px rgba(239,68,68,0)}}
        @keyframes tabFadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes spinBorder{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @keyframes qrDropDown{from{opacity:0;transform:translateY(-8px) scale(0.96)}to{opacity:1;transform:translateY(0) scale(1)}}
        .services-menu{position:absolute;right:0;top:calc(100% + 8px);z-index:600;width:270px;padding:7px;border:1px solid #e5e5e5;border-radius:14px;background:#fff;box-shadow:0 16px 44px rgba(0,0,0,.14);animation:qrDropDown .16s ease}
        .services-item{display:flex;align-items:center;gap:10px;width:100%;padding:11px 12px;border:0;border-radius:9px;background:#fff;color:#111;text-align:left;text-decoration:none;cursor:pointer}
        .services-item:hover:not(:disabled){background:#f7f7f7}
        .services-item:disabled{opacity:.5;cursor:not-allowed}
        .services-item svg{flex:0 0 16px;color:#555}
        .services-item>span:not(.services-badge){flex:1;min-width:0}
        .services-item strong{display:block;font-size:12px;font-weight:700}
        .services-item small{display:block;margin-top:2px;color:#999;font-size:10px}
        .services-badge{flex:0 0 auto;margin-left:auto;padding:3px 6px;border:1px solid;border-radius:999px;font-size:9px;font-weight:800;line-height:1;white-space:nowrap}
        .services-error{margin:4px 6px 2px;padding:8px 10px;border-radius:8px;background:rgba(198,55,55,.07);color:#B4302F;font-size:10.5px;line-height:1.45}
        @keyframes imgFadeIn{from{opacity:0}to{opacity:1}}
        .img-fade{animation:imgFadeIn 0.2s ease}
        input:focus-visible,textarea:focus-visible{outline:2px solid rgba(29,155,240,0.55)!important;outline-offset:2px}
        @media(max-width:640px){
          .cmp-inputs{flex-direction:column!important;gap:12px!important}
          .cmp-vs{display:none!important}
          .cmp-row{flex-direction:column!important;gap:2px!important;padding:10px 12px!important;align-items:flex-start!important}
          .cmp-row-label{width:100%!important;text-align:left!important;margin-bottom:4px!important;font-size:9px!important}
          .cmp-row-val{width:100%!important;text-align:left!important;padding-left:8px!important;font-size:12px!important}
          .cmp-cards{flex-direction:column!important;gap:8px!important}
          .cmp-cards>div:nth-child(2){display:none!important}
          .cmp-skills{flex-direction:column!important;gap:16px!important}
          .cmp-skills>div:nth-child(2){display:none!important}
          .qr-dd{right:-40px!important;width:220px!important}
        }
        .skill-spin-layer{position:absolute;inset:0;border-radius:12px;background:#e7e7e7}
        .skill-spin-dot{position:absolute;inset:0;border-radius:50%;background:#e7e7e7}
        .proj-spin-btn{position:absolute;inset:0;border-radius:10px;background:#e7e7e7}
        *{box-sizing:border-box;margin:0;padding:0}
        body{background:#f7f8fa}
        .zc-cursor{display:inline-block;width:2px;height:13px;background:#aaa;margin-left:2px;vertical-align:middle;animation:blink 1s step-end infinite}
        .corp-tabs::-webkit-scrollbar{display:none}
        @media print{[data-no-print]{display:none!important}body{background:#fff!important}}
      `}</style>

      {/* NAV — IMPROVEMENT 6: secondary sticky nav bar; IMPROVEMENT 8: PDF download button */}
      <nav data-no-print style={{ position: "sticky", top: 0, zIndex: 100, background: "rgba(247,248,250,0.92)", backdropFilter: "blur(16px)", borderBottom: "1px solid #e1e4e8" }}>
        {/* Main nav row */}
        <div style={{ width: "100%", padding: isMobile ? "10px 16px" : "10px 32px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 10, minWidth: 0 }}>
            <img src={LOGO_URL} alt="Lokips" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
            {!isMobile && (
              <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: -0.5, color: "#111" }}>corporateview<span style={{ color: "#111", fontWeight: 700, marginLeft: 1 }}>.lokips</span></span>
            )}
            {isMobile && (
              <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: -0.3, color: "#111" }}>corporateview<span style={{ color: "#111", fontWeight: 700 }}>.lokips</span></span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {/* Compare Button — always visible, text only, no icon */}
            <button
              onClick={() => {
                if (isCompareMode) {
                  setIsCompareMode(false);
                  setProfile2(null);
                  setProfile2Input("");
                } else {
                  setIsCompareMode(true);
                  if (profileLoaded) {
                    setProfile1({ ...P });
                    setProfile1Input(`@${P.username.replace("@","")}`);
                  } else {
                    setProfile1(null);
                    setProfile1Input("");
                    setProfile2(null);
                    setProfile2Input("");
                  }
                }
              }}
              style={{ display: "flex", alignItems: "center", padding: isMobile ? "6px 10px" : "7px 14px", borderRadius: 10, fontSize: isMobile ? 11 : 12, fontWeight: 600, background: isCompareMode ? "#1D9BF0" : "#fff", border: isCompareMode ? "1px solid #1D9BF0" : "1px solid #ddd", color: isCompareMode ? "#fff" : "#111", cursor: "pointer", transition: "all 0.2s ease", whiteSpace: "nowrap" as const }}
              onMouseEnter={e => { if (!isCompareMode) { (e.currentTarget as HTMLButtonElement).style.background = "rgba(29,155,240,0.07)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "#1D9BF0"; } }}
              onMouseLeave={e => { if (!isCompareMode) { (e.currentTarget as HTMLButtonElement).style.background = "#fff"; (e.currentTarget as HTMLButtonElement).style.borderColor = "#ddd"; } }}
            >
              {isCompareMode ? "Exit Compare" : "Compare"}
            </button>

            {!profileLoaded ? (
              /* Before profile: logo image + arrow only (saves space) */
              <a href="https://lokips.com" target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 4, padding: isMobile ? "6px 8px" : "7px 14px", borderRadius: 10, border: "1px solid #ddd", background: "#fff", textDecoration: "none", cursor: "pointer", flexShrink: 0 }}>
                <img src={LOGO_URL} alt="Lokips" style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }} />
                {!isMobile && <span style={{ fontSize: 12, fontWeight: 700, color: "#111" }}>Lokips</span>}
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
              </a>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {/* QR Code Button */}
                <div ref={qrRef} style={{ position: "relative", flexShrink: 0 }}>
                  <button
                    onClick={() => setShowQR(v => !v)}
                    style={{ display: "flex", alignItems: "center", gap: 5, padding: isMobile ? "6px 8px" : "7px 12px", borderRadius: 10, border: "1px solid #ddd", background: "#fff", fontSize: isMobile ? 11 : 12, fontWeight: 600, color: "#111", cursor: "pointer", transition: "all 0.2s ease" }}
                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "#1D9BF0"; (e.currentTarget as HTMLButtonElement).style.background = "rgba(29,155,240,0.04)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "#ddd"; (e.currentTarget as HTMLButtonElement).style.background = "#fff"; }}
                  >
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none"><rect x="1" y="1" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" fill="none"/><rect x="10" y="1" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" fill="none"/><rect x="1" y="10" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" fill="none"/><rect x="3" y="3" width="1.5" height="1.5" fill="currentColor"/><rect x="12" y="3" width="1.5" height="1.5" fill="currentColor"/><rect x="3" y="12" width="1.5" height="1.5" fill="currentColor"/><rect x="10.5" y="10.5" width="1.5" height="1.5" fill="currentColor"/><rect x="13" y="10.5" width="1.5" height="1.5" fill="currentColor"/><rect x="10.5" y="13" width="1.5" height="1.5" fill="currentColor"/><rect x="13" y="13" width="1.5" height="1.5" fill="currentColor"/></svg>
                    {!isMobile && "QR"}
                  </button>
                  {/* QR Dropdown */}
                  {showQR && (
                    <div className="qr-dd" style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, padding: 20, borderRadius: 16, background: "#fff", border: "1px solid #e5e5e5", boxShadow: "0 16px 48px rgba(0,0,0,0.14)", zIndex: 500, animation: "qrDropDown 0.25s ease", width: 240, textAlign: "center" }}>
                      <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#999", margin: "0 0 12px" }}>Scan to view profile</p>
                      <div style={{ background: "#f5f5f5", borderRadius: 12, padding: 12, display: "inline-block", marginBottom: 12 }}>
                        <img
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(`https://corporateview.lokips.com/${P.username}`)}&bgcolor=f5f5f5&color=111111&margin=0`}
                          alt="QR Code"
                          style={{ width: 160, height: 160, display: "block", borderRadius: 8 }}
                        />
                      </div>
                      <p style={{ fontSize: 13, fontWeight: 700, color: "#111", margin: "0 0 12px" }}>{P.name}</p>
                      <button
                        onClick={() => { const a = document.createElement("a"); a.href = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(`https://corporateview.lokips.com/${P.username}`)}&bgcolor=FFFFFF&color=111111&margin=10&format=png`; a.download = `${P.username.replace("@","")}-lokips-qr.png`; a.click(); }}
                        style={{ width: "100%", padding: "10px 0", borderRadius: 999, fontSize: 12, fontWeight: 700, background: "#111", color: "#fff", border: "none", cursor: "pointer", marginBottom: 8 }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "0.8"; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.opacity = "1"; }}
                      >Download QR</button>
                      <p style={{ fontSize: 10, color: "#bbb", margin: 0, lineHeight: 1.4 }}>Add to resume, business card or email signature</p>
                    </div>
                  )}
                </div>

                {/* @section: services-dropdown — the two generated downloads */}
                <div ref={servicesRef} style={{ position: "relative", flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => setServicesOpen(v => !v)}
                    title="Downloads"
                    aria-expanded={servicesOpen}
                    style={{ display: "flex", alignItems: "center", gap: isMobile ? 4 : 7, padding: isMobile ? "7px 9px" : "7px 12px", borderRadius: 10, border: "1px solid #ddd", background: "#fff", fontSize: 12, fontWeight: 600, color: "#111", cursor: "pointer", whiteSpace: "nowrap" as const }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 21h14"/></svg>
                    {!isMobile && <span>Downloads</span>}
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                  {servicesOpen && <div className="services-menu" role="menu">
                    <button type="button" className="services-item" role="menuitem" disabled={!atsReport || downloadBusy !== null} onClick={() => { setServicesOpen(false); void downloadAtsScore(); }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 20h18"/><path d="M6 20v-6m6 6V8m6 12v-9"/></svg>
                      <span><strong>ATS Score Analysis</strong><small>{downloadBusy === "score" ? "Building report…" : "Detailed scorecard, gaps and fixes"}</small></span>
                      <span className="services-badge" style={{ borderColor: `${atsScoreColor}38`, background: `${atsScoreColor}14`, color: atsScoreColor }}>{atsReport ? `${atsReport.overall}/100` : "—"}</span>
                    </button>
                    <button type="button" className="services-item" role="menuitem" disabled={!atsReport || downloadBusy !== null} onClick={() => { setServicesOpen(false); void downloadResume(); }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M12 11v6m0 0 2.5-2.5M12 17l-2.5-2.5"/></svg>
                      <span><strong>Download Resume</strong><small>{downloadBusy === "resume" ? "Downloading…" : "The resume file uploaded to this profile"}</small></span>
                    </button>
                    {downloadError && <p className="services-error">{downloadError}</p>}
                  </div>}
                </div>

                {/* Share button */}
                <div ref={shareRef} style={{ position: "relative", flexShrink: 0 }}>
                  <button onClick={shareProfile} style={{ display: "flex", alignItems: "center", gap: isMobile ? 0 : 7, padding: isMobile ? "7px 10px" : "7px 16px", borderRadius: 10, border: "1px solid #ddd", background: "#fff", fontSize: 12, fontWeight: 600, color: "#111", cursor: "pointer" }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
                    {!isMobile && <span>Share Corporateview</span>}
                  </button>
                  {shareDropdown && (
                    <div style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.12)", minWidth: 180, zIndex: 200, animation: "fadeIn 0.15s ease", overflow: "hidden" }}>
                      <button onClick={copyShareLink} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "11px 16px", background: "none", border: "none", fontSize: 13, fontWeight: 500, color: "#111", cursor: "pointer", textAlign: "left" }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#f5f5f5"; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "none"; }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>
                        Copy link
                      </button>
                    </div>
                  )}
                  {shareCopied && <div style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, background: "#111", color: "#fff", fontSize: 11, fontWeight: 600, padding: "5px 12px", borderRadius: 8, whiteSpace: "nowrap", animation: "fadeIn 0.2s ease", zIndex: 201 }}>Link copied!</div>}
                </div>
              </div>
            )}
          </div>
        </div>

      </nav>

      <div style={{ width: "100%", padding: profileLoaded && !isCompareMode ? (isMobile ? "0 16px 80px" : "0 32px 80px") : isCompareMode ? (isMobile ? "16px 16px 80px" : "24px 32px 80px") : "0" }}>

        {/* ======= COMPARE MODE ======= */}
        {isCompareMode && (
          <div style={{ maxWidth: 900, margin: "0 auto", animation: "fadeIn 0.3s ease" }}>
            {/* Header */}
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <h2 style={{ fontSize: isMobile ? 18 : 22, fontWeight: 800, margin: "0 0 6px", color: "#111" }}>Compare Profiles</h2>
              <p style={{ fontSize: 13, color: "#999", margin: 0 }}>Compare two professionals side by side</p>
            </div>

            {/* Two input fields */}
            <div className="cmp-inputs" style={{ display: "flex", gap: 16, marginBottom: 24 }}>
              {/* Profile 1 */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#aaa", marginBottom: 8 }}>Profile 1</p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input type="text" value={profile1Input} onChange={e => setProfile1Input(e.target.value)}
                    placeholder="Paste Lokips profile URL..."
                    style={{ flex: 1, padding: "11px 14px", borderRadius: 10, border: profile1 ? "1px solid #10b981" : "1px solid #ddd", background: profile1 ? "rgba(16,185,129,0.03)" : "#fff", color: "#111", fontSize: 13, outline: "none", fontFamily: "inherit", minWidth: 0 }}
                  />
                  <button
                    onClick={() => { setProfile1Loading(true); loadProfile(profile1Input).then(d => { setProfile1(d); setProfile1Loading(false); }); }}
                    style={{ padding: "11px 14px", borderRadius: 10, background: "#111", color: "#fff", border: "none", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
                  >{profile1Loading ? "…" : "Load"}</button>
                </div>
                {profile1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, padding: "8px 12px", borderRadius: 8, background: "rgba(16,185,129,0.04)", border: "1px solid rgba(16,185,129,0.15)" }}>
                    <div style={{ width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg,#1D9BF0,#0A66C2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff", flexShrink: 0 }}>{profile1.name.charAt(0)}</div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, margin: 0, color: "#111" }}>{profile1.name}</p>
                      <p style={{ fontSize: 11, color: "#999", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>{profile1.role} · {profile1.company}</p>
                    </div>
                    <button
                      onClick={() => { setProfile1(null); setProfile1Input(""); }}
                      title="Clear and paste new URL"
                      style={{ width: 22, height: 22, borderRadius: "50%", border: "1px solid #ddd", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, padding: 0 }}
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                    </button>
                  </div>
                )}
              </div>

              {/* VS */}
              <div className="cmp-vs" style={{ display: "flex", alignItems: "center", flexShrink: 0, paddingTop: 26 }}>
                <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#f5f5f5", border: "1px solid #ddd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: "#999" }}>VS</div>
              </div>

              {/* Profile 2 */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#aaa", marginBottom: 8 }}>Profile 2</p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input type="text" value={profile2Input} onChange={e => setProfile2Input(e.target.value)}
                    placeholder="Paste Lokips profile URL..."
                    style={{ flex: 1, padding: "11px 14px", borderRadius: 10, border: profile2 ? "1px solid #8B5CF6" : "1px solid #ddd", background: profile2 ? "rgba(139,92,246,0.03)" : "#fff", color: "#111", fontSize: 13, outline: "none", fontFamily: "inherit", minWidth: 0 }}
                  />
                  <button
                    onClick={() => { setProfile2Loading(true); loadProfile(profile2Input).then(d => { setProfile2(d); setProfile2Loading(false); }); }}
                    style={{ padding: "11px 14px", borderRadius: 10, background: "#111", color: "#fff", border: "none", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
                  >{profile2Loading ? "…" : "Load"}</button>
                </div>
                {profile2 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, padding: "8px 12px", borderRadius: 8, background: "rgba(139,92,246,0.04)", border: "1px solid rgba(139,92,246,0.15)" }}>
                    <div style={{ width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg,#7C3AED,#5B21B6)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff", flexShrink: 0 }}>{profile2.name.charAt(0)}</div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, margin: 0, color: "#111" }}>{profile2.name}</p>
                      <p style={{ fontSize: 11, color: "#999", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>{profile2.role} · {profile2.company}</p>
                    </div>
                    <button
                      onClick={() => { setProfile2(null); setProfile2Input(""); }}
                      title="Clear and paste new URL"
                      style={{ width: 22, height: 22, borderRadius: "50%", border: "1px solid #ddd", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, padding: 0 }}
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Empty state */}
            {!profile1 && !profile2 && (
              <div style={{ textAlign: "center", padding: "60px 20px", opacity: 0.5 }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>⚖️</div>
                <p style={{ fontSize: 16, fontWeight: 700, margin: "0 0 6px", color: "#111" }}>Compare Two Professionals</p>
                <p style={{ fontSize: 13, color: "#999", margin: 0 }}>Paste Lokips profile URLs above to see a detailed side-by-side comparison</p>
              </div>
            )}

            {/* Partial state */}
            {((profile1 && !profile2) || (!profile1 && profile2)) && (
              <div style={{ textAlign: "center", padding: "40px 20px", opacity: 0.6 }}>
                <div style={{ fontSize: 30, marginBottom: 8 }}>👆</div>
                <p style={{ fontSize: 14, fontWeight: 700, margin: "0 0 4px", color: "#111" }}>One more to go</p>
                <p style={{ fontSize: 12, color: "#999", margin: 0 }}>Load the second profile to see the comparison</p>
              </div>
            )}

            {/* Full comparison results */}
            {profile1 && profile2 && (() => {
              // Helper: sum experience durations from exp array
              function totalExp(exp: typeof P.experience) {
                let months = 0;
                exp.forEach(e => {
                  const m = e.dur.match(/(\d+)\s*yr[s]?\s*(?:(\d+)\s*mo[s]?)?/);
                  const m2 = e.dur.match(/(\d+)\s*mo[s]?/);
                  if (m) { months += parseInt(m[1]) * 12 + (m[2] ? parseInt(m[2]) : 0); }
                  else if (m2) { months += parseInt(m2[1]); }
                });
                const yrs = Math.floor(months / 12);
                const mos = months % 12;
                if (yrs === 0) return `${mos} mos`;
                if (mos === 0) return `${yrs} yr${yrs > 1 ? "s" : ""}`;
                return `${yrs} yr${yrs > 1 ? "s" : ""} ${mos} mo${mos > 1 ? "s" : ""}`;
              }
              const COMPARE_SUGGESTIONS = [
                "What unique strengths does each professional bring?",
                "How would each contribute to an early-stage startup?",
                "What does each bring that the other doesn't?",
                "What role would each excel in at my company?",
              ];
              return (
              <div style={{ animation: "fadeIn 0.4s ease" }}>
                {/* Summary header cards */}
                <div style={{ display: "flex", gap: isMobile ? 8 : 16, marginBottom: 20, alignItems: "center" }}>
                  {/* P1 card */}
                  <div style={{ flex: 1, padding: isMobile ? "10px 10px" : "18px 20px", borderRadius: 16, background: "rgba(29,155,240,0.04)", border: "1px solid rgba(29,155,240,0.12)", textAlign: "center" }}>
                    <div style={{ width: isMobile ? 40 : 56, height: isMobile ? 40 : 56, borderRadius: "50%", background: "linear-gradient(135deg,#1D9BF0,#0A66C2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 16 : 22, fontWeight: 800, color: "#fff", margin: "0 auto 8px" }}>{profile1.name.charAt(0)}</div>
                    <p style={{ fontSize: isMobile ? 13 : 16, fontWeight: 800, margin: "0 0 2px", color: "#111", lineHeight: 1.2 }}>{isMobile ? profile1.name.split(" ")[0] : profile1.name}</p>
                    <p style={{ fontSize: isMobile ? 10 : 12, color: "#999", margin: "0 0 2px", lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>{profile1.role}</p>
                    {!isMobile && <p style={{ fontSize: 11, color: "#bbb", margin: 0 }}>{profile1.company}</p>}
                  </div>
                  {/* VS badge */}
                  <div style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
                    <div style={{ width: isMobile ? 28 : 38, height: isMobile ? 28 : 38, borderRadius: "50%", background: "#f5f5f5", border: "1px solid #e5e5e5", display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 9 : 12, fontWeight: 800, color: "#aaa" }}>VS</div>
                  </div>
                  {/* P2 card */}
                  <div style={{ flex: 1, padding: isMobile ? "10px 10px" : "18px 20px", borderRadius: 16, background: "rgba(124,58,237,0.04)", border: "1px solid rgba(124,58,237,0.12)", textAlign: "center" }}>
                    <div style={{ width: isMobile ? 40 : 56, height: isMobile ? 40 : 56, borderRadius: "50%", background: "linear-gradient(135deg,#7C3AED,#5B21B6)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 16 : 22, fontWeight: 800, color: "#fff", margin: "0 auto 8px" }}>{profile2.name.charAt(0)}</div>
                    <p style={{ fontSize: isMobile ? 13 : 16, fontWeight: 800, margin: "0 0 2px", color: "#111", lineHeight: 1.2 }}>{isMobile ? profile2.name.split(" ")[0] : profile2.name}</p>
                    <p style={{ fontSize: isMobile ? 10 : 12, color: "#999", margin: "0 0 2px", lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>{profile2.role}</p>
                    {!isMobile && <p style={{ fontSize: 11, color: "#bbb", margin: 0 }}>{profile2.company}</p>}
                  </div>
                </div>

                {/* Comparison rows table */}
                <div style={{ borderRadius: 16, border: "1px solid #e5e5e5", overflow: "hidden", marginBottom: 24 }}>
                  {/* Column header row — only on desktop */}
                  {!isMobile && (
                    <div style={{ display: "flex", alignItems: "center", padding: "8px 16px", background: "#f7f7f7", borderBottom: "1px solid #f0f0f0" }}>
                      <div style={{ flex: 1, textAlign: "center", fontSize: 11, fontWeight: 700, color: "#1D9BF0" }}>{profile1.name.split(" ")[0]}</div>
                      <div style={{ width: 130, flexShrink: 0 }} />
                      <div style={{ flex: 1, textAlign: "center", fontSize: 11, fontWeight: 700, color: "#7C3AED" }}>{profile2.name.split(" ")[0]}</div>
                    </div>
                  )}
                  {[
                    { label: "Current Role", p1: profile1.role, p2: profile2.role },
                    { label: "Company", p1: profile1.company, p2: profile2.company },
                    { label: "Experience", p1: totalExp(profile1.experience), p2: totalExp(profile2.experience) },
                    { label: "Companies", p1: profile1.experience.length + (profile1.experience.length === 1 ? " company" : " companies"), p2: profile2.experience.length + (profile2.experience.length === 1 ? " company" : " companies") },
                    { label: "Projects on Lokips", p1: profile1.projects.length + " projects", p2: profile2.projects.length + " projects" },
                    { label: "Education", p1: profile1.education[0]?.degree || "N/A", p2: profile2.education[0]?.degree || "N/A" },
                    { label: "Certifications", p1: profile1.certs.length + " certs", p2: profile2.certs.length + " certs" },
                    { label: "Location", p1: profile1.location, p2: profile2.location },
                  ].map((row, i, arr) => (
                    isMobile ? (
                      /* Mobile: label on top, then two values side-by-side */
                      <div key={i} style={{ padding: "10px 12px", borderBottom: i < arr.length - 1 ? "1px solid #f0f0f0" : "none", background: i % 2 === 0 ? "#fff" : "#fafafa" }}>
                        <div style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.2, color: "#bbb", textAlign: "center", marginBottom: 5 }}>{row.label}</div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <div style={{ flex: 1, textAlign: "center", fontSize: 12, fontWeight: 700, color: "#1D9BF0", lineHeight: 1.3, wordBreak: "break-word" as const }}>{row.p1}</div>
                          <div style={{ width: 1, background: "#f0f0f0", flexShrink: 0, alignSelf: "stretch" }} />
                          <div style={{ flex: 1, textAlign: "center", fontSize: 12, fontWeight: 700, color: "#7C3AED", lineHeight: 1.3, wordBreak: "break-word" as const }}>{row.p2}</div>
                        </div>
                      </div>
                    ) : (
                      /* Desktop: P1 | LABEL | P2 horizontal */
                      <div key={i} style={{ display: "flex", alignItems: "center", padding: "13px 16px", borderBottom: i < arr.length - 1 ? "1px solid #f0f0f0" : "none", background: i % 2 === 0 ? "#fff" : "#fafafa" }}>
                        <div style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: 700, color: "#1D9BF0" }}>{row.p1}</div>
                        <div style={{ width: 130, textAlign: "center", fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1, color: "#bbb", flexShrink: 0 }}>{row.label}</div>
                        <div style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: 700, color: "#7C3AED" }}>{row.p2}</div>
                      </div>
                    )
                  ))}
                </div>

                {/* Skills — rotating border pills, profile avatar + name header per column */}
                <div style={{ padding: isMobile ? 16 : 20, borderRadius: 16, border: "1px solid #e5e5e5", background: "#fff", marginBottom: 24 }}>
                  <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: 1.5, color: "#aaa", marginBottom: 20, textAlign: "center" }}>Skills</p>
                  <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 20 : 24 }}>
                    {/* Profile 1 skills */}
                    <div style={{ flex: 1 }}>
                      {/* Avatar + name */}
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginBottom: 12 }}>
                        <div style={{ width: 40, height: 40, borderRadius: "50%", background: "linear-gradient(135deg,#1D9BF0,#0A66C2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800, color: "#fff", boxShadow: "0 2px 8px rgba(29,155,240,0.25)" }}>{profile1.name.charAt(0)}</div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#1D9BF0" }}>{profile1.name.split(" ")[0]}</span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                        {profile1.topSkills.map((skill, si) => (
                          <div key={si} style={{ display: "inline-flex", padding: "5px 12px", background: "#fff", borderRadius: 999, border: "1px solid #ececec" }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: "#333", whiteSpace: "nowrap" as const }}>{skill}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    {/* Divider — horizontal on mobile, vertical on desktop */}
                    <div style={isMobile ? { height: 1, background: "#f0f0f0" } : { width: 1, background: "#f0f0f0", flexShrink: 0, alignSelf: "stretch" }} />
                    {/* Profile 2 skills */}
                    <div style={{ flex: 1 }}>
                      {/* Avatar + name */}
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginBottom: 12 }}>
                        <div style={{ width: 40, height: 40, borderRadius: "50%", background: "linear-gradient(135deg,#7C3AED,#5B21B6)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800, color: "#fff", boxShadow: "0 2px 8px rgba(124,58,237,0.25)" }}>{profile2.name.charAt(0)}</div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#7C3AED" }}>{profile2.name.split(" ")[0]}</span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                        {profile2.topSkills.map((skill, si) => (
                          <div key={si} style={{ display: "inline-flex", padding: "5px 12px", background: "#fff", borderRadius: 999, border: "1px solid #ececec" }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: "#333", whiteSpace: "nowrap" as const }}>{skill}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Jaggu AI — exact same design as normal profile, compare-specific questions */}
                <div data-no-print style={{ maxWidth: 600, margin: "0 auto 32px", display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
                    <img src={jagguAiLogo} alt="Jaggu AI" style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover" }} />
                    <span style={{ fontSize: 16, fontWeight: 700, color: "#111", letterSpacing: -0.3 }}>Jaggu AI</span>
                  </div>
                  <p style={{ fontSize: 12, color: "#888", textAlign: "center", marginBottom: 20, lineHeight: 1.5 }}>Ask Jaggu AI to compare these two professionals</p>

                  {/* Chat bar */}
                  <div style={{ width: "100%", padding: "8px 12px", background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, display: "flex", alignItems: "center", gap: 10 }}>
                    <img src={jagguAiLogo} alt="Jaggu AI" style={{ width: 26, height: 26, borderRadius: 6, objectFit: "cover", flexShrink: 0 }} />
                    {activeQuery ? (
                      <>
                        <span style={{ flex: 1, fontSize: 13, color: "#111", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>{activeQuery}</span>
                        <button onClick={() => { clearQuery(); setChatInput(""); }} style={{ width: 22, height: 22, borderRadius: "50%", border: "1px solid #ddd", background: "#f5f5f5", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                        </button>
                      </>
                    ) : (
                      <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", minWidth: 0 }}>
                        {/* Ghost Typer placeholder — same as normal profile Jaggu AI */}
                        {!chatFocused && !compareAiInput && (
                          <span style={{ position: "absolute", left: 0, top: "50%", transform: "translateY(-50%)", pointerEvents: "none", fontSize: 13, lineHeight: 1 }}>
                            <Typer />
                          </span>
                        )}
                        <input
                          type="text"
                          value={compareAiInput}
                          onChange={e => setCompareAiInput(e.target.value)}
                          onFocus={() => setChatFocused(true)}
                          onBlur={() => setChatFocused(false)}
                          onKeyDown={e => { if (e.key === "Enter" && compareAiInput.trim()) { askQuestion(compareAiInput.trim()); setCompareAiInput(""); } }}
                          placeholder=""
                          style={{ width: "100%", border: "none", outline: "none", background: "transparent", fontSize: 13, color: "#111", fontFamily: "inherit" }}
                        />
                      </div>
                    )}
                    {!activeQuery && !compareAiInput.trim() && (
                      <button
                        onClick={toggleMic}
                        title={isListening ? "Stop listening" : "Speak"}
                        style={{
                          width: 30, height: 30, borderRadius: "50%", border: "none", flexShrink: 0, cursor: "pointer",
                          background: isListening ? "#ef4444" : "#f0f0f0",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          transition: "background 0.2s",
                          animation: isListening ? "micPulse 1.2s ease-in-out infinite" : "none",
                        }}>
                        {isListening ? (
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="#fff"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>
                        ) : (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="9" y="2" width="6" height="11" rx="3"/>
                            <path d="M5 10a7 7 0 0014 0"/>
                            <line x1="12" y1="19" x2="12" y2="23"/>
                            <line x1="8" y1="23" x2="16" y2="23"/>
                          </svg>
                        )}
                      </button>
                    )}
                    {!activeQuery && compareAiInput.trim() && (
                      <button onClick={() => { askQuestion(compareAiInput.trim()); setCompareAiInput(""); }} style={{ width: 28, height: 28, borderRadius: 8, border: "none", background: "#111", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                      </button>
                    )}
                  </div>

                  {/* AI reply card */}
                  {(displayedReply || isTyping) && (
                    <div style={{ width: "100%", marginTop: 12, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, overflow: "hidden", animation: "fadeIn 0.3s ease" }}>
                      <div style={{ padding: "14px 20px 12px", borderBottom: "1px solid #f0f0f0", display: "flex", alignItems: "center", gap: 8 }}>
                        <img src={jagguAiLogo} alt="Jaggu AI" style={{ width: 22, height: 22, borderRadius: 6, objectFit: "cover" }} />
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#111" }}>Jaggu AI</span>
                        {isTyping && <span style={{ marginLeft: 4, fontSize: 10, color: "#aaa" }}>analysing…</span>}
                      </div>
                      <div style={{ padding: "16px 20px 8px" }}>
                        <div style={{ fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" }}>
                          {renderReply(displayedReply)}
                          {isTyping && <span className="zc-cursor" />}
                        </div>
                      </div>
                      {replyDone && (
                        <div ref={replyRef} style={{ padding: "10px 20px 14px", display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid #f0f0f0", animation: "fadeIn 0.3s ease", flexWrap: "wrap" as const }}>
                          <button onClick={copyReply} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 8, border: "1px solid #e5e5e5", background: "#f8f8f8", fontSize: 11, fontWeight: 600, color: copied ? "#10b981" : "#888", cursor: "pointer" }}>
                            {copied ? <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg> Copied</> : <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg> Copy</>}
                          </button>
                          <button onClick={() => setLiked(liked === "up" ? null : "up")} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 8, border: `1px solid ${liked === "up" ? "rgba(16,185,129,0.4)" : "#e5e5e5"}`, background: liked === "up" ? "rgba(16,185,129,0.08)" : "#f8f8f8", fontSize: 11, fontWeight: 600, color: liked === "up" ? "#10b981" : "#888", cursor: "pointer" }}>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill={liked === "up" ? "#10b981" : "none"} stroke={liked === "up" ? "#10b981" : "#888"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" /><path d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" /></svg>
                            Helpful
                          </button>
                          <button onClick={() => setLiked(liked === "down" ? null : "down")} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 8, border: `1px solid ${liked === "down" ? "rgba(239,68,68,0.4)" : "#e5e5e5"}`, background: liked === "down" ? "rgba(239,68,68,0.08)" : "#f8f8f8", fontSize: 11, fontWeight: 600, color: liked === "down" ? "#ef4444" : "#888", cursor: "pointer" }}>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill={liked === "down" ? "#ef4444" : "none"} stroke={liked === "down" ? "#ef4444" : "#888"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 15v4a3 3 0 003 3l4-9V2H5.72a2 2 0 00-2 1.7l-1.38 9a2 2 0 002 2.3H10z" /><path d="M17 2h2.67A2.31 2.31 0 0122 4v7a2.31 2.31 0 01-2.33 2H17" /></svg>
                            Not helpful
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Compare suggestion chips */}
                  {!activeQuery && (
                    <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                      {COMPARE_SUGGESTIONS.map((s, i) => (
                        <button key={i} onClick={() => askQuestion(s)}
                          style={{ padding: "5px 12px", borderRadius: 999, border: "1px solid #d0d0d0", fontSize: isMobile ? 11 : 10, fontWeight: 500, color: "#555", background: "#fff", cursor: "pointer", transition: "all 0.15s", width: isMobile ? "100%" : "auto", textAlign: isMobile ? "left" : "center" as const }}
                          onMouseEnter={e => { const b = e.currentTarget as HTMLButtonElement; b.style.borderColor = "#111"; b.style.background = "rgba(0,0,0,0.04)"; b.style.color = "#111"; }}
                          onMouseLeave={e => { const b = e.currentTarget as HTMLButtonElement; b.style.borderColor = "#d0d0d0"; b.style.background = "#fff"; b.style.color = "#555"; }}>
                          → {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

              </div>
              );
            })()}
          </div>
        )}

        {/* ======= END COMPARE MODE ======= */}

        {/* LOADING — deep link from the main app (corporateview.lokips.com/{username})
            resolving, before profileLoaded flips true. Takes priority over the
            landing search page so a direct link doesn't flash it first. */}
        {profileStatus === "loading" && (
          <div style={{ minHeight: "calc(100vh - 57px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
            <div style={{ width: 32, height: 32, borderRadius: "50%", border: "3px solid #e5e5e5", borderTopColor: "#111", animation: "spinBorder 0.8s linear infinite" }} />
            <span style={{ fontSize: 13, color: "#999" }}>Loading profile…</span>
          </div>
        )}

        {/* LANDING PAGE — shown when no profile loaded */}
        {profileStatus !== "loading" && !profileLoaded && (
          <div style={{ minHeight: "calc(100vh - 57px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 20px" }}>
            {/* Logo + branding */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <img src={LOGO_URL} alt="Lokips" style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} />
              <span style={{ fontSize: isMobile ? 20 : 26, fontWeight: 700, color: "#111", letterSpacing: -0.5 }}>corporateview<span style={{ color: "#555", fontWeight: 500 }}>.lokips</span></span>
            </div>
            <p style={{ fontSize: 14, color: "#999", marginBottom: 32, textAlign: "center", lineHeight: 1.6, maxWidth: 380 }}>
              Enter magic link to view corporate view.
            </p>

            {/* Google-style cylindrical search bar */}
            <div style={{
              width: "100%", maxWidth: 580,
              display: "flex", alignItems: "center",
              background: "#fff",
              border: "1.5px solid #ddd",
              borderRadius: 999,
              padding: isMobile ? "10px 12px 10px 20px" : "13px 14px 13px 28px",
              boxShadow: "0 2px 16px rgba(0,0,0,0.08)",
              gap: 10,
            }}>
              {/* Search icon */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#bbb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
              </svg>

              <input
                type="text"
                value={searchUrl}
                onChange={e => setSearchUrl(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && searchUrl.trim()) submitSearch(); }}
                placeholder="Enter magic link to view corporate view"
                style={{
                  flex: 1, border: "none", outline: "none",
                  fontSize: isMobile ? 14 : 15, color: "#111",
                  background: "transparent", fontFamily: "inherit",
                  minWidth: 0,
                }}
              />

              {/* Clear input button — shown when text present */}
              {searchUrl && (
                <button onClick={() => { setSearchUrl(""); setSearchError(""); }} style={{ background: "none", border: "none", cursor: "pointer", padding: "2px 4px", display: "flex", alignItems: "center", flexShrink: 0 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#bbb" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
              )}

              {/* View button — shown when text present. The dedicated loading
                  screen above takes over once submitSearch() kicks off a
                  fetch, so this block (only ever rendered while
                  profileStatus !== "loading") never needs its own spinner
                  state. */}
              {searchUrl.trim() && (
                <button
                  onClick={submitSearch}
                  style={{ padding: isMobile ? "7px 14px" : "8px 22px", borderRadius: 999, background: "#111", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer", flexShrink: 0, letterSpacing: 0.3 }}>
                  View
                </button>
              )}
            </div>

            {/* Search error — invalid link or profile not found */}
            {(searchError || profileStatus === "not-found") && (
              <p style={{ marginTop: 14, fontSize: 12, color: "#dc2626", textAlign: "center", maxWidth: 500 }}>
                {searchError || "No Lokips profile found for that link."}
              </p>
            )}
          </div>
        )}

        {profileLoaded && !isCompareMode && (<>

        {/* ✕ Clear button — top right of profile result */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
          <button
            onClick={() => showLanding("push")}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 999, border: "1px solid #ddd", background: "#fff", fontSize: 12, fontWeight: 600, color: "#555", cursor: "pointer" }}
            title="Clear and search again"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            {!isMobile && "Clear"}
          </button>
        </div>

        {/* PROFILE HEADER */}
        <div style={{ marginTop: 0, borderRadius: 16, border: "1px solid #e5e5e5", overflow: "hidden", background: "#fff" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: isMobile ? "24px 16px 28px" : "32px 24px 40px" }}>

            {/* Avatar with status ring. Deliberately NOT a link: Corporate View is
                the professional record on its own terms, not a funnel to Lokips. */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ position: "relative", display: "inline-flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{
                  width: isMobile ? 88 : 112, height: isMobile ? 88 : 112, borderRadius: "50%",
                  background: "#0f1419",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: isMobile ? 34 : 44, fontWeight: 800, color: "#fff",
                  boxShadow: "0 4px 24px rgba(0,0,0,0.15)",
                  outline: P.openStatus ? `3px solid ${ringColor}` : "none",
                  outlineOffset: 3,
                  overflow: "hidden",
                }}>
                  {P.avatar
                    ? <img src={P.avatar} alt={P.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    : P.name[0]
                  }
                </div>
                {statusLabel && (
                  <div style={{ marginTop: 10, padding: "4px 14px", borderRadius: 999, background: statusBg, color: "#fff", fontSize: 11, fontWeight: 700, letterSpacing: 0.3, whiteSpace: "nowrap" }}>
                    {statusLabel}
                  </div>
                )}
              </div>

              <h1 style={{ marginTop: 14, fontSize: isMobile ? 20 : 24, fontWeight: 700, letterSpacing: -0.5, color: "#111", textAlign: "center" }}>
                {P.name}
                {P.isVerified && <VerifiedTick userType={P.userType} />}
                {(P.subscriptionTier === "portfolio" || P.subscriptionTier === "bureaucrat") && (
                  <SubscriptionBadge tier={P.subscriptionTier} />
                )}
              </h1>
            </div>
            <p style={{ marginTop: 2, fontSize: 12, color: "#999" }}>{P.location}</p>

            {/* Existing Stats row */}
            <div style={{ marginTop: isMobile ? 20 : 24, display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 16 : 48, flexWrap: "wrap", justifyContent: "center", alignItems: isMobile ? "center" : "stretch", width: "100%" }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 2, color: "#999", fontWeight: 600 }}>Current Status</div>
                <div style={{ marginTop: 6, fontSize: 14, fontWeight: 600, color: "#111" }}>{P.openStatus === "hiring" ? "Hiring" : "Currently Working"}</div>
                <div style={{ marginTop: 4, fontSize: 12, color: "#777" }}>{P.role} @ {P.company}</div>
              </div>
              {!isMobile && <div style={{ width: 1, background: "#e5e5e5", alignSelf: "stretch" }} />}
              {isMobile && <div style={{ width: 48, height: 1, background: "#e5e5e5" }} />}
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 2, color: "#999", fontWeight: 600 }}>Industry</div>
                <div style={{ marginTop: 6, fontSize: 14, fontWeight: 600, color: "#111" }}>{P.industry}</div>
              </div>
            </div>

            {/* Top skills pills */}
            <div style={{ marginTop: 14, display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
              {P.topSkills.map((skill, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "3px 10px", borderRadius: 999, background: "#fff", border: "1px solid #ececec", color: "#333", fontSize: 11, fontWeight: 500 }}>{skill}</span>
              ))}
            </div>


          </div>
        </div>





        {/* @section: jaggu-ai-single-profile */}
        <div data-no-print style={{ marginTop: 8, maxWidth: 600, margin: "8px auto 0", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
            <img src={jagguAiLogo} alt="Jaggu AI" style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover" }} />
            <span style={{ fontSize: 16, fontWeight: 700, color: "#111", letterSpacing: -0.3 }}>Jaggu AI</span>
          </div>
          <p style={{ fontSize: 12, color: "#888", textAlign: "center", marginBottom: 20, lineHeight: 1.5 }}>Ask Jaggu AI about this professional's strengths, experience, and background</p>

          {/* Chat bar */}
          <div style={{ width: "100%", padding: "8px 12px", background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, display: "flex", alignItems: "center", gap: 10 }}>
            <img src={jagguAiLogo} alt="Jaggu AI" style={{ width: 26, height: 26, borderRadius: 6, objectFit: "cover", flexShrink: 0 }} />
            {activeQuery ? (
              <>
                <span style={{ flex: 1, fontSize: 13, color: "#111", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeQuery}</span>
                <button onClick={() => { clearQuery(); setChatInput(""); }} style={{ width: 22, height: 22, borderRadius: "50%", border: "1px solid #ddd", background: "#f5f5f5", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                </button>
              </>
            ) : (
              <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", minWidth: 0 }}>
                {/* Ghost Typer placeholder — hidden on focus or when user has typed */}
                {!chatFocused && !chatInput && (
                  <span style={{ position: "absolute", left: 0, top: "50%", transform: "translateY(-50%)", pointerEvents: "none", fontSize: 13, lineHeight: 1 }}>
                    <Typer />
                  </span>
                )}
                <input
                  type="text"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onFocus={() => setChatFocused(true)}
                  onBlur={() => setChatFocused(false)}
                  onKeyDown={e => { if (e.key === "Enter" && chatInput.trim()) { askQuestion(chatInput.trim()); setChatInput(""); } }}
                  placeholder=""
                  style={{ width: "100%", border: "none", outline: "none", background: "transparent", fontSize: 13, color: "#111", fontFamily: "inherit" }}
                />
              </div>
            )}
            {!activeQuery && !chatInput.trim() && (
              <button
                onClick={toggleMic}
                title={isListening ? "Stop listening" : "Speak"}
                style={{
                  width: 30, height: 30, borderRadius: "50%", border: "none", flexShrink: 0, cursor: "pointer",
                  background: isListening ? "#ef4444" : "#f0f0f0",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  transition: "background 0.2s",
                  animation: isListening ? "micPulse 1.2s ease-in-out infinite" : "none",
                }}>
                {isListening ? (
                  /* Stop icon when recording */
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="#fff"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>
                ) : (
                  /* Mic icon when idle */
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="2" width="6" height="11" rx="3"/>
                    <path d="M5 10a7 7 0 0014 0"/>
                    <line x1="12" y1="19" x2="12" y2="23"/>
                    <line x1="8" y1="23" x2="16" y2="23"/>
                  </svg>
                )}
              </button>
            )}
            {!activeQuery && chatInput.trim() && (
              <button onClick={() => { askQuestion(chatInput.trim()); setChatInput(""); }} style={{ width: 28, height: 28, borderRadius: 8, border: "none", background: "#111", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
              </button>
            )}
          </div>

          {/* AI reply card — light theme */}
          {(displayedReply || isTyping) && (
            <div style={{ width: "100%", marginTop: 12, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, overflow: "hidden", animation: "fadeIn 0.3s ease" }}>
              <div style={{ padding: "14px 20px 12px", borderBottom: "1px solid #f0f0f0", display: "flex", alignItems: "center", gap: 8 }}>
                <img src={jagguAiLogo} alt="Jaggu AI" style={{ width: 22, height: 22, borderRadius: 6, objectFit: "cover" }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: "#111" }}>Jaggu AI</span>
                {isTyping && <span style={{ marginLeft: 4, fontSize: 10, color: "#aaa" }}>analysing…</span>}
              </div>
              <div style={{ padding: "16px 20px 8px" }}>
                <div style={{ fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" }}>
                  {renderReply(displayedReply)}
                  {isTyping && <span className="zc-cursor" />}
                </div>
              </div>

              {/* Action bar — shown after reply is done */}
              {replyDone && (
                <div ref={replyRef} style={{ padding: "10px 20px 14px", display: "flex", alignItems: "center", gap: 8, borderTop: "1px solid #f0f0f0", animation: "fadeIn 0.3s ease", flexWrap: "wrap" }}>
                  {/* Copy */}
                  <button onClick={copyReply} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 8, border: "1px solid #e5e5e5", background: "#f8f8f8", fontSize: 11, fontWeight: 600, color: copied ? "#10b981" : "#888", cursor: "pointer" }}>
                    {copied
                      ? <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg> Copied</>
                      : <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg> Copy</>}
                  </button>
                  {/* Like */}
                  <button onClick={() => setLiked(liked === "up" ? null : "up")} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 8, border: `1px solid ${liked === "up" ? "rgba(16,185,129,0.4)" : "#e5e5e5"}`, background: liked === "up" ? "rgba(16,185,129,0.08)" : "#f8f8f8", fontSize: 11, fontWeight: 600, color: liked === "up" ? "#10b981" : "#888", cursor: "pointer" }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill={liked === "up" ? "#10b981" : "none"} stroke={liked === "up" ? "#10b981" : "#888"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" /><path d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" /></svg>
                    Helpful
                  </button>
                  {/* Dislike */}
                  <button onClick={() => setLiked(liked === "down" ? null : "down")} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 8, border: `1px solid ${liked === "down" ? "rgba(239,68,68,0.4)" : "#e5e5e5"}`, background: liked === "down" ? "rgba(239,68,68,0.08)" : "#f8f8f8", fontSize: 11, fontWeight: 600, color: liked === "down" ? "#ef4444" : "#888", cursor: "pointer" }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill={liked === "down" ? "#ef4444" : "none"} stroke={liked === "down" ? "#ef4444" : "#888"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 15v4a3 3 0 003 3l4-9V2H5.72a2 2 0 00-2 1.7l-1.38 9a2 2 0 002 2.3H10z" /><path d="M17 2h2.67A2.31 2.31 0 0122 4v7a2.31 2.31 0 01-2.33 2H17" /></svg>
                    Not helpful
                  </button>
                </div>
              )}
            </div>
          )}

          {/* IMPROVEMENT 3: Suggestion chips with → arrow prefix + hover improvements */}
          {!activeQuery && (
            <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
              {CHAT_SUGGESTIONS.map((s, i) => (
                <button key={i} onClick={() => askQuestion(s)}
                  style={{ padding: "5px 12px", borderRadius: 999, border: "1px solid #d0d0d0", fontSize: isMobile ? 11 : 10, fontWeight: 500, color: "#555", background: "#fff", cursor: "pointer", transition: "all 0.15s", width: isMobile ? "100%" : "auto", textAlign: isMobile ? "left" : "center" }}
                  onMouseEnter={e => { const b = e.currentTarget as HTMLButtonElement; b.style.borderColor = "#111"; b.style.background = "rgba(0,0,0,0.04)"; b.style.color = "#111"; }}
                  onMouseLeave={e => { const b = e.currentTarget as HTMLButtonElement; b.style.borderColor = "#d0d0d0"; b.style.background = "#fff"; b.style.color = "#555"; }}>
                  → {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* IMPROVEMENT 9: Tabs with corp-tabs className + scrollbarWidth none */}
        <div className="corp-tabs" style={{ marginTop: 32, display: "flex", gap: 4, borderBottom: "1px solid #ddd", overflowX: "auto", WebkitOverflowScrolling: "touch" as React.CSSProperties["WebkitOverflowScrolling"], scrollbarWidth: "none" as React.CSSProperties["scrollbarWidth"] }}>
          {tabs.map((t) => <button key={t} onClick={() => setTab(t)} style={{ padding: isMobile ? "10px 12px" : "12px 16px", fontSize: isMobile ? 12 : 13, fontWeight: 500, textTransform: "capitalize", color: tab === t ? "#111" : "#999", borderBottom: tab === t ? "2px solid #111" : "2px solid transparent", background: "none", cursor: "pointer", whiteSpace: "nowrap" }}>{t}</button>)}
        </div>

        {/* CONTENT */}
        <div key={tab} style={{ marginTop: 24, animation: "tabFadeIn 0.3s ease" }}>

          {/* EXPERIENCE — Card Grid + Detail View */}
          {tab === "experience" && (
            selectedExp ? (
              <ExperienceDetailView exp={selectedExp} onBack={() => setSelectedExp(null)} isMobile={isMobile} isCurrent={selectedExp === P.experience[0]} />
            ) : (
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, 1fr)", gap: isMobile ? 16 : 24 }}>
              {P.experience.map((e, i) => (
                <div
                  key={i}
                  onClick={() => setSelectedExp(e)}
                  style={{
                    background: "#fff",
                    border: "1.5px solid #ebebeb",
                    borderRadius: 24,
                    padding: isMobile ? "22px 20px" : "28px 28px 24px",
                    cursor: "pointer",
                    transition: "box-shadow 0.22s ease, transform 0.22s ease, border-color 0.22s ease",
                    position: "relative",
                    overflow: "hidden",
                    boxShadow: "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)",
                  }}
                  onMouseEnter={e2 => {
                    const d = e2.currentTarget as HTMLDivElement;
                    d.style.boxShadow = "0 16px 48px rgba(0,0,0,0.13), 0 4px 12px rgba(0,0,0,0.06)";
                    d.style.transform = "translateY(-4px) scale(1.01)";
                    d.style.borderColor = "#c8c8c8";
                  }}
                  onMouseLeave={e2 => {
                    const d = e2.currentTarget as HTMLDivElement;
                    d.style.boxShadow = "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)";
                    d.style.transform = "translateY(0) scale(1)";
                    d.style.borderColor = "#ebebeb";
                  }}
                >
                  {/* Current badge */}
                  {i === 0 && (
                    <div style={{ position: "absolute", top: 18, right: 18, padding: "3px 10px", borderRadius: 999, background: "rgba(29,155,240,0.09)", border: "1px solid rgba(29,155,240,0.28)", fontSize: 9, fontWeight: 700, color: "#1D9BF0", letterSpacing: 0.6 }}>
                      CURRENT
                    </div>
                  )}

                  {/* Logo + role/company block */}
                  <div style={{ display: "flex", alignItems: "flex-start", gap: isMobile ? 16 : 20, marginBottom: 20 }}>
                    {/* Large prominent circular logo */}
                    <div style={{ width: isMobile ? 68 : 80, height: isMobile ? 68 : 80, borderRadius: "50%", overflow: "hidden", border: "2px solid #f0f0f0", background: "#fafafa", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px rgba(0,0,0,0.09), 0 1px 4px rgba(0,0,0,0.05)" }}>
                      <CompanyLogo companyName={e.company} fallbackLetter={e.letter} size={isMobile ? 68 : 80} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
                      {/* Role — dominant */}
                      <div style={{ fontSize: isMobile ? 16 : 18, fontWeight: 900, color: "#0a0a0a", lineHeight: 1.2, letterSpacing: -0.4, paddingRight: i === 0 ? 64 : 0, marginBottom: 6 }}>{e.role}</div>
                      {/* Company — clearly secondary */}
                      <div style={{ fontSize: isMobile ? 12 : 13, color: "#888", fontWeight: 500, letterSpacing: 0.1 }}>{e.company}</div>
                    </div>
                  </div>

                  {/* Divider */}
                  <div style={{ height: 1, background: "linear-gradient(to right, #f0f0f0, #fafafa)", marginBottom: 16 }} />

                  {/* Timeline row */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#c0c0c0" strokeWidth="2" strokeLinecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                      <span style={{ fontSize: 11, color: "#888", fontWeight: 500 }}>{e.period}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 10, color: "#999", background: "#f5f5f5", padding: "3px 9px", borderRadius: 8, fontWeight: 600 }}>{e.dur}</span>
                      <span style={{ color: "#ddd", fontSize: 11 }}>·</span>
                      <span style={{ fontSize: 11, color: "#bbb" }}>{e.loc}</span>
                    </div>
                  </div>

                  {/* View details — elegant bottom strip */}
                  <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid #f5f5f5", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: "#bbb", letterSpacing: 0.3 }}>View full details</span>
                    <div style={{ width: 26, height: 26, borderRadius: "50%", background: "#f5f5f5", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#999" strokeWidth="2.5" strokeLinecap="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            )
          )}

          {/* EDUCATION — Card Grid */}
          {tab === "education" && (
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, 1fr)", gap: isMobile ? 16 : 24 }}>
              {P.education.map((e, i) => (
                <div
                  key={i}
                  style={{
                    background: "#fff",
                    border: "1.5px solid #ebebeb",
                    borderRadius: 24,
                    padding: isMobile ? "22px 20px" : "28px 28px 24px",
                    transition: "box-shadow 0.22s ease, border-color 0.22s ease",
                    position: "relative",
                    boxShadow: "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)",
                  }}
                  onMouseEnter={ev => { const d = ev.currentTarget as HTMLDivElement; d.style.boxShadow = "0 6px 20px rgba(0,0,0,0.08)"; d.style.borderColor = "#d8d8d8"; }}
                  onMouseLeave={ev => { const d = ev.currentTarget as HTMLDivElement; d.style.boxShadow = "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)"; d.style.borderColor = "#ebebeb"; }}
                >
                  {/* Current badge — shown when no endDate */}
                  {!(e as any).endDate && (
                    <div style={{ position: "absolute", top: 18, right: 18, padding: "3px 10px", borderRadius: 999, background: "rgba(29,155,240,0.09)", border: "1px solid rgba(29,155,240,0.28)", fontSize: 9, fontWeight: 700, color: "#1D9BF0", letterSpacing: 0.6 }}>
                      CURRENT
                    </div>
                  )}

                  {/* Logo + degree/school block */}
                  <div style={{ display: "flex", alignItems: "flex-start", gap: isMobile ? 16 : 20, marginBottom: 20 }}>
                    {/* Large prominent circular logo */}
                    <div style={{ width: isMobile ? 68 : 80, height: isMobile ? 68 : 80, borderRadius: "50%", overflow: "hidden", border: "2px solid #f0f0f0", background: "#fafafa", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px rgba(0,0,0,0.09), 0 1px 4px rgba(0,0,0,0.05)" }}>
                      <UniLogo name={e.school} size={isMobile ? 68 : 80} fallback={e.letter} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
                      {/* Degree — dominant */}
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                        <span style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, color: "#0a0a0a", lineHeight: 1.2, letterSpacing: -0.3 }}>{e.degree}</span>
                        {e.verified && (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        )}
                      </div>
                      {/* School — clearly secondary */}
                      <div style={{ fontSize: isMobile ? 12 : 13, color: "#888", fontWeight: 500, letterSpacing: 0.1 }}>{e.school}</div>
                    </div>
                  </div>

                  {/* Divider */}
                  <div style={{ height: 1, background: "linear-gradient(to right, #f0f0f0, #fafafa)", marginBottom: 16 }} />

                  {/* Period + location */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: e.activities ? 14 : 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#c0c0c0" strokeWidth="2" strokeLinecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                      <span style={{ fontSize: 11, color: "#888", fontWeight: 500 }}>{e.period}</span>
                    </div>
                    {e.loc && <span style={{ fontSize: 11, color: "#bbb" }}>{e.loc}</span>}
                  </div>

                  {/* Activities */}
                  {e.activities && (
                    <div style={{ fontSize: 11, color: "#999", lineHeight: 1.75, paddingTop: 12, borderTop: "1px dashed #f0f0f0", marginTop: 12 }}>
                      {e.activities}
                    </div>
                  )}

                  {/* Verified label */}
                  {e.verified && (
                    <div style={{ marginTop: 16, display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 11px", background: "rgba(16,185,129,0.06)", borderRadius: 999, border: "1px solid rgba(16,185,129,0.15)" }}>
                      <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#10b981", display: "inline-block" }} />
                      <span style={{ fontSize: 10, fontWeight: 500, color: "#10b981" }}>Verified by Lokips</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* CERTIFICATIONS */}
          {tab === "certifications" && <div>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,1fr)", gap: 16 }}>
              {P.certs.map((c, i) => <Box key={i} style={{ padding: isMobile ? 16 : 24 }}>
                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ width: 48, height: 48, borderRadius: 12, background: "#f4f4f4", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden" }}>
                    <CompanyLogo companyName={c.issuer} fallbackLetter={c.letter} size={48} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.4, color: "#111" }}>{c.name}</div>
                    <div style={{ fontSize: 12, color: "#888", marginTop: 4 }}>{c.issuer}</div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 11, color: "#999" }}>{c.date}</span>
                        {c.verified && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 500, color: "#10b981" }}><Badge /> Verified</span>}
                      </div>
                      <button onClick={() => setViewCert(c)} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: "#111", background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 8 }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#f5f5f5"; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "none"; }}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        View
                      </button>
                    </div>
                  </div>
                </div>
                <a href={c.pdfUrl} target="_blank" rel="noopener noreferrer" style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", background: "#f8f8f8", borderRadius: 8, border: "1px solid #eee", textDecoration: "none", cursor: "pointer" }}
                  onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = "#f0f0f0"; (e.currentTarget as HTMLAnchorElement).style.borderColor = "#d0d0d0"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = "#f8f8f8"; (e.currentTarget as HTMLAnchorElement).style.borderColor = "#eee"; }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#e74c3c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6" /><path d="M9 13h6M9 17h6M9 9h1" /></svg>
                  <span style={{ fontSize: 10, color: "#666", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name.split(" ").slice(0, 3).join("_")}_Certificate.pdf</span>
                  <span style={{ marginLeft: "auto", fontSize: 9, background: "#ffe4e4", padding: "1px 6px", borderRadius: 4, fontWeight: 600, color: "#e74c3c", flexShrink: 0 }}>PDF</span>
                </a>
              </Box>)}
            </div>
          </div>}

          {/* SKILLS — original circular icon grid */}
          {tab === "skills" && <Box style={{ padding: isMobile ? 16 : 24 }}>
            <div style={{ marginBottom: 20 }}>
              <h3 style={{ fontSize: 18, fontWeight: 700, color: "#111" }}>Skill Proficiency</h3>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(4,1fr)" : "repeat(5,1fr)", gap: isMobile ? 16 : 20 }}>
              {P.skills.map((s, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                  <div style={{ width: isMobile ? 60 : 72, height: isMobile ? 60 : 72, borderRadius: "50%", background: "#fff", border: "1px solid #ececec", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {s.logo
                        ? <img className="img-fade" src={s.logo} alt={s.name} width={isMobile ? 30 : 36} height={isMobile ? 30 : 36} style={{ objectFit: "contain" }} onError={(e) => { const t = e.target as HTMLImageElement; t.style.display = "none"; if (t.parentElement) t.parentElement.innerHTML = `<span style="font-size:${isMobile ? 18 : 22}px;font-weight:700;color:#555">${s.name[0]}</span>`; }} />
                        : <span style={{ fontSize: isMobile ? 18 : 22, fontWeight: 700, color: "#555" }}>{s.name[0]}</span>
                      }
                    </div>
                  <span style={{ fontSize: isMobile ? 10 : 11, fontWeight: 500, color: "#374151", textAlign: "center", lineHeight: 1.3 }}>{s.name}</span>
                </div>
              ))}
            </div>
          </Box>}

          {/* PROJECTS */}
          {tab === "projects" && (
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: isMobile ? 16 : 20 }}>
              {P.projects.map((p, i) => {
                const proj = p as any;
                return (
                  <div
                    key={i}
                    onClick={() => { if (proj.lokipsUrl) window.open(proj.lokipsUrl, "_blank", "noopener"); }}
                    style={{ background: "#fff", border: "1.5px solid #ebebeb", borderRadius: 20, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)", transition: "box-shadow 0.2s ease, transform 0.2s ease, border-color 0.2s ease", cursor: proj.lokipsUrl ? "pointer" : "default" }}
                    onMouseEnter={ev => { const d = ev.currentTarget as HTMLDivElement; d.style.boxShadow = "0 12px 36px rgba(0,0,0,0.11)"; d.style.transform = "translateY(-3px)"; d.style.borderColor = "#c8c8c8"; }}
                    onMouseLeave={ev => { const d = ev.currentTarget as HTMLDivElement; d.style.boxShadow = "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)"; d.style.transform = "translateY(0)"; d.style.borderColor = "#ebebeb"; }}
                  >
                    {/* Banner / image area */}
                    <div style={{ width: "100%", height: 108, background: proj.image ? "transparent" : "#f5f5f5", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden", position: "relative" }}>
                      {proj.image ? (
                        <img src={proj.image} alt={proj.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <>
                          {/* Neutral placeholder: project initial on a light tile */}
                          <div style={{ position: "absolute", inset: 0, background: "#f5f5f5" }} />
                          <div style={{ width: 52, height: 52, borderRadius: 12, background: "#fff", border: "1px solid #e5e5e5", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
                            <span style={{ fontSize: 22, fontWeight: 800, color: "#999", letterSpacing: -1 }}>{proj.name[0]}</span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Card body */}
                    <div style={{ padding: isMobile ? "16px" : "18px 20px", display: "flex", flexDirection: "column", flex: 1 }}>
                      {/* Project name */}
                      <div style={{ fontSize: isMobile ? 15 : 16, fontWeight: 800, color: "#0a0a0a", lineHeight: 1.25, letterSpacing: -0.3, marginBottom: 6 }}>{proj.name}</div>

                      {/* Tagline */}
                      <div style={{ fontSize: 12, color: "#888", lineHeight: 1.65, marginBottom: 14, flex: 1 }}>{proj.tagline}</div>

                      {/* Keywords */}
                      {proj.keywords && proj.keywords.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 16 }}>
                          {proj.keywords.map((kw: string, ki: number) => (
                            <span key={ki} style={{ fontSize: 10, fontWeight: 500, color: "#777", background: "#f5f5f5", border: "1px solid #ececec", borderRadius: 6, padding: "3px 8px", letterSpacing: 0.1 }}>{kw}</span>
                          ))}
                        </div>
                      )}

                      {/* The project's own link, shown as itself. Omitted entirely
                          when the profile has no URL for it. */}
                      {proj.lokipsUrl && (
                        <a
                          href={proj.lokipsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={proj.lokipsUrl}
                          onClick={ev => ev.stopPropagation()}
                          style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, color: "#1D9BF0", fontSize: 11, fontWeight: 600, textDecoration: "none", letterSpacing: 0.1 }}
                          onMouseEnter={ev => { (ev.currentTarget as HTMLAnchorElement).style.textDecoration = "underline"; }}
                          onMouseLeave={ev => { (ev.currentTarget as HTMLAnchorElement).style.textDecoration = "none"; }}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ flexShrink: 0 }}><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayUrl(proj.lokipsUrl)}</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* OTHERS */}
          {tab === "others" && (() => {
            const hasWebsite = P.others?.website;
            const awards: string[] = P.others?.awards || [];
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

                {/* Awards & Achievements — ALWAYS shown */}
                <div style={{ background: "#fff", border: "1.5px solid #ebebeb", borderRadius: 24, overflow: "hidden", boxShadow: "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)" }}>

                  {/* Section header — clean light */}
                  <div style={{ padding: isMobile ? "20px 20px 16px" : "24px 28px 18px", borderBottom: "1px solid #f0f0f0", display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ width: isMobile ? 44 : 50, height: isMobile ? 44 : 50, borderRadius: 14, background: "linear-gradient(135deg,#fff8e1,#fff3c4)", border: "1.5px solid #ffe082", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: "0 2px 8px rgba(255,193,7,0.18)" }}>
                      <svg width={isMobile ? 22 : 24} height={isMobile ? 22 : 24} viewBox="0 0 24 24" fill="none">
                        <path d="M8 21h8M12 17v4" stroke="#e6a800" strokeWidth="1.8" strokeLinecap="round"/>
                        <path d="M5 3H3a1 1 0 00-1 1v2c0 3.31 2.69 6 6 6M19 3h2a1 1 0 011 1v2c0 3.31-2.69 6-6 6" stroke="#e6a800" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                        <path d="M12 17c-3.87 0-7-3.13-7-7V3h14v7c0 3.87-3.13 7-7 7z" stroke="#e6a800" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </div>
                    <div>
                      <div style={{ fontSize: isMobile ? 16 : 17, fontWeight: 800, color: "#111", letterSpacing: -0.3, lineHeight: 1.2 }}>Awards &amp; Achievements</div>
                      <div style={{ fontSize: 11, color: "#aaa", marginTop: 3, fontWeight: 400 }}>
                        {awards.length > 0 ? `${awards.length} recognition${awards.length > 1 ? "s" : ""}` : "No recognitions added yet"}
                      </div>
                    </div>
                  </div>

                  {/* Award list or empty state */}
                  <div style={{ padding: isMobile ? "16px" : "20px 28px 24px" }}>
                    {awards.length === 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 20px", gap: 12 }}>
                        <div style={{ width: 56, height: 56, borderRadius: 16, background: "#f7f7f7", border: "1.5px dashed #e0e0e0", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ccc" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M8 21h8M12 17v4"/>
                            <path d="M5 3H3a1 1 0 00-1 1v2c0 3.31 2.69 6 6 6M19 3h2a1 1 0 011 1v2c0 3.31-2.69 6-6 6"/>
                            <path d="M12 17c-3.87 0-7-3.13-7-7V3h14v7c0 3.87-3.13 7-7 7z"/>
                          </svg>
                        </div>
                        <span style={{ fontSize: 13, color: "#bbb", fontWeight: 500 }}>No awards or achievements added yet</span>
                        <span style={{ fontSize: 11, color: "#d0d0d0", textAlign: "center", lineHeight: 1.5 }}>When this user adds recognitions on Lokips, they'll appear here.</span>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {awards.map((award, ai) => (
                          <div key={ai} style={{ display: "flex", alignItems: "center", gap: 16, padding: isMobile ? "14px 16px" : "16px 20px", borderRadius: 16, background: "#fafafa", border: "1px solid #f0f0f0", transition: "background 0.15s ease, border-color 0.15s ease" }}
                            onMouseEnter={ev => { const d = ev.currentTarget as HTMLDivElement; d.style.background = "#f5f5f5"; d.style.borderColor = "#e8e8e8"; }}
                            onMouseLeave={ev => { const d = ev.currentTarget as HTMLDivElement; d.style.background = "#fafafa"; d.style.borderColor = "#f0f0f0"; }}
                          >
                            {/* Rank number badge */}
                            <div style={{ width: 36, height: 36, borderRadius: 10, background: ai === 0 ? "linear-gradient(135deg,#FFD700,#FFA500)" : ai === 1 ? "linear-gradient(135deg,#C0C0C0,#A8A8A8)" : ai === 2 ? "linear-gradient(135deg,#CD7F32,#A0522D)" : "linear-gradient(135deg,#e8e8e8,#d8d8d8)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: ai < 3 ? "0 2px 8px rgba(0,0,0,0.12)" : "none" }}>
                              {ai < 3 ? (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                  <path d="M8 21h8M12 17v4" stroke={ai === 0 ? "#7a5200" : ai === 1 ? "#555" : "#6b3a1f"} strokeWidth="1.8" strokeLinecap="round"/>
                                  <path d="M12 17c-3.87 0-7-3.13-7-7V3h14v7c0 3.87-3.13 7-7 7z" stroke={ai === 0 ? "#7a5200" : ai === 1 ? "#555" : "#6b3a1f"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                              ) : (
                                <span style={{ fontSize: 11, fontWeight: 800, color: "#999" }}>#{ai + 1}</span>
                              )}
                            </div>
                            <span style={{ fontSize: isMobile ? 13 : 14, fontWeight: 600, color: "#111", lineHeight: 1.5, flex: 1 }}>{award}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Personal Website — only shown if user added it */}
                {hasWebsite && (
                  <div style={{ background: "#fff", border: "1.5px solid #ebebeb", borderRadius: 24, padding: isMobile ? "20px" : "24px 28px", boxShadow: "0 2px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                      <div style={{ width: 40, height: 40, borderRadius: 12, background: "#f4f4f4", border: "1.5px solid #ebebeb", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20"/></svg>
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#111", letterSpacing: -0.1 }}>Personal Website</div>
                        <div style={{ fontSize: 11, color: "#aaa", marginTop: 2 }}>User's own website or portfolio</div>
                      </div>
                    </div>
                    <a href={`https://${P.others.website}`} target="_blank" rel="noopener noreferrer"
                      style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600, color: "#111", textDecoration: "none", padding: "9px 16px", borderRadius: 12, border: "1.5px solid #e0e0e0", background: "#fafafa", transition: "background 0.15s ease" }}
                      onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = "#f0f0f0"; (e.currentTarget as HTMLAnchorElement).style.borderColor = "#ccc"; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = "#fafafa"; (e.currentTarget as HTMLAnchorElement).style.borderColor = "#e0e0e0"; }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                      {P.others.website}
                    </a>
                  </div>
                )}
              </div>
            );
          })()}

        </div>

        {/* FOOTER */}
        <footer data-no-print style={{ marginTop: 64, paddingBottom: 32, textAlign: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 8 }}>
            <img src={LOGO_URL} alt="Lokips" style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }} />
            <span style={{ fontSize: 12, color: "#999" }}>Powered by <span style={{ color: "#111", fontWeight: 700 }}>Lokips</span></span>
          </div>
          <p style={{ fontSize: 10, color: "#bbb" }}>© 2026 Lokips. All rights reserved.</p>
        </footer>
        </>)}
      </div>



      {/* CERT MODAL */}
      {viewCert && <CertModal cert={viewCert} issuedTo={P.name} onClose={() => setViewCert(null)} />}

    </div>
  );
}
