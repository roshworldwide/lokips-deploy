import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SEO } from '@/components/SEO';
import { useAuth } from '@/hooks/useAuth';
import { fetchPayouts, requestPayout, fetchBankingDetails, saveBankingDetails, type ApiPayout, type ApiBankingDetails } from '@/lib/api/payouts';
import { fetchPostsByUser } from '@/lib/api/posts';
import { fetchTools, type ApiTool } from '@/lib/api/tools';
import type { Post } from '@/lib/index';

// ─── Types ──────────────────────────────────────────────────────────────────

interface BankingDetails {
  accountHolderName?: string;
  accountNumber?: string;
  ifscCode?: string;
  bankName?: string;
  branchName?: string;
  panNumber?: string;
  upiId?: string;
  verified?: boolean;
  verifiedAt?: number;
}

interface Payout {
  id: string;
  amount: number;
  amountRange: string;
  status: 'processing' | 'completed';
  requestedAt: number;
  bankName?: string;
  accountLast4?: string;
}

interface Earnings {
  video: { low: number; high: number; impressions: number; adImpressions: number };
  posts: { low: number; high: number; impressions: number; adImpressions: number };
  tools: { low: number; high: number; impressions: number; adImpressions: number };
  total: { low: number; high: number; estimated: number };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return Math.floor(n).toLocaleString('en-IN');
}

// ─── EligibilityCard ─────────────────────────────────────────────────────────

