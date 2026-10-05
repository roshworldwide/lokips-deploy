/**
 * Verified Badge System & Portfolio Components
 * - VerifiedBadge: reusable blue checkmark SVG
 * - VerifySuccessAnimation: in-app overlay for verification success
 * - PortfolioPage: public portfolio display component
 * - ShareProfileMenu: bottom sheet for sharing profile & portfolio
 * - isUserVerified: cached verification check utility
 */
import React, { useId, useState, useEffect } from 'react';

// ─── Verified Users Cache ──────────────────────────────────────────────────────
let verifiedUsersCache: Set<string> | null = null;

export function loadVerifiedCache() {
  try {
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    verifiedUsersCache = new Set(allUsers.filter((u: any) => u.isVerified).map((u: any) => u.id));
  } catch {
    verifiedUsersCache = new Set();
  }
}

export function isUserVerified(userId: string): boolean {
  if (!userId) return false;
  if (!verifiedUsersCache) loadVerifiedCache();
  return verifiedUsersCache!.has(userId);
}

export function invalidateVerifiedCache() {
  verifiedUsersCache = null;
}

// ─── SubscriptionBadge (Tier Insignia) ─────────────────────────────────────────
// Hexagon plate + crown, one colourway per tier: crimson for Bureaucrat, cobalt
// for Portfolio. Mirrors the Canvas-drawn seal in the Android app
// (app/src/main/java/com/lokips/android/ui/components/SubscriptionBadge.kt) —
// same 24x24 geometry and hex values on both clients.
//
// The rim sweep is only worth animating at badge sizes it actually reads as a
// shine (>=40px); below that it's a static seal, same cutoff as Android's
// SHINE_MIN_SIZE. Gradient/filter ids are suffixed with a per-instance id
// (useId) so multiple badges on one page don't clobber each other's <defs>.
const TIER_SKIN = {
  portfolio: {
    label: 'Portfolio',
    gradientKey: 'hBlue',
    glowKey: 'glowBlue',
    top: '#8FD1FF',
    mid: '#2E7FF0',
    bottom: '#0F4EA8',
    edge: '#073C82',
    crown: '#052A5C',
    rim: '#D9EEFF',
    spark: '#F2FAFF',
  },
  bureaucrat: {
    label: 'Bureaucrat',
    gradientKey: 'hRed',
    glowKey: 'glowRed',
    top: '#FF9C86',
    mid: '#DC2F2A',
    bottom: '#8A1014',
    edge: '#64090D',
    crown: '#45080A',
    rim: '#FFD9CD',
    spark: '#FFF1EB',
  },
} as const;

const SWEEP_MIN_SIZE = 40;

export function SubscriptionBadge({ tier, size = 14 }: { tier: 'portfolio' | 'bureaucrat'; size?: number }) {
  const uid = useId();
  const skin = TIER_SKIN[tier];
  const gradientId = `${skin.gradientKey}-${uid}`;
  const glowId = `${skin.glowKey}-${uid}`;
  const showSweep = size >= SWEEP_MIN_SIZE;

  return (
    <svg
      className="tier-insignia"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={`${skin.label} tier insignia`}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.top} />
          <stop offset=".5" stopColor={skin.mid} />
          <stop offset="1" stopColor={skin.bottom} />
        </linearGradient>
        {showSweep && (
          <filter id={glowId} x="-70%" y="-70%" width="240%" height="240%">
            <feGaussianBlur stdDeviation="1.1" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        )}
      </defs>
      <path
        d="M12 1 L21.5 6.5 L21.5 17.5 L12 23 L2.5 17.5 L2.5 6.5 Z"
        fill={`url(#${gradientId})`}
        stroke={skin.edge}
        strokeWidth=".7"
        strokeLinejoin="round"
      />
      <path
        d="M7.3 15.2 L7.3 8 L10.15 10.9 L12 6.8 L13.85 10.9 L16.7 8 L16.7 15.2 Z
           M7.3 16.4 h9.4 v1.7 h-9.4 z"
        fill={skin.crown}
      />
      <path
        d="M12 1.8 L20.83 6.9 L20.83 17.1 L12 22.2 L3.17 17.1 L3.17 6.9 Z"
        fill="none"
        stroke={skin.rim}
        strokeWidth=".7"
        opacity=".18"
        strokeLinejoin="round"
      />
      {showSweep && (
        <g filter={`url(#${glowId})`}>
          <path
            className="sweep-tail"
            d="M12 1.8 L20.83 6.9 L20.83 17.1 L12 22.2 L3.17 17.1 L3.17 6.9 Z"
            pathLength={100}
            fill="none"
            stroke={skin.rim}
            strokeWidth="1.1"
            strokeLinecap="round"
            strokeDasharray="22 78"
            opacity=".38"
          />
          <path
            className="sweep-head"
            d="M12 1.8 L20.83 6.9 L20.83 17.1 L12 22.2 L3.17 17.1 L3.17 6.9 Z"
            pathLength={100}
            fill="none"
            stroke={skin.spark}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="8 92"
          />
        </g>
      )}
    </svg>
  );
}

