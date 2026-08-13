import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { Search, Settings, Plus, MapPin, DollarSign, Briefcase, Clock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { SEO } from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { useJobs } from '@/hooks/useJobs';
import {
  createJob,
  normalizeMode,
  normalizeJobType,
  displayMode,
  displayJobType,
  displayApplicationStatus,
  appliedStateLabel,
  applyToJob,
  fetchMyApplications,
  fetchJobApplications,
  updateApplicationStatus,
  fetchJobCredits,
  type ApiJob,
  type ApplicationStatus,
  type JobApplication,
  type PublisherJobApplication,
} from '@/lib/api/jobs';
import { purchase } from '@/lib/payments';
import { apiErrorMessage, ApiError } from '@/lib/apiClient';

// Animated Search Bar Component
function AnimatedSearchBar({ value, onChange }: { value: string; onChange: (val: string) => void }) {
  const [placeholder, setPlaceholder] = useState('');
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charIdx, setCharIdx] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);
  const isFocused = useRef(false);

  const phrases = [
    'I want to apply for remote jobs in finance',
    'I want to apply for hybrid job in IT',
    'I want to apply for internships',
    'Software engineer remote positions',
    'AI researcher jobs in Bangalore',
    'Product manager startup opportunities',
  ];

  useEffect(() => {
    if (value || isFocused.current) return;
    
    const currentPhrase = phrases[phraseIdx];
    
    const timer = setTimeout(() => {
      if (!isDeleting) {
        if (charIdx < currentPhrase.length) {
          setPlaceholder(currentPhrase.substring(0, charIdx + 1));
          setCharIdx(charIdx + 1);
        } else {
          setTimeout(() => setIsDeleting(true), 2000);
        }
      } else {
        if (charIdx > 0) {
          setPlaceholder(currentPhrase.substring(0, charIdx - 1));
          setCharIdx(charIdx - 1);
        } else {
          setIsDeleting(false);
          setPhraseIdx((phraseIdx + 1) % phrases.length);
        }
      }
    }, isDeleting ? 30 : 60);
    
    return () => clearTimeout(timer);
  }, [charIdx, isDeleting, phraseIdx, value]);

  return (
    <div className="relative">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => { isFocused.current = true; }}
        onBlur={() => { isFocused.current = false; }}
        placeholder={value ? 'Search jobs...' : placeholder}
        className="w-full pl-12 pr-4 py-3 rounded-full border border-border bg-muted/30 text-base outline-none focus:ring-2 focus:ring-primary/20 transition-all"
      />
    </div>
  );
}

// Job Card Component
// Luxury credit prices
const HOT_JOB_PRICE = 499;
const HOT_APP_PRICE = 199;

interface Job {
  id: string;
  title: string;
  tagline?: string;
  company: string;
  companyHandle: string;
  companyLogo?: string;
  location?: string;
  mode: string;
  type: string;
  salary?: string;
  experience?: string;
  description: string;
  responsibilities?: string;
  requirements?: string;
  benefits?: string;
  skills: string[];
  tags: string[];
  applicationDeadline?: string;
  contactEmail?: string;
  website?: string;
  publisherId: string;
  publisherName: string;
  publisherType: string;
  applicants: any[];
  status?: string;
  views?: number;
  createdAt: number;
  isHotJob?: boolean;
  hotJobBadge?: boolean;
  /** The signed-in viewer's own application state, straight off the payload. */
  hasApplied?: boolean;
  applicationStatus?: ApplicationStatus | null;
}

/** Timestamp → "3h ago". Shared by the cards, the detail pages and the applicant list. */
function timeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

/** "Ada Lovelace" → "AL" */
function initialsOf(name: string): string {
  return (name || '?').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}

/** Tailwind classes for a status pill, keyed by application status. */
const STATUS_PILL: Record<ApplicationStatus, string> = {
  pending: 'bg-muted text-muted-foreground',
  shortlisted: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300',
  accepted: 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300',
};

/**
 * The "you've already applied" button. Non-interactive on purpose — one
 * application per job, permanently, and withdrawal is not offered.
 */