function EligibilityCard({
  followerCount, totalImpressions,
  requiredFollowers, requiredImpressions,
  followerProgress, impressionProgress, subscriptionTier,
}: {
  followerCount: number; totalImpressions: number;
  requiredFollowers: number; requiredImpressions: number;
  followerProgress: number; impressionProgress: number;
  subscriptionTier: string;
}) {
  const { t } = useLanguage();
  const tierNames: Record<string, string> = { basic: 'Basic', portfolio: 'Portfolio', bureaucrat: 'Bureaucrat' };

  return (
    <div style={{ padding: '24px 0' }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <div style={{
          width: 80, height: 80, borderRadius: '50%', background: '#F7F9FA',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 36, margin: '0 auto 16px',
        }}>💰</div>
        <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 8px' }}>
          Lokips Revenue Sharing
        </h3>
        <p style={{ fontSize: 14, color: '#536471', margin: 0, lineHeight: 1.5 }}>
          Earn money from your content. Meet the requirements below to unlock revenue sharing.
        </p>
      </div>

      {/* Tier badge */}
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <span style={{
          padding: '6px 16px', borderRadius: 9999, fontSize: 13, fontWeight: 600,
          background: '#EFF3F4', color: '#0F1419',
        }}>Your tier: {tierNames[subscriptionTier] || 'Basic'}</span>
      </div>

      {/* Requirements card */}
      <div style={{ padding: 20, borderRadius: 16, border: '1px solid #EFF3F4', background: '#FFFFFF' }}>
        <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 20, fontWeight: 500 }}>
          Requirements
        </p>

        {/* Followers */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {followerCount >= requiredFollowers ? (
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#FFFFFF', fontSize: 12, fontWeight: 700 }}>✓</span>
                </div>
              ) : (
                <div style={{ width: 24, height: 24, borderRadius: '50%', border: '2px solid #CFD9DE' }} />
              )}
              <span style={{ fontSize: 15, fontWeight: 600, color: '#0F1419' }}>{t('analytics.followers', 'Followers')}</span>
            </div>
            <span style={{ fontSize: 14, fontWeight: 700, color: followerCount >= requiredFollowers ? '#2E7D32' : '#0F1419' }}>
              {followerCount.toLocaleString('en-IN')} / {requiredFollowers.toLocaleString('en-IN')}
            </span>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: '#EFF3F4', overflow: 'hidden', marginLeft: 32 }}>
            <div style={{
              height: '100%', width: followerProgress + '%', borderRadius: 4,
              background: followerCount >= requiredFollowers ? '#2E7D32' : '#1D9BF0',
              transition: 'width 0.5s',
            }} />
          </div>
        </div>

        {/* Impressions */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {totalImpressions >= requiredImpressions ? (
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#FFFFFF', fontSize: 12, fontWeight: 700 }}>✓</span>
                </div>
              ) : (
                <div style={{ width: 24, height: 24, borderRadius: '50%', border: '2px solid #CFD9DE' }} />
              )}
              <span style={{ fontSize: 15, fontWeight: 600, color: '#0F1419' }}>{t('analytics.total_impressions', 'Total Impressions')}</span>
            </div>
            <span style={{ fontSize: 14, fontWeight: 700, color: totalImpressions >= requiredImpressions ? '#2E7D32' : '#0F1419' }}>
              {(() => {
                const f = (n: number) =>
                  n >= 1000000 ? `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M`
                  : n >= 1000 ? `${Math.round(n / 1000)}K`
                  : `${n}`;
                return `${f(totalImpressions)} / ${f(requiredImpressions)}`;
              })()}
            </span>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: '#EFF3F4', overflow: 'hidden', marginLeft: 32 }}>
            <div style={{
              height: '100%', width: impressionProgress + '%', borderRadius: 4,
              background: totalImpressions >= requiredImpressions ? '#2E7D32' : '#1D9BF0',
              transition: 'width 0.5s',
            }} />
          </div>
          <p style={{ fontSize: 12, color: '#536471', marginTop: 6, marginLeft: 32 }}>
            From social feed posts + video views + web network projects
          </p>
        </div>
      </div>

      {/* Tier comparison */}
      <div style={{ marginTop: 24, padding: 16, borderRadius: 12, background: '#F7F9FA' }}>
        <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 10, color: '#0F1419' }}>{t('revenue.tier_requirements', 'Impression requirements by tier:')}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          {[
            { tier: 'Basic', req: '1M', active: subscriptionTier === 'basic' || subscriptionTier === 'free' || !subscriptionTier },
            { tier: 'Portfolio', req: '500K', active: subscriptionTier === 'portfolio' },
            { tier: 'Bureaucrat', req: '200K', active: subscriptionTier === 'bureaucrat' },
          ].map(t => (
            <div key={t.tier} style={{
              flex: 1, padding: '10px 8px', borderRadius: 10, textAlign: 'center',
              background: t.active ? '#0F1419' : '#FFFFFF',
              color: t.active ? '#FFFFFF' : '#0F1419',
              border: t.active ? 'none' : '1px solid #EFF3F4',
            }}>
              <p style={{ fontSize: 12, margin: '0 0 2px', opacity: 0.7 }}>{t.tier}</p>
              <p style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>{t.req}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── EarningsCategoryCard ────────────────────────────────────────────────────

function EarningsCategoryCard({ icon, label, low, high, impressions, color }: {
  icon: string; label: string; low: number; high: number; impressions: number; color: string;
}) {
  return (
    <div style={{ padding: 14, borderRadius: 12, border: '1px solid #EFF3F4', background: '#FFFFFF' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <span style={{ fontSize: 16 }}>{icon}</span>
        <span style={{ fontSize: 12, color: '#536471' }}>{label}</span>
      </div>
      <p style={{ fontSize: 16, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>
        ₹{fmt((low + high) / 2)}
      </p>
      <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>
        {(impressions / 1000).toFixed(1)}K impr
      </p>
      <div style={{ height: 3, borderRadius: 2, background: '#EFF3F4', marginTop: 8, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: impressions > 0 ? '60%' : '0%', background: color, borderRadius: 2 }} />
      </div>
    </div>
  );
}

// ─── RateCard (with tooltip info boxes) ──────────────────────────────────────

const RATE_INFO = [
  {
    label: 'Video Posts',
    rate: '₹24,285 — ₹42,500 / 1M impr',
    tooltip: 'Creators earn a revenue share from ads served against their video posts on the platform. Lokips retains a 2% platform commission, with the remaining 98% distributed directly to the creator. Actual earnings vary based on ad delivery volume and engagement.',
  },
  {
    label: 'Social Feed Posts',
    rate: '₹300 — ₹500 / 1M impr',
    tooltip: 'Creators earn from a pooled revenue fund generated by advertising placements across the social feed. This fund is distributed proportionally among eligible creators based on their share of total feed impressions during the period.',
  },
  {
    label: 'Web Network Projects',
    rate: '₹7,142 — ₹12,500 / 1M impr',
    tooltip: 'Creators earn from a pooled revenue fund sourced from Hotspot placements, Spring Boost advertising, and Recommendation ad units displayed in proximity to their published projects on the Web Network.',
  },
];

function RateInfoTooltip({ info }: { info: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        onClick={() => setOpen(o => !o)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        style={{
          width: 16, height: 16, borderRadius: '50%',
          border: '1.5px solid #536471', background: 'transparent',
          color: '#536471', fontSize: 10, fontWeight: 700,
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 0, lineHeight: 1, flexShrink: 0,
        }}
        aria-label={t('revenue.rate_info', 'Rate information')}
      >?</button>
      {open && (
        <div style={{
          position: 'absolute', bottom: '120%', left: '50%',
          transform: 'translateX(-50%)',
          width: 240, padding: '10px 12px',
          background: '#0F1419', color: '#FFFFFF',
          borderRadius: 10, fontSize: 12, lineHeight: 1.5,
          boxShadow: '0 4px 20px rgba(0,0,0,0.25)',
          zIndex: 100, pointerEvents: 'none',
        }}>
          {info}
          <div style={{
            position: 'absolute', top: '100%', left: '50%',
            transform: 'translateX(-50%)',
            width: 0, height: 0,
            borderLeft: '6px solid transparent',
            borderRight: '6px solid transparent',
            borderTop: '6px solid #0F1419',
          }} />
        </div>
      )}
    </div>
  );
}

function RateCard() {
  return (
    <div style={{ padding: 16, borderRadius: 12, background: '#F7F9FA' }}>
      <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 12, fontWeight: 500 }}>
        Current Rates
      </p>
      {RATE_INFO.map((r, i) => (
        <div key={r.label} style={{
          padding: '10px 0',
          borderBottom: i < RATE_INFO.length - 1 ? '1px solid #EFF3F4' : 'none',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <p style={{ fontSize: 13, fontWeight: 600, margin: 0, color: '#0F1419' }}>{r.label}</p>
            <RateInfoTooltip info={r.tooltip} />
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#0F1419', textAlign: 'right', flexShrink: 0 }}>{r.rate}</span>
        </div>
      ))}
    </div>
  );
}

// ─── OverviewSection ─────────────────────────────────────────────────────────
function OverviewSection({ earnings, daysRemaining, canWithdraw, onWithdraw, videoImpressions, photoTextImpressions, toolImpressions }: {
  earnings: Earnings; daysRemaining: number; canWithdraw: boolean; onWithdraw: () => void;
  videoImpressions: number; photoTextImpressions: number; toolImpressions: number;
}) {
  const { t } = useLanguage();
  return (
    <div style={{ padding: '20px 0' }}>
      {/* Estimated earnings card */}
      <div style={{ padding: 24, borderRadius: 16, background: '#0F1419', color: '#FFFFFF', marginBottom: 20 }}>
        <p style={{ fontSize: 12, color: '#9CA3AF', letterSpacing: 2, textTransform: 'uppercase', marginBottom: 8 }}>
          Estimated Earnings (This Period)
        </p>
        <p style={{ fontSize: 32, fontWeight: 800, margin: '0 0 4px', letterSpacing: -1 }}>
          ₹{fmt(earnings.total.low)} — ₹{fmt(earnings.total.high)}
        </p>
        <p style={{ fontSize: 14, color: '#9CA3AF', margin: '0 0 20px' }}>
          Estimated: ₹{fmt(earnings.total.estimated)}
        </p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <p style={{ fontSize: 12, color: '#9CA3AF', margin: '0 0 2px' }}>
              {canWithdraw ? 'Available for withdrawal' : `Withdrawal available in ${daysRemaining} day${daysRemaining !== 1 ? 's' : ''}`}
            </p>
            <p style={{ fontSize: 12, color: '#9CA3AF', margin: 0 }}>{t('revenue.resets_30', 'Resets on the 30th day')}</p>
          </div>
          {canWithdraw && (
            <button onClick={onWithdraw} style={{
              padding: '10px 24px', borderRadius: 9999, fontSize: 14, fontWeight: 700,
              background: '#1D9BF0', color: '#FFFFFF', border: 'none', cursor: 'pointer',
            }}>{t('revenue.withdraw', 'Withdraw')}</button>
          )}
        </div>
      </div>

      {/* Category breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 20 }}>
        <EarningsCategoryCard icon="🎬" label="Video Posts" low={earnings.video.low} high={earnings.video.high} impressions={videoImpressions} color="#7C3AED" />
        <EarningsCategoryCard icon="📱" label="Posts" low={earnings.posts.low} high={earnings.posts.high} impressions={photoTextImpressions} color="#1D9BF0" />
        <EarningsCategoryCard icon="🔧" label="Web Network" low={earnings.tools.low} high={earnings.tools.high} impressions={toolImpressions} color="#00BA7C" />
      </div>

      {/* Revenue split bar */}
      <div style={{ padding: 16, borderRadius: 12, border: '1px solid #EFF3F4', marginBottom: 20 }}>
        <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 14, fontWeight: 500 }}>
          Revenue Split
        </p>
        <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', marginBottom: 12, background: '#EFF3F4' }}>
          {earnings.total.estimated > 0 ? (
            <>
              <div style={{ width: ((earnings.video.low + earnings.video.high) / 2 / earnings.total.estimated * 100) + '%', background: '#7C3AED' }} />
              <div style={{ width: ((earnings.posts.low + earnings.posts.high) / 2 / earnings.total.estimated * 100) + '%', background: '#1D9BF0' }} />
              <div style={{ width: ((earnings.tools.low + earnings.tools.high) / 2 / earnings.total.estimated * 100) + '%', background: '#00BA7C' }} />
            </>
          ) : (
            <div style={{ width: '100%', background: '#EFF3F4' }} />
          )}
        </div>
        <div style={{ display: 'flex', gap: 16, fontSize: 12, color: '#536471', flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: '#7C3AED' }} /> Videos
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: '#1D9BF0' }} /> Posts
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: '#00BA7C' }} /> Web Network
          </span>
        </div>
      </div>

      {/* Rate card */}
      <RateCard />
    </div>
  );
}

// ─── CategorySection ─────────────────────────────────────────────────────────

function CategorySection({ title, icon, earnings, contentItems, rateLabel, rateDesc, contentType }: {
  title: string; icon: string;
  earnings: { low: number; high: number; impressions: number; adImpressions?: number };
  contentItems: any[]; rateLabel: string; rateDesc: string; contentType: string;
}) {
  const { t } = useLanguage();
  // Map contentType to its rate info tooltip
  const tooltipMap: Record<string, string> = {
    video: RATE_INFO[0].tooltip,
    post: RATE_INFO[1].tooltip,
    tool: RATE_INFO[2].tooltip,
  };
  const tooltipText = tooltipMap[contentType] || '';

  return (
    <div style={{ padding: '20px 0' }}>
      {/* Category header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <span style={{ fontSize: 28 }}>{icon}</span>
        <div>
          <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: '#0F1419' }}>{title}</h3>
          <p style={{ fontSize: 13, color: '#536471', margin: '2px 0 0' }}>
            ₹{fmt(earnings.low)} — ₹{fmt(earnings.high)} estimated
          </p>
        </div>
      </div>

      {/* Rate info */}
      <div style={{ padding: 14, borderRadius: 10, background: '#F7F9FA', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <p style={{ fontSize: 13, fontWeight: 600, margin: 0, color: '#0F1419' }}>{rateLabel}</p>
          {tooltipText && <RateInfoTooltip info={tooltipText} />}
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 20 }}>
        <div style={{ padding: 12, borderRadius: 10, background: '#FFFFFF', border: '1px solid #EFF3F4', textAlign: 'center' }}>
          <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px', color: '#0F1419' }}>
            {earnings.impressions.toLocaleString('en-IN')}
          </p>
          <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>{t('analytics.total_impressions', 'Total Impressions')}</p>
        </div>
        <div style={{ padding: 12, borderRadius: 10, background: '#FFFFFF', border: '1px solid #EFF3F4', textAlign: 'center' }}>
          <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px', color: '#0F1419' }}>
            {(earnings.adImpressions ?? Math.floor(earnings.impressions / 10)).toLocaleString('en-IN')}
          </p>
          <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>{t('analytics.ad_impressions', 'Ad Impressions')}</p>
        </div>
        <div style={{ padding: 12, borderRadius: 10, background: '#FFFFFF', border: '1px solid #EFF3F4', textAlign: 'center' }}>
          <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px', color: '#0F1419' }}>{contentItems.length}</p>
          <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>{t('analytics.content_items', 'Content Items')}</p>
        </div>
      </div>

      {/* Content-specific earnings */}
      <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 12, fontWeight: 500 }}>
        Content Performance
      </p>
      {contentItems.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '32px 20px' }}>
          <p style={{ fontSize: 32, margin: '0 0 8px' }}>{icon}</p>
          <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>{t('revenue.no_content', 'No content in this category yet.')}</p>
        </div>
      ) : (
        [...contentItems]
          .sort((a, b) => (b.impressions || 0) - (a.impressions || 0))
          .slice(0, 10)
          .map((item, i) => {
            const impr = item.impressions || 0;
            const totalImpr = earnings.impressions;
            const share = totalImpr > 0 ? impr / totalImpr : 0;
            const itemLow = earnings.low * share;
            const itemHigh = earnings.high * share;
            const name = item.name || item.title || (item.text ? item.text.substring(0, 60) : '') || 'Content';
            return (
              <div key={item.id || i} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '12px 0', borderBottom: '1px solid #F7F9FA',
              }}>
                <span style={{
                  width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                  background: i < 3 ? '#0F1419' : '#EFF3F4',
                  color: i < 3 ? '#FFFFFF' : '#536471',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 11, fontWeight: 700,
                }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 600, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#0F1419' }}>
                    {name}
                  </p>
                  <p style={{ fontSize: 11, color: '#536471', margin: '2px 0 0' }}>
                    {impr.toLocaleString('en-IN')} impressions
                  </p>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, margin: 0, color: '#0F1419' }}>
                    ₹{fmt((itemLow + itemHigh) / 2)}
                  </p>
                  <p style={{ fontSize: 10, color: '#536471', margin: 0 }}>est.</p>
                </div>
              </div>
            );
          })
      )}
    </div>
  );
}

