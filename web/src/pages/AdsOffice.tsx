import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { SEO } from '@/components/SEO';
import { createCampaign, fetchCampaigns, fetchCampaignSummary, updateCampaign, type ApiCampaign, type CreateCampaignPayload } from '@/lib/api/ads';
import { useAuth } from '@/hooks/useAuth';
import { purchase, paymentErrorMessage } from '@/lib/payments';
import { fetchTools } from '@/lib/api/tools';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Campaign {
  type: string;
  subType: string;
  selectedContent: any;
  amount: number;
  duration: number;
  durationUnit: string;
  goal: string;
  websiteUrl: string;
  billingName: string;
  billingEmail: string;
  billingGst: string;
}

// ─── CPM Config ───────────────────────────────────────────────────────────────
const CPM_CONFIG: Record<string, { rate: number; min: number; max: number }> = {
  social_feed:    { rate: 55,  min: 800, max: 1400 },
  web_network:    { rate: 95,  min: 800, max: 1400 },
  videos:         { rate: 170, min: 800, max: 1000 },
  clubs:          { rate: 40,  min: 800, max: 1400 },
  finance_office: { rate: 200, min: 800, max: 1000 },
};

// ─── Type / Goal display names ─────────────────────────────────────────────────
const TYPE_NAMES: Record<string, string> = {
  social_feed: 'Social Feed',
  web_network: 'Web Network',
  videos: 'Ads in Clips',
  clubs: 'Clubs',
  finance_office: 'Finance Office',
  profile: 'Profile Enrichment',
};

const GOAL_NAMES: Record<string, string> = {
  profile_visit: 'Profile Visits',
  website_visit: 'Website Visits',
  message: 'Messages',
};