export function normalizeTier(tier: unknown): 'portfolio' | 'bureaucrat' | null {
  if (tier === 'portfolio') return 'portfolio';
  if (tier === 'bureaucrat' || tier === 'bureaucrate') return 'bureaucrat';
  return null;
}

// Resolve a user's subscription tier for the crown badge. The old implementation
// only looked in a legacy `lokips_all_users` array that the API-driven app never
// populates, so the badge never appeared after an upgrade. Primary source is now
// the logged-in user cache (which carries subscriptionTier), so the current
// user's crown shows the moment they upgrade — on their profile and everywhere
// their id appears. (Issue 9.)
export function getUserSubscriptionTier(userId: string): 'portfolio' | 'bureaucrat' | null {
  try {
    const cur = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (cur && cur.id === userId) return normalizeTier(cur.subscriptionTier || cur.tier);
    const allUsers: any[] = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const user = allUsers.find((u) => u.id === userId);
    return user ? normalizeTier(user.subscriptionTier || user.tier) : null;
  } catch {
    return null;
  }
}

// ─── VerifiedBadge ─────────────────────────────────────────────────────────────
// Blue (#1D9BF0) for individual / club users, yellow (#F5A623) for company users.
export type VerifiedUserType = 'individual' | 'company' | 'club' | 'user';

export function VerifiedBadge({
  size = 16,
  userType,
}: { size?: number; userType?: VerifiedUserType }) {
  const fill = userType === 'company' ? '#F5A623' : '#1D9BF0';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label="Verified"
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
    >
      <circle cx="12" cy="12" r="10" fill={fill} />
      <path
        d="M9 12.5L11 14.5L15.5 10"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ─── VerifySuccessAnimation ────────────────────────────────────────────────────
export function VerifySuccessAnimation({ onDone }: { onDone?: () => void }) {
  const [phase, setPhase] = useState<'animating' | 'message'>('animating');

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('message'), 1200);
    const t2 = setTimeout(() => { onDone?.(); }, 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onDone]);

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 10000, animation: 'vbFadeIn 0.3s ease',
    }}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, padding: '40px 48px',
        textAlign: 'center', maxWidth: 320, width: '85%',
        animation: 'vbScaleIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
      }}>
        {phase === 'animating' ? (
          <div style={{ marginBottom: 16 }}>
            <svg width="80" height="80" viewBox="0 0 80 80" style={{ animation: 'vbBadgePop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) 0.2s both' }}>
              <circle cx="40" cy="40" r="36" fill="#1D9BF0" />
              <path d="M28 40L36 48L54 30" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"
                fill="none" style={{
                  strokeDasharray: 40,
                  strokeDashoffset: 40,
                  animation: 'vbCheckDraw 0.5s ease 0.5s forwards',
                }}
              />
            </svg>
          </div>
        ) : (
          <>
            <svg width="60" height="60" viewBox="0 0 80 80" style={{ marginBottom: 16 }}>
              <circle cx="40" cy="40" r="36" fill="#1D9BF0" />
              <path d="M28 40L36 48L54 30" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
            <p style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: '0 0 8px' }}>Profile Verified</p>
            <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>
              Your blue checkmark is now visible across the platform.
            </p>
          </>
        )}
      </div>

      <style>{`
        @keyframes vbFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes vbScaleIn { from { transform: scale(0.8); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @keyframes vbBadgePop { from { transform: scale(0); } to { transform: scale(1); } }
        @keyframes vbCheckDraw { to { stroke-dashoffset: 0; } }
      `}</style>
    </div>
  );
}