function AppliedBadge({ status, className = '' }: { status: ApplicationStatus; className?: string }) {
  return (
    <span
      aria-disabled="true"
      className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-green-600/10 text-green-700 dark:text-green-400 font-semibold cursor-default select-none ${className}`}
    >
      ✓ {appliedStateLabel(status)}
    </span>
  );
}

// ─────────────────────────────────────────────────────────
// LUXURY PAGE
// ─────────────────────────────────────────────────────────
function LuxuryPage({ onBack, currentUser }: { onBack: () => void; currentUser: any }) {
  const [credits, setCredits] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('lokips_luxury_' + currentUser?.id) || '{"hotJobs":0,"hotApps":0}');
    } catch { return { hotJobs: 0, hotApps: 0 }; }
  });
  const [buyingHotJob, setBuyingHotJob] = useState(false);
  const [buyingHotApp, setBuyingHotApp] = useState(false);
  const [hotJobQty, setHotJobQty] = useState(1);
  const [hotAppQty, setHotAppQty] = useState(1);
  const [successMsg, setSuccessMsg] = useState('');

  // Source of truth is the backend (order-gated credits), not localStorage.
  useEffect(() => {
    fetchJobCredits()
      .then((c) => setCredits({ hotJobs: c.hotJobs, hotApps: c.hotApps }))
      .catch(() => {});
  }, []);

  const flash = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  const handleBuyHotJobs = async () => {
    setBuyingHotJob(false);
    try {
      const r = await purchase('job_credits', { creditKind: 'hot_job', quantity: hotJobQty }, { name: currentUser?.name, email: currentUser?.email });
      if (!r.paid) return;
      const c = await fetchJobCredits();
      setCredits({ hotJobs: c.hotJobs, hotApps: c.hotApps });
      flash(`✅ ${hotJobQty} Hot Job credit${hotJobQty > 1 ? 's' : ''} added!`);
    } catch (e) {
      flash((e as Error).message || 'Purchase failed');
    }
  };

  const handleBuyHotApps = async () => {
    setBuyingHotApp(false);
    try {
      const r = await purchase('job_credits', { creditKind: 'hot_app', quantity: hotAppQty }, { name: currentUser?.name, email: currentUser?.email });
      if (!r.paid) return;
      const c = await fetchJobCredits();
      setCredits({ hotJobs: c.hotJobs, hotApps: c.hotApps });
      flash(`✅ ${hotAppQty} Hot Application credit${hotAppQty > 1 ? 's' : ''} added!`);
    } catch (e) {
      flash((e as Error).message || 'Purchase failed');
    }
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Header */}
      <div className="sticky top-0 z-40 bg-background border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center gap-4">
          <button onClick={onBack} className="p-2 hover:bg-accent rounded-full transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">✦ Luxury</h1>
            <p className="text-xs text-muted-foreground">Premium job boosting credits</p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Success toast */}
        {successMsg && (
          <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-green-600 text-white px-6 py-3 rounded-full text-sm font-semibold shadow-lg">
            {successMsg}
          </div>
        )}

        {/* Credit Balance — companies see Hot Job, individuals see Hot Application. */}
        <div className="grid grid-cols-1 gap-4">
          {currentUser?.type !== 'individual' && (
          <div className="border border-border rounded-xl p-5 bg-gradient-to-br from-orange-50 to-orange-100 dark:from-orange-950/30 dark:to-orange-900/20">
            <div className="text-3xl mb-2">🔥</div>
            <div className="text-2xl font-bold text-orange-600">{credits.hotJobs}</div>
            <div className="text-sm font-medium text-orange-700 dark:text-orange-400">Hot Job Credits</div>
          </div>
          )}
          {currentUser?.type !== 'company' && (
          <div className="border border-border rounded-xl p-5 bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-950/30 dark:to-purple-900/20">
            <div className="text-3xl mb-2">⚡</div>
            <div className="text-2xl font-bold text-purple-600">{credits.hotApps}</div>
            <div className="text-sm font-medium text-purple-700 dark:text-purple-400">Hot Application Credits</div>
          </div>
          )}
        </div>

        {/* Hot Job Section — companies only (they post jobs). */}
        {currentUser?.type !== 'individual' && (
        <div className="border border-border rounded-xl overflow-hidden">
          <div className="bg-gradient-to-r from-orange-500 to-red-500 p-5 text-white">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-2xl">🔥</span>
              <h2 className="text-xl font-bold">Hot Job</h2>
              <span className="ml-auto bg-white/20 px-3 py-1 rounded-full text-sm font-bold">₹{HOT_JOB_PRICE} / credit</span>
            </div>
            <p className="text-sm text-white/80">Boost your job listing to the top of the feed and search results</p>
          </div>
          <div className="p-5 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Pinned at the top of the Work feed
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Appears first in all search results
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Distinctive 🔥 HOT badge on your listing
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Increased visibility across the platform
              </div>
            </div>

            {!buyingHotJob ? (
              <button
                onClick={() => setBuyingHotJob(true)}
                className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-full font-bold hover:opacity-90 transition-opacity mt-2"
              >
                Buy Hot Job Credits
              </button>
            ) : (
              <div className="space-y-3 mt-2">
                <div className="flex items-center gap-3">
                  <label className="text-sm font-medium flex-1">Quantity</label>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setHotJobQty(Math.max(1, hotJobQty - 1))} className="w-8 h-8 rounded-full border border-border flex items-center justify-center hover:bg-accent transition-colors font-bold">−</button>
                    <span className="w-8 text-center font-bold">{hotJobQty}</span>
                    <button onClick={() => setHotJobQty(hotJobQty + 1)} className="w-8 h-8 rounded-full border border-border flex items-center justify-center hover:bg-accent transition-colors font-bold">+</button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>Total</span>
                  <span className="font-bold text-foreground text-base">₹{HOT_JOB_PRICE * hotJobQty}</span>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setBuyingHotJob(false)} className="flex-1 py-2 border border-border rounded-full text-sm font-medium hover:bg-accent transition-colors">Cancel</button>
                  <button onClick={handleBuyHotJobs} className="flex-1 py-2 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-full text-sm font-bold hover:opacity-90 transition-opacity">Confirm Purchase</button>
                </div>
                <p className="text-xs text-center text-muted-foreground">This is a simulated purchase for demo purposes</p>
              </div>
            )}
          </div>
        </div>

        )}

        {/* Hot Application Section — individuals only (they apply to jobs). */}
        {currentUser?.type !== 'company' && (
        <div className="border border-border rounded-xl overflow-hidden">
          <div className="bg-gradient-to-r from-purple-500 to-indigo-500 p-5 text-white">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-2xl">⚡</span>
              <h2 className="text-xl font-bold">Hot Application</h2>
              <span className="ml-auto bg-white/20 px-3 py-1 rounded-full text-sm font-bold">₹{HOT_APP_PRICE} / credit</span>
            </div>
            <p className="text-sm text-white/80">Make your application stand out with guaranteed visibility</p>
          </div>
          <div className="p-5 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Appears at the top of the applicant list
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Guaranteed 48-hour response from employer
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Distinctive ⚡ HOT badge on your application
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-green-500">✓</span> Priority review by hiring team
              </div>
            </div>

            {!buyingHotApp ? (
              <button
                onClick={() => setBuyingHotApp(true)}
                className="w-full py-3 bg-gradient-to-r from-purple-500 to-indigo-500 text-white rounded-full font-bold hover:opacity-90 transition-opacity mt-2"
              >
                Buy Hot Application Credits
              </button>
            ) : (
              <div className="space-y-3 mt-2">
                <div className="flex items-center gap-3">
                  <label className="text-sm font-medium flex-1">Quantity</label>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setHotAppQty(Math.max(1, hotAppQty - 1))} className="w-8 h-8 rounded-full border border-border flex items-center justify-center hover:bg-accent transition-colors font-bold">−</button>
                    <span className="w-8 text-center font-bold">{hotAppQty}</span>
                    <button onClick={() => setHotAppQty(hotAppQty + 1)} className="w-8 h-8 rounded-full border border-border flex items-center justify-center hover:bg-accent transition-colors font-bold">+</button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>Total</span>
                  <span className="font-bold text-foreground text-base">₹{HOT_APP_PRICE * hotAppQty}</span>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setBuyingHotApp(false)} className="flex-1 py-2 border border-border rounded-full text-sm font-medium hover:bg-accent transition-colors">Cancel</button>
                  <button onClick={handleBuyHotApps} className="flex-1 py-2 bg-gradient-to-r from-purple-500 to-indigo-500 text-white rounded-full text-sm font-bold hover:opacity-90 transition-opacity">Confirm Purchase</button>
                </div>
                <p className="text-xs text-center text-muted-foreground">This is a simulated purchase for demo purposes</p>
              </div>
            )}
          </div>
        </div>

        )}

        {/* Info */}
        <div className="border border-border rounded-xl p-4 bg-muted/30">
          <h3 className="font-semibold mb-2 text-sm">ℹ️ How it works</h3>
          <div className="space-y-1 text-xs text-muted-foreground">
            <p>• Credits are stored in your account and used when posting a Hot Job or submitting a Hot Application.</p>
            <p>• Hot Jobs are automatically pinned at the top of the feed and search results.</p>
            <p>• Hot Applications are shown first in the applicant list with a guaranteed 48-hour response commitment.</p>
            <p>• Each credit is consumed upon use. Unused credits do not expire.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function JobCard({ job, onClick, onApply, showApplyButton, applicationStatus }: {
  job: Job;
  onClick: () => void;
  onApply: () => void;
  showApplyButton: boolean;
  /** Non-null once the viewer has applied — the button turns into a state. */
  applicationStatus: ApplicationStatus | null;
}) {
  const navigate = useNavigate();
  const getInitials = initialsOf;

  return (
    <div 
      onClick={onClick}
      className={`border rounded-xl p-4 hover:bg-accent/50 transition-colors cursor-pointer ${job.isHotJob ? 'border-orange-400 bg-orange-50/30 dark:bg-orange-950/20' : 'border-border'}`}
    >
      {/* HOT Badge */}
      {job.isHotJob && (
        <div style={{ marginBottom: 8 }}>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '3px 10px', borderRadius: 999,
            background: 'linear-gradient(135deg, #FF6B35, #ef4444)',
            color: '#fff', fontSize: 11, fontWeight: 800, letterSpacing: '0.05em',
          }}>
            🔥 HOT JOB
          </span>
        </div>
      )}
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <div 
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/profile/${job.companyHandle}`);
          }}
          className="w-11 h-11 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-semibold flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
        >
          {job.companyLogo ? (
            <img src={job.companyLogo} alt={job.company} className="w-full h-full rounded-lg object-cover" />
          ) : (
            getInitials(job.company)
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2 text-sm">
              <span 
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/profile/${job.companyHandle}`);
                }}
                className="font-semibold truncate cursor-pointer hover:underline"
              >
                {job.publisherName}
              </span>
              <span className="text-muted-foreground">·</span>
              <span 
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/profile/${job.companyHandle}`);
                }}
                className="text-muted-foreground cursor-pointer hover:underline"
              >
                @{job.companyHandle}
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground">{timeAgo(job.createdAt)}</span>
            </div>
            {job.publisherType !== 'company' && job.company !== job.publisherName && (
              <div className="text-xs text-muted-foreground">Company: {job.company}</div>
            )}
          </div>
        </div>
      </div>

      {/* Title */}
      <h3 className="text-lg font-bold mb-2">{job.title}</h3>

      {/* Description Preview */}
      <p className="text-muted-foreground text-sm mb-3 line-clamp-2">
        {job.description}
      </p>

      {/* Meta Info */}
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground mb-3">
        {job.location && (
          <span className="flex items-center gap-1">
            <MapPin className="w-4 h-4" />
            {job.mode} · {job.location}
          </span>
        )}
        {!job.location && (
          <span className="flex items-center gap-1">
            <MapPin className="w-4 h-4" />
            {job.mode}
          </span>
        )}
        {job.salary && (
          <span className="flex items-center gap-1">
            ₹
            {job.salary}
          </span>
        )}
      </div>

      {/* Tags */}
      <div className="flex flex-wrap gap-2 mb-3">
        {job.tags.slice(0, 5).map((tag, idx) => (
          <span key={idx} className="px-3 py-1 bg-muted rounded-full text-xs font-medium">
            {tag}
          </span>
        ))}
      </div>

      {/* Apply Button — or the already-applied state, which is not a button. */}
      {showApplyButton && (
        <div className="flex justify-end">
          {applicationStatus ? (
            <AppliedBadge status={applicationStatus} className="px-6 py-2 text-sm" />
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onApply();
              }}
              className="px-6 py-2 bg-primary text-primary-foreground rounded-full font-medium hover:bg-primary/90 transition-colors"
            >
              Apply →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Job Detail Page Component
function JobDetailPage({ job, onBack, onApply, showApplyButton, applicationStatus }: {
  job: Job;
  onBack: () => void;
  onApply: () => void;
  showApplyButton: boolean;
  applicationStatus: ApplicationStatus | null;
}) {
  const getInitials = initialsOf;

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Header */}
      <div className="sticky top-0 z-40 bg-background border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 hover:bg-accent rounded-full transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-xl font-bold">Job Details</h1>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* HOT JOB banner */}
        {job.isHotJob && (
          <div style={{
            background: 'linear-gradient(135deg, #FF6B35, #ef4444)',
            color: '#fff', borderRadius: 12, padding: '10px 16px',
            marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span style={{ fontSize: 18 }}>🔥</span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: '0.05em' }}>Hot Job</div>
            </div>
          </div>
        )}

        {/* Company Header */}
        <div className="flex items-start gap-4 mb-6">
          <div className="w-14 h-14 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-xl flex-shrink-0">
            {job.companyLogo ? (
              <img src={job.companyLogo} alt={job.company} className="w-full h-full rounded-lg object-cover" />
            ) : (
              getInitials(job.company)
            )}
          </div>
          <div className="flex-1">
            <h2 className="text-xl font-bold">{job.company}</h2>
            <div className="text-sm text-muted-foreground">@{job.companyHandle} · Posted {timeAgo(job.createdAt)}</div>
          </div>
        </div>

        {/* Tagline */}
        {job.tagline && (
          <div className="mb-4 text-blue-600 italic flex items-center gap-2">
            🔥 {job.tagline}
          </div>
        )}

        {/* Job Title */}
        <h1 className="text-2xl font-extrabold mb-4">{job.title}</h1>

        {/* Meta Info */}
        <div className="flex flex-wrap items-center gap-3 text-sm mb-4">
          {job.location && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <MapPin className="w-4 h-4" />
              {job.mode} · {job.location}
            </span>
          )}
          {!job.location && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <MapPin className="w-4 h-4" />
              {job.mode}
            </span>
          )}
          {job.salary && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <DollarSign className="w-4 h-4" />
              {job.salary}
            </span>
          )}
          {job.experience && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <Briefcase className="w-4 h-4" />
              {job.experience}
            </span>
          )}
          <span className="flex items-center gap-1 text-muted-foreground">
            <Clock className="w-4 h-4" />
            {job.type}
          </span>
        </div>

        {/* Skills Tags */}
        {job.skills.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-6">
            {job.skills.map((skill, idx) => (
              <span key={idx} className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium">
                {skill}
              </span>
            ))}
          </div>
        )}

        {/* Apply Button — one application per job, and no way to withdraw it. */}
        {showApplyButton && (
          applicationStatus ? (
            <div className="mb-6 space-y-2">
              <AppliedBadge status={applicationStatus} className="w-full py-4 text-lg" />
              <p className="text-xs text-muted-foreground text-center">
                You've applied for this role. Applications can't be withdrawn once submitted.
              </p>
            </div>
          ) : (
            <button
              onClick={onApply}
              className="w-full py-4 rounded-full font-bold text-lg mb-6 transition-colors bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Apply for this position →
            </button>
          )
        )}

        {/* About the Role */}
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-bold mb-3 flex items-center gap-2">
              <span className="text-muted-foreground">───</span> About the Role <span className="text-muted-foreground">───</span>
            </h3>
            <p className="text-muted-foreground whitespace-pre-wrap">{job.description}</p>
          </div>

          {/* Key Responsibilities */}
          {job.responsibilities && (
            <div>
              <h3 className="text-lg font-bold mb-3 flex items-center gap-2">
                <span className="text-muted-foreground">───</span> Key Responsibilities <span className="text-muted-foreground">───</span>
              </h3>
              <p className="text-muted-foreground whitespace-pre-wrap">{job.responsibilities}</p>
            </div>
          )}

          {/* Requirements */}
          {job.requirements && (
            <div>
              <h3 className="text-lg font-bold mb-3 flex items-center gap-2">
                <span className="text-muted-foreground">───</span> Requirements <span className="text-muted-foreground">───</span>
              </h3>
              <p className="text-muted-foreground whitespace-pre-wrap">{job.requirements}</p>
            </div>
          )}

          {/* Benefits & Perks */}
          {job.benefits && (
            <div>
              <h3 className="text-lg font-bold mb-3 flex items-center gap-2">
                <span className="text-muted-foreground">───</span> Benefits & Perks <span className="text-muted-foreground">───</span>
              </h3>
              <p className="text-muted-foreground whitespace-pre-wrap">{job.benefits}</p>
            </div>
          )}

          {/* Contact Info */}
          <div className="border border-border rounded-xl p-4">
            <h3 className="font-bold mb-3">Contact</h3>
            <div className="space-y-2 text-sm">
              {(job as any).contactEmail && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  📧 {(job as any).contactEmail}
                </div>
              )}
              {(job as any).website && (
                <div className="flex items-center gap-2">
                  🌐 <a href={(job as any).website} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    {(job as any).website}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Apply Job Page Component
function ApplyJobPage({ job, onBack, onSubmit, currentUser }: {
  job: Job;
  onBack: () => void;
  onSubmit: (application: any) => Promise<{ ok: boolean; error?: string }> | void;
  currentUser: any;
}) {
  const [formData, setFormData] = useState({
    fullName: currentUser?.name || '',
    email: currentUser?.email || '',
    phone: '',
    currentRole: '',
    experience: '',
    expectedSalary: '',
    noticePeriod: '',
    whyInterested: '',
    coverLetter: '',
    resumeFileName: '',
  });
  const [showSuccess, setShowSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [applyAsHot, setApplyAsHot] = useState(false);

  const luxuryCredits = (() => {
    try {
      return JSON.parse(localStorage.getItem('lokips_luxury_' + currentUser?.id) || '{"hotJobs":0,"hotApps":0}');
    } catch { return { hotJobs: 0, hotApps: 0 }; }
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!formData.fullName || !formData.email || !formData.whyInterested) {
      alert('Please fill in required fields: Full Name, Email, and Why are you interested');
      return;
    }

    const application = {
      id: 'app-' + Date.now(),
      jobId: job.id,
      jobTitle: job.title,
      company: job.company,
      applicantId: currentUser?.id || '',
      applicantName: formData.fullName,
      applicantEmail: formData.email,
      applicantPhone: formData.phone,
      currentRole: formData.currentRole,
      experience: formData.experience,
      expectedSalary: formData.expectedSalary,
      noticePeriod: formData.noticePeriod,
      whyInterested: formData.whyInterested,
      coverLetter: formData.coverLetter,
      resume: formData.resumeFileName || null,
      status: 'submitted',
      appliedAt: Date.now(),
      isHotApplication: applyAsHot,
      guaranteedResponseBy: applyAsHot ? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString() : null,
    };

    // Credit deduction for hot apply is handled server-side when isHot=true;
    // the local mirror below is only for the ✦ Luxury balance display.
    const creditsBefore = applyAsHot
      ? JSON.parse(localStorage.getItem('lokips_luxury_' + currentUser?.id) || '{"hotJobs":0,"hotApps":0}')
      : null;
    if (creditsBefore && creditsBefore.hotApps < 1) {
      alert('You don\'t have enough Hot Application credits. Visit ✦ Luxury to purchase more.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    const result = await Promise.resolve(onSubmit(application));
    setSubmitting(false);
    if (result && result.ok === false) {
      setSubmitError(result.error || 'Could not submit your application.');
      return;
    }
    // Only spend the credit once the server has actually taken the application.
    if (creditsBefore) {
      localStorage.setItem(
        'lokips_luxury_' + currentUser?.id,
        JSON.stringify({ ...creditsBefore, hotApps: creditsBefore.hotApps - 1 }),
      );
    }
    setShowSuccess(true);
  };

  if (showSuccess) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
        <div className="bg-background rounded-2xl p-8 max-w-md w-full mx-4 shadow-2xl border border-border relative">
          {/* Cross Icon */}
          <button
            onClick={onBack}
            className="absolute top-4 right-4 text-muted-foreground hover:text-foreground transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          
          <div className="text-center">
            <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold mb-2">Application Submitted!</h2>
            <p className="text-muted-foreground mb-1">You applied for <span className="font-semibold">{job.title}</span></p>
            <p className="text-muted-foreground mb-2">at {job.company}</p>
            <p className="text-sm text-muted-foreground/70 mb-6">Redirecting back to work page</p>
            <button
              onClick={onBack}
              className="w-full py-3 bg-primary text-primary-foreground rounded-full font-semibold hover:bg-primary/90 transition-colors"
            >
              View All Jobs
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <div className="sticky top-0 z-40 bg-background border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 hover:bg-accent rounded-full transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div>
              <h1 className="text-xl font-bold">Apply for {job.title}</h1>
              <p className="text-sm text-muted-foreground">{job.company}</p>
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Full Name */}
        <div>
          <label className="block text-sm font-medium mb-2">Full Name <span className="text-red-500">*</span></label>
          <input
            type="text"
            value={formData.fullName}
            onChange={(e) =>
              setFormData({
                ...formData,
                // Block pasted verification ticks / crown emoji in the name field.
                fullName: e.target.value.replace(/[✅✓✔☑\u{1F451}♔♕\u{1F7E1}\u{1F7E6}\u{1F7E8}\u{1F535}]/gu, ''),
              })
            }
            className="w-full px-4 py-3 rounded-lg border border-border bg-muted/50 focus:ring-2 focus:ring-primary/20 outline-none"
            required
          />
        </div>

        {/* Email */}
        <div>
          <label className="block text-sm font-medium mb-2">Email <span className="text-red-500">*</span></label>
          <input
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            className="w-full px-4 py-3 rounded-lg border border-border bg-muted/50 focus:ring-2 focus:ring-primary/20 outline-none"
            required
          />
        </div>

        {/* Phone Number */}
        <div>
          <label className="block text-sm font-medium mb-2">Phone Number</label>
          <input
            type="tel"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            placeholder="+91 98765 43210"
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
          />
        </div>

        {/* Current Role / Title */}
        <div>
          <label className="block text-sm font-medium mb-2">Current Role / Title</label>
          <input
            type="text"
            value={formData.currentRole}
            onChange={(e) => setFormData({ ...formData, currentRole: e.target.value })}
            placeholder="e.g. Software Engineer at Google"
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
          />
        </div>

        {/* Years of Experience */}
        <div>
          <label className="block text-sm font-medium mb-2">Years of Experience</label>
          <select
            value={formData.experience}
            onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
          >
            <option value="">Select experience</option>
            <option value="Fresher">Fresher</option>
            <option value="0-1 years">0-1 years</option>
            <option value="1-2 years">1-2 years</option>
            <option value="2-3 years">2-3 years</option>
            <option value="3-4 years">3-4 years</option>
            <option value="4-5 years">4-5 years</option>
            <option value="5-6 years">5-6 years</option>
            <option value="6-7 years">6-7 years</option>
            <option value="7-8 years">7-8 years</option>
            <option value="8+ years">8+ years</option>
          </select>
        </div>

        {/* Expected Salary & Notice Period */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Expected Salary</label>
            <input
              type="text"
              value={formData.expectedSalary}
              onChange={(e) => setFormData({ ...formData, expectedSalary: e.target.value })}
              placeholder="e.g. ₹30L/yr"
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Notice Period</label>
            <input
              type="text"
              value={formData.noticePeriod}
              onChange={(e) => setFormData({ ...formData, noticePeriod: e.target.value })}
              placeholder="e.g. Immediate, 30 days, 2 months"
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
            />
          </div>
        </div>

        {/* Why are you interested? */}
        <div>
          <label className="block text-sm font-medium mb-2">Why are you interested? <span className="text-red-500">*</span></label>
          <textarea
            value={formData.whyInterested}
            onChange={(e) => setFormData({ ...formData, whyInterested: e.target.value })}
            placeholder="Tell us why you're excited about this role..."
            rows={4}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none resize-none"
            required
          />
        </div>

        {/* Cover Letter */}
        <div>
          <label className="block text-sm font-medium mb-2">Cover Letter</label>
          <textarea
            value={formData.coverLetter}
            onChange={(e) => setFormData({ ...formData, coverLetter: e.target.value })}
            placeholder="Optional: Share more about your background and interest..."
            rows={6}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none resize-none"
          />
        </div>

        {/* Upload Resume */}
        <div>
          <label className="block text-sm font-medium mb-2">Upload Resume</label>
          <input
            type="file"
            accept=".pdf,.doc,.docx"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setFormData({ ...formData, resumeFileName: file.name });
              }
            }}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20"
          />
          <p className="text-xs text-muted-foreground mt-1">PDF or DOC format, max 5MB</p>
        </div>

        {/* Hot Application Toggle */}
        <div className={`border rounded-xl p-4 transition-all ${applyAsHot ? 'border-purple-400 bg-purple-50/30 dark:bg-purple-950/20' : 'border-border'}`}>
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">⚡ Apply as Hot Application</span>
                {applyAsHot && (
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#8B5CF6', background: '#EDE9FE', padding: '2px 8px', borderRadius: 999 }}>
                    SELECTED
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Top of list · 48-hr response guarantee · Uses 1 credit
                {luxuryCredits.hotApps > 0
                  ? <span className="text-green-600 ml-1">({luxuryCredits.hotApps} available)</span>
                  : <span className="text-red-500 ml-1">(No credits — buy in ✦ Luxury)</span>
                }
              </p>
            </div>
            <button
              type="button"
              onClick={() => setApplyAsHot(!applyAsHot)}
              style={{
                width: 44, height: 24, borderRadius: 12,
                background: applyAsHot ? '#8B5CF6' : '#CBD5E1',
                position: 'relative', border: 'none', cursor: 'pointer', transition: 'background 0.2s',
              }}
            >
              <span style={{
                position: 'absolute', top: 2, left: applyAsHot ? 22 : 2,
                width: 20, height: 20, borderRadius: '50%', background: '#fff',
                transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
              }} />
            </button>
          </div>
        </div>

        {/* Error banner */}
        {submitError && (
          <div className="rounded-xl border border-red-300 bg-red-50 text-red-700 px-4 py-3 text-sm">
            {submitError}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={submitting}
          className={`w-full py-4 rounded-full font-bold text-lg transition-all ${applyAsHot
            ? 'bg-gradient-to-r from-purple-500 to-indigo-500 text-white hover:opacity-90'
            : 'bg-primary text-primary-foreground hover:bg-primary/90'
          } ${submitting ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          {submitting
            ? 'Submitting…'
            : applyAsHot ? '⚡ Submit as Hot Application' : 'Submit Application'}
        </button>
      </form>
    </div>
  );
}

// Manage Work Page Component
function ManageWorkPage({ onBack, currentUser, jobs, isCompany }: { 
  onBack: () => void; 
  currentUser: any;
  jobs: Job[];
  isCompany: boolean;
}) {
  const navigate = useNavigate();
  // Individuals have no "My Job Posts" tab, so land them on Applied Jobs.
  const [activeTab, setActiveTab] = useState<'posts' | 'applied'>(isCompany ? 'posts' : 'applied');
  const [selectedJobForApplicants, setSelectedJobForApplicants] = useState<Job | null>(null);
  const [selectedApplication, setSelectedApplication] = useState<PublisherJobApplication | null>(null);
  const [applicationFilter, setApplicationFilter] = useState<ApplicationStatus>('pending');
  const [jobApplicants, setJobApplicants] = useState<PublisherJobApplication[]>([]);
  const [applicantsLoading, setApplicantsLoading] = useState(false);
  const [applicantsError, setApplicantsError] = useState<string | null>(null);
  const [statusPending, setStatusPending] = useState<string | null>(null);
  const [myApplications, setMyApplications] = useState<JobApplication[]>([]);
  const [myApplicationsLoading, setMyApplicationsLoading] = useState(false);

  // Get user's posted jobs
  const myJobs = jobs.filter(j => j.publisherId === currentUser?.id);

  // Load applicants from the backend whenever a job is selected.
  useEffect(() => {
    if (!selectedJobForApplicants) {
      setJobApplicants([]);
      setApplicantsError(null);
      return;
    }
    let cancelled = false;
    setApplicantsLoading(true);
    setApplicantsError(null);
    fetchJobApplications(selectedJobForApplicants.id)
      .then((apps) => { if (!cancelled) setJobApplicants(apps); })
      .catch((e: any) => { if (!cancelled) setApplicantsError(apiErrorMessage(e) || 'Failed to load applicants'); })
      .finally(() => { if (!cancelled) setApplicantsLoading(false); });
    return () => { cancelled = true; };
  }, [selectedJobForApplicants?.id]);

  // The viewer's own applications (Applied Jobs tab).
  useEffect(() => {
    if (isCompany || !currentUser?.id) return;
    let cancelled = false;
    setMyApplicationsLoading(true);
    fetchMyApplications()
      .then((apps) => { if (!cancelled) setMyApplications(apps); })
      .catch(() => {/* leave the empty state in place */})
      .finally(() => { if (!cancelled) setMyApplicationsLoading(false); });
    return () => { cancelled = true; };
  }, [isCompany, currentUser?.id]);

  /**
   * Move an application to a new status. Optimistic: the row leaves the current
   * tab and lands in its new one straight away (and the counts follow), rolling
   * back if the server refuses.
   */
  const setApplicantStatus = async (applicantId: string, status: ApplicationStatus) => {
    if (!selectedJobForApplicants) return;
    const previous = jobApplicants.find((a) => a.applicantId === applicantId)?.status;
    setStatusPending(applicantId);
    setJobApplicants((prev) => prev.map((a) => (a.applicantId === applicantId ? { ...a, status } : a)));
    setSelectedApplication((cur) => (cur && cur.applicantId === applicantId ? { ...cur, status } : cur));
    try {
      await updateApplicationStatus(selectedJobForApplicants.id, applicantId, status);
    } catch (err) {
      if (previous) {
        setJobApplicants((prev) => prev.map((a) => (a.applicantId === applicantId ? { ...a, status: previous } : a)));
        setSelectedApplication((cur) => (cur && cur.applicantId === applicantId ? { ...cur, status: previous } : cur));
      }
      alert(apiErrorMessage(err) || 'Could not update application status');
    } finally {
      setStatusPending(null);
    }
  };

  // Tab counts. "All applications" deliberately holds only the un-actioned ones:
  // once you shortlist/accept/reject someone they belong to that section, and
  // showing them in both made the list impossible to work through.
  const countsByStatus: Record<ApplicationStatus, number> = {
    pending: 0, shortlisted: 0, accepted: 0, rejected: 0,
  };
  for (const a of jobApplicants) countsByStatus[a.status] += 1;

  const APPLICATION_TABS: { key: ApplicationStatus; label: string }[] = [
    { key: 'pending', label: 'All Applications' },
    { key: 'shortlisted', label: 'Shortlisted' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'rejected', label: 'Rejected' },
  ];

  // Show applicant list for a job
  if (selectedJobForApplicants && !selectedApplication) {
    return (
      <div className="min-h-screen bg-background pb-20">
        <div className="sticky top-0 z-40 bg-background border-b border-border">
          <div className="max-w-2xl mx-auto px-4 py-4">
            <div className="flex items-center gap-4 mb-4">
              <button onClick={() => setSelectedJobForApplicants(null)} className="p-2 hover:bg-accent rounded-full transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <div className="flex-1">
                <h1 className="text-xl font-bold">{selectedJobForApplicants.title}</h1>
                <p className="text-sm text-muted-foreground">{jobApplicants.length} applicants</p>
              </div>
              <button
                onClick={() => {
                  alert('AI-powered application screening will be available soon! This will automatically accept/reject applications based on criteria.');
                }}
                className="px-4 py-1.5 bg-gradient-to-r from-yellow-400 to-yellow-500 text-black rounded-full text-sm font-medium hover:from-yellow-500 hover:to-yellow-600 transition-all shadow-sm"
              >
                ✨ Ask AI
              </button>
            </div>
            
            {/* Status sections. Actioning an application moves it out of
                "All Applications" and into the tab for its new status. */}
            <div className="flex gap-2 flex-wrap">
              {APPLICATION_TABS.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setApplicationFilter(key)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                    applicationFilter === key
                      ? 'bg-foreground text-background'
                      : 'bg-background text-foreground border border-border hover:bg-accent'
                  }`}
                >
                  {label} ({countsByStatus[key]})
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
          {(() => {
            if (applicantsLoading) {
              return <div className="text-center py-20 text-muted-foreground">Loading applicants…</div>;
            }
            if (applicantsError) {
              return <div className="text-center py-20 text-red-600">{applicantsError}</div>;
            }
            if (jobApplicants.length === 0) {
              return (
                <div className="text-center py-20">
                  <p className="text-muted-foreground">No applicants yet</p>
                </div>
              );
            }

            const filteredApplicants = jobApplicants
              .filter((a) => a.status === applicationFilter)
              // Hot applications first — that's what the credit buys.
              .sort((a, b) => (b.isHot ? 1 : 0) - (a.isHot ? 1 : 0));

            if (filteredApplicants.length === 0) {
              return (
                <div className="text-center py-20">
                  <p className="text-muted-foreground">
                    {applicationFilter === 'pending'
                      ? "You've reviewed every application — check the other sections."
                      : `No ${applicationFilter} applications yet`}
                  </p>
                </div>
              );
            }

            return filteredApplicants.map((applicant) => (
              // The whole row opens THE APPLICATION — the publisher's job here is
              // to read what was submitted, not to browse a profile.
              <button
                key={applicant.applicantId}
                type="button"
                onClick={() => setSelectedApplication(applicant)}
                className={`w-full text-left border rounded-xl p-5 hover:shadow-md hover:bg-accent/40 transition-all ${applicant.isHot ? 'border-purple-400 bg-purple-50/30 dark:bg-purple-950/20' : 'border-border'}`}
              >
                {/* HOT Application Badge */}
                {applicant.isHot && (
                  <div style={{ marginBottom: 8 }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                      padding: '3px 10px', borderRadius: 999,
                      background: 'linear-gradient(135deg, #8B5CF6, #6366F1)',
                      color: '#fff', fontSize: 11, fontWeight: 800, letterSpacing: '0.05em',
                    }}>
                      ⚡ HOT APPLICATION
                    </span>
                  </div>
                )}

                {/* Header */}
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold flex-shrink-0 overflow-hidden">
                    {applicant.avatar
                      ? <img src={applicant.avatar} alt={applicant.name} className="w-full h-full object-cover" />
                      : initialsOf(applicant.name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-lg leading-tight truncate">{applicant.name}</h3>
                    <div className="text-sm text-muted-foreground truncate">
                      @{applicant.username}
                      {applicant.applicantTagline ? ` · ${applicant.applicantTagline}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_PILL[applicant.status]}`}>
                      {displayApplicationStatus(applicant.status)}
                    </span>
                    <span className="text-xs text-muted-foreground">Applied {timeAgo(applicant.appliedAt)}</span>
                  </div>
                </div>

                {/* Key Info Grid */}
                <div className="grid grid-cols-2 gap-3 mb-4 p-3 bg-muted/30 rounded-lg">
                  <div>
                    <div className="text-xs text-muted-foreground mb-0.5">Experience</div>
                    <div className="text-sm font-medium">{applicant.experience || 'Not specified'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground mb-0.5">Expected Salary</div>
                    <div className="text-sm font-medium">{applicant.expectedSalary || 'Not specified'}</div>
                  </div>
                  {applicant.currentRole && (
                    <div className="col-span-2">
                      <div className="text-xs text-muted-foreground mb-0.5">Current Role</div>
                      <div className="text-sm font-medium">{applicant.currentRole}</div>
                    </div>
                  )}
                </div>

                {(applicant.whyInterested || applicant.coverNote) && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                    {applicant.whyInterested || applicant.coverNote}
                  </p>
                )}

                <span className="text-sm font-medium text-primary">Open application →</span>
              </button>
            ));
          })()}
        </div>
      </div>
    );
  }

  // The APPLICATION itself, opened inside manage-work. Every answer the
  // candidate submitted lives here; their profile is a secondary link, not the
  // destination a click on an applicant lands on.
  if (selectedApplication) {
    const app = selectedApplication;
    const busy = statusPending === app.applicantId;
    const answers: { label: string; value: string | null }[] = [
      { label: 'Current role', value: app.currentRole },
      { label: 'Experience', value: app.experience },
      { label: 'Expected salary', value: app.expectedSalary },
      { label: 'Notice period', value: app.noticePeriod },
    ];

    return (
      <div className="min-h-screen bg-background pb-20">
        {/* Header */}
        <div className="sticky top-0 z-40 bg-background border-b border-border">
          <div className="max-w-4xl mx-auto px-4 py-4">
            <div className="flex items-center gap-4">
              <button onClick={() => setSelectedApplication(null)} className="p-2 hover:bg-accent rounded-full transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <div className="flex-1">
                <h1 className="text-xl font-bold">Application</h1>
                <p className="text-sm text-muted-foreground">
                  {selectedJobForApplicants?.title} · Applied{' '}
                  {new Date(app.appliedAt).toLocaleDateString(undefined, {
                    day: 'numeric', month: 'short', year: 'numeric',
                  })} ({timeAgo(app.appliedAt)})
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-4xl mx-auto px-4 py-6">
          {/* Candidate Header Card */}
          <div className="bg-card border border-border rounded-xl p-6 mb-6">
            {app.isHot && (
              <div style={{ marginBottom: 12 }}>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  padding: '3px 10px', borderRadius: 999,
                  background: 'linear-gradient(135deg, #8B5CF6, #6366F1)',
                  color: '#fff', fontSize: 11, fontWeight: 800, letterSpacing: '0.05em',
                }}>
                  ⚡ HOT APPLICATION
                </span>
              </div>
            )}

            <div className="flex items-start gap-4 mb-4">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xl flex-shrink-0 overflow-hidden">
                {app.avatar
                  ? <img src={app.avatar} alt={app.name} className="w-full h-full object-cover" />
                  : initialsOf(app.name)}
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-2xl font-bold leading-tight">{app.name}</h2>
                <p className="text-muted-foreground">@{app.username}</p>
                {app.applicantTagline && <p className="text-sm mt-1">{app.applicantTagline}</p>}
                {app.applicantLocation && (
                  <p className="text-sm text-muted-foreground flex items-center gap-1 mt-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {app.applicantLocation}
                  </p>
                )}
                {/* Secondary, deliberately not the primary action. */}
                <button
                  onClick={() => navigate(`/profile/${app.username}`)}
                  className="text-sm font-medium text-primary hover:underline mt-2"
                >
                  View profile →
                </button>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-semibold flex-shrink-0 ${STATUS_PILL[app.status]}`}>
                {displayApplicationStatus(app.status)}
              </span>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-3 gap-4 p-4 bg-muted/30 rounded-lg">
              <div>
                <div className="text-xs text-muted-foreground mb-1">Experience</div>
                <div className="font-semibold">{app.experience || 'Not specified'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">Expected Salary</div>
                <div className="font-semibold">{app.expectedSalary || 'Not specified'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">Notice Period</div>
                <div className="font-semibold">{app.noticePeriod || 'Not specified'}</div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 mb-2 max-w-md flex-wrap">
            {(() => {
              const baseBtn = 'px-6 py-2 border rounded-full text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
              return (
                <>
                  <button
                    disabled={busy || app.status === 'accepted'}
                    onClick={() => setApplicantStatus(app.applicantId, 'accepted')}
                    className={`${baseBtn} border-green-600 text-green-600 hover:bg-green-50 dark:hover:bg-green-950/30 ${app.status === 'accepted' ? 'bg-green-50 dark:bg-green-950/30' : ''}`}
                  >
                    {app.status === 'accepted' ? '✓ Accepted' : 'Accept'}
                  </button>
                  <button
                    disabled={busy || app.status === 'shortlisted'}
                    onClick={() => setApplicantStatus(app.applicantId, 'shortlisted')}
                    className={`${baseBtn} border-yellow-600 text-yellow-600 hover:bg-yellow-50 dark:hover:bg-yellow-950/30 ${app.status === 'shortlisted' ? 'bg-yellow-50 dark:bg-yellow-950/30' : ''}`}
                  >
                    {app.status === 'shortlisted' ? '✓ Shortlisted' : 'Shortlist'}
                  </button>
                  <button
                    disabled={busy || app.status === 'rejected'}
                    onClick={() => setApplicantStatus(app.applicantId, 'rejected')}
                    className={`${baseBtn} border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 ${app.status === 'rejected' ? 'bg-red-50 dark:bg-red-950/30' : ''}`}
                  >
                    {app.status === 'rejected' ? '✓ Rejected' : 'Reject'}
                  </button>
                </>
              );
            })()}
          </div>
          <div className="text-xs text-muted-foreground mb-4">
            {busy
              ? 'Updating…'
              : app.status === 'pending'
                ? 'Deciding moves this application into its own section.'
                : `Filed under ${displayApplicationStatus(app.status)}.`}
          </div>

          {/* Details Sections */}
          <div className="space-y-4">
            {/* Contact Information */}
            <div className="bg-card border border-border rounded-xl p-5">
              <h3 className="font-bold text-lg mb-3 flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                Contact Information
              </h3>
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground w-24">Email:</span>
                  {app.email
                    ? <a href={`mailto:${app.email}`} className="text-primary hover:underline">{app.email}</a>
                    : <span className="text-muted-foreground">Not shared</span>}
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground w-24">Phone:</span>
                  {app.phone
                    ? <a href={`tel:${app.phone}`} className="text-primary hover:underline">{app.phone}</a>
                    : <span className="text-muted-foreground">Not shared</span>}
                </div>
              </div>
            </div>

            {/* Professional Details */}
            <div className="bg-card border border-border rounded-xl p-5">
              <h3 className="font-bold text-lg mb-3 flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                Professional Details
              </h3>
              <div className="space-y-2">
                {answers.map(({ label, value }) => (
                  <div key={label} className="flex items-start gap-2 text-sm">
                    <span className="text-muted-foreground w-32 flex-shrink-0">{label}:</span>
                    <span className={value ? '' : 'text-muted-foreground'}>{value || 'Not specified'}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Why Interested */}
            <div className="bg-card border border-border rounded-xl p-5">
              <h3 className="font-bold text-lg mb-3 flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Why are you interested?
              </h3>
              <p className={`text-sm whitespace-pre-wrap leading-relaxed ${app.whyInterested ? '' : 'text-muted-foreground'}`}>
                {app.whyInterested || 'No answer given.'}
              </p>
            </div>

            {/* Cover Letter */}
            {app.coverNote && (
              <div className="bg-card border border-border rounded-xl p-5">
                <h3 className="font-bold text-lg mb-3 flex items-center gap-2">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Cover Letter
                </h3>
                <p className="text-sm whitespace-pre-wrap leading-relaxed">{app.coverNote}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <div className="sticky top-0 z-40 bg-background border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4 mb-4">
            <button onClick={onBack} className="p-2 hover:bg-accent rounded-full transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-xl font-bold">Manage Work</h1>
          </div>

          {/* Tabs — individuals can't post jobs, companies can't apply, so each
              account type only sees the half that applies to it. */}
          <div className="flex gap-2">
            {isCompany && (
            <button
              onClick={() => setActiveTab('posts')}
              className={`px-6 py-2 rounded-full font-medium transition-colors ${
                activeTab === 'posts'
                  ? 'bg-foreground text-background'
                  : 'bg-background text-foreground border border-border hover:bg-accent'
              }`}
            >
              My Job Posts ({myJobs.length})
            </button>
            )}
            {!isCompany && (
              <button
                onClick={() => setActiveTab('applied')}
                className={`px-6 py-2 rounded-full font-medium transition-colors ${
                  activeTab === 'applied'
                    ? 'bg-foreground text-background'
                    : 'bg-background text-foreground border border-border hover:bg-accent'
                }`}
              >
                Applied Jobs ({myApplications.length})
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* My Job Posts Tab */}
        {activeTab === 'posts' && (
          <div className="space-y-4">
            {myJobs.length === 0 ? (
              <div className="text-center py-20">
                <Briefcase className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-xl font-semibold mb-2">No jobs posted yet</h3>
                <p className="text-muted-foreground">Click the + button to post your first job</p>
              </div>
            ) : (
              myJobs.map(job => (
                <button
                  key={job.id}
                  onClick={() => setSelectedJobForApplicants(job)}
                  className="w-full border border-border rounded-xl p-4 hover:bg-accent/50 transition-colors text-left"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="font-bold text-lg mb-1">{job.title}</h3>
                      {/* No applicant count here: the list payload doesn't carry
                          one, and "0 applicants" on a job with applicants is
                          worse than not saying. The real count is in the header
                          of the applicants view this row opens. */}
                      <p className="text-sm text-muted-foreground mb-2">
                        View applications · Posted {timeAgo(job.createdAt)}
                      </p>
                    </div>
                    <svg className="w-5 h-5 text-muted-foreground flex-shrink-0 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* Applied Jobs Tab */}
        {activeTab === 'applied' && !isCompany && (
          <div className="space-y-4">
            {myApplicationsLoading && myApplications.length === 0 && (
              <div className="text-center py-20 text-muted-foreground">Loading your applications…</div>
            )}
            {!myApplicationsLoading && myApplications.length === 0 && (
              <div className="text-center py-20">
                <Briefcase className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-xl font-semibold mb-2">No applications yet</h3>
                <p className="text-muted-foreground">Start applying to jobs to see them here</p>
              </div>
            )}
            {myApplications.map((app) => {
              const job = jobs.find((j) => j.id === app.jobId);
              return (
                <div key={app.jobId} className="border border-border rounded-xl p-4">
                  <h3 className="font-bold text-lg mb-1">{job?.title ?? 'Job listing'}</h3>
                  <p className="text-sm text-muted-foreground mb-3">{job?.company ?? job?.publisherName ?? ''}</p>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${STATUS_PILL[app.status]}`}>
                      {app.status === 'pending' ? '⏳ Under review' : displayApplicationStatus(app.status)}
                    </span>
                    <span className="text-xs text-muted-foreground">Applied {timeAgo(app.appliedAt)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// Post Job Form Component
function PostJobPage({ onBack, onSubmit, currentUser }: { onBack: () => void; onSubmit: (job: ApiJob) => void; currentUser: any }) {
  const [formData, setFormData] = useState({
    title: '',
    company: currentUser?.name || '',
    type: 'Full-time',
    mode: 'Remote',
    location: '',
    salary: '',
    experience: '',
    description: '',
    responsibilities: '',
    requirements: '',
    benefits: '',
    skills: '',
    applicationDeadline: '',
    contactEmail: currentUser?.email || '',
    website: '',
  });
  
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [showSkillSuggestions, setShowSkillSuggestions] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [postAsHot, setPostAsHot] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const luxuryCredits = (() => {
    try {
      return JSON.parse(localStorage.getItem('lokips_luxury_' + currentUser?.id) || '{"hotJobs":0,"hotApps":0}');
    } catch { return { hotJobs: 0, hotApps: 0 }; }
  })();
  
  // Comprehensive skills list from LinkedIn, Naukri, Internshala
  const allSkills = [
    'JavaScript', 'Python', 'Java', 'C++', 'C#', 'PHP', 'Ruby', 'Go', 'Swift', 'Kotlin',
    'TypeScript', 'React', 'Angular', 'Vue.js', 'Node.js', 'Express.js', 'Django', 'Flask',
    'Spring Boot', 'ASP.NET', 'Laravel', 'Ruby on Rails', 'HTML', 'CSS', 'Sass', 'Tailwind CSS',
    'Bootstrap', 'jQuery', 'Redux', 'Next.js', 'Nuxt.js', 'Gatsby', 'React Native', 'Flutter',
    'iOS Development', 'Android Development', 'Mobile App Development', 'SQL', 'MySQL', 'PostgreSQL',
    'MongoDB', 'Redis', 'Oracle', 'Microsoft SQL Server', 'Firebase', 'AWS', 'Azure', 'Google Cloud',
    'Docker', 'Kubernetes', 'Jenkins', 'CI/CD', 'DevOps', 'Git', 'GitHub', 'GitLab', 'Bitbucket',
    'REST API', 'GraphQL', 'Microservices', 'System Design', 'Data Structures', 'Algorithms',
    'Machine Learning', 'Deep Learning', 'AI', 'NLP', 'Computer Vision', 'TensorFlow', 'PyTorch',
    'Keras', 'Scikit-learn', 'Pandas', 'NumPy', 'Data Analysis', 'Data Science', 'Big Data',
    'Hadoop', 'Spark', 'Tableau', 'Power BI', 'Excel', 'R Programming', 'MATLAB',
    'Blockchain', 'Solidity', 'Ethereum', 'Web3', 'DeFi', 'Smart Contracts', 'Cryptocurrency',
    'UI/UX Design', 'Figma', 'Adobe XD', 'Sketch', 'Photoshop', 'Illustrator', 'InDesign',
    'Wireframing', 'Prototyping', 'User Research', 'Usability Testing', 'Design Thinking',
    'Product Management', 'Agile', 'Scrum', 'Jira', 'Confluence', 'Project Management',
    'Business Analysis', 'Requirements Gathering', 'Stakeholder Management', 'Product Strategy',
    'Digital Marketing', 'SEO', 'SEM', 'Social Media Marketing', 'Content Marketing', 'Email Marketing',
    'Google Analytics', 'Google Ads', 'Facebook Ads', 'Marketing Strategy', 'Brand Management',
    'Sales', 'Business Development', 'Lead Generation', 'CRM', 'Salesforce', 'HubSpot',
    'Customer Success', 'Account Management', 'Negotiation', 'Communication', 'Presentation Skills',
    'Leadership', 'Team Management', 'Problem Solving', 'Critical Thinking', 'Time Management',
    'Collaboration', 'Adaptability', 'Creativity', 'Attention to Detail', 'Work Ethic',
    'Financial Analysis', 'Accounting', 'Bookkeeping', 'Taxation', 'Auditing', 'QuickBooks',
    'SAP', 'ERP', 'Supply Chain Management', 'Logistics', 'Operations Management',
    'Quality Assurance', 'Testing', 'Selenium', 'Automation Testing', 'Manual Testing', 'QA',
    'Cybersecurity', 'Network Security', 'Penetration Testing', 'Ethical Hacking', 'CISSP',
    'Linux', 'Unix', 'Windows Server', 'Networking', 'TCP/IP', 'DNS', 'DHCP', 'VPN',
    'Content Writing', 'Copywriting', 'Technical Writing', 'Editing', 'Proofreading', 'Blogging',
    'Video Editing', 'Photography', 'Graphic Design', 'Animation', 'Motion Graphics', '3D Modeling',
    'Customer Service', 'Help Desk', 'Technical Support', 'Troubleshooting', 'Client Relations',
    'HR Management', 'Recruitment', 'Talent Acquisition', 'Employee Relations', 'Training & Development',
    'Legal Research', 'Contract Management', 'Compliance', 'Regulatory Affairs', 'Intellectual Property',
  ];
  
  const filteredSkills = skillInput
    ? allSkills.filter(skill => 
        skill.toLowerCase().includes(skillInput.toLowerCase()) &&
        !selectedSkills.includes(skill)
      ).slice(0, 10)
    : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title || !formData.description) {
      alert('Please fill in required fields: Job Title and Description');
      return;
    }

    // Deduct hot job credit if posting as HOT
    if (postAsHot) {
      const currentCredits = JSON.parse(localStorage.getItem('lokips_luxury_' + currentUser?.id) || '{"hotJobs":0,"hotApps":0}');
      if (currentCredits.hotJobs < 1) {
        alert('You don\'t have enough Hot Job credits. Visit ✦ Luxury to purchase more.');
        return;
      }
      const updated = { ...currentCredits, hotJobs: currentCredits.hotJobs - 1 };
      localStorage.setItem('lokips_luxury_' + currentUser?.id, JSON.stringify(updated));
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const apiJob = await createJob({
        title: formData.title,
        company: formData.company || undefined,
        location: formData.location || undefined,
        mode: normalizeMode(formData.mode),
        type: normalizeJobType(formData.type),
        salary: formData.salary || undefined,
        experience: formData.experience || undefined,
        description: formData.description,
        skills: selectedSkills,
        tags: [formData.type, formData.mode, ...selectedSkills].slice(0, 6),
        applicationDeadline: formData.applicationDeadline || undefined,
        contactEmail: formData.contactEmail || undefined,
        website: formData.website || undefined,
        isHot: postAsHot,
      });
      onSubmit(apiJob);
      setShowSuccess(true);
    } catch (err) {
      setSubmitError(apiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Success Modal
  if (showSuccess) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
        <div className="bg-background rounded-2xl p-8 max-w-md w-full mx-4 shadow-2xl border border-border relative">
          {/* Cross Icon */}
          <button
            onClick={onBack}
            className="absolute top-4 right-4 text-muted-foreground hover:text-foreground transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          
          <div className="text-center">
            <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold mb-2">Job Posted Successfully!</h2>
            <p className="text-muted-foreground mb-2">Your job posting is now live and visible to all users</p>
            <p className="text-sm text-muted-foreground/70 mb-6">Redirecting back to work page</p>
            <button
              onClick={onBack}
              className="w-full py-3 bg-primary text-primary-foreground rounded-full font-semibold hover:bg-primary/90 transition-colors"
            >
              View All Jobs
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <div className="sticky top-0 z-40 bg-background border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 hover:bg-accent rounded-full transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-xl font-bold">Post a Job</h1>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Job Title */}
        <div>
          <label className="block text-sm font-medium mb-2">Job Title <span className="text-red-500">*</span></label>
          <input
            type="text"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            placeholder="e.g. Senior AI Engineer"
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
            required
          />
        </div>

        {/* Company Name */}
        <div>
          <label className="block text-sm font-medium mb-2">Company Name <span className="text-red-500">*</span></label>
          <input
            type="text"
            value={formData.company}
            onChange={(e) => setFormData({ ...formData, company: e.target.value })}
            className="w-full px-4 py-3 rounded-lg border border-border bg-muted/50 focus:ring-2 focus:ring-primary/20 outline-none"
            readOnly={currentUser?.type === 'company'}
            required
          />
          {(currentUser?.type === 'company') && (
            <p className="text-xs text-muted-foreground mt-1">Company name is auto-filled from your account</p>
          )}
        </div>

        {/* Job Type & Work Mode */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Job Type <span className="text-red-500">*</span></label>
            <select
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
              required
            >
              <option value="Full-time">Full-time</option>
              <option value="Part-time">Part-time</option>
              <option value="Internship">Internship</option>
              <option value="Contract">Contract</option>
              <option value="Freelance">Freelance</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Work Mode <span className="text-red-500">*</span></label>
            <select
              value={formData.mode}
              onChange={(e) => setFormData({ ...formData, mode: e.target.value })}
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
              required
            >
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="On-site">On-site</option>
            </select>
          </div>
        </div>

        {/* Location */}
        <div>
          <label className="block text-sm font-medium mb-2">Location</label>
          <input
            type="text"
            value={formData.location}
            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
            placeholder="e.g. Bangalore, India"
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
          />
          <p className="text-xs text-muted-foreground mt-1">Leave empty for fully remote</p>
        </div>

        {/* Salary & Experience */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Salary</label>
            <input
              type="text"
              value={formData.salary}
              onChange={(e) => setFormData({ ...formData, salary: e.target.value })}
              placeholder="e.g. ₹25L-₹45L/yr"
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
            />
            <p className="text-xs text-muted-foreground mt-1">Jobs with salary get 3x more applies</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Experience</label>
            <select
              value={formData.experience}
              onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
            >
              <option value="">Select experience</option>
              <option value="Fresher">Fresher</option>
              <option value="0-1 years">0-1 years</option>
              <option value="1-2 years">1-2 years</option>
              <option value="2-3 years">2-3 years</option>
              <option value="3-4 years">3-4 years</option>
              <option value="4-5 years">4-5 years</option>
              <option value="5-6 years">5-6 years</option>
              <option value="6-7 years">6-7 years</option>
              <option value="7-8 years">7-8 years</option>
              <option value="8+ years">8+ years</option>
            </select>
          </div>
        </div>

        {/* Job Description */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium">Job Description <span className="text-red-500">*</span></label>
            <button
              type="button"
              onClick={() => {
                // TODO: Add Claude API integration when backend is connected
                alert('AI JD generation will be available soon! This will use Claude API to automatically write a job description based on the job title.');
              }}
              className="px-4 py-1.5 bg-gradient-to-r from-yellow-400 to-yellow-500 text-black rounded-full text-sm font-medium hover:from-yellow-500 hover:to-yellow-600 transition-all shadow-sm"
            >
              ✨ Ask AI
            </button>
          </div>
          <textarea
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            placeholder="Describe the role, team, company culture..."
            rows={6}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none resize-none"
            required
          />
        </div>

        {/* Key Responsibilities */}
        <div>
          <label className="block text-sm font-medium mb-2">Key Responsibilities</label>
          <textarea
            value={formData.responsibilities}
            onChange={(e) => setFormData({ ...formData, responsibilities: e.target.value })}
            placeholder="• Lead development of...&#10;• Collaborate with..."
            rows={4}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none resize-none"
          />
        </div>

        {/* Requirements */}
        <div>
          <label className="block text-sm font-medium mb-2">Requirements</label>
          <textarea
            value={formData.requirements}
            onChange={(e) => setFormData({ ...formData, requirements: e.target.value })}
            placeholder="• B.Tech in CS&#10;• 3+ years Python..."
            rows={4}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none resize-none"
          />
        </div>

        {/* Benefits & Perks */}
        <div>
          <label className="block text-sm font-medium mb-2">Benefits & Perks</label>
          <textarea
            value={formData.benefits}
            onChange={(e) => setFormData({ ...formData, benefits: e.target.value })}
            placeholder="• Health insurance&#10;• Stock options..."
            rows={3}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none resize-none"
          />
        </div>

        {/* Required Skills */}
        <div>
          <label className="block text-sm font-medium mb-2">Required Skills (Max 5)</label>
          
          {/* Selected Skills */}
          {selectedSkills.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {selectedSkills.map((skill, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-full text-sm font-medium"
                >
                  {skill}
                  <button
                    type="button"
                    onClick={() => setSelectedSkills(selectedSkills.filter((_, i) => i !== idx))}
                    className="hover:bg-primary-foreground/20 rounded-full p-0.5 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </span>
              ))}
            </div>
          )}
          
          {/* Skill Input with Autocomplete */}
          {selectedSkills.length < 5 && (
            <div className="relative">
              <input
                type="text"
                value={skillInput}
                onChange={(e) => {
                  setSkillInput(e.target.value);
                  setShowSkillSuggestions(true);
                }}
                onFocus={() => setShowSkillSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSkillSuggestions(false), 200)}
                placeholder="Type to search skills (e.g., Python, Communication)"
                className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
              />
              
              {/* Suggestions Dropdown */}
              {showSkillSuggestions && (filteredSkills.length > 0 || skillInput.trim()) && (
                <div className="absolute z-10 w-full mt-1 bg-background border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto">
                  {filteredSkills.map((skill, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (selectedSkills.length < 5) {
                          setSelectedSkills([...selectedSkills, skill]);
                          setSkillInput('');
                        }
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-accent transition-colors"
                    >
                      {skill}
                    </button>
                  ))}
                  {/* Add custom skill option */}
                  {skillInput.trim() && !filteredSkills.some(s => s.toLowerCase() === skillInput.toLowerCase()) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedSkills.length < 5 && skillInput.trim()) {
                          setSelectedSkills([...selectedSkills, skillInput.trim()]);
                          setSkillInput('');
                        }
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-accent transition-colors border-t border-border"
                    >
                      <span className="text-primary">+ Add "{skillInput.trim()}"</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          
          {selectedSkills.length >= 5 && (
            <p className="text-xs text-muted-foreground mt-2">Maximum 5 skills reached</p>
          )}
        </div>

        {/* Application Deadline */}
        <div>
          <label className="block text-sm font-medium mb-2">Application Deadline</label>
          <input
            type="date"
            value={formData.applicationDeadline}
            onChange={(e) => setFormData({ ...formData, applicationDeadline: e.target.value })}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
          />
        </div>

        {/* Contact Email */}
        <div>
          <label className="block text-sm font-medium mb-2">Contact Email</label>
          <input
            type="email"
            value={formData.contactEmail}
            onChange={(e) => setFormData({ ...formData, contactEmail: e.target.value })}
            className="w-full px-4 py-3 rounded-lg border border-border bg-muted/50 focus:ring-2 focus:ring-primary/20 outline-none"
          />
        </div>

        {/* Company Website */}
        <div>
          <label className="block text-sm font-medium mb-2">Company Website</label>
          <input
            type="text"
            value={formData.website}
            onChange={(e) => {
              let value = e.target.value;
              // Auto-add https:// if user enters www. or domain without protocol
              if (value && !value.startsWith('http://') && !value.startsWith('https://')) {
                if (value.startsWith('www.') || value.includes('.')) {
                  // Don't auto-add while typing, only on blur
                }
              }
              setFormData({ ...formData, website: value });
            }}
            onBlur={(e) => {
              let value = e.target.value;
              if (value && !value.startsWith('http://') && !value.startsWith('https://')) {
                if (value.startsWith('www.') || value.includes('.')) {
                  value = 'https://' + value;
                  setFormData({ ...formData, website: value });
                }
              }
            }}
            placeholder="company.com or www.company.com"
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:ring-2 focus:ring-primary/20 outline-none"
          />
          <p className="text-xs text-muted-foreground mt-1">https:// will be added automatically</p>
        </div>

        {/* Hot Job Toggle */}
        <div className={`border rounded-xl p-4 transition-all ${postAsHot ? 'border-orange-400 bg-orange-50/30 dark:bg-orange-950/20' : 'border-border'}`}>
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">🔥 Post as HOT Job</span>
                {postAsHot && (
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#ef4444', background: '#fee2e2', padding: '2px 8px', borderRadius: 999 }}>
                    SELECTED
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Pin at top of feed & search · Uses 1 credit
                {luxuryCredits.hotJobs > 0
                  ? <span className="text-green-600 ml-1">({luxuryCredits.hotJobs} available)</span>
                  : <span className="text-red-500 ml-1">(No credits — <button type="button" className="underline" onClick={() => {}}>Buy in ✦ Luxury</button>)</span>
                }
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPostAsHot(!postAsHot)}
              style={{
                width: 44, height: 24, borderRadius: 12,
                background: postAsHot ? '#ef4444' : '#CBD5E1',
                position: 'relative', border: 'none', cursor: 'pointer', transition: 'background 0.2s',
              }}
            >
              <span style={{
                position: 'absolute', top: 2, left: postAsHot ? 22 : 2,
                width: 20, height: 20, borderRadius: '50%', background: '#fff',
                transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
              }} />
            </button>
          </div>
        </div>

        {/* Submit Buttons */}
        {submitError && (
          <p className="text-sm text-destructive text-center">{submitError}</p>
        )}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className={`flex-1 py-4 rounded-full font-bold text-lg transition-all disabled:opacity-60 ${postAsHot
              ? 'bg-gradient-to-r from-orange-500 to-red-500 text-white hover:opacity-90'
              : 'bg-primary text-primary-foreground hover:bg-primary/90'
            }`}
          >
            {isSubmitting ? 'Posting...' : postAsHot ? '🔥 Post as HOT Job' : 'Post Job'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Map an ApiJob from the backend to the legacy Job shape used by the UI. */
function adaptApiJobToJob(j: ApiJob): Job {
  return {
    id: j.id,
    title: j.title,
    company: j.company ?? '',
    companyHandle: j.publisherHandle ?? '',
    companyLogo: j.publisherAvatar ?? undefined,
    location: j.location ?? undefined,
    mode: displayMode(j.mode),
    type: displayJobType(j.type),
    salary: j.salary ?? undefined,
    experience: j.experience ?? undefined,
    description: j.description,
    skills: j.skills,
    tags: j.tags,
    publisherId: j.publisherId,
    publisherName: j.publisherName ?? '',
    publisherType: 'user',
    applicants: [],
    createdAt: j.createdAt,
    isHotJob: j.isHot,
    hotJobBadge: j.isHot,
    hasApplied: j.hasApplied,
    applicationStatus: j.applicationStatus,
  };
}

export default function Work() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilters, setSelectedFilters] = useState<string[]>(['All']);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [view, setView] = useState<'feed' | 'post' | 'detail' | 'apply' | 'manage' | 'luxury'>('feed');
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [fromProfileHandle, setFromProfileHandle] = useState<string | null>(null);

  const FILTERS = ['All', 'Hot', 'Remote', 'Hybrid', 'On-site', 'Full-time', 'Part-time', 'Internship', 'Contract', 'Freelance'];

  const isCompany = user?.type === 'company';

  const { jobs: apiJobs, isLoading: isLoadingJobs, error: jobsError, prependJob, refresh: refreshJobs } = useJobs();
  const jobs: Job[] = apiJobs.map(adaptApiJobToJob);

  // The viewer's own applications, jobId → status. Each job payload already
  // carries `hasApplied`/`applicationStatus`, so this is only needed for jobs
  // not in the current list and for the optimistic entry we add on submit.
  const [myApplications, setMyApplications] = useState<Record<string, ApplicationStatus>>({});
  useEffect(() => {
    if (!user) return;
    fetchMyApplications()
      .then((apps) => {
        setMyApplications((prev) => {
          const next = { ...prev };
          for (const a of apps) next[a.jobId] = a.status;
          return next;
        });
      })
      .catch(() => {/* ignore — the job payload's hasApplied still gates Apply */});
  }, [user]);

  // Handle ?openJob=<id> URL param (from profile Work tab)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const openJobId = params.get('openJob');
    const shouldApply = params.get('apply') === 'true';
    const fromProfile = params.get('fromProfile');
    if (!openJobId || isLoadingJobs) return;

    const apiJob = apiJobs.find((j) => j.id === openJobId);
    if (!apiJob) return;

    const job = adaptApiJobToJob(apiJob);
    if (fromProfile) setFromProfileHandle(fromProfile);

    setSelectedJob(job);
    if (shouldApply) {
      setView('apply');
    } else {
      setView('detail');
    }
    navigate('/work', { replace: true });
  }, [location.search, isLoadingJobs, apiJobs]);

  const handleFilterClick = (filter: string) => {
    if (filter === 'All') {
      setSelectedFilters(['All']);
    } else {
      const newFilters = selectedFilters.filter(f => f !== 'All');
      if (selectedFilters.includes(filter)) {
        const updated = newFilters.filter(f => f !== filter);
        setSelectedFilters(updated.length === 0 ? ['All'] : updated);
      } else {
        setSelectedFilters([...newFilters, filter]);
      }
    }
  };

  const filteredJobs = jobs.filter(job => {
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const searchableText = [
        job.title,
        job.company,
        job.description,
        job.location || '',
        ...job.skills,
        ...job.tags,
        job.type,
        job.mode,
      ].join(' ').toLowerCase();
      
      if (!searchableText.includes(query)) return false;
    }

    // Category filters
    if (!selectedFilters.includes('All')) {
      const matchesFilter = selectedFilters.some(filter =>
        (filter === 'Hot' && job.isHotJob) ||
        job.mode === filter ||
        job.type === filter
      );
      if (!matchesFilter) return false;
    }

    return true;
  });

  // Sort: Hot Jobs first, then by createdAt desc
  const sortedFilteredJobs = [
    ...filteredJobs.filter(j => j.isHotJob),
    ...filteredJobs.filter(j => !j.isHotJob),
  ];

  const handlePostJob = (apiJob: ApiJob) => {
    prependJob(apiJob);
    // Success modal is handled in PostJobPage component
  };

  /**
   * The viewer's application status for a job, or null if they haven't applied.
   * The server's own view of the job wins — it's re-fetched — with the local map
   * covering the optimistic window between submit and the next refresh.
   */
  const applicationStatusFor = (jobId: string): ApplicationStatus | null => {
    const apiJob = apiJobs.find((j) => j.id === jobId);
    if (apiJob?.hasApplied) return apiJob.applicationStatus ?? 'pending';
    return myApplications[jobId] ?? null;
  };

  const handleApplyJob = async (application: any): Promise<{ ok: boolean; error?: string }> => {
    const jobId: string = application.jobId;
    if (applicationStatusFor(jobId)) {
      return { ok: false, error: 'You have already applied to this job.' };
    }
    // Optimistic update — a fresh application always starts as pending.
    setMyApplications((prev) => ({ ...prev, [jobId]: 'pending' }));
    try {
      // Send the WHOLE form. These answers used to be collected and dropped,
      // leaving the publisher with nothing but a cover note to judge.
      await applyToJob(jobId, {
        coverNote: application.coverLetter || undefined,
        whyInterested: application.whyInterested || undefined,
        phone: application.applicantPhone || undefined,
        currentRole: application.currentRole || undefined,
        experience: application.experience || undefined,
        expectedSalary: application.expectedSalary || undefined,
        noticePeriod: application.noticePeriod || undefined,
        isHot: application.isHotApplication || false,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // An application already exists — our view was stale. Keep the "Applied"
        // state and re-fetch so every button for this job corrects itself.
        void refreshJobs();
      } else {
        setMyApplications((prev) => {
          const next = { ...prev };
          delete next[jobId];
          return next;
        });
      }
      return {
        ok: false,
        error: apiErrorMessage(err) || 'Could not submit your application. Please try again.',
      };
    }

    // Create notification for job poster (local — no notifications API needed here)
    const job = jobs.find(j => j.id === application.jobId);
    if (job) {
      const notifications = JSON.parse(localStorage.getItem('lokips_notifications') || '[]');
      const notification = {
        id: 'notif-' + Date.now(),
        type: 'job_application',
        userId: job.publisherId,
        fromUser: {
          id: user?.id || '',
          name: application.applicantName,
          username: user?.username || '',
          avatar: user?.avatar || null,
        },
        message: `${application.applicantName} applied for ${job.title}`,
        jobTitle: job.title,
        jobId: job.id,
        read: false,
        createdAt: Date.now(),
      };
      notifications.unshift(notification);
      localStorage.setItem('lokips_notifications', JSON.stringify(notifications));
    }
    return { ok: true };
  };

  // Show different views
  if (view === 'luxury') {
    return <LuxuryPage onBack={() => setView('feed')} currentUser={user} />;
  }

  if (view === 'post') {
    return <PostJobPage onBack={() => setView('feed')} onSubmit={handlePostJob} currentUser={user} />;
  }

  if (view === 'detail' && selectedJob) {
    return (
      <JobDetailPage
        job={selectedJob}
        onBack={() => {
          if (fromProfileHandle) {
            // Navigate back to the profile's Work tab
            const handle = fromProfileHandle;
            setFromProfileHandle(null);
            setSelectedJob(null);
            setView('feed');
            navigate(`/profile/${handle}?tab=work`);
          } else {
            setSelectedJob(null);
            setView('feed');
          }
        }}
        onApply={() => setView('apply')}
        showApplyButton={!isCompany}
        applicationStatus={applicationStatusFor(selectedJob.id)}
      />
    );
  }

  if (view === 'apply' && selectedJob) {
    return (
      <ApplyJobPage
        job={selectedJob}
        onBack={() => setView('detail')}
        // Hand the promise back so ApplyJobPage can tell success from failure —
        // it only shows its success modal once the server has accepted. Nothing
        // here changes the view, so the child stays mounted throughout.
        onSubmit={(application) => handleApplyJob(application)}
        currentUser={user}
      />
    );
  }

  if (view === 'manage') {
    return (
      <ManageWorkPage
        onBack={() => setView('feed')}
        currentUser={user}
        jobs={jobs}
        isCompany={isCompany}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <SEO 
        title="Work - Find Jobs & Opportunities"
        description="Browse and apply for jobs in AI, tech, and more"
      />

      {/* Header */}
      <div className="sticky top-0 z-40 bg-background border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-2xl font-bold">Work</h1>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setView('luxury')}
                style={{
                  padding: '6px 14px',
                  borderRadius: 20,
                  background: 'linear-gradient(135deg, #FF6B35 0%, #8B5CF6 100%)',
                  color: '#fff',
                  border: 'none',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                ✦ Luxury
              </button>
              <button
                onClick={() => setView('manage')}
                className="p-2 hover:bg-accent rounded-full transition-colors"
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Search Bar + Filter Icon */}
          <div className="flex gap-2 items-center">
            <div className="flex-1">
              <AnimatedSearchBar value={searchQuery} onChange={setSearchQuery} />
            </div>
            {/* Filter icon button — always visible */}
            <div className="relative">
              <button
                onClick={() => setShowFilterDropdown(!showFilterDropdown)}
                style={{
                  position: 'relative',
                  padding: '11px 14px',
                  borderRadius: 20,
                  border: '1px solid #CFD9DE',
                  background: showFilterDropdown || !selectedFilters.includes('All') ? '#0F1419' : '#EFF3F4',
                  color: showFilterDropdown || !selectedFilters.includes('All') ? '#FFFFFF' : '#0F1419',
                  cursor: 'pointer',
                  fontSize: 15,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
                </svg>
                {!selectedFilters.includes('All') && (
                  <span style={{ fontSize: 11, fontWeight: 700, background: '#1D9BF0', color: '#fff', borderRadius: '50%', width: 16, height: 16, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    {selectedFilters.length}
                  </span>
                )}
              </button>

              {/* Filter dropdown */}
              {showFilterDropdown && (
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  zIndex: 100,
                  minWidth: 200,
                  border: '1px solid #EFF3F4',
                  borderRadius: 12,
                  background: '#FFFFFF',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.12)',
                  maxHeight: 320,
                  overflowY: 'auto',
                }}>
                  {FILTERS.map(filter => (
                    <button
                      key={filter}
                      onClick={() => {
                        handleFilterClick(filter);
                        if (filter === 'All') setShowFilterDropdown(false);
                      }}
                      style={{
                        width: '100%',
                        padding: '11px 16px',
                        textAlign: 'left',
                        border: 'none',
                        borderBottom: '1px solid #EFF3F4',
                        background: selectedFilters.includes(filter) ? '#E8F5FD' : 'transparent',
                        color: '#0F1419',
                        fontSize: 14,
                        fontWeight: selectedFilters.includes(filter) ? 600 : 400,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>{filter}</span>
                      {selectedFilters.includes(filter) && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1D9BF0" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Job Listings */}
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        {sortedFilteredJobs.map(job => (
          <JobCard
            key={job.id}
            job={job}
            onClick={() => {
              setSelectedJob(job);
              setView('detail');
            }}
            onApply={() => {
              setSelectedJob(job);
              setView('apply');
            }}
            showApplyButton={!isCompany}
            applicationStatus={applicationStatusFor(job.id)}
          />
        ))}

        {sortedFilteredJobs.length === 0 && (
          <div className="text-center py-20">
            <Briefcase className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-xl font-semibold mb-2">No jobs found</h3>
            <p className="text-muted-foreground">Try adjusting your filters or search query</p>
          </div>
        )}
      </div>

      {/* Floating Add (post a job) — company accounts only. */}
      {isCompany && (
        <button
          onClick={() => setView('post')}
          className="fixed bottom-20 right-6 w-14 h-14 bg-primary text-primary-foreground rounded-full shadow-lg hover:shadow-xl transition-all flex items-center justify-center z-50"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}

// Create demo user profiles for job posters
function createDemoJobPosterProfiles() {
  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
  
  const demoProfiles = [
    {
      id: 'demo-company-1',
      username: 'techvision',
      name: 'TechVision AI',
      email: 'contact@techvision.ai',
      bio: 'Leading AI research company building the future of machine learning and NLP.',
      avatar: null as string | null,
      accountType: 'company',
      isCompany: true,
      interests: ['AI', 'Machine Learning', 'Technology'],
      followingList: [] as string[],
      createdAt: Date.now() - 86400000 * 30,
    },
    {
      id: 'demo-company-2',
      username: 'startuphub',
      name: 'StartupHub',
      email: 'hr@startuphub.com',
      bio: 'Fast-growing startup focused on modern web development and innovation.',
      avatar: null as string | null,
      accountType: 'company',
      isCompany: true,
      interests: ['Web Development', 'Startups', 'Technology'],
      followingList: [] as string[],
      createdAt: Date.now() - 86400000 * 25,
    },
    {
      id: 'demo-company-3',
      username: 'innovatecorp',
      name: 'InnovateCorp',
      email: 'careers@innovatecorp.com',
      bio: 'B2B SaaS platform revolutionizing product management and business operations.',
      avatar: null as string | null,
      accountType: 'company',
      isCompany: true,
      interests: ['SaaS', 'Product Management', 'Business'],
      followingList: [] as string[],
      createdAt: Date.now() - 86400000 * 20,
    },
    {
      id: 'demo-company-4',
      username: 'cryptolabs',
      name: 'CryptoLabs',
      email: 'team@cryptolabs.io',
      bio: 'Building the future of decentralized finance and blockchain technology.',
      avatar: null as string | null,
      accountType: 'company',
      isCompany: true,
      interests: ['Blockchain', 'DeFi', 'Web3'],
      followingList: [] as string[],
      createdAt: Date.now() - 86400000 * 15,
    },
    {
      id: 'demo-company-5',
      username: 'cloudscale',
      name: 'CloudScale',
      email: 'jobs@cloudscale.com',
      bio: 'Cloud infrastructure and DevOps solutions for modern enterprises.',
      avatar: null as string | null,
      accountType: 'company',
      isCompany: true,
      interests: ['Cloud Computing', 'DevOps', 'Infrastructure'],
      followingList: [] as string[],
      createdAt: Date.now() - 86400000 * 10,
    },
  ];

  // Add demo profiles if they don't exist
  demoProfiles.forEach(profile => {
    const exists = allUsers.some((u: any) => u.id === profile.id);
    if (!exists) {
      allUsers.push(profile);
    }
  });

  localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
}

// Demo Jobs
function getDemoJobs(): Job[] {
  return [
    {
      id: 'job-demo-1',
      title: 'Senior AI Engineer',
      tagline: 'Build the future of AI with us!',
      company: 'TechVision AI',
      companyHandle: 'techvision',
      location: 'Bangalore',
      mode: 'Hybrid',
      type: 'Full-time',
      salary: '₹25-45L',
      experience: '3-5 years',
      description: 'Looking for experienced ML engineers to join our AI research team. Work on cutting-edge NLP and computer vision projects.',
      responsibilities: '• Lead development of ML models\n• Collaborate with research team\n• Deploy models to production',
      requirements: '• B.Tech in CS or related field\n• 3+ years Python experience\n• Strong ML fundamentals',
      benefits: '• Health insurance\n• Stock options\n• Flexible hours',
      skills: ['Python', 'PyTorch', 'TensorFlow', 'NLP'],
      tags: ['Full-time', 'Hybrid', 'Python', 'PyTorch', 'TensorFlow', 'NLP'],
      publisherId: 'demo-company-1',
      publisherName: 'TechVision AI',
      publisherType: 'company',
      applicants: [],
      status: 'active',
      views: 0,
      createdAt: Date.now() - 7200000,
    },
    {
      id: 'job-demo-2',
      title: 'Frontend Developer Intern',
      company: 'StartupHub',
      companyHandle: 'startuphub',
      mode: 'Remote',
      type: 'Internship',
      salary: '₹15-25K/mo',
      experience: 'Fresher welcome',
      description: 'Join our frontend team and learn React, TypeScript, and modern web development. Perfect for students and recent graduates.',
      responsibilities: '• Build UI components\n• Write clean code\n• Learn from senior developers',
      requirements: '• Basic HTML, CSS, JavaScript\n• Passion for learning\n• Good communication',
      benefits: '• Mentorship program\n• Certificate\n• Pre-placement offer',
      skills: ['React', 'JavaScript', 'HTML', 'CSS'],
      tags: ['Internship', 'Remote', 'React', 'JavaScript'],
      publisherId: 'demo-company-2',
      publisherName: 'StartupHub',
      publisherType: 'company',
      applicants: [],
      status: 'active',
      views: 0,
      createdAt: Date.now() - 18000000,
    },
    {
      id: 'job-demo-3',
      title: 'Product Manager',
      tagline: 'Shape the future of our products',
      company: 'InnovateCorp',
      companyHandle: 'innovatecorp',
      location: 'Mumbai',
      mode: 'On-site',
      type: 'Full-time',
      salary: '₹18-30L',
      experience: '2-4 years',
      description: 'Lead product strategy and execution for our B2B SaaS platform. Work with engineering, design, and business teams.',
      responsibilities: '• Define product roadmap\n• Analyze user feedback\n• Coordinate with stakeholders',
      requirements: '• 2+ years PM experience\n• Strong analytical skills\n• Agile methodology knowledge',
      benefits: '• Competitive salary\n• ESOP\n• Learning budget',
      skills: ['Product Management', 'Analytics', 'Agile'],
      tags: ['Full-time', 'On-site', 'Product Management'],
      publisherId: 'demo-company-3',
      publisherName: 'InnovateCorp',
      publisherType: 'company',
      applicants: [],
      status: 'active',
      views: 0,
      createdAt: Date.now() - 43200000,
    },
    {
      id: 'job-demo-4',
      title: 'Blockchain Developer',
      tagline: 'Build decentralized applications',
      company: 'CryptoLabs',
      companyHandle: 'cryptolabs',
      mode: 'Remote',
      type: 'Contract',
      salary: '$80-120/hr',
      experience: '2+ years',
      description: 'Develop smart contracts and DeFi protocols. Work with cutting-edge blockchain technology.',
      responsibilities: '• Write Solidity contracts\n• Audit smart contracts\n• Build Web3 integrations',
      requirements: '• 2+ years blockchain development\n• Solidity expertise\n• Understanding of DeFi',
      benefits: '• Flexible hours\n• Remote work\n• Crypto payments',
      skills: ['Solidity', 'Ethereum', 'Web3', 'DeFi'],
      tags: ['Contract', 'Remote', 'Solidity', 'Ethereum'],
      publisherId: 'demo-company-4',
      publisherName: 'CryptoLabs',
      publisherType: 'company',
      applicants: [],
      status: 'active',
      views: 0,
      createdAt: Date.now() - 86400000,
    },
    {
      id: 'job-demo-5',
      title: 'DevOps Engineer',
      company: 'CloudScale',
      companyHandle: 'cloudscale',
      location: 'Delhi NCR',
      mode: 'Hybrid',
      type: 'Full-time',
      salary: '₹20-35L',
      experience: '3-6 years',
      description: 'Manage cloud infrastructure and CI/CD pipelines. Work with AWS, Kubernetes, and modern DevOps tools.',
      responsibilities: '• Manage AWS infrastructure\n• Build CI/CD pipelines\n• Monitor system performance',
      requirements: '• 3+ years DevOps experience\n• AWS certification preferred\n• Strong scripting skills',
      benefits: '• Health insurance\n• Work from home\n• Training budget',
      skills: ['AWS', 'Kubernetes', 'Docker', 'Terraform'],
      tags: ['Full-time', 'Hybrid', 'AWS', 'Kubernetes'],
      publisherId: 'demo-company-5',
      publisherName: 'CloudScale',
      publisherType: 'company',
      applicants: [],
      status: 'active',
      views: 0,
      createdAt: Date.now() - 172800000,
    },
  ];
}