// ─── BankingSection ──────────────────────────────────────────────────────────

function BankingSection({ bankingDetails, payoutHistory, earnings, canWithdraw, daysRemaining, onSaveBanking, onWithdraw }: {
  bankingDetails: BankingDetails; payoutHistory: Payout[]; earnings: Earnings | null;
  canWithdraw: boolean; daysRemaining: number;
  onSaveBanking: (d: BankingDetails) => void; onWithdraw: () => void;
}) {
  const { t } = useLanguage();
  const [form, setForm] = useState({
    accountHolderName: bankingDetails.accountHolderName || '',
    accountNumber: bankingDetails.accountNumber || '',
    confirmAccountNumber: '',
    ifscCode: bankingDetails.ifscCode || '',
    bankName: bankingDetails.bankName || '',
    branchName: bankingDetails.branchName || '',
    panNumber: bankingDetails.panNumber || '',
    upiId: bankingDetails.upiId || '',
  });
  const [formError, setFormError] = useState('');
  const isVerified = bankingDetails.verified === true;

  function handleSave() {
    if (!form.accountHolderName.trim() || !form.accountNumber.trim() || !form.ifscCode.trim() || !form.bankName.trim() || !form.panNumber.trim()) {
      setFormError('Please fill all required fields.'); return;
    }
    if (form.accountNumber !== form.confirmAccountNumber) {
      setFormError('Account numbers do not match.'); return;
    }
    setFormError('');
    onSaveBanking({ ...form, verified: true, verifiedAt: Date.now() });
  }

  const fields: { label: string; key: keyof typeof form; placeholder: string; type?: string }[] = [
    { label: 'Account Holder Name *', key: 'accountHolderName', placeholder: 'As per bank records' },
    { label: 'Account Number *', key: 'accountNumber', placeholder: 'Enter account number', type: 'password' },
    { label: 'Confirm Account Number *', key: 'confirmAccountNumber', placeholder: 'Re-enter account number' },
    { label: 'IFSC Code *', key: 'ifscCode', placeholder: 'e.g. SBIN0001234' },
    { label: 'Bank Name *', key: 'bankName', placeholder: 'e.g. State Bank of India' },
    { label: 'Branch Name', key: 'branchName', placeholder: 'e.g. Koramangala Branch' },
    { label: 'PAN Number *', key: 'panNumber', placeholder: 'e.g. ABCDE1234F' },
    { label: 'UPI ID (optional)', key: 'upiId', placeholder: 'e.g. name@upi' },
  ];

  return (
    <div style={{ padding: '20px 0' }}>
      {/* Status banner */}
      <div style={{
        padding: 16, borderRadius: 12, marginBottom: 20,
        background: isVerified ? '#F0FFF4' : '#FFF8E1',
        border: `1px solid ${isVerified ? '#A5D6A7' : '#FFE082'}`,
        display: 'flex', alignItems: 'center', gap: 12,
      }}>
        <span style={{ fontSize: 22 }}>{isVerified ? '✅' : '⚠️'}</span>
        <div>
          <p style={{ fontSize: 14, fontWeight: 600, margin: 0, color: isVerified ? '#2E7D32' : '#F57F17' }}>
            {isVerified ? 'Banking details verified' : 'Banking details required'}
          </p>
          <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>
            {isVerified
              ? `${bankingDetails.bankName} · ****${bankingDetails.accountNumber?.slice(-4)}`
              : 'Add your banking details to enable withdrawals.'}
          </p>
        </div>
      </div>

      {/* Form — only if not verified */}
      {!isVerified && (
        <div style={{ marginBottom: 24 }}>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 14, fontWeight: 500 }}>
            Banking Details
          </p>
          {fields.map(field => (
            <div key={field.key} style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 5, color: '#0F1419' }}>{field.label}</label>
              <input
                type={field.type || 'text'}
                value={form[field.key]}
                onChange={e => setForm({ ...form, [field.key]: e.target.value })}
                placeholder={field.placeholder}
                style={{
                  width: '100%', padding: '11px 14px', borderRadius: 10,
                  border: '1px solid #CFD9DE', fontSize: 14, outline: 'none',
                  boxSizing: 'border-box',
                }}
                onFocus={e => (e.target.style.borderColor = '#1D9BF0')}
                onBlur={e => (e.target.style.borderColor = '#CFD9DE')}
              />
            </div>
          ))}
          {formError && (
            <p style={{ fontSize: 13, color: '#F4212E', margin: '0 0 10px', fontWeight: 500 }}>{formError}</p>
          )}
          <button onClick={handleSave} style={{
            width: '100%', padding: 14, borderRadius: 9999, fontSize: 15, fontWeight: 700,
            background: '#1D9BF0', color: '#FFFFFF', border: 'none', cursor: 'pointer', marginTop: 4,
          }}>{t('revenue.save_verify', 'Save & Verify')}</button>
        </div>
      )}

      {/* Withdrawal — only if verified */}
      {isVerified && (
        <div style={{ padding: 20, borderRadius: 12, border: '1px solid #EFF3F4', marginBottom: 24 }}>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 14, fontWeight: 500 }}>
            Withdrawal
          </p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <p style={{ fontSize: 22, fontWeight: 800, margin: '0 0 4px', color: '#0F1419' }}>
                ₹{fmt(earnings?.total?.estimated || 0)}
              </p>
              <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>
                {canWithdraw ? 'Available now' : `Available in ${daysRemaining} day${daysRemaining !== 1 ? 's' : ''}`}
              </p>
            </div>
            <button
              onClick={onWithdraw}
              disabled={!canWithdraw}
              style={{
                padding: '11px 28px', borderRadius: 9999, fontSize: 14, fontWeight: 700,
                background: canWithdraw ? '#1D9BF0' : '#CFD9DE',
                color: '#FFFFFF', border: 'none',
                cursor: canWithdraw ? 'pointer' : 'not-allowed',
              }}
            >{t('revenue.withdraw', 'Withdraw')}</button>
          </div>
        </div>
      )}

      {/* Payout history */}
      <div>
        <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 14, fontWeight: 500 }}>
          Payout History
        </p>
        {payoutHistory.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 20px' }}>
            <p style={{ fontSize: 32, margin: '0 0 8px' }}>📭</p>
            <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>{t('revenue.no_payouts', 'No payouts yet.')}</p>
          </div>
        ) : (
          payoutHistory.map(payout => (
            <div key={payout.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '12px 0', borderBottom: '1px solid #F7F9FA', gap: 12,
            }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, margin: 0, color: '#0F1419' }}>₹{fmt(payout.amount)}</p>
                <p style={{ fontSize: 12, color: '#536471', margin: '3px 0 0' }}>
                  {payout.bankName} · ****{payout.accountLast4} · {new Date(payout.requestedAt).toLocaleDateString('en-IN')}
                </p>
              </div>
              <span style={{
                padding: '4px 12px', borderRadius: 9999, fontSize: 11, fontWeight: 600, flexShrink: 0,
                background: payout.status === 'completed' ? '#E8F5E9' : '#FFF8E1',
                color: payout.status === 'completed' ? '#2E7D32' : '#F57F17',
              }}>
                {payout.status === 'completed' ? 'Completed' : 'Processing'}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── WithdrawConfirmModal ─────────────────────────────────────────────────────

function WithdrawConfirmModal({ amount, onConfirm, onCancel }: {
  amount: number; onConfirm: () => void; onCancel: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      padding: 20,
    }}>
      <div style={{ background: '#FFFFFF', borderRadius: 20, padding: 28, maxWidth: 360, width: '100%', textAlign: 'center' }}>
        <p style={{ fontSize: 40, marginBottom: 12 }}>💸</p>
        <h3 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 8px', color: '#0F1419' }}>{t('revenue.confirm_withdrawal', 'Confirm Withdrawal')}</h3>
        <p style={{ fontSize: 14, color: '#536471', margin: '0 0 6px' }}>{t('revenue.estimated_amount', 'Estimated amount:')}</p>
        <p style={{ fontSize: 30, fontWeight: 800, margin: '0 0 12px', color: '#0F1419' }}>₹{fmt(amount)}</p>
        <p style={{ fontSize: 12, color: '#536471', margin: '0 0 24px', lineHeight: 1.5 }}>
          Earnings will reset after withdrawal. Next withdrawal available in 30 days.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onCancel} style={{
            flex: 1, padding: 13, borderRadius: 9999, fontSize: 14, fontWeight: 600,
            background: '#FFFFFF', color: '#0F1419', border: '1px solid #CFD9DE', cursor: 'pointer',
          }}>{t('common.cancel', 'Cancel')}</button>
          <button onClick={onConfirm} style={{
            flex: 1, padding: 13, borderRadius: 9999, fontSize: 14, fontWeight: 700,
            background: '#1D9BF0', color: '#FFFFFF', border: 'none', cursor: 'pointer',
          }}>{t('common.confirm', 'Confirm')}</button>
        </div>
      </div>
    </div>
  );
}