// ─── PortfolioPage ─────────────────────────────────────────────────────────────
export function PortfolioPage({ username }: { username: string }) {
  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
  const user = allUsers.find((u: any) => u.username === username);

  if (!user) {
    return (
      <div style={{ textAlign: 'center', padding: 60 }}>
        <p style={{ fontSize: 20, fontWeight: 700, marginBottom: 8, color: '#0F1419' }}>User not found</p>
        <p style={{ color: '#536471' }}>This portfolio doesn't exist.</p>
      </div>
    );
  }

  // NOTE: PortfolioPage is currently unused (no importers). Tools are served by
  // the backend now; this legacy localStorage source is intentionally empty.
  const allToolsSrc: any[] = [];
  const userTools = allToolsSrc
    .filter((t: any) => (t.publisherId || t.userId || t.sellerId) === user.id)
    .sort((a: any, b: any) => (b.impressions || 0) - (a.impressions || 0))
    .slice(0, 6);

  const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
  const userPosts = allPosts
    .filter((p: any) => (p.userId || p.authorId) === user.id)
    .sort((a: any, b: any) => (b.createdAt || new Date(b.timestamp || 0).getTime() || 0) - (a.createdAt || new Date(a.timestamp || 0).getTime() || 0))
    .slice(0, 3);

  const totalImpressions =
    allPosts.filter((p: any) => (p.userId || p.authorId) === user.id)
      .reduce((sum: number, p: any) => sum + (p.impressions || 0), 0)
    + userTools.reduce((sum: number, t: any) => sum + (t.impressions || 0), 0);

  const skillsArray = user.skills
    ? (Array.isArray(user.skills) ? user.skills : user.skills.split(',').map((s: string) => s.trim()).filter(Boolean))
    : [];

  return (
    <div style={{ maxWidth: 600, margin: '0 auto', background: '#FFFFFF' }}>
      {/* Header band */}
      <div style={{ background: '#0F1419', padding: '32px 24px 24px', color: '#FFFFFF' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%', background: '#1D9BF0',
            color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 28, fontWeight: 700, flexShrink: 0, overflow: 'hidden',
            border: '3px solid #FFFFFF',
          }}>
            {user.avatar
              ? <img src={user.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : (user.name || '?')[0].toUpperCase()
            }
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#FFFFFF' }}>{user.name}</span>
              {user.isVerified && <VerifiedBadge size={18} userType={user.type} />}
            </div>
            <span style={{ fontSize: 14, color: '#8899A6' }}>@{user.username}</span>
          </div>
        </div>

        {user.bio && (
          <p style={{ fontSize: 14, color: '#D9ECF5', margin: '0 0 10px', lineHeight: 1.5 }}>{user.bio}</p>
        )}

        {(user.currentRole || user.company) && (
          <p style={{ fontSize: 13, color: '#8899A6', margin: '0 0 10px' }}>
            💼 {user.currentRole}{user.currentRole && user.company ? ' at ' : ''}{user.company}
          </p>
        )}

      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', borderBottom: '1px solid #EFF3F4' }}>
        {[
          { value: user.followers || 0, label: 'Followers' },
          { value: userTools.length, label: 'Projects' },
          { value: totalImpressions.toLocaleString('en-IN'), label: 'Impressions' },
        ].map((stat, i) => (
          <div key={i} style={{
            padding: '16px 12px', textAlign: 'center' as const,
            borderRight: i < 2 ? '1px solid #EFF3F4' : 'none',
          }}>
            <p style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>{stat.value}</p>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Skills tags */}
      {skillsArray.length > 0 && (
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#536471', margin: '0 0 8px', textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>Skills</p>
          <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: 6 }}>
            {skillsArray.map((skill: string) => (
              <span key={skill} style={{
                padding: '4px 12px', borderRadius: 9999, background: '#EFF3F4',
                color: '#0F1419', fontSize: 13, fontWeight: 500,
              }}>{skill}</span>
            ))}
          </div>
        </div>
      )}

      {/* Published Projects */}
      {userTools.length > 0 && (
        <div style={{ padding: '20px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#536471', margin: '0 0 8px', textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>Projects</p>
          {userTools.map((tool: any) => (
            <div key={tool.id} style={{
              padding: '12px 0', borderBottom: '1px solid #F7F9FA',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: '#0F1419', margin: '0 0 2px' }}>{tool.name}</p>
                <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>
                  {tool.category || ''}{tool.impressions ? ` · ${tool.impressions.toLocaleString('en-IN')} impressions` : ''}
                </p>
              </div>
              <span style={{ fontSize: 12, color: '#CFD9DE' }}>›</span>
            </div>
          ))}
        </div>
      )}

      {/* Recent Posts */}
      {userPosts.length > 0 && (
        <div style={{ padding: '20px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#536471', margin: '0 0 8px', textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>Recent Posts</p>
          {userPosts.map((post: any) => (
            <div key={post.id} style={{ padding: '10px 0', borderBottom: '1px solid #F7F9FA' }}>
              <p style={{
                fontSize: 14, color: '#0F1419', margin: '0 0 4px', lineHeight: 1.5,
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden',
              }}>
                {post.text || post.content}
              </p>
              <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#536471' }}>
                <span>♥ {post.likes?.length || post.likes || 0}</span>
                <span>💬 {post.comments?.length || post.comments || 0}</span>
                <span>👁️ {post.impressions || 0}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Links */}
      {(user.linkedIn || user.github || user.portfolio || user.website) && (
        <div style={{ padding: '20px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#536471', margin: '0 0 8px', textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>Links</p>
          <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: 8 }}>
            {user.linkedIn && (
              <a href={user.linkedIn} target="_blank" rel="noopener noreferrer" style={{
                padding: '6px 14px', borderRadius: 9999, background: '#EFF3F4',
                color: '#0F1419', fontSize: 13, fontWeight: 500, textDecoration: 'none',
              }}>💼 LinkedIn</a>
            )}
            {user.github && (
              <a href={user.github} target="_blank" rel="noopener noreferrer" style={{
                padding: '6px 14px', borderRadius: 9999, background: '#EFF3F4',
                color: '#0F1419', fontSize: 13, fontWeight: 500, textDecoration: 'none',
              }}>💻 GitHub</a>
            )}
            {(user.portfolio || user.website) && (
              <a href={user.portfolio || user.website} target="_blank" rel="noopener noreferrer" style={{
                padding: '6px 14px', borderRadius: 9999, background: '#EFF3F4',
                color: '#0F1419', fontSize: 13, fontWeight: 500, textDecoration: 'none',
              }}>🌐 Website</a>
            )}
          </div>
        </div>
      )}

      {/* CTA */}
      <div style={{ padding: '24px 20px', textAlign: 'center' as const }}>
        <a href="https://lokips.com" style={{
          display: 'inline-block', padding: '14px 32px', borderRadius: 9999,
          background: '#0F1419', color: '#FFFFFF', fontSize: 15, fontWeight: 700,
          textDecoration: 'none',
        }}>View Full Profile on Lokips</a>
        <p style={{ fontSize: 12, color: '#536471', margin: '8px 0 0' }}>lokips.com</p>
      </div>
    </div>
  );
}

// ─── ShareProfileMenu ──────────────────────────────────────────────────────────
export function ShareProfileMenu({ user, onClose }: { user: any; onClose: () => void }) {
  const [copied, setCopied] = useState('');

  // Real origin (not a hardcoded "lokips.com") so this also works correctly on
  // preview/staging deployments. "/@username" is a real route (see
  // src/components/HandleRedirects.tsx) that 302s to /profile/username for
  // people, and is served with rich per-profile OG metadata for link-preview
  // crawlers (see middleware.ts + /api/og/profile.ts) — this used to be a dead
  // link (no matching route) that 404'd for anyone who opened it.
  const profileUrl = `${window.location.origin}/@${user.username}`;

  function copyToClipboard(url: string, type: string) {
    navigator.clipboard.writeText(url).then(() => {
      setCopied(type);
      setTimeout(() => setCopied(''), 2000);
    }).catch(() => {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(type);
      setTimeout(() => setCopied(''), 2000);
    });
  }

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      zIndex: 1000,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: '16px 16px 0 0', width: '100%', maxWidth: 500,
        padding: '8px 0 20px',
      }} onClick={(e) => e.stopPropagation()}>

        {/* Handle bar */}
        <div style={{ width: 40, height: 4, borderRadius: 2, background: '#CFD9DE', margin: '8px auto 16px' }} />

        <p style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', padding: '0 20px', margin: '0 0 4px' }}>Share Profile</p>

        {/* Option 1: Copy Profile Link */}
        <div
          onClick={() => copyToClipboard(profileUrl, 'profile')}
          style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#F7F9FA')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >
          <span style={{ fontSize: 20 }}>🔗</span>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', margin: '0 0 2px' }}>Copy Profile Link</p>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{profileUrl}</p>
          </div>
          {copied === 'profile' && <span style={{ fontSize: 13, color: '#2E7D32', fontWeight: 600 }}>Copied!</span>}
        </div>

        {/* Social share platforms */}
        <div style={{ padding: '8px 20px 0', display: 'flex', gap: 12, justifyContent: 'center', borderTop: '1px solid #EFF3F4', marginTop: 8, paddingTop: 16 }}>
          {[
            { name: 'WhatsApp', icon: '💬', url: `https://wa.me/?text=Check out my profile on Lokips: ${profileUrl}` },
            { name: 'Twitter', icon: '🐦', url: `https://twitter.com/intent/tweet?text=Check out my profile on Lokips&url=${profileUrl}` },
            { name: 'LinkedIn', icon: '💼', url: `https://www.linkedin.com/sharing/share-offsite/?url=${profileUrl}` },
          ].map(platform => (
            <a key={platform.name} href={platform.url} target="_blank" rel="noopener noreferrer" style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
              textDecoration: 'none', padding: '8px 16px', borderRadius: 12,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#F7F9FA')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <span style={{ fontSize: 24 }}>{platform.icon}</span>
              <span style={{ fontSize: 11, color: '#536471' }}>{platform.name}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