// ─── Invoice Row helper ───────────────────────────────────────────────────────
function InvoiceRow({ label, value, isLink = false }: { label: string; value: string; isLink?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #F7F9FA' }}>
      <span style={{ fontSize: 14, color: '#536471' }}>{label}</span>
      <span style={{
        fontSize: 14, fontWeight: 600,
        color: isLink ? '#1D9BF0' : '#0F1419',
        maxWidth: '55%', textAlign: 'right',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {value}
      </span>
    </div>
  );
}

// ─── Step 0: Ad Type Selection — cylindrical pill buttons, no icons ──────────
function StepTypeSelect({
  campaign, setCampaign, setStep,
}: { campaign: Campaign; setCampaign: (c: Campaign) => void; setStep: (s: number) => void }) {
  const types = [
    { id: 'social_feed',    name: 'Social Feed' },
    { id: 'web_network',    name: 'Web Network' },
    { id: 'videos',         name: 'Ads in Clips' },
    { id: 'finance_office', name: 'Finance Office' },
    { id: 'profile',        name: 'Profile Enrichment' },
  ];

  const [hovered, setHovered] = useState('');

  return (
    <div style={{ padding: 16 }}>
      <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>
        Where do you want to advertise?
      </h3>
      <p style={{ fontSize: 14, color: '#536471', margin: '0 0 20px' }}>
        Choose a placement for your campaign.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {types.map(type => (
          <button
            key={type.id}
            onClick={() => {
              setCampaign({ ...campaign, type: type.id, subType: '', selectedContent: null });
              setStep(1);
            }}
            onMouseEnter={() => setHovered(type.id)}
            onMouseLeave={() => setHovered('')}
            style={{
              width: '100%',
              padding: '14px 24px',
              borderRadius: 9999,
              border: `1px solid ${hovered === type.id ? '#1D9BF0' : '#CFD9DE'}`,
              background: hovered === type.id ? '#F0F8FF' : '#FFFFFF',
              cursor: 'pointer',
              fontSize: 15,
              fontWeight: 600,
              color: hovered === type.id ? '#1D9BF0' : '#0F1419',
              textAlign: 'left' as const,
              transition: 'all 0.15s',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{type.name}</span>
            <span style={{ fontSize: 16, color: hovered === type.id ? '#1D9BF0' : '#CFD9DE', fontWeight: 400 }}>›</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Step 1: Content Selection ────────────────────────────────────────────────
function StepContentSelect({
  campaign, setCampaign, setStep,
}: { campaign: Campaign; setCampaign: (c: Campaign) => void; setStep: (s: number) => void }) {
  const { t } = useLanguage();
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [hovered, setHovered] = useState('');
  const [expandedInfo, setExpandedInfo] = useState('');
  // The user's published tools (for promoting in a Web Network campaign) come
  // from the backend now.
  const [publishedTools, setPublishedTools] = useState<any[]>([]);
  useEffect(() => {
    if (!currentUser?.id) return;
    fetchTools({ ownerId: currentUser.id })
      .then((ts) => setPublishedTools(ts.filter((t) => t.isPublished)))
      .catch(() => setPublishedTools([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Web Network sub-type selection ──
  if (campaign.type === 'web_network' && !campaign.subType) {
    const subTypes = [
      {
        id: 'hotspots', name: 'Hotspots',
        desc: 'Your tool/project appears at the top of search results when users search relevant categories.',
      },
      {
        id: 'spring_boost', name: 'Spring Boost',
        desc: 'Your tool/project displayed at the top of the Web Network homepage — visible to all users.',
      },
      {
        id: 'recommendation', name: 'Recommendation Spots',
        desc: 'Your tool/project appears under the Trending and Recommended sections.',
      },
    ];

    return (
      <div style={{ padding: 16 }}>
        <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>
          Choose advertising type
        </h3>
        <p style={{ fontSize: 14, color: '#536471', margin: '0 0 16px' }}>
          Select how your project will be promoted in Web Network.
        </p>

        {subTypes.map(sub => {
          const isExpanded = expandedInfo === sub.id;
          return (
            <div key={sub.id} style={{ borderBottom: '1px solid #EFF3F4' }}>
              {/* Main row */}
              <div
                onClick={() => setCampaign({ ...campaign, subType: sub.id })}
                onMouseEnter={() => setHovered(sub.id)}
                onMouseLeave={() => setHovered('')}
                style={{
                  padding: '14px 0', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: hovered === sub.id ? '#F7F9FA' : 'transparent',
                  transition: 'background 0.15s',
                }}
              >
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: 0 }}>{sub.name}</p>
                </div>
                {/* ? button — toggles inline description, no popup */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedInfo(isExpanded ? '' : sub.id);
                  }}
                  style={{
                    width: 24, height: 24, borderRadius: '50%',
                    border: isExpanded ? '1px solid #1D9BF0' : '1px solid #CFD9DE',
                    background: isExpanded ? '#E8F5FF' : '#FFFFFF',
                    fontSize: 12, cursor: 'pointer',
                    color: isExpanded ? '#1D9BF0' : '#536471',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, marginLeft: 8,
                    transition: 'all 0.15s',
                  }}
                >
                  {isExpanded ? '×' : '?'}
                </button>
              </div>

              {/* Inline expanded description — no popup */}
              {isExpanded && (
                <div style={{
                  padding: '10px 14px 14px',
                  background: '#F7F9FA',
                  borderRadius: 8,
                  marginBottom: 4,
                  borderLeft: '3px solid #1D9BF0',
                }}>
                  <p style={{ fontSize: 13, color: '#536471', margin: 0, lineHeight: 1.6 }}>
                    {sub.desc}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // ── Profile Enrichment ──
  if (campaign.type === 'profile') {
    return (
      <div style={{ padding: 16 }}>
        <div style={{ padding: 16, background: '#F7F9FA', borderRadius: 12, marginBottom: 20 }}>
          <p style={{ fontSize: 14, color: '#536471', margin: 0, lineHeight: 1.6 }}>
            Your profile will be recommended to users across the platform in "Who to Follow" sections —
            visible in social feed and search results. More visibility means more followers and connections.
          </p>
        </div>

        <div style={{ textAlign: 'center', padding: '20px 0' }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%', background: '#1D9BF0',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 24, color: '#FFFFFF', margin: '0 auto 12px',
          }}>
            {(currentUser.name || currentUser.username || '?')[0].toUpperCase()}
          </div>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: '0 0 2px' }}>
            {currentUser.name || currentUser.username}
          </p>
          <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>@{currentUser.username}</p>
        </div>

        <button
          onClick={() => {
            setCampaign({
              ...campaign,
              selectedContent: { id: currentUser.id, name: currentUser.name || currentUser.username, type: 'profile' },
              durationUnit: 'hours',
              duration: 4,
            });
            setStep(2);
          }}
          style={{
            width: '100%', padding: 14, borderRadius: 9999, marginTop: 16,
            background: '#1D9BF0', color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
          }}
        >
          Promote My Profile →
        </button>
      </div>
    );
  }

  // ── Load content based on type ──
  type ContentItem = {
    id: string;
    displayName: string;
    displayDesc: string;
    displayThumb?: string;  // image URL for thumbnail preview
    [key: string]: any;
  };

  let contentItems: ContentItem[] = [];
  let contentLabel = '';
  let typeDescription = '';
  let emptyMessage = '';

  if (campaign.type === 'social_feed') {
    contentLabel = 'Select a post to promote';
    typeDescription = 'Your promoted post will appear on targeted users\' social feeds, marked as "Promoted". Reach relevant users based on their interests and activity.';
    emptyMessage = 'You need to publish posts on Social Feed first.';

    const allPosts = JSON.parse(
      localStorage.getItem('lokips_all_posts') || localStorage.getItem('lokips_posts') || '[]'
    );
    contentItems = allPosts
      .filter((p: any) => {
        const uid = p.userId || p.authorId || p.user?.id;
        return uid === currentUser.id;
      })
      .sort((a: any, b: any) => (b.createdAt || b.timestamp || 0) - (a.createdAt || a.timestamp || 0))
      .slice(0, 8)
      .map((p: any) => {
        // collect any image attached to the post
        const thumb = p.imageUrl || p.image || p.mediaUrl ||
          (Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : null) ||
          (Array.isArray(p.media) && p.media.length > 0 ? (typeof p.media[0] === 'string' ? p.media[0] : p.media[0]?.url || p.media[0]?.uri) : null) ||
          null;
        return {
          ...p,
          displayName: p.text
            ? (p.text.length > 60 ? p.text.substring(0, 60) + '…' : p.text)
            : p.content
              ? (p.content.length > 60 ? p.content.substring(0, 60) + '…' : p.content)
              : `Post #${p.id || ''}`,
          displayDesc: p.createdAt
            ? new Date(p.createdAt).toLocaleDateString()
            : p.timestamp
              ? new Date(p.timestamp).toLocaleDateString()
              : '',
          displayThumb: thumb || undefined,
        };
      });
  } else if (campaign.type === 'web_network') {
    contentLabel = 'Select a tool/project to promote';
    typeDescription =
      campaign.subType === 'hotspots'
        ? 'Your tool will appear at the top of search results when users search matching categories.'
        : campaign.subType === 'spring_boost'
        ? 'Your tool will be displayed prominently at the top of the Web Network page.'
        : 'Your tool will appear in the Trending and Recommended sections.';
    emptyMessage = 'You need to publish tools/projects on Web Network first.';

    const allTools = publishedTools;
    contentItems = allTools
      .filter((t: any) => {
        const uid = t.publisherId || t.userId || t.authorId || t.creatorId || t.sellerId;
        return uid === currentUser.id;
      })
      .map((t: any) => ({
        ...t,
        displayName: t.name || t.title || `Tool #${t.id || ''}`,
        displayDesc: t.tagline || (t.description ? t.description.substring(0, 60) : '') || t.category || '',
      }));
  } else if (campaign.type === 'videos') {
    contentLabel = 'Select a media post for your ad';
    typeDescription = 'Your photo or video will appear as an ad between user videos. Users can skip after a few seconds — just like major platforms.';
    emptyMessage = 'You need to post photos or videos on Social Feed first.';

    const allPosts = JSON.parse(
      localStorage.getItem('lokips_all_posts') || localStorage.getItem('lokips_posts') || '[]'
    );
    contentItems = allPosts
      .filter((p: any) => {
        const uid = p.userId || p.authorId || p.user?.id;
        const hasMedia = p.media || p.image || p.video || p.mediaUrl || p.imageUrl || p.videoUrl
          || (Array.isArray(p.images) && p.images.length > 0)
          || (Array.isArray(p.videos) && p.videos.length > 0);
        return uid === currentUser.id && hasMedia;
      })
      .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 8)
      .map((p: any) => {
        const thumb = p.imageUrl || p.image || p.mediaUrl ||
          (Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : null) ||
          (Array.isArray(p.media) && p.media.length > 0 ? (typeof p.media[0] === 'string' ? p.media[0] : p.media[0]?.url || p.media[0]?.uri) : null) ||
          null;
        const mediaType = p.video || p.videoUrl || (Array.isArray(p.videos) && p.videos.length > 0) ? 'Video' : 'Photo';
        return {
          ...p,
          displayName: p.text
            ? (p.text.length > 60 ? p.text.substring(0, 60) + '…' : p.text)
            : 'Media Post',
          displayDesc: mediaType,
          displayThumb: thumb || undefined,
        };
      });
  } else if (campaign.type === 'clubs') {
    contentLabel = 'Select a club to promote';
    typeDescription = 'Your club will appear at the top of the Clubs page — in relevant categories and on the homepage. Get more members and visibility.';
    emptyMessage = 'You need to create a club first.';

    const allClubs = JSON.parse(localStorage.getItem('lokips_clubs') || '[]');
    contentItems = allClubs
      .filter((c: any) => {
        const uid = c.creatorId || c.ownerId || c.userId || c.adminId || c.createdBy;
        return uid === currentUser.id;
      })
      .map((c: any) => ({
        ...c,
        displayName: c.name || c.title || `Club #${c.id || ''}`,
        displayDesc: (c.description ? c.description.substring(0, 60) : '') || c.category || '',
      }));
  } else if (campaign.type === 'finance_office') {
    contentLabel = 'Select a funding listing to promote';
    typeDescription = 'Your funding listing will appear at the top of the Finance Office page — visible to potential investors before anything else.';
    emptyMessage = 'You need to create a fundraising listing in Finance Office first.';

    const allListings = JSON.parse(localStorage.getItem('lokips_fund_listings') || '[]');
    contentItems = allListings
      .filter((l: any) => {
        const uid = l.publisherId || l.userId || l.creatorId || l.authorId;
        return uid === currentUser.id;
      })
      .map((l: any) => ({
        ...l,
        displayName: l.companyName || l.name || l.title || `Listing #${l.id || ''}`,
        displayDesc: l.fundingType ? `${l.fundingType}${l.fundingAmount ? ' · ' + l.fundingAmount : ''}` : '',
      }));
  }

  // ── Empty state — block proceeding ──
  if (contentItems.length === 0) {
    return (
      <div style={{ padding: 16 }}>
        <div style={{ padding: 16, background: '#F7F9FA', borderRadius: 12, marginBottom: 24 }}>
          <p style={{ fontSize: 14, color: '#536471', margin: 0, lineHeight: 1.6 }}>{typeDescription}</p>
        </div>
        <div style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: '0 0 6px' }}>{t('ads.no_content', 'No content found')}</p>
          <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>{emptyMessage}</p>
        </div>
        {/* No Next button — user cannot proceed without content */}
      </div>
    );
  }

  // ── Content list ──
  return (
    <div style={{ padding: 16 }}>
      <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{contentLabel}</h3>

      {/* Type description shown HERE — after user clicked the ad type */}
      <div style={{ padding: '12px 16px', background: '#F7F9FA', borderRadius: 10, margin: '8px 0 20px' }}>
        <p style={{ fontSize: 13, color: '#536471', margin: 0, lineHeight: 1.6 }}>{typeDescription}</p>
      </div>

      {contentItems.map((item: ContentItem) => {
        const isSelected = campaign.selectedContent?.id === item.id;
        return (
          <div
            key={item.id}
            onClick={() => setCampaign({ ...campaign, selectedContent: item })}
            onMouseEnter={() => setHovered(item.id)}
            onMouseLeave={() => setHovered('')}
            style={{
              padding: '12px 14px', borderRadius: 10, marginBottom: 8, cursor: 'pointer',
              border: isSelected ? '2px solid #1D9BF0' : `1px solid ${hovered === item.id ? '#b0c4d8' : '#EFF3F4'}`,
              background: isSelected ? '#F0F8FF' : '#FFFFFF',
              display: 'flex', alignItems: 'center', gap: 12,
              transition: 'all 0.15s',
            }}
          >
            {/* Radio dot */}
            <div style={{
              width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
              border: isSelected ? '6px solid #1D9BF0' : '2px solid #CFD9DE',
              background: '#FFFFFF', transition: 'border 0.15s',
            }} />

            {/* Post thumbnail — shown when image is attached */}
            {item.displayThumb && (
              <div style={{
                width: 52, height: 52, borderRadius: 8, flexShrink: 0,
                overflow: 'hidden', background: '#EFF3F4',
              }}>
                <img
                  src={item.displayThumb}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              </div>
            )}

            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#0F1419', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.displayName}
              </p>
              {item.displayDesc && (
                <p style={{ fontSize: 12, color: '#536471', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.displayDesc}
                </p>
              )}
            </div>
          </div>
        );
      })}

      {/* Next button — disabled if nothing selected */}
      <button
        onClick={() => {
          if (!campaign.selectedContent) { alert('Please select content to promote.'); return; }
          setStep(2);
        }}
        style={{
          width: '100%', padding: 14, borderRadius: 9999, marginTop: 16,
          background: campaign.selectedContent ? '#1D9BF0' : '#CFD9DE',
          color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none',
          cursor: campaign.selectedContent ? 'pointer' : 'not-allowed',
          transition: 'background 0.2s',
        }}
      >
        Next →
      </button>
    </div>
  );
}

// ─── Step 2: Budget & Duration ────────────────────────────────────────────────
function StepBudget({
  campaign, setCampaign, setStep,
}: { campaign: Campaign; setCampaign: (c: Campaign) => void; setStep: (s: number) => void }) {
  const { t } = useLanguage();
  const isBoostType =
    (campaign.type === 'web_network' && campaign.subType === 'spring_boost') ||
    campaign.type === 'profile';

  // ── BOOST types: per-increment cost ──
  if (isBoostType) {
    const isProfile = campaign.type === 'profile';
    const unitLabel = isProfile ? 'hours' : 'minutes';
    const minDuration = isProfile ? 4 : 30;
    const ratePerUnit = isProfile ? 40 : 8; // ₹40/hr | ₹8/min (= ₹240/30min)

    const duration = Math.max(minDuration, campaign.duration);
    const totalCost = Math.ceil(duration * ratePerUnit);

    return (
      <div style={{ padding: 16 }}>
        <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{t('ads.boost_duration', 'Boost Duration')}</h3>
        <p style={{ fontSize: 14, color: '#536471', margin: '0 0 20px' }}>
          Set how long your promotion will be boosted.
        </p>

        <div style={{ marginBottom: 24 }}>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 8 }}>
            Duration ({unitLabel})
          </label>
          <input
            type="number"
            min={minDuration}
            step={1}
            value={duration}
            onChange={(e) => {
              const val = Math.max(minDuration, parseInt(e.target.value) || minDuration);
              setCampaign({ ...campaign, duration: val, durationUnit: unitLabel, amount: Math.ceil(val * ratePerUnit) });
            }}
            style={{
              width: '100%', padding: '14px 16px', borderRadius: 10,
              border: '1px solid #CFD9DE', fontSize: 24, fontWeight: 800, outline: 'none',
              color: '#0F1419', boxSizing: 'border-box' as const,
            }}
          />
          <p style={{ fontSize: 12, color: '#536471', margin: '6px 0 0' }}>
            Minimum: {minDuration} {unitLabel}
          </p>
        </div>

        {/* Estimate card */}
        <div style={{ padding: 20, borderRadius: 12, background: '#F7F9FA', border: '1px solid #EFF3F4', marginBottom: 24 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: '#0F1419', margin: '0 0 14px', textTransform: 'uppercase' as const, letterSpacing: 1 }}>
            Estimate
          </p>
          <div style={{ display: 'flex', gap: 32 }}>
            <div>
              <p style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>
                {duration} {unitLabel}
              </p>
              <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{t('ads.boost_duration_label', 'Boost duration')}</p>
            </div>
            <div>
              <p style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>
                ₹{totalCost.toLocaleString('en-IN')}
              </p>
              <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{t('ads.total_cost', 'Total cost')}</p>
            </div>
          </div>
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #EFF3F4', fontSize: 12, color: '#536471' }}>
            {isProfile ? 'Rate: ₹40 per hour' : 'Rate: ₹8 per minute (₹240 per 30 min)'}
          </div>
        </div>

        <button
          onClick={() => {
            // web_network has no Goal step — skip straight to billing
            const nextStep = campaign.type === 'web_network' ? 4 : 3;
            const defaultGoal = campaign.type === 'web_network' ? 'profile_visit' : campaign.goal;
            setCampaign({ ...campaign, duration, amount: totalCost, durationUnit: unitLabel, goal: defaultGoal });
            setStep(nextStep);
          }}
          style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
          }}
        >
          Next →
        </button>
      </div>
    );
  }

  // ── CPM types: daily amount × duration = total ──
  const cpm = CPM_CONFIG[campaign.type] || CPM_CONFIG.social_feed;
  const dailyAmount = Math.max(200, campaign.amount);
  const totalDays = Math.max(1, campaign.duration);
  const totalCost = dailyAmount * totalDays;
  const units = Math.floor(totalCost / cpm.rate);
  const minImpressions = units * cpm.min;
  const maxImpressions = units * cpm.max;

  return (
    <div style={{ padding: 16 }}>
      <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{t('ads.budget_duration', 'Budget & Duration')}</h3>
      <p style={{ fontSize: 14, color: '#536471', margin: '0 0 20px' }}>
        Set your daily budget and campaign duration.
      </p>

      {/* Daily budget */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 8 }}>
          Daily Budget (₹)
        </label>
        <input
          type="number"
          min={200}
          step={50}
          value={dailyAmount}
          onChange={(e) =>
            setCampaign({ ...campaign, amount: Math.max(200, parseInt(e.target.value) || 200) })
          }
          style={{
            width: '100%', padding: '14px 16px', borderRadius: 10,
            border: '1px solid #CFD9DE', fontSize: 24, fontWeight: 800, outline: 'none',
            color: '#0F1419', boxSizing: 'border-box' as const,
          }}
        />
        <p style={{ fontSize: 12, color: '#536471', margin: '6px 0 0' }}>Minimum: ₹200/day</p>
      </div>

      {/* Duration picker */}
      <div style={{ marginBottom: 24 }}>
        <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 8 }}>
          Duration (days)
        </label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' as const }}>
          {[1, 3, 7, 14, 30].map(d => (
            <button
              key={d}
              onClick={() => setCampaign({ ...campaign, duration: d })}
              style={{
                flex: 1, minWidth: 44, padding: '10px 0', borderRadius: 10,
                fontSize: 14, fontWeight: 600, cursor: 'pointer',
                background: campaign.duration === d ? '#1D9BF0' : '#FFFFFF',
                color: campaign.duration === d ? '#FFFFFF' : '#0F1419',
                border: `1px solid ${campaign.duration === d ? '#1D9BF0' : '#CFD9DE'}`,
                transition: 'all 0.15s',
              }}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {/* Estimate card — impressions shown, CPM rate line removed */}
      <div style={{ padding: 20, borderRadius: 12, background: '#F7F9FA', border: '1px solid #EFF3F4', marginBottom: 24 }}>
        <p style={{ fontSize: 11, fontWeight: 700, color: '#0F1419', margin: '0 0 14px', textTransform: 'uppercase' as const, letterSpacing: 1 }}>
          Estimate
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
          <div>
            <p style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>
              ₹{totalCost.toLocaleString('en-IN')}
            </p>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{t('ads.total_cost', 'Total cost')}</p>
          </div>
          <div>
            <p style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>{totalDays}d</p>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{t('common.duration', 'Duration')}</p>
          </div>
          <div>
            <p style={{ fontSize: 13, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>
              {minImpressions.toLocaleString('en-IN')}–{maxImpressions.toLocaleString('en-IN')}
            </p>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>{t('ads.est_impressions', 'Est. impressions')}</p>
          </div>
        </div>
      </div>

      <button
        onClick={() => {
          // web_network has no Goal step — skip straight to billing
          const nextStep = campaign.type === 'web_network' ? 4 : 3;
          const defaultGoal = campaign.type === 'web_network' ? 'profile_visit' : campaign.goal;
          setCampaign({ ...campaign, amount: dailyAmount, duration: totalDays, durationUnit: 'days', goal: defaultGoal });
          setStep(nextStep);
        }}
        style={{
          width: '100%', padding: 14, borderRadius: 9999,
          background: '#1D9BF0', color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
        }}
      >
        Next →
      </button>
    </div>
  );
}

// ─── Step 3: Campaign Goal ────────────────────────────────────────────────────
function StepGoal({
  campaign, setCampaign, setStep,
}: { campaign: Campaign; setCampaign: (c: Campaign) => void; setStep: (s: number) => void }) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState('');
  const goals = [
    { id: 'profile_visit', name: 'Profile Visits',  desc: 'Drive users to visit your Lokips profile.' },
    { id: 'website_visit', name: 'Website Visits',  desc: 'Send users to your external website.' },
    { id: 'message',       name: 'Messages',        desc: 'Users can message you directly via DM.' },
  ];

  return (
    <div style={{ padding: 16 }}>
      <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{t('ads.campaign_goal', 'Campaign Goal')}</h3>
      <p style={{ fontSize: 14, color: '#536471', margin: '0 0 16px' }}>{t('ads.promotion_goal_q', 'What do you want from this promotion?')}</p>

      {goals.map(goal => {
        const isSelected = campaign.goal === goal.id;
        return (
          <div
            key={goal.id}
            onClick={() => setCampaign({ ...campaign, goal: goal.id })}
            onMouseEnter={() => setHovered(goal.id)}
            onMouseLeave={() => setHovered('')}
            style={{
              padding: '12px 14px', borderRadius: 10, marginBottom: 8, cursor: 'pointer',
              border: isSelected ? '2px solid #1D9BF0' : `1px solid ${hovered === goal.id ? '#b0c4d8' : '#EFF3F4'}`,
              background: isSelected ? '#F0F8FF' : '#FFFFFF',
              display: 'flex', alignItems: 'center', gap: 12,
              transition: 'all 0.15s',
            }}
          >
            <div style={{
              width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
              border: isSelected ? '6px solid #1D9BF0' : '2px solid #CFD9DE',
              background: '#FFFFFF', transition: 'border 0.15s',
            }} />
            <div>
              <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: '0 0 2px' }}>{goal.name}</p>
              <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>{goal.desc}</p>
            </div>
          </div>
        );
      })}

      {campaign.goal === 'website_visit' && (
        <div style={{ marginTop: 16 }}>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
            Website URL
          </label>
          <input
            type="url"
            placeholder="https://yourwebsite.com"
            value={campaign.websiteUrl}
            onChange={(e) => setCampaign({ ...campaign, websiteUrl: e.target.value })}
            style={{
              width: '100%', padding: '12px 14px', borderRadius: 10,
              border: '1px solid #CFD9DE', fontSize: 14, outline: 'none', boxSizing: 'border-box' as const,
            }}
          />
        </div>
      )}

      <button
        onClick={() => {
          if (!campaign.goal) { alert('Please select a campaign goal.'); return; }
          if (campaign.goal === 'website_visit' && !campaign.websiteUrl.trim()) {
            alert('Please enter your website URL.'); return;
          }
          setStep(4);
        }}
        style={{
          width: '100%', padding: 14, borderRadius: 9999, marginTop: 20,
          background: campaign.goal ? '#1D9BF0' : '#CFD9DE',
          color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none',
          cursor: campaign.goal ? 'pointer' : 'not-allowed',
          transition: 'background 0.2s',
        }}
      >
        Next →
      </button>
    </div>
  );
}

// ─── Animated Success Popup ───────────────────────────────────────────────────
function SuccessPopup({ message, onDone }: { message: string; onDone: () => void }) {
  const [visible, setVisible] = useState(false);
  const [checkDone, setCheckDone] = useState(false);

  React.useEffect(() => {
    // mount → animate in
    const t1 = setTimeout(() => setVisible(true), 10);
    // animate checkmark
    const t2 = setTimeout(() => setCheckDone(true), 400);
    // auto-dismiss after 2.8 s
    const t3 = setTimeout(() => {
      setVisible(false);
      setTimeout(onDone, 300);
    }, 2800);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [onDone]);

  return (
    <>
      {/* Backdrop */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.35)',
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.3s',
        pointerEvents: visible ? 'auto' : 'none',
      }} onClick={() => { setVisible(false); setTimeout(onDone, 300); }} />

      {/* Card */}
      <div style={{
        position: 'fixed', left: '50%', top: '50%',
        transform: `translate(-50%, -50%) scale(${visible ? 1 : 0.85})`,
        opacity: visible ? 1 : 0,
        transition: 'transform 0.3s cubic-bezier(0.34,1.56,0.64,1), opacity 0.3s',
        zIndex: 1001,
        background: '#FFFFFF',
        borderRadius: 20,
        padding: '36px 40px',
        textAlign: 'center',
        boxShadow: '0 24px 64px rgba(0,0,0,0.18)',
        minWidth: 280,
        maxWidth: 340,
        width: '88vw',
      }}>
        {/* Animated blue tick circle */}
        <div style={{
          width: 72, height: 72, borderRadius: '50%',
          background: '#E8F5FF',
          border: '3px solid #1D9BF0',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 20px',
          transform: checkDone ? 'scale(1)' : 'scale(0)',
          transition: 'transform 0.35s cubic-bezier(0.34,1.56,0.64,1)',
        }}>
          <svg
            width="36" height="36" viewBox="0 0 36 36"
            style={{
              strokeDasharray: 50,
              strokeDashoffset: checkDone ? 0 : 50,
              transition: 'stroke-dashoffset 0.45s ease 0.2s',
            }}
          >
            <polyline
              points="7,19 15,27 29,11"
              fill="none"
              stroke="#1D9BF0"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <p style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: '0 0 8px' }}>
          {message}
        </p>
        <p style={{ fontSize: 14, color: '#536471', margin: '0 0 24px', lineHeight: 1.5 }}>
          Your campaign is now live and running.
        </p>

        <button
          onClick={() => { setVisible(false); setTimeout(onDone, 300); }}
          style={{
            padding: '12px 32px', borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF',
            fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
          }}
        >
          Done
        </button>
      </div>
    </>
  );
}

// ─── Step 4: Billing & Payment ────────────────────────────────────────────────
function StepBilling({
  campaign, setCampaign, onComplete,
}: {
  campaign: Campaign;
  setCampaign: (c: Campaign) => void;
  setStep: (s: number) => void;
  onComplete: () => void;
}) {
  const { t } = useLanguage();
  const [showSuccess, setShowSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The campaign is created as a DRAFT and only goes live once its order is
  // paid, so a silent payment failure left an invisible draft and no
  // explanation. Surface it.
  const [payError, setPayError] = useState<string | null>(null);

  const isBoost =
    (campaign.type === 'web_network' && campaign.subType === 'spring_boost') ||
    campaign.type === 'profile';

  const totalCost = isBoost ? campaign.amount : campaign.amount * campaign.duration;
  const subTypeName = campaign.subType
    ? ` — ${campaign.subType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`
    : '';
  const typeName = (TYPE_NAMES[campaign.type] || campaign.type) + subTypeName;

  const successMsg = isBoost ? 'Boosted!' : 'Ad Placed!';

  async function handlePay() {
    if (!campaign.billingName?.trim() || !campaign.billingEmail?.trim()) {
      alert('Please fill in billing name and email.'); return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const validTypes = ['social_feed', 'web_network', 'videos', 'clubs', 'finance_office', 'profile'] as const;
      const campaignType = validTypes.includes(campaign.type as typeof validTypes[number])
        ? (campaign.type as CreateCampaignPayload['type'])
        : 'social_feed';
      const validSubTypes = ['hotspots', 'spring_boost', 'recommendation'] as const;
      const subType = campaign.subType && validSubTypes.includes(campaign.subType as typeof validSubTypes[number])
        ? (campaign.subType as CreateCampaignPayload['subType'])
        : undefined;
      const validGoals = ['profile_visit', 'website_visit', 'message'] as const;
      const goal = campaign.goal && validGoals.includes(campaign.goal as typeof validGoals[number])
        ? (campaign.goal as CreateCampaignPayload['goal'])
        : undefined;
      // Campaign is created as a draft; paying for the ads order activates it.
      const created = await createCampaign({
        type: campaignType,
        subType,
        contentId: campaign.selectedContent?.id ?? undefined,
        amount: Math.round(totalCost),
        durationDays: Math.max(1, Math.round(campaign.duration)),
        goal,
        websiteUrl: campaign.websiteUrl || null,
        billing: {
          name: campaign.billingName,
          email: campaign.billingEmail,
          gst: campaign.billingGst || undefined,
        },
      });
      const result = await purchase(
        'ads',
        { campaignId: created.id },
        { name: campaign.billingName, email: campaign.billingEmail, description: `Lokips Ads — ${typeName}` },
      );
      if (result.paid) setShowSuccess(true);
      else setPayError(result.reason ?? 'Payment did not complete — your campaign is saved as a draft.');
    } catch (err) {
      setPayError(paymentErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div style={{ padding: 16 }}>
      {/* Animated success popup — no browser alert */}
      {showSuccess && (
        <SuccessPopup message={successMsg} onDone={onComplete} />
      )}

      {/* The campaign exists as a draft either way — say what happened to the
          payment instead of leaving the page looking inert. */}
      {payError && (
        <div
          role="alert"
          style={{
            borderRadius: 12, border: '1px solid #FCA5A5', background: '#FEF2F2',
            color: '#991B1B', padding: '12px 14px', marginBottom: 16,
            fontSize: 13, display: 'flex', alignItems: 'flex-start', gap: 10,
          }}
        >
          <span style={{ flex: 1 }}>{payError}</span>
          <button
            onClick={() => setPayError(null)}
            aria-label={t('common.dismiss', 'Dismiss')}
            style={{ background: 'none', border: 'none', color: '#DC2626', fontSize: 16, fontWeight: 700, cursor: 'pointer', lineHeight: 1 }}
          >
            &times;
          </button>
        </div>
      )}

      <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 20px' }}>{t('ads.review_pay', 'Review & Pay')}</h3>

      {/* Invoice card — Content row removed */}
      <div style={{ borderRadius: 12, border: '1px solid #EFF3F4', overflow: 'hidden', marginBottom: 24 }}>
        <div style={{ padding: '14px 16px', background: '#0F1419', color: '#FFFFFF' }}>
          <p style={{ fontSize: 11, margin: '0 0 2px', opacity: 0.6, textTransform: 'uppercase' as const, letterSpacing: 1 }}>
            Campaign Invoice
          </p>
          <p style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>{typeName}</p>
        </div>
        <div style={{ padding: '4px 16px 8px' }}>
          <InvoiceRow label="Goal" value={GOAL_NAMES[campaign.goal] || campaign.goal} />
          {campaign.goal === 'website_visit' && (
            <InvoiceRow label="Website" value={campaign.websiteUrl} isLink />
          )}
          <InvoiceRow
            label="Duration"
            value={isBoost
              ? `${campaign.duration} ${campaign.durationUnit}`
              : `${campaign.duration} day${campaign.duration !== 1 ? 's' : ''}`}
          />
          {!isBoost && (
            <InvoiceRow label="Daily budget" value={`₹${campaign.amount.toLocaleString('en-IN')}`} />
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0 6px' }}>
            <span style={{ fontSize: 16, fontWeight: 700, color: '#0F1419' }}>{t('common.total', 'Total')}</span>
            <span style={{ fontSize: 26, fontWeight: 800, color: '#0F1419' }}>
              ₹{totalCost.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </div>

      {/* Billing details */}
      <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: '0 0 12px' }}>{t('ads.billing_details', 'Billing Details')}</p>
      <input
        placeholder={t('ads.full_name', 'Full Name *')}
        value={campaign.billingName}
        onChange={(e) => setCampaign({ ...campaign, billingName: e.target.value })}
        style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #CFD9DE', fontSize: 14, marginBottom: 10, outline: 'none', boxSizing: 'border-box' as const }}
      />
      <input
        placeholder={t('ads.email', 'Email *')}
        type="email"
        value={campaign.billingEmail}
        onChange={(e) => setCampaign({ ...campaign, billingEmail: e.target.value })}
        style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #CFD9DE', fontSize: 14, marginBottom: 10, outline: 'none', boxSizing: 'border-box' as const }}
      />
      <input
        placeholder={t('ads.gst', 'GST Number (optional)')}
        value={campaign.billingGst}
        onChange={(e) => setCampaign({ ...campaign, billingGst: e.target.value })}
        style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #CFD9DE', fontSize: 14, marginBottom: 20, outline: 'none', boxSizing: 'border-box' as const }}
      />

      <button
        onClick={handlePay}
        disabled={isSubmitting}
        style={{
          width: '100%', padding: 16, borderRadius: 9999,
          background: '#1D9BF0', color: '#FFFFFF', fontSize: 16, fontWeight: 700, border: 'none',
          cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.7 : 1,
        }}
      >
        {isSubmitting ? 'Processing...' : `Pay ₹${totalCost.toLocaleString('en-IN')} →`}
      </button>
    </div>
  );
}

// ─── Campaign Analytics Detail View ─────────────────────────────────────────
function CampaignAnalyticsView({ campaign, onBack }: { campaign: ApiCampaign; onBack: () => void }) {
  const { t } = useLanguage();
  const [summary, setSummary] = React.useState({ impressions: 0, clicks: 0, ctr: 0 });
  React.useEffect(() => {
    fetchCampaignSummary(campaign.id).then(setSummary).catch(() => {});
  }, [campaign.id]);
  const { impressions, clicks } = summary;
  const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(1) : '0.0';
  const total = campaign.amount;

  const statCard = (label: string, value: string | number, sub?: string) => (
    <div style={{
      flex: 1, minWidth: 90, padding: 14, borderRadius: 12,
      border: '1px solid #EFF3F4', textAlign: 'center' as const,
      background: '#FAFAFA',
    }}>
      <p style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>{value}</p>
      <p style={{ fontSize: 11, color: '#536471', margin: 0, textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>{label}</p>
      {sub && <p style={{ fontSize: 10, color: '#94A3B8', margin: '3px 0 0', fontStyle: 'italic' }}>{sub}</p>}
    </div>
  );

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid #EFF3F4',
        display: 'flex', alignItems: 'center', gap: 12,
        position: 'sticky', top: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        zIndex: 10,
      }}>
        <button onClick={onBack} style={{
          background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer',
          color: '#0F1419', width: 36, height: 36, borderRadius: '50%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#E7E7E8')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >←</button>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: 0 }}>{t('ads.campaign_analytics', 'Campaign Analytics')}</h2>
      </div>

      <div style={{ padding: 16 }}>
        {/* Campaign identity */}
        <div style={{ marginBottom: 20, padding: 14, borderRadius: 12, border: '1px solid #EFF3F4' }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: '0 0 4px' }}>
            {TYPE_NAMES[campaign.type] || campaign.type}
            {campaign.subType ? ` — ${campaign.subType.replace(/_/g, ' ')}` : ''}
          </p>
          <p style={{ fontSize: 13, color: '#536471', margin: '0 0 10px' }}>
            ₹{(total || 0).toLocaleString('en-IN')} •{' '}
            {`${campaign.durationDays} ${campaign.durationDays === 1 ? 'day' : 'days'}`}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' as const, alignItems: 'center' }}>
            <span style={{
              padding: '2px 10px', borderRadius: 9999, fontSize: 11, fontWeight: 600,
              background: campaign.status === 'active' ? '#E8F5E9' : '#FFF8E1',
              color: campaign.status === 'active' ? '#2E7D32' : '#F57F17',
            }}>
              {campaign.status === 'active' ? '● Active' : '○ Pending Payment'}
            </span>
            <span style={{ fontSize: 12, color: '#536471' }}>
              Started {campaign.createdAt ? new Date(campaign.createdAt).toLocaleDateString('en-IN') : '—'}
            </span>
          </div>
        </div>

        {/* Stats grid */}
        <p style={{ fontSize: 13, fontWeight: 700, color: '#536471', margin: '0 0 10px', textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>
          Performance
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' as const, marginBottom: 20 }}>
          {statCard('Impressions', impressions, impressions === 0 ? 'Live since launch' : undefined)}
          {statCard('Clicks', clicks)}
          {statCard('CTR', `${ctr}%`)}
          {statCard('Budget Spent', `₹${(total || 0).toLocaleString('en-IN')}`)}
        </div>

        {/* Goal */}
        <div style={{ padding: 14, borderRadius: 12, border: '1px solid #EFF3F4', marginBottom: 20 }}>
          <p style={{ fontSize: 12, color: '#536471', margin: '0 0 4px', textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>{t('ads.campaign_goal', 'Campaign Goal')}</p>
          <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: 0 }}>
            {GOAL_NAMES[campaign.goal] || campaign.goal || '—'}
          </p>
          {campaign.goal === 'website_visit' && campaign.websiteUrl && (
            <p style={{ fontSize: 13, color: '#1D9BF0', margin: '4px 0 0', wordBreak: 'break-all' as const }}>{campaign.websiteUrl}</p>
          )}
        </div>

        {/* NOTE: the rich "Promoted Content" preview block was removed here — it
            read `campaign.selectedContent`, a field the API's ApiCampaign never
            returns (only `contentId` is available), so the block was dead and
            never rendered. Re-add behind a real content lookup if needed. */}
      </div>
    </div>
  );
}

// ─── My Campaigns Page ────────────────────────────────────────────────────────
function MyCampaignsPage({ onBack }: { onBack: () => void }) {
  const { t } = useLanguage();
  const [myCampaigns, setMyCampaigns] = React.useState<ApiCampaign[]>([]);
  const [selectedCampaign, setSelectedCampaign] = React.useState<ApiCampaign | null>(null);
  React.useEffect(() => {
    fetchCampaigns().then(setMyCampaigns).catch(() => {});
  }, []);

  if (selectedCampaign) {
    return <CampaignAnalyticsView campaign={selectedCampaign} onBack={() => setSelectedCampaign(null)} />;
  }

  // Summary stats
  const totalSpent = myCampaigns.reduce((sum, c) => sum + c.amount, 0);
  const activeCampaigns = myCampaigns.filter(c => c.status === 'active').length;

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <SEO title="My Campaigns — Ads Office" description="View your Lokips ad campaigns." />

      <div style={{
        padding: '12px 16px', borderBottom: '1px solid #EFF3F4',
        display: 'flex', alignItems: 'center', gap: 12,
        position: 'sticky', top: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        zIndex: 10,
      }}>
        <button
          onClick={onBack}
          style={{
            background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer',
            color: '#0F1419', width: 36, height: 36, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#E7E7E8')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >←</button>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: 0 }}>{t('ads.my_campaigns', 'My Campaigns')}</h2>
      </div>

      {myCampaigns.length > 0 && (
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #EFF3F4', display: 'flex', gap: 10 }}>
          <div style={{ flex: 1, textAlign: 'center' as const, padding: 12, borderRadius: 10, background: '#F0F8FF' }}>
            <p style={{ fontSize: 20, fontWeight: 800, color: '#1D9BF0', margin: '0 0 2px' }}>{activeCampaigns}</p>
            <p style={{ fontSize: 11, color: '#536471', margin: 0, textTransform: 'uppercase' as const }}>{t('analytics.active', 'Active')}</p>
          </div>
          <div style={{ flex: 1, textAlign: 'center' as const, padding: 12, borderRadius: 10, background: '#F7F9FA' }}>
            <p style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>{myCampaigns.length}</p>
            <p style={{ fontSize: 11, color: '#536471', margin: 0, textTransform: 'uppercase' as const }}>{t('common.total', 'Total')}</p>
          </div>
          <div style={{ flex: 1, textAlign: 'center' as const, padding: 12, borderRadius: 10, background: '#F7F9FA' }}>
            <p style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>₹{totalSpent.toLocaleString('en-IN')}</p>
            <p style={{ fontSize: 11, color: '#536471', margin: 0, textTransform: 'uppercase' as const }}>{t('ads.spent', 'Spent')}</p>
          </div>
        </div>
      )}

      {myCampaigns.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px' }}>
          <p style={{ fontSize: 18, fontWeight: 700, color: '#0F1419', margin: '0 0 8px' }}>{t('ads.no_campaigns', 'No campaigns yet')}</p>
          <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>{t('ads.create_first', 'Create your first ad campaign to start promoting.')}</p>
        </div>
      ) : (
        myCampaigns.map((c) => {
          return (
            <div
              key={c.id}
              onClick={() => setSelectedCampaign(c)}
              style={{ padding: 16, borderBottom: '1px solid #EFF3F4', cursor: 'pointer' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#F7F9FA')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: '0 0 4px' }}>
                    {TYPE_NAMES[c.type] || c.type}
                    {c.subType ? ` — ${c.subType.replace(/_/g, ' ')}` : ''}
                  </p>
                  <p style={{ fontSize: 13, color: '#536471', margin: '0 0 8px' }}>
                    ₹{c.amount.toLocaleString('en-IN')} •{' '}
                    {`${c.durationDays} ${c.durationDays === 1 ? 'day' : 'days'}`}
                  </p>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' as const }}>
                    <span style={{
                      padding: '2px 8px', borderRadius: 9999, fontSize: 11, fontWeight: 600,
                      background: c.status === 'active' ? '#E8F5E9' : '#FFF8E1',
                      color: c.status === 'active' ? '#2E7D32' : '#F57F17',
                    }}>
                      {c.status === 'active' ? 'Active' : 'Pending Payment'}
                    </span>
                    <span style={{ fontSize: 11, color: '#536471' }}>{t('ads.click_for_analytics', 'Click for analytics')}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'flex-end', gap: 4 }}>
                  <span style={{ fontSize: 12, color: '#536471', flexShrink: 0 }}>
                    {c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}
                  </span>
                  <span style={{ fontSize: 12, color: '#1D9BF0', fontWeight: 600 }}>Analytics →</span>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

// ─── Main: Ads Office ─────────────────────────────────────────────────────────
export default function AdsOffice() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState(0);
  const [showMyCampaigns, setShowMyCampaigns] = useState(false);
  const [campaign, setCampaign] = useState<Campaign>({
    type: '',
    subType: '',
    selectedContent: null,
    amount: 200,
    duration: 1,
    durationUnit: 'days',
    goal: '',
    websiteUrl: '',
    billingName: '',
    billingEmail: '',
    billingGst: '',
  });

  function resetCampaign() {
    setCampaign({
      type: '',
      subType: '',
      selectedContent: null,
      amount: 200,
      duration: 1,
      durationUnit: 'days',
      goal: '',
      websiteUrl: '',
      billingName: user?.name || '',
      billingEmail: user?.email || '',
      billingGst: '',
    });
    setStep(0);
  }

  function handleBack() {
    if (step > 0) {
      setStep(step - 1);
    } else {
      navigate(-1);
    }
  }

  if (showMyCampaigns) {
    return <MyCampaignsPage onBack={() => setShowMyCampaigns(false)} />;
  }

  // web_network skips the Goal step — 4 total steps instead of 5
  const isWebNetwork = campaign.type === 'web_network';
  const totalSteps = isWebNetwork ? 4 : 5;
  // Map display step: web_network goes 1→2→3→skip 3(Goal)→4(Billing shown as 4)
  const displayStep = (isWebNetwork && step >= 4) ? step - 1 : step;
  const STEP_LABELS: Record<number, string> = {
    1: 'Placement',
    2: 'Content',
    3: 'Budget',
    4: isWebNetwork ? 'Review & Pay' : 'Goal',
    5: 'Review & Pay',
  };

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <SEO title="Ads Office — Lokips" description="Create and manage your ad campaigns on Lokips." />

      {/* ── Sticky Header ── */}
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid #EFF3F4',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        position: 'sticky', top: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        zIndex: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Back button — always visible */}
          <button
            onClick={handleBack}
            style={{
              background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer',
              color: '#0F1419', width: 36, height: 36, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#E7E7E8')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            ←
          </button>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: 0 }}>
            Ads Office
          </h2>
        </div>

        <button
          onClick={() => setShowMyCampaigns(true)}
          style={{
            padding: '6px 14px', borderRadius: 9999,
            border: '1px solid #CFD9DE', background: '#FFFFFF',
            fontSize: 13, fontWeight: 600, cursor: 'pointer', color: '#0F1419',
            transition: 'background 0.15s',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#F7F9FA')}
          onMouseLeave={(e) => (e.currentTarget.style.background = '#FFFFFF')}
        >
          My Campaigns
        </button>
      </div>

      {/* ── Progress bar (only during wizard) ── */}
      {step > 0 && (
        <div style={{ padding: '12px 16px 4px' }}>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            {Array.from({ length: totalSteps }, (_, i) => i + 1).map(s => (
              <div
                key={s}
                style={{
                  flex: 1, height: 3, borderRadius: 2,
                  background: s <= displayStep ? '#1D9BF0' : '#EFF3F4',
                  transition: 'background 0.3s',
                }}
              />
            ))}
          </div>
          <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>
            Step {displayStep} of {totalSteps} —{' '}
            <strong style={{ color: '#0F1419' }}>{STEP_LABELS[step]}</strong>
          </p>
        </div>
      )}

      {/* ── Steps ── */}
      {step === 0 && (
        <StepTypeSelect campaign={campaign} setCampaign={setCampaign} setStep={setStep} />
      )}
      {step === 1 && (
        <StepContentSelect campaign={campaign} setCampaign={setCampaign} setStep={setStep} />
      )}
      {step === 2 && (
        <StepBudget campaign={campaign} setCampaign={setCampaign} setStep={setStep} />
      )}
      {step === 3 && (
        <StepGoal campaign={campaign} setCampaign={setCampaign} setStep={setStep} />
      )}
      {step === 4 && (
        <StepBilling campaign={campaign} setCampaign={setCampaign} setStep={setStep} onComplete={resetCampaign} />
      )}

      {/* Mobile input font fix — prevents iOS auto-zoom */}
      <style>{`
        @media (max-width: 768px) {
          input[type="number"], input[type="text"], input[type="email"], input[type="url"] {
            font-size: 16px !important;
          }
        }
      `}</style>
    </div>
  );
}