// ─── SuccessPopup ─────────────────────────────────────────────────────────────

function SuccessPopup({ type, onClose }: { type: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div style={{
      position: 'fixed', top: 24, left: '50%', transform: 'translateX(-50%)',
      padding: '12px 24px', borderRadius: 12,
      background: '#0F1419', color: '#FFFFFF',
      display: 'flex', alignItems: 'center', gap: 10,
      boxShadow: '0 8px 30px rgba(0,0,0,0.25)', zIndex: 1100,
      animation: 'rev_slideDown 0.3s ease',
      whiteSpace: 'nowrap',
    }}>
      <span style={{ fontSize: 18 }}>{type === 'bank_verified' ? '✅' : '💸'}</span>
      <span style={{ fontSize: 14, fontWeight: 600 }}>
        {type === 'bank_verified' ? 'Banking details verified successfully' : 'Withdrawal request submitted'}
      </span>
      <style>{`
        @keyframes rev_slideDown {
          from { transform: translateX(-50%) translateY(-16px); opacity: 0; }
          to { transform: translateX(-50%) translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RevenueAnalytics() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [activeSection, setActiveSection] = useState('overview');
  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false);
  const [showSuccessPopup, setShowSuccessPopup] = useState<string | null>(null);

  const currentUser = user;

  // ── Posts + tools loaded from Supabase (replaces the old localStorage scan) ──
  const [myPosts, setMyPosts] = useState<Post[]>([]);
  const [myTools, setMyTools] = useState<ApiTool[]>([]);
  useEffect(() => {
    if (!user?.id) return;
    void fetchPostsByUser(user.id, { limit: 200 })
      .then((page) => setMyPosts(page.posts))
      .catch(() => setMyPosts([]));
    void fetchTools({ ownerId: user.id, limit: 100 })
      .then(setMyTools)
      .catch(() => setMyTools([]));
  }, [user?.id]);

  // ── Subscription tier ──
  const subscriptionTier: string = (currentUser as any)?.subscriptionTier || (currentUser as any)?.tier || 'basic';

  // ── Follower count — pulled directly from the auth-decorated user. ──
  const followerCount = currentUser?.followers ?? 0;

  const myVideoPosts = myPosts.filter((p: any) =>
    p.video || p.videoUrl || p.mediaType === 'video' || (typeof p.media === 'string' && p.media.includes('video'))
  );
  const myPhotoPosts = myPosts.filter((p: any) =>
    !myVideoPosts.includes(p) &&
    (p.image || p.imageUrl || p.mediaType === 'image' || (typeof p.media === 'string' && p.media.includes('image')))
  );
  const myTextPosts = myPosts.filter((p: any) => !myVideoPosts.includes(p) && !myPhotoPosts.includes(p));
  const myNonVideoPosts = [...myPhotoPosts, ...myTextPosts];

  // ── Impressions (post.impressions is populated server-side via the
  // post_impressions count nested select; tool impressions come from ad_events) ──
  const videoImpressions = myVideoPosts.reduce((s: number, p: any) => s + (p.impressions || 0), 0);
  const photoTextImpressions = myNonVideoPosts.reduce((s: number, p: any) => s + (p.impressions || 0), 0);
  const toolImpressions = myTools.reduce((s: number, t: ApiTool) => s + (t.viewsCount || 0), 0);
  const totalImpressions = videoImpressions + photoTextImpressions + toolImpressions;

  // ── Eligibility (Issue 8) ──
  // Min 500 followers for every tier; total-impression bar drops as the tier
  // rises: Basic 1,000,000 · Portfolio 500,000 · Bureaucrat 200,000.
  const requiredFollowers = 500;
  const requiredImpressions =
    subscriptionTier === 'bureaucrat'
      ? 200000
      : subscriptionTier === 'portfolio'
        ? 500000
        : 1000000; // Basic / free
  const isEligible = followerCount >= requiredFollowers && totalImpressions >= requiredImpressions;
  const followerProgress = Math.min((followerCount / requiredFollowers) * 100, 100);
  const impressionProgress = Math.min((totalImpressions / requiredImpressions) * 100, 100);

  // ── Revenue / banking data ──
  const [payoutHistory, setPayoutHistory] = useState<Payout[]>([]);
  const [bankingDetailsState, setBankingDetailsState] = useState<BankingDetails>({});
  const [lastWithdrawalDate, setLastWithdrawalDate] = useState<number>(Date.now() - 30 * 24 * 60 * 60 * 1000);

  // Load payouts + banking from API on mount
  useEffect(() => {
    if (!user) return;
    fetchPayouts().then((apiPayouts) => {
      setPayoutHistory(apiPayouts.map((p) => ({
        id: p.id,
        amount: p.amount,
        amountRange: `₹${fmt(p.amount)}`,
        status: p.status === 'failed' ? 'processing' : p.status,
        requestedAt: p.requestedAt,
        bankName: p.bankName ?? undefined,
        accountLast4: p.accountLast4 ?? undefined,
      })));
      // Last withdrawal = most recent completed payout
      const lastCompleted = apiPayouts.find((p) => p.status === 'completed');
      if (lastCompleted) setLastWithdrawalDate(lastCompleted.requestedAt);
    }).catch(() => {});
    fetchBankingDetails().then((b) => {
      if (!b) return;
      setBankingDetailsState({
        accountHolderName: b.holderName,
        accountNumber: b.accountNumber,
        ifscCode: b.ifsc,
        bankName: b.bankName,
        panNumber: b.pan ?? undefined,
        upiId: b.upiId ?? undefined,
        verified: b.verified,
      });
    }).catch(() => {});
  }, [user]);

  // ── Withdrawal timing ──
  const daysInPeriod = Math.ceil((Date.now() - lastWithdrawalDate) / (24 * 60 * 60 * 1000));
  const daysRemaining = Math.max(0, 30 - daysInPeriod);
  const canWithdraw = daysInPeriod >= 30 && isEligible && bankingDetailsState.verified === true;

  // ── Earnings calculation ──
  function calculateEarnings(): Earnings {
    const videoAdImpressions = Math.floor(videoImpressions / 5);
    const toolAdImpressions = Math.floor(toolImpressions / 10);
    const photoTextAdImpressions = Math.floor(photoTextImpressions / 20);
    return {
      video: {
        low: (videoImpressions / 1_000_000) * 24_285.71,
        high: (videoImpressions / 1_000_000) * 42_500,
        impressions: videoImpressions,
        adImpressions: videoAdImpressions,
      },
      posts: {
        low: (photoTextImpressions / 1_000_000) * 300,
        high: (photoTextImpressions / 1_000_000) * 500,
        impressions: photoTextImpressions,
        adImpressions: photoTextAdImpressions,
      },
      tools: {
        low: (toolImpressions / 1_000_000) * 7_142.85,
        high: (toolImpressions / 1_000_000) * 12_500,
        impressions: toolImpressions,
        adImpressions: toolAdImpressions,
      },
      total: {
        low: (videoImpressions / 1_000_000) * 24_285.71 + (photoTextImpressions / 1_000_000) * 300 + (toolImpressions / 1_000_000) * 7_142.85,
        high: (videoImpressions / 1_000_000) * 42_500 + (photoTextImpressions / 1_000_000) * 500 + (toolImpressions / 1_000_000) * 12_500,
        estimated: 0,
      },
    };
  }
  const earningsRaw = calculateEarnings();
  const earnings: Earnings = { ...earningsRaw, total: { ...earningsRaw.total, estimated: (earningsRaw.total.low + earningsRaw.total.high) / 2 } };

  async function handleWithdraw() {
    try {
      const amount = Math.round(earnings.total.estimated);
      const apiPayout = await requestPayout(amount);
      const newPayout: Payout = {
        id: apiPayout.id,
        amount: apiPayout.amount,
        amountRange: `₹${fmt(earnings.total.low)} — ₹${fmt(earnings.total.high)}`,
        status: 'processing',
        requestedAt: apiPayout.requestedAt,
        bankName: apiPayout.bankName ?? undefined,
        accountLast4: apiPayout.accountLast4 ?? undefined,
      };
      setPayoutHistory((prev) => [newPayout, ...prev]);
      setLastWithdrawalDate(Date.now());
    } catch (e) {
      console.error('Payout request failed:', e);
    }
    setShowWithdrawConfirm(false);
    setShowSuccessPopup('withdrawn');
  }

  async function handleSaveBanking(details: BankingDetails) {
    try {
      await saveBankingDetails({
        holderName: details.accountHolderName || '',
        accountNumber: details.accountNumber || '',
        ifsc: details.ifscCode || '',
        bankName: details.bankName || '',
        pan: details.panNumber,
        upiId: details.upiId,
      });
      setBankingDetailsState({ ...details, verified: true, verifiedAt: Date.now() });
      setShowSuccessPopup('bank_verified');
    } catch (e) {
      console.error('Failed to save banking details:', e);
    }
  }

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'video', label: 'Video Posts' },
    { id: 'posts', label: 'Posts' },
    { id: 'tools', label: 'Web Network' },
    { id: 'banking', label: 'Banking' },
  ];

  return (
    <div style={{ maxWidth: 700, margin: '0 auto', paddingBottom: 80 }}>
      <SEO title="Revenue & Analytics — Lokips" description="Track your earnings and manage revenue sharing on Lokips" />

      {/* Header */}
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid #EFF3F4',
        display: 'flex', alignItems: 'center', gap: 12,
        position: 'sticky', top: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        zIndex: 10,
      }}>
        <button
          onClick={() => window.history.back()}
          style={{ background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer', width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onMouseEnter={e => (e.currentTarget.style.background = '#EFF3F4')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >←</button>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>Revenue &amp; Analytics</h2>
      </div>

      <div style={{ padding: '0 16px' }}>
        {!isEligible ? (
          <EligibilityCard
            followerCount={followerCount}
            totalImpressions={totalImpressions}
            requiredFollowers={requiredFollowers}
            requiredImpressions={requiredImpressions}
            followerProgress={followerProgress}
            impressionProgress={impressionProgress}
            subscriptionTier={subscriptionTier}
          />
        ) : (
          <>
            {/* Tabs */}
            <div style={{
              display: 'flex', borderBottom: '1px solid #EFF3F4', margin: '16px -16px 0',
              overflowX: 'auto', scrollbarWidth: 'none',
              WebkitOverflowScrolling: 'touch',
            }}>
              {tabs.map(tab => (
                <button key={tab.id} onClick={() => setActiveSection(tab.id)} style={{
                  flex: '0 0 auto', padding: '14px 16px', fontSize: 14,
                  fontWeight: activeSection === tab.id ? 700 : 400,
                  color: activeSection === tab.id ? '#0F1419' : '#536471',
                  background: 'transparent', border: 'none', cursor: 'pointer',
                  borderBottom: activeSection === tab.id ? '3px solid #1D9BF0' : '3px solid transparent',
                  whiteSpace: 'nowrap', transition: 'color 0.15s',
                }}>{tab.label}</button>
              ))}
            </div>

            {/* Tab content */}
            {activeSection === 'overview' && (
              <OverviewSection
                earnings={earnings}
                daysRemaining={daysRemaining}
                canWithdraw={canWithdraw}
                onWithdraw={() => setShowWithdrawConfirm(true)}
                videoImpressions={videoImpressions}
                photoTextImpressions={photoTextImpressions}
                toolImpressions={toolImpressions}
              />
            )}
            {activeSection === 'video' && (
              <CategorySection
                title={t('revenue.video_earnings', 'Video Post Earnings')} icon="🎬"
                earnings={earnings.video}
                contentItems={myVideoPosts}
                rateLabel="₹24,285 — ₹42,500 per 1M impressions"
                rateDesc=""
                contentType="video"
              />
            )}
            {activeSection === 'posts' && (
              <CategorySection
                title={t('revenue.feed_earnings', 'Social Feed Post Earnings')} icon="📱"
                earnings={earnings.posts}
                contentItems={myNonVideoPosts}
                rateLabel="₹300 — ₹500 per 1M impressions"
                rateDesc=""
                contentType="post"
              />
            )}
            {activeSection === 'tools' && (
              <CategorySection
                title="Web Network Project Earnings" icon="🔧"
                earnings={earnings.tools}
                contentItems={myTools.map((t) => ({ ...t, impressions: t.viewsCount || 0 }))}
                rateLabel="₹7,142 — ₹12,500 per 1M impressions"
                rateDesc=""
                contentType="tool"
              />
            )}
            {activeSection === 'banking' && (
              <BankingSection
                bankingDetails={bankingDetailsState}
                payoutHistory={payoutHistory}
                earnings={earnings}
                canWithdraw={canWithdraw}
                daysRemaining={daysRemaining}
                onSaveBanking={handleSaveBanking}
                onWithdraw={() => setShowWithdrawConfirm(true)}
              />
            )}
          </>
        )}
      </div>

      {/* Modals */}
      {showWithdrawConfirm && (
        <WithdrawConfirmModal
          amount={earnings.total.estimated}
          onConfirm={handleWithdraw}
          onCancel={() => setShowWithdrawConfirm(false)}
        />
      )}

      {showSuccessPopup && (
        <SuccessPopup type={showSuccessPopup} onClose={() => setShowSuccessPopup(null)} />
      )}
    </div>
  );
}
