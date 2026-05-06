/**
 * Analytics Pro Dashboard — Real data-driven dashboard
 * Reads from localStorage: posts, tools, impressions, followers, profile views
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTE_PATHS } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';

// ─────────────────────────────────────────────────────────────────
// HELPER: time-ago label
// ─────────────────────────────────────────────────────────────────
function getTimeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

// ─────────────────────────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────────────────────────

interface StatCardProps {
  label: string;
  value: number | string;
  change?: number | null;
  icon: string;
}

function StatCard({ label, value, change, icon }: StatCardProps) {
  const formatted = typeof value === 'number' ? value.toLocaleString('en-IN') : value;
  const isPositive = typeof change === 'number' && change > 0;
  const isNegative = typeof change === 'number' && change < 0;

  return (
    <div style={{
      padding: '14px 12px', borderRadius: 12,
      background: '#FFFFFF', border: '1px solid #EFF3F4',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 8 }}>
        <span style={{ fontSize: 14 }}>{icon}</span>
        <span style={{ fontSize: 11, color: '#536471' }}>{label}</span>
      </div>
      <p style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 2px' }}>{formatted}</p>
      {change !== null && change !== undefined && (
        <span style={{
          fontSize: 12, fontWeight: 600,
          color: isPositive ? '#2E7D32' : isNegative ? '#DC2626' : '#536471',
        }}>
          {isPositive ? '↑' : isNegative ? '↓' : ''} {Math.abs(change)}%
        </span>
      )}
    </div>
  );
}

interface MiniStatCardProps {
  label: string;
  value: number | string;
  color: string;
}

function MiniStatCard({ label, value, color }: MiniStatCardProps) {
  return (
    <div style={{
      padding: '12px', borderRadius: 10, background: '#F7F9FA',
      textAlign: 'center',
    }}>
      <p style={{ fontSize: 22, fontWeight: 800, color, margin: '0 0 2px' }}>
        {typeof value === 'number' ? value.toLocaleString('en-IN') : value}
      </p>
      <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>{label}</p>
    </div>
  );
}

interface AnalyticsSectionProps {
  title: string;
  icon: string;
  children: React.ReactNode;
}

function AnalyticsSection({ title, icon, children }: AnalyticsSectionProps) {
  return (
    <div style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
        <span style={{ fontSize: 16 }}>{icon}</span>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: 0 }}>{title}</h3>
      </div>
      <div style={{
        padding: 16, borderRadius: 12, background: '#FFFFFF',
        border: '1px solid #EFF3F4',
      }}>
        {children}
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div style={{ textAlign: 'center', padding: '20px 10px' }}>
      <p style={{ fontSize: 13, color: '#536471' }}>{text}</p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// IMPRESSION LINE CHART
// ─────────────────────────────────────────────────────────────────
interface ImpressionEntry {
  timestamp: number;
  type?: string;
  contentId?: string;
  userId?: string;
}

function ImpressionChart({ impressions, timeRange }: { impressions: ImpressionEntry[]; timeRange: number }) {
  const dailyData: Record<string, number> = {};
  const now = Date.now();

  for (let i = timeRange - 1; i >= 0; i--) {
    const date = new Date(now - i * 24 * 60 * 60 * 1000);
    const key = date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
    dailyData[key] = 0;
  }

  impressions.forEach(imp => {
    const date = new Date(imp.timestamp);
    const key = date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
    if (Object.prototype.hasOwnProperty.call(dailyData, key)) {
      dailyData[key]++;
    }
  });

  const labels = Object.keys(dailyData);
  const values = Object.values(dailyData) as number[];
  const maxVal = Math.max(...values, 1);
  const chartHeight = 120;

  if (values.every(v => v === 0)) {
    return <EmptyState text="No impression data yet. Impressions are tracked when users view your content." />;
  }

  const points = values.map((v, i) => {
    const x = (i / Math.max(labels.length - 1, 1)) * 100;
    const y = 100 - (v / maxVal) * 85;
    return `${x},${y}`;
  });

  const linePath = 'M ' + points.join(' L ');
  const areaPath = linePath + ' L 100,100 L 0,100 Z';

  return (
    <div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: '100%', height: chartHeight }}>
        {[0, 25, 50, 75, 100].map(y => (
          <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#EFF3F4" strokeWidth="0.3" />
        ))}
        <path d={areaPath} fill="rgba(29,155,240,0.08)" />
        <polyline points={points.join(' ')} fill="none" stroke="#1D9BF0" strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" />
        {values.map((v, i) => {
          const x = (i / Math.max(labels.length - 1, 1)) * 100;
          const y = 100 - (v / maxVal) * 85;
          return <circle key={i} cx={x} cy={y} r="1" fill="#1D9BF0" />;
        })}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
        <span style={{ fontSize: 10, color: '#536471' }}>{labels[0]}</span>
        {labels.length > 5 && <span style={{ fontSize: 10, color: '#536471' }}>{labels[Math.floor(labels.length / 2)]}</span>}
        <span style={{ fontSize: 10, color: '#536471' }}>{labels[labels.length - 1]}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// ENGAGEMENT PIE CHART
// ─────────────────────────────────────────────────────────────────
interface PieChartProps {
  likes: number;
  comments: number;
  reposts: number;
  saves: number;
}

function EngagementPieChart({ likes, comments, reposts, saves }: PieChartProps) {
  const total = likes + comments + reposts + saves;
  if (total === 0) return <EmptyState text="No engagement data yet." />;

  const data = [
    { label: 'Likes', value: likes, color: '#F91880' },
    { label: 'Comments', value: comments, color: '#1D9BF0' },
    { label: 'Reposts', value: reposts, color: '#00BA7C' },
    { label: 'Saves', value: saves, color: '#7C3AED' },
  ].filter(d => d.value > 0);

  function polarToCartesian(cx: number, cy: number, r: number, angle: number) {
    const rad = (angle - 90) * Math.PI / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArcFlag = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
  }

  let currentAngle = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
      <svg width="120" height="120" viewBox="0 0 120 120" style={{ flexShrink: 0 }}>
        {data.map((d, i) => {
          const sliceAngle = (d.value / total) * 360;
          const path = arcPath(60, 60, 50, currentAngle, currentAngle + sliceAngle);
          currentAngle += sliceAngle;
          return <path key={i} d={path} fill={d.color} />;
        })}
        <circle cx="60" cy="60" r="30" fill="#FFFFFF" />
        <text x="60" y="58" textAnchor="middle" fontSize="16" fontWeight="800" fill="#0F1419">{total}</text>
        <text x="60" y="70" textAnchor="middle" fontSize="8" fill="#536471">total</text>
      </svg>
      <div style={{ flex: 1, minWidth: 120 }}>
        {data.map(d => (
          <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, background: d.color, flexShrink: 0 }} />
            <span style={{ fontSize: 13, color: '#0F1419', flex: 1 }}>{d.label}</span>
            <span style={{ fontSize: 13, fontWeight: 700 }}>{d.value}</span>
            <span style={{ fontSize: 12, color: '#536471' }}>{Math.round((d.value / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// TIME OF DAY BAR CHART
// ─────────────────────────────────────────────────────────────────
function TimeOfDayChart({ impressions }: { impressions: ImpressionEntry[] }) {
  const hourly = new Array(24).fill(0);
  impressions.forEach(imp => {
    const hour = new Date(imp.timestamp).getHours();
    hourly[hour]++;
  });

  const maxVal = Math.max(...hourly, 1);

  if (hourly.every(v => v === 0)) {
    return <EmptyState text="Not enough data yet. Post more to see when your audience is most active." />;
  }

  const bestHour = hourly.indexOf(Math.max(...hourly));
  const bestTimeLabel = bestHour < 12
    ? `${bestHour || 12} AM`
    : `${bestHour === 12 ? 12 : bestHour - 12} PM`;

  return (
    <div>
      <p style={{ fontSize: 13, color: '#536471', marginBottom: 12 }}>
        Best time to post: <strong style={{ color: '#0F1419' }}>{bestTimeLabel}</strong>
      </p>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 80 }}>
        {hourly.map((count, hour) => {
          const height = Math.max(2, (count / maxVal) * 70);
          const isBest = hour === bestHour;
          const label = hour % 6 === 0
            ? (hour < 12 ? `${hour || 12}a` : `${hour === 12 ? 12 : hour - 12}p`)
            : '';

          return (
            <div key={hour} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
              <div style={{
                width: '100%', height, borderRadius: '2px 2px 0 0',
                background: isBest ? '#1D9BF0' : '#EFF3F4',
                transition: 'height 0.3s',
              }} />
              {label && <span style={{ fontSize: 8, color: '#536471' }}>{label}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// MAIN DASHBOARD
// ─────────────────────────────────────────────────────────────────
function AnalyticsDashboard() {
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const [timeRange, setTimeRange] = useState(7);
  const [showTimeDropdown, setShowTimeDropdown] = useState(false);

  // Close dropdown on outside click
  useEffect(() => {
    const close = () => setShowTimeDropdown(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  // ─── Load all data from localStorage ───
  const currentUser = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_current_user') || '{}'); }
    catch { return {}; }
  }, []);

  const allPosts = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_all_posts') || '[]'); }
    catch { return []; }
  }, []);

  const allTools = useMemo(() => {
    try {
      return JSON.parse(
        localStorage.getItem('lokips_tools') ||
        localStorage.getItem('lokips_web_network_tools') || '[]'
      );
    } catch { return []; }
  }, []);

  const allUsers = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_all_users') || '[]'); }
    catch { return []; }
  }, []);

  const impressionLog: ImpressionEntry[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_impression_log') || '[]'); }
    catch { return []; }
  }, []);

  const profileViews = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_profile_views') || '[]'); }
    catch { return []; }
  }, []);

  const following: string[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_following_' + currentUser.id) || '[]'); }
    catch { return []; }
  }, [currentUser.id]);

  // ─── Time range boundaries ───
  const rangeStart = Date.now() - timeRange * 24 * 60 * 60 * 1000;
  const prevRangeStart = rangeStart - timeRange * 24 * 60 * 60 * 1000;

  // ─── My content ───
  const myPosts = allPosts.filter((p: any) => (p.userId || p.authorId) === currentUser.id);
  const myTools = allTools.filter((t: any) => (t.publisherId || t.userId) === currentUser.id);
  const myPostIds = new Set(myPosts.map((p: any) => p.id));
  const myToolIds = new Set(myTools.map((t: any) => t.id));

  // ─── Impressions ───
  const myImpressions = impressionLog.filter(i =>
    i.type === 'impression' &&
    (myPostIds.has(i.contentId) || myToolIds.has(i.contentId))
  );
  const currentImpressions = myImpressions.filter(i => i.timestamp >= rangeStart);
  const prevImpressions = myImpressions.filter(i => i.timestamp >= prevRangeStart && i.timestamp < rangeStart);

  const totalPostImpressions = myPosts.reduce((sum: number, p: any) => sum + (p.impressions || 0), 0);
  const totalToolImpressions = myTools.reduce((sum: number, t: any) => sum + (t.impressions || 0), 0);
  const totalImpressions = Math.max(currentImpressions.length, totalPostImpressions + totalToolImpressions);

  // ─── Likes ───
  const totalLikes =
    myPosts.reduce((sum: number, p: any) => sum + (p.likes?.length || 0), 0) +
    myTools.reduce((sum: number, t: any) => sum + (t.likes?.length || 0), 0);

  // ─── Comments / Reposts / Saves ───
  const totalComments = myPosts.reduce((sum: number, p: any) => sum + (p.comments?.length || 0), 0);
  const totalReposts = myPosts.reduce((sum: number, p: any) => sum + (p.reposts?.length || 0), 0);
  const totalSaves = myPosts.reduce((sum: number, p: any) => sum + (p.saves?.length || 0), 0);

  // ─── Followers ───
  const followers = allUsers.filter((u: any) => {
    try {
      const theirFollowing: string[] = JSON.parse(localStorage.getItem('lokips_following_' + u.id) || '[]');
      return theirFollowing.includes(currentUser.id);
    } catch { return false; }
  });
  const followerCount = followers.length;
  const followingCount = following.length;
  const mutualCount = followers.filter((f: any) => following.includes(f.id)).length;

  // ─── Profile views ───
  const myProfileViews = profileViews.filter((v: any) => v.viewedUserId === currentUser.id);
  const recentProfileViews = myProfileViews.filter((v: any) => v.timestamp >= rangeStart);

  // ─── % change ───
  function calcChange(curr: number, prev: number): number {
    if (prev === 0) return curr > 0 ? 100 : 0;
    return Math.round(((curr - prev) / prev) * 100);
  }
  const impressionChange = calcChange(currentImpressions.length, prevImpressions.length);

  // ─── Time range labels ───
  const timeLabels: Record<number, string> = {
    7: 'Last 7 days',
    14: 'Last 14 days',
    30: 'Last 30 days',
    90: 'Last 90 days',
  };

  // ─── Quick action handlers ───
  const quickActions = [
    { label: 'New Post', icon: '✏️', path: ROUTE_PATHS.SOCIAL },
    { label: 'Publish Tool', icon: '🔧', path: ROUTE_PATHS.PUBLISH },
    { label: 'Create Club', icon: '👥', path: ROUTE_PATHS.CLUBS },
    { label: 'Edit Profile', icon: '👤', path: `/profile/${currentUser.username}` },
    { label: 'Raise Funds', icon: '💰', path: ROUTE_PATHS.FINANCE_OFFICE },
    { label: 'Messages', icon: '💬', path: ROUTE_PATHS.MESSAGES },
  ];

  return (
    <div style={{ maxWidth: 700, margin: '0 auto', paddingBottom: 80 }}>

      {/* ── HEADER ── */}
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid #EFF3F4',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        position: 'sticky', top: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        zIndex: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Back button */}
          <button
            onClick={() => navigate(ROUTE_PATHS.SOCIAL)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '4px 8px 4px 0', display: 'flex', alignItems: 'center',
              color: '#536471', fontSize: 20,
            }}
            title="Back to Social"
          >←</button>
          <span style={{ fontSize: 20 }}>📊</span>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>Analytics Pro</h2>
        </div>

        {/* Time range selector */}
        <div style={{ position: 'relative' }} onClick={e => e.stopPropagation()}>
          <button
            onClick={() => setShowTimeDropdown(v => !v)}
            style={{
              padding: '6px 14px', borderRadius: 9999, border: '1px solid #CFD9DE',
              background: '#FFFFFF', fontSize: 13, fontWeight: 600, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 4, color: '#0F1419',
            }}
          >
            {timeLabels[timeRange]} <span style={{ fontSize: 10 }}>▾</span>
          </button>

          {showTimeDropdown && (
            <div style={{
              position: 'absolute', top: 40, right: 0, width: 160,
              background: '#FFFFFF', borderRadius: 12,
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
              border: '1px solid #EFF3F4', overflow: 'hidden', zIndex: 50,
            }}>
              {[7, 14, 30, 90].map(days => (
                <button
                  key={days}
                  onClick={() => { setTimeRange(days); setShowTimeDropdown(false); }}
                  style={{
                    display: 'block', width: '100%', padding: '10px 14px', fontSize: 13,
                    background: timeRange === days ? '#F0F8FF' : 'transparent',
                    border: 'none', textAlign: 'left', cursor: 'pointer',
                    fontWeight: timeRange === days ? 700 : 400,
                    color: timeRange === days ? '#1D9BF0' : '#0F1419',
                  }}
                  onMouseEnter={e => { if (timeRange !== days) (e.currentTarget as HTMLButtonElement).style.background = '#F7F9FA'; }}
                  onMouseLeave={e => { if (timeRange !== days) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
                >
                  {timeLabels[days]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: '0 16px' }}>

        {/* ── OVERVIEW STAT CARDS (2×2 on mobile, 4 cols on desktop) ── */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 10,
          margin: '16px 0',
        }}
          className="stats-overview-grid"
        >
          <StatCard label="Impressions" value={totalImpressions} change={impressionChange} icon="👁️" />
          <StatCard label="Likes" value={totalLikes} change={null} icon="♥️" />
          <StatCard label="Followers" value={followerCount} change={null} icon="👥" />
          <StatCard label="Profile Views" value={recentProfileViews.length} change={null} icon="👤" />
        </div>

        {/* ── IMPRESSIONS OVER TIME ── */}
        <AnalyticsSection title="Impressions Over Time" icon="📈">
          <ImpressionChart impressions={currentImpressions} timeRange={timeRange} />
        </AnalyticsSection>

        {/* ── WHO VIEWED YOUR PROFILE ── */}
        <AnalyticsSection title="Who Viewed Your Profile" icon="👀">
          {recentProfileViews.length === 0 ? (
            <EmptyState text="No profile views recorded yet. Views are tracked when users visit your profile." />
          ) : (
            <div>
              {(() => {
                const uniqueViewers: Record<string, any> = {};
                recentProfileViews.forEach((v: any) => {
                  if (!uniqueViewers[v.viewerId] || v.timestamp > uniqueViewers[v.viewerId].timestamp) {
                    uniqueViewers[v.viewerId] = v;
                  }
                });

                return Object.values(uniqueViewers)
                  .sort((a: any, b: any) => b.timestamp - a.timestamp)
                  .slice(0, 10)
                  .map((view: any) => {
                    const viewer = allUsers.find((u: any) => u.id === view.viewerId);
                    if (!viewer) return null;
                    return (
                      <div key={view.viewerId} style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '10px 0', borderBottom: '1px solid #F7F9FA',
                      }}>
                        <div style={{
                          width: 36, height: 36, borderRadius: '50%', background: '#1D9BF0',
                          color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 14, fontWeight: 700, flexShrink: 0, overflow: 'hidden',
                        }}>
                          {viewer.avatar
                            ? <img src={viewer.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : (viewer.name || '?')[0].toUpperCase()
                          }
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {viewer.name}
                            </span>
                            {viewer.isVerified && (
                              <svg width={14} height={14} viewBox="0 0 24 24">
                                <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                                <path d="M9 12.5L11 14.5L15.5 10" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </div>
                          <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>
                            @{viewer.username}
                            {viewer.company ? ` · ${viewer.company}` : ''}
                            {viewer.currentRole ? ` · ${viewer.currentRole}` : ''}
                          </p>
                        </div>
                        <span style={{ fontSize: 11, color: '#536471', flexShrink: 0 }}>
                          {getTimeAgo(view.timestamp)}
                        </span>
                      </div>
                    );
                  });
              })()}
            </div>
          )}
        </AnalyticsSection>

        {/* ── TOP PERFORMING POSTS ── */}
        <AnalyticsSection title="Top Performing Posts" icon="🔥">
          {myPosts.length === 0 ? (
            <EmptyState text="Publish posts to see performance analytics." />
          ) : (
            [...myPosts]
              .sort((a: any, b: any) =>
                ((b.impressions || 0) + (b.likes?.length || 0) * 3) -
                ((a.impressions || 0) + (a.likes?.length || 0) * 3)
              )
              .slice(0, 5)
              .map((post: any, i: number) => (
                <div key={post.id} style={{
                  display: 'flex', gap: 12, padding: '10px 0',
                  borderBottom: '1px solid #F7F9FA',
                }}>
                  <span style={{
                    width: 24, height: 24, borderRadius: '50%',
                    background: i < 3 ? '#0F1419' : '#EFF3F4',
                    color: i < 3 ? '#FFFFFF' : '#536471',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 700, flexShrink: 0,
                  }}>{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{
                      fontSize: 14, color: '#0F1419', margin: '0 0 4px', lineHeight: 1.4,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {post.text || post.content || 'Media post'}
                    </p>
                    <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#536471', flexWrap: 'wrap' }}>
                      <span>👁️ {(post.impressions || 0).toLocaleString('en-IN')}</span>
                      <span>♥️ {post.likes?.length || 0}</span>
                      <span>💬 {post.comments?.length || 0}</span>
                      <span>🔄 {post.reposts?.length || 0}</span>
                    </div>
                  </div>
                </div>
              ))
          )}
        </AnalyticsSection>

        {/* ── TOP PERFORMING TOOLS ── */}
        <AnalyticsSection title="Top Performing Tools" icon="🔧">
          {myTools.length === 0 ? (
            <EmptyState text="Publish tools on Web Network to see performance analytics." />
          ) : (
            [...myTools]
              .sort((a: any, b: any) => (b.impressions || 0) - (a.impressions || 0))
              .slice(0, 5)
              .map((tool: any, i: number) => (
                <div key={tool.id} style={{
                  display: 'flex', gap: 12, padding: '10px 0',
                  borderBottom: '1px solid #F7F9FA',
                }}>
                  <span style={{
                    width: 24, height: 24, borderRadius: '50%',
                    background: i < 3 ? '#1D9BF0' : '#EFF3F4',
                    color: i < 3 ? '#FFFFFF' : '#536471',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 700, flexShrink: 0,
                  }}>{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tool.name}
                    </p>
                    <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#536471', flexWrap: 'wrap' }}>
                      <span>👁️ {(tool.impressions || 0).toLocaleString('en-IN')}</span>
                      <span>♥️ {tool.likes?.length || 0}</span>
                      <span>💬 {tool.comments?.length || 0}</span>
                      {tool.collaborators?.length > 0 && <span>🤝 {tool.collaborators.length}</span>}
                    </div>
                  </div>
                </div>
              ))
          )}
        </AnalyticsSection>

        {/* ── FOLLOWER ANALYTICS ── */}
        <AnalyticsSection title="Follower Analytics" icon="👥">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
            <MiniStatCard label="Following" value={followingCount} color="#1D9BF0" />
            <MiniStatCard label="Followers" value={followerCount} color="#00BA7C" />
            <MiniStatCard label="Mutual" value={mutualCount} color="#7C3AED" />
          </div>

          {/* Top industries of followers */}
          {(() => {
            const industries: Record<string, number> = {};
            followers.forEach((f: any) => {
              if (f.industry) {
                (f.industry as string).split(',').forEach((ind: string) => {
                  const clean = ind.trim();
                  if (clean) industries[clean] = (industries[clean] || 0) + 1;
                });
              }
            });
            const sorted = Object.entries(industries).sort((a, b) => b[1] - a[1]).slice(0, 5);
            if (sorted.length === 0) return null;

            return (
              <div style={{ marginTop: 8 }}>
                <p style={{ fontSize: 12, color: '#536471', marginBottom: 8, fontWeight: 600 }}>Top Industries of Your Followers</p>
                {sorted.map(([industry, count]) => {
                  const maxCount = sorted[0][1];
                  const pct = (count / maxCount) * 100;
                  return (
                    <div key={industry} style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                        <span style={{ fontSize: 13, color: '#0F1419' }}>{industry}</span>
                        <span style={{ fontSize: 12, color: '#536471' }}>{count}</span>
                      </div>
                      <div style={{ height: 6, borderRadius: 3, background: '#EFF3F4', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: pct + '%', background: '#1D9BF0', borderRadius: 3, transition: 'width 0.5s' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Recent new followers */}
          {(() => {
            const recentFollowers = followers
              .filter((f: any) => f.followedAt && f.followedAt >= rangeStart)
              .sort((a: any, b: any) => b.followedAt - a.followedAt)
              .slice(0, 5);

            if (recentFollowers.length === 0) return null;

            return (
              <div style={{ marginTop: 16 }}>
                <p style={{ fontSize: 12, color: '#536471', marginBottom: 8, fontWeight: 600 }}>New Followers This Period</p>
                {recentFollowers.map((f: any) => (
                  <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0' }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: '50%', background: '#1D9BF0',
                      color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11, fontWeight: 700,
                    }}>{(f.name || '?')[0].toUpperCase()}</div>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{f.name}</span>
                    <span style={{ fontSize: 12, color: '#536471' }}>@{f.username}</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </AnalyticsSection>

        {/* ── ENGAGEMENT BREAKDOWN ── */}
        <AnalyticsSection title="Engagement Breakdown" icon="📊">
          <EngagementPieChart
            likes={totalLikes}
            comments={totalComments}
            reposts={totalReposts}
            saves={totalSaves}
          />
        </AnalyticsSection>

        {/* ── BEST TIME TO POST ── */}
        <AnalyticsSection title="Best Time to Post" icon="⏰">
          <TimeOfDayChart impressions={myImpressions} />
        </AnalyticsSection>

        {/* ── COMPANIES CHECKING YOUR TOOLS ── */}
        <AnalyticsSection title="Companies Checking Your Tools" icon="🏢">
          {(() => {
            const toolViewers = impressionLog.filter(i =>
              i.type === 'impression' && myToolIds.has(i.contentId) && i.userId !== currentUser.id
            );
            const companies: Record<string, number> = {};
            toolViewers.forEach(v => {
              const viewer = allUsers.find((u: any) => u.id === v.userId);
              if (viewer?.company) {
                companies[viewer.company] = (companies[viewer.company] || 0) + 1;
              }
            });
            const sorted = Object.entries(companies).sort((a, b) => b[1] - a[1]).slice(0, 8);

            if (sorted.length === 0) {
              return <EmptyState text="When users from companies view your tools, they'll appear here." />;
            }

            return (
              <>
                {sorted.map(([company, views]) => (
                  <div key={company} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '8px 0', borderBottom: '1px solid #F7F9FA',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{
                        width: 32, height: 32, borderRadius: 8, background: '#EFF3F4',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 14, fontWeight: 700, color: '#536471',
                      }}>{company[0].toUpperCase()}</div>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{company}</span>
                    </div>
                    <span style={{ fontSize: 13, color: '#536471' }}>{views} view{views !== 1 ? 's' : ''}</span>
                  </div>
                ))}
              </>
            );
          })()}
        </AnalyticsSection>

        {/* ── CONTENT SUMMARY ── */}
        <AnalyticsSection title="Content Summary" icon="📋">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            <MiniStatCard label="Total Posts" value={myPosts.length} color="#0F1419" />
            <MiniStatCard label="Total Tools" value={myTools.length} color="#1D9BF0" />
            <MiniStatCard
              label="Code Snippets"
              value={myPosts.filter((p: any) => p.codeSnippets?.length > 0).length}
              color="#7C3AED"
            />
            <MiniStatCard
              label="Media Posts"
              value={myPosts.filter((p: any) => p.media || p.image || p.video).length}
              color="#00BA7C"
            />
          </div>
        </AnalyticsSection>

        {/* ── QUICK ACTIONS ── */}
        <div style={{ marginTop: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 12, fontWeight: 500 }}>
            Quick Actions
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="quick-actions">
            {quickActions.map(action => (
              <button
                key={action.label}
                onClick={() => navigate(action.path)}
                style={{
                  padding: '8px 16px', borderRadius: 9999, fontSize: 13, fontWeight: 600,
                  background: '#FFFFFF', color: '#0F1419', border: '1px solid #CFD9DE',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                }}
                onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.background = '#F7F9FA'}
                onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.background = '#FFFFFF'}
              >
                <span>{action.icon}</span> {action.label}
              </button>
            ))}
          </div>
        </div>

      </div>

      {/* Mobile CSS */}
      <style>{`
        @media (max-width: 768px) {
          .stats-overview-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
          .quick-actions {
            overflow-x: auto !important;
            flex-wrap: nowrap !important;
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
          }
          .quick-actions::-webkit-scrollbar { display: none !important; }
        }
      `}</style>

    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// PROFILE VIEW TRACKER — exported for use in Profile.tsx
// ─────────────────────────────────────────────────────────────────
export function trackProfileView(viewedUserId: string): void {
  try {
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    // Don't track self-views
    if (!currentUser.id || currentUser.id === viewedUserId) return;

    const views = JSON.parse(localStorage.getItem('lokips_profile_views') || '[]');
    // 1-hour cooldown: same viewer → same profile within 1 hour is not tracked
    const recentView = views.find((v: any) =>
      v.viewerId === currentUser.id &&
      v.viewedUserId === viewedUserId &&
      (Date.now() - v.timestamp) < 3600000
    );
    if (recentView) {
      console.log('👁️ Profile view already tracked within last hour, skipping');
      return;
    }

    views.push({
      id: 'pv-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
      viewerId: currentUser.id,
      viewerName: currentUser.name || '',
      viewerUsername: currentUser.username || '',
      viewerAvatar: currentUser.avatar || '',
      viewedUserId,
      timestamp: Date.now(),
    });

    localStorage.setItem('lokips_profile_views', JSON.stringify(views));
    console.log('✅ Profile view tracked successfully:', { viewer: currentUser.id, viewed: viewedUserId, totalViews: views.length });
  } catch {
    // silently fail
  }
}

// ─────────────────────────────────────────────────────────────────
// COMPANY DASHBOARD HELPER COMPONENTS
// ─────────────────────────────────────────────────────────────────

function CompanyStatCard({ label, value, icon }: { label: string; value: number | string; icon: string }) {
  return (
    <div style={{
      padding: '14px 12px', borderRadius: 12,
      background: '#FFFFFF', border: '1px solid #EFF3F4',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 8 }}>
        <span style={{ fontSize: 14 }}>{icon}</span>
        <span style={{ fontSize: 11, color: '#536471' }}>{label}</span>
      </div>
      <p style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: 0 }}>
        {typeof value === 'number' ? value.toLocaleString('en-IN') : value}
      </p>
    </div>
  );
}

function CompanySection({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
        <span style={{ fontSize: 16 }}>{icon}</span>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: 0 }}>{title}</h3>
      </div>
      <div style={{ padding: 16, borderRadius: 12, background: '#FFFFFF', border: '1px solid #EFF3F4' }}>
        {children}
      </div>
    </div>
  );
}

function CompanyEmpty({ text }: { text: string }) {
  return (
    <div style={{ textAlign: 'center', padding: '20px 10px' }}>
      <p style={{ fontSize: 13, color: '#536471' }}>{text}</p>
    </div>
  );
}

function DemographicBreakdown({
  title, data, total, color,
}: { title: string; data: Record<string, number>; total: number; color: string }) {
  const sorted = Object.entries(data).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (sorted.length === 0) return null;

  return (
    <div style={{ marginBottom: 16 }}>
      <p style={{ fontSize: 12, color: '#536471', marginBottom: 8, fontWeight: 600 }}>{title}</p>
      {sorted.map(([label, count]) => {
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={label} style={{ marginBottom: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
              <span style={{ fontSize: 13, color: '#0F1419' }}>{label}</span>
              <span style={{ fontSize: 12, color: '#536471' }}>{pct}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: '#EFF3F4', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: pct + '%', background: color, borderRadius: 3, transition: 'width 0.5s' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// COMPANY ANALYTICS DASHBOARD
// ─────────────────────────────────────────────────────────────────
function CompanyAnalyticsDashboard() {
  const navigate = useNavigate();
  const [timeRange, setTimeRange] = useState(30);
  const [showTimeDropdown, setShowTimeDropdown] = useState(false);

  useEffect(() => {
    const close = () => setShowTimeDropdown(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const currentUser = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_current_user') || '{}'); }
    catch { return {}; }
  }, []);

  const allPosts: any[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_all_posts') || '[]'); }
    catch { return []; }
  }, []);

  const allTools: any[] = useMemo(() => {
    try {
      return JSON.parse(
        localStorage.getItem('lokips_tools') ||
        localStorage.getItem('lokips_web_network_tools') ||
        '[]'
      );
    }
    catch { return []; }
  }, []);

  const allUsers: any[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_all_users') || '[]'); }
    catch { return []; }
  }, []);

  const allJobs: any[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_jobs') || '[]'); }
    catch { return []; }
  }, []);

  const allListings: any[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_fund_listings') || '[]'); }
    catch { return []; }
  }, []);

  const allCampaigns: any[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_ad_campaigns') || '[]'); }
    catch { return []; }
  }, []);

  const impressionLog: ImpressionEntry[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_impression_log') || '[]'); }
    catch { return []; }
  }, []);

  const profileViews: any[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_profile_views') || '[]'); }
    catch { return []; }
  }, []);

  const following: string[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem(`lokips_following_${currentUser.id}`) || '[]'); }
    catch { return []; }
  }, [currentUser.id]);

  const rangeStart = Date.now() - timeRange * 24 * 60 * 60 * 1000;

  // My content
  const myPosts = useMemo(() => allPosts.filter((p: any) => (p.userId || p.authorId) === currentUser.id), [allPosts, currentUser.id]);
  const myTools = useMemo(() => allTools.filter((t: any) => (t.publisherId || t.userId) === currentUser.id), [allTools, currentUser.id]);
  const myJobs = useMemo(() => allJobs.filter((j: any) => (j.posterId || j.userId || j.companyId) === currentUser.id), [allJobs, currentUser.id]);
  const myListings = useMemo(() => allListings.filter((l: any) => (l.publisherId || l.userId) === currentUser.id), [allListings, currentUser.id]);
  const myCampaigns = useMemo(() => allCampaigns.filter((c: any) => c.userId === currentUser.id), [allCampaigns, currentUser.id]);

  const myPostIds = useMemo(() => new Set(myPosts.map((p: any) => p.id)), [myPosts]);
  const myToolIds = useMemo(() => new Set(myTools.map((t: any) => t.id)), [myTools]);

  // Metrics
  const myImpressions = useMemo(() =>
    impressionLog.filter(i => i.type === 'impression' && (myPostIds.has(i.contentId) || myToolIds.has(i.contentId))),
    [impressionLog, myPostIds, myToolIds]);

  const currentImpressions = useMemo(() => myImpressions.filter(i => i.timestamp >= rangeStart), [myImpressions, rangeStart]);

  const totalImpressions = useMemo(() =>
    myPosts.reduce((sum: number, p: any) => sum + (p.impressions || 0), 0) +
    myTools.reduce((sum: number, t: any) => sum + (t.impressions || 0), 0),
    [myPosts, myTools]);

  const uniqueReach = useMemo(() => new Set(currentImpressions.map(i => i.userId)).size, [currentImpressions]);

  const myProfileViews = useMemo(() =>
    profileViews.filter((v: any) => v.viewedUserId === currentUser.id && v.timestamp >= rangeStart),
    [profileViews, currentUser.id, rangeStart]);

  const followers = useMemo(() =>
    allUsers.filter((u: any) => {
      try {
        const theirFollowing: string[] = JSON.parse(localStorage.getItem(`lokips_following_${u.id}`) || '[]');
        return theirFollowing.includes(currentUser.id);
      } catch { return false; }
    }),
    [allUsers, currentUser.id]);

  const totalApplications = useMemo(() =>
    myJobs.reduce((sum: number, j: any) => sum + (j.applications?.length || 0), 0),
    [myJobs]);

  const totalHires = useMemo(() =>
    myJobs.reduce((sum: number, j: any) =>
      sum + (j.applications || []).filter((a: any) => a.status === 'accepted' || a.status === 'hired').length, 0),
    [myJobs]);

  const timeLabels: Record<number, string> = { 7: 'Last 7 days', 14: 'Last 14 days', 30: 'Last 30 days', 90: 'Last 90 days' };

  const companyQuickActions = [
    { label: 'Post Job', icon: '💼', path: '/jobs' },
    { label: 'Publish Tool', icon: '🔧', path: ROUTE_PATHS.AI_NETWORK },
    { label: 'New Post', icon: '✏️', path: ROUTE_PATHS.SOCIAL },
    { label: 'Raise Funds', icon: '💰', path: ROUTE_PATHS.FINANCE_OFFICE },
    { label: 'Create Ad', icon: '📢', path: ROUTE_PATHS.ADS_OFFICE },
    { label: 'Edit Profile', icon: '🏢', path: '/profile' },
  ];

  // Profile completeness check
  const profileFields = [
    { label: 'Company Name', filled: !!currentUser.name },
    { label: 'Bio', filled: !!currentUser.bio },
    { label: 'Location', filled: !!currentUser.location },
    { label: 'Website', filled: !!(currentUser.website || currentUser.portfolio) },
    { label: 'Industry', filled: !!currentUser.industry },
    { label: 'Team Size', filled: !!currentUser.teamSize },
    { label: 'Founded Year', filled: !!currentUser.foundedYear },
    { label: 'LinkedIn', filled: !!currentUser.linkedIn },
    { label: 'Profile Picture', filled: !!currentUser.avatar },
    { label: 'Verified', filled: !!currentUser.isVerified },
  ];
  const filledCount = profileFields.filter(f => f.filled).length;
  const profilePct = Math.round((filledCount / profileFields.length) * 100);
  const missingFields = profileFields.filter(f => !f.filled);

  return (
    <div style={{ maxWidth: 700, margin: '0 auto', paddingBottom: 80 }}>

      {/* HEADER */}
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid #EFF3F4',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        position: 'sticky', top: 0, background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', zIndex: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Back button */}
          <button
            onClick={() => navigate(ROUTE_PATHS.SOCIAL)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '4px 8px 4px 0', display: 'flex', alignItems: 'center',
              color: '#536471', fontSize: 20,
            }}
            title="Back to Social"
          >←</button>
          <span style={{ fontSize: 20 }}>🏢</span>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>Company Analytics</h2>
        </div>

        {/* Time range selector */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={e => { e.stopPropagation(); setShowTimeDropdown(d => !d); }}
            style={{
              padding: '6px 14px', borderRadius: 9999, border: '1px solid #CFD9DE',
              background: '#FFFFFF', fontSize: 13, fontWeight: 600, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 4, color: '#0F1419',
            }}
          >
            {timeLabels[timeRange]} <span style={{ fontSize: 10 }}>▾</span>
          </button>
          {showTimeDropdown && (
            <div
              onClick={e => e.stopPropagation()}
              style={{
                position: 'absolute', top: 40, right: 0, width: 160,
                background: '#FFFFFF', borderRadius: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
                border: '1px solid #EFF3F4', overflow: 'hidden', zIndex: 50,
              }}
            >
              {[7, 14, 30, 90].map(days => (
                <button
                  key={days}
                  onClick={() => { setTimeRange(days); setShowTimeDropdown(false); }}
                  style={{
                    display: 'block', width: '100%', padding: '10px 14px', fontSize: 13,
                    background: timeRange === days ? '#F0F8FF' : 'transparent',
                    border: 'none', textAlign: 'left', cursor: 'pointer',
                    fontWeight: timeRange === days ? 700 : 400,
                    color: timeRange === days ? '#1D9BF0' : '#0F1419',
                  }}
                >{timeLabels[days]}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: '0 16px' }}>

        {/* Company identity row */}
        <div style={{ padding: '16px 0 8px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12, background: '#1D9BF0', flexShrink: 0,
            color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 20, fontWeight: 700, overflow: 'hidden',
          }}>
            {currentUser.avatar
              ? <img src={currentUser.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : (currentUser.name || '?')[0].toUpperCase()
            }
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>{currentUser.name}</h3>
              {currentUser.isVerified && (
                <svg width={16} height={16} viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                  <path d="M9 12.5L11 14.5L15.5 10" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>@{currentUser.username}</p>
          </div>
        </div>

        {/* ── ROW 1: Primary stats ── */}
        <div
          className="company-stats-grid"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, margin: '12px 0 10px' }}
        >
          <CompanyStatCard label="Impressions" value={totalImpressions} icon="👁️" />
          <CompanyStatCard label="Reach" value={uniqueReach} icon="📡" />
          <CompanyStatCard label="Applications" value={totalApplications} icon="📨" />
          <CompanyStatCard label="Hires" value={totalHires} icon="✅" />
        </div>

        {/* ── ROW 2: Secondary stats ── */}
        <div
          className="company-stats-grid"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 20 }}
        >
          <CompanyStatCard label="Followers" value={followers.length} icon="👥" />
          <CompanyStatCard label="Profile Views" value={myProfileViews.length} icon="👤" />
          <CompanyStatCard label="Jobs Posted" value={myJobs.length} icon="💼" />
          <CompanyStatCard label="Tools Published" value={myTools.length} icon="🔧" />
        </div>

        {/* ── BRAND VISIBILITY ── */}
        <CompanySection title="Brand Visibility" icon="📈">
          <ImpressionChart impressions={currentImpressions} timeRange={timeRange} />
        </CompanySection>

        {/* ── JOB POSTING PERFORMANCE ── */}
        <CompanySection title="Job Posting Performance" icon="💼">
          {myJobs.length === 0 ? (
            <CompanyEmpty text="Post jobs to see hiring analytics." />
          ) : (
            [...myJobs]
              .sort((a: any, b: any) => (b.views || 0) - (a.views || 0))
              .map((job: any, i: number) => (
                <div key={job.id || i} style={{
                  padding: '12px 0', borderBottom: '1px solid #F7F9FA',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {job.title || job.name || 'Job Post'}
                    </p>
                    <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#536471' }}>
                      <span>👁️ {job.views || 0} views</span>
                      <span>📨 {job.applications?.length || 0} applications</span>
                      <span>✅ {(job.applications || []).filter((a: any) => a.status === 'accepted' || a.status === 'hired').length} hired</span>
                    </div>
                  </div>
                  <span style={{
                    padding: '3px 10px', borderRadius: 9999, fontSize: 11, fontWeight: 600, marginLeft: 8,
                    background: job.status === 'closed' ? '#FFF5F5' : '#E8F5E9',
                    color: job.status === 'closed' ? '#DC2626' : '#2E7D32',
                  }}>{job.status === 'closed' ? 'Closed' : 'Active'}</span>
                </div>
              ))
          )}
        </CompanySection>

        {/* ── APPLICANT PIPELINE ── */}
        <CompanySection title="Applicant Pipeline" icon="📊">
          {totalApplications === 0 ? (
            <CompanyEmpty text="No applications yet. Post jobs to start receiving applications." />
          ) : (() => {
            const allApps: any[] = myJobs.flatMap((j: any) => j.applications || []);
            const total = allApps.length;
            const reviewed = allApps.filter((a: any) => a.status && a.status !== 'pending' && a.status !== 'new').length;
            const shortlisted = allApps.filter((a: any) => a.status === 'shortlisted' || a.status === 'interview').length;
            const hired = allApps.filter((a: any) => a.status === 'accepted' || a.status === 'hired').length;
            const rejected = allApps.filter((a: any) => a.status === 'rejected' || a.status === 'declined').length;

            const stages = [
              { label: 'Applied', count: total, color: '#536471' },
              { label: 'Reviewed', count: reviewed, color: '#1D9BF0' },
              { label: 'Shortlisted', count: shortlisted, color: '#F97316' },
              { label: 'Hired', count: hired, color: '#2E7D32' },
              { label: 'Rejected', count: rejected, color: '#DC2626' },
            ];

            return (
              <div>
                {stages.map(stage => {
                  const pct = total > 0 ? (stage.count / total) * 100 : 0;
                  return (
                    <div key={stage.label} style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                        <span style={{ fontSize: 13, color: '#0F1419', fontWeight: 500 }}>{stage.label}</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: stage.color }}>{stage.count}</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 4, background: '#EFF3F4', overflow: 'hidden' }}>
                        <div style={{
                          height: '100%', width: Math.max(pct, 2) + '%',
                          background: stage.color, borderRadius: 4, transition: 'width 0.5s',
                        }} />
                      </div>
                    </div>
                  );
                })}
                <div style={{
                  marginTop: 14, padding: '10px 14px', borderRadius: 10,
                  background: '#F7F9FA', fontSize: 13, color: '#536471',
                  display: 'flex', justifyContent: 'space-between',
                }}>
                  <span>Application to Hire rate</span>
                  <span style={{ fontWeight: 700, color: '#0F1419' }}>
                    {total > 0 ? ((hired / total) * 100).toFixed(1) : '0.0'}%
                  </span>
                </div>
              </div>
            );
          })()}
        </CompanySection>

        {/* ── WHO'S CHECKING YOUR COMPANY ── */}
        <CompanySection title="Who's Checking Your Company" icon="👀">
          {myProfileViews.length === 0 ? (
            <CompanyEmpty text="When users visit your company profile, they'll appear here." />
          ) : (() => {
            const uniqueViewers: Record<string, any> = {};
            myProfileViews.forEach((v: any) => {
              if (!uniqueViewers[v.viewerId]) {
                uniqueViewers[v.viewerId] = { ...v, visitCount: 1 };
              } else {
                uniqueViewers[v.viewerId].visitCount++;
                if (v.timestamp > uniqueViewers[v.viewerId].timestamp) {
                  uniqueViewers[v.viewerId].timestamp = v.timestamp;
                }
              }
            });

            return Object.values(uniqueViewers)
              .sort((a, b) => b.visitCount - a.visitCount)
              .slice(0, 10)
              .map(view => {
                const viewer = allUsers.find((u: any) => u.id === view.viewerId);
                if (!viewer) return null;
                return (
                  <div key={view.viewerId} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 0', borderBottom: '1px solid #F7F9FA',
                  }}>
                    <div style={{
                      width: 36, height: 36, borderRadius: '50%', background: '#1D9BF0',
                      color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 14, fontWeight: 700, flexShrink: 0, overflow: 'hidden',
                    }}>
                      {viewer.avatar
                        ? <img src={viewer.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : (viewer.name || '?')[0].toUpperCase()
                      }
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{viewer.name}</span>
                        {viewer.isVerified && (
                          <svg width={14} height={14} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
                            <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                            <path d="M9 12.5L11 14.5L15.5 10" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                      <p style={{ fontSize: 12, color: '#536471', margin: '2px 0 0' }}>
                        @{viewer.username}
                        {viewer.currentRole ? ` · ${viewer.currentRole}` : ''}
                        {viewer.company ? ` at ${viewer.company}` : ''}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: '#0F1419', margin: 0 }}>{view.visitCount}</p>
                      <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>visit{view.visitCount !== 1 ? 's' : ''}</p>
                    </div>
                  </div>
                );
              });
          })()}
        </CompanySection>

        {/* ── PUBLISHED TOOLS PERFORMANCE ── */}
        <CompanySection title="Published Tools Performance" icon="🔧">
          {myTools.length === 0 ? (
            <CompanyEmpty text="Publish tools on Web Network to track their performance." />
          ) : (
            [...myTools]
              .sort((a: any, b: any) => (b.impressions || 0) - (a.impressions || 0))
              .slice(0, 5)
              .map((tool: any, i: number) => (
                <div key={tool.id} style={{
                  display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid #F7F9FA',
                }}>
                  <span style={{
                    width: 24, height: 24, borderRadius: '50%',
                    background: i < 3 ? '#1D9BF0' : '#EFF3F4',
                    color: i < 3 ? '#FFFFFF' : '#536471',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 700, flexShrink: 0,
                  }}>{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tool.name}
                    </p>
                    <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#536471' }}>
                      <span>👁️ {(tool.impressions || 0).toLocaleString('en-IN')}</span>
                      <span>♥️ {tool.likes?.length || 0}</span>
                      <span>💬 {tool.comments?.length || 0}</span>
                      {tool.collaborators?.length > 0 && <span>🤝 {tool.collaborators.length}</span>}
                    </div>
                  </div>
                </div>
              ))
          )}
        </CompanySection>

        {/* ── FOLLOWER DEMOGRAPHICS ── */}
        <CompanySection title="Follower Demographics" icon="👥">
          {followers.length === 0 ? (
            <CompanyEmpty text="Grow your followers to see demographic insights." />
          ) : (
            <div>
              <DemographicBreakdown
                title="By Industry"
                data={(() => {
                  const map: Record<string, number> = {};
                  followers.forEach((f: any) => {
                    if (f.industry) {
                      f.industry.split(',').forEach((ind: string) => {
                        const clean = ind.trim();
                        if (clean) map[clean] = (map[clean] || 0) + 1;
                      });
                    }
                  });
                  return map;
                })()}
                total={followers.length}
                color="#1D9BF0"
              />
              <DemographicBreakdown
                title="By Role"
                data={(() => {
                  const map: Record<string, number> = {};
                  followers.forEach((f: any) => {
                    const role = f.currentRole || 'Not specified';
                    map[role] = (map[role] || 0) + 1;
                  });
                  return map;
                })()}
                total={followers.length}
                color="#7C3AED"
              />
              <div style={{ marginTop: 16, padding: '12px 14px', borderRadius: 10, background: '#F7F9FA' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, color: '#536471' }}>Total Followers</span>
                  <span style={{ fontSize: 18, fontWeight: 800, color: '#0F1419' }}>{followers.length}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                  <span style={{ fontSize: 13, color: '#536471' }}>Following</span>
                  <span style={{ fontSize: 18, fontWeight: 800, color: '#0F1419' }}>{following.length}</span>
                </div>
              </div>
            </div>
          )}
        </CompanySection>

        {/* ── FUNDRAISING ANALYTICS ── */}
        <CompanySection title="Fundraising Analytics" icon="💰">
          {myListings.length === 0 ? (
            <CompanyEmpty text="Create a fundraising listing in Finance Office to track investor interest." />
          ) : (
            myListings.map((listing: any) => (
              <div key={listing.id} style={{ padding: '12px 0', borderBottom: '1px solid #F7F9FA' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                  <div>
                    <p style={{ fontSize: 15, fontWeight: 700, margin: '0 0 2px' }}>{listing.companyName || listing.name}</p>
                    <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>
                      {listing.fundingType} · {listing.fundingAmount}
                    </p>
                  </div>
                  <span style={{
                    padding: '3px 10px', borderRadius: 9999, fontSize: 11, fontWeight: 600,
                    background: listing.status === 'active' ? '#E8F5E9' : '#EFF3F4',
                    color: listing.status === 'active' ? '#2E7D32' : '#536471',
                  }}>{listing.status === 'active' ? 'Active' : 'Closed'}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  <div style={{ textAlign: 'center', padding: '8px', background: '#F7F9FA', borderRadius: 8 }}>
                    <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>{listing.views || 0}</p>
                    <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Views</p>
                  </div>
                  <div style={{ textAlign: 'center', padding: '8px', background: '#F7F9FA', borderRadius: 8 }}>
                    <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>{listing.interestedUsers?.length || 0}</p>
                    <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Interested</p>
                  </div>
                  <div style={{ textAlign: 'center', padding: '8px', background: '#F7F9FA', borderRadius: 8 }}>
                    <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>
                      {(listing.views || 0) > 0
                        ? (((listing.interestedUsers?.length || 0) / listing.views) * 100).toFixed(1)
                        : '0.0'}%
                    </p>
                    <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Conversion</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </CompanySection>

        {/* ── AD CAMPAIGN PERFORMANCE ── */}
        <CompanySection title="Ad Campaign Performance" icon="📢">
          {myCampaigns.length === 0 ? (
            <CompanyEmpty text="Create ad campaigns in Ads Office to track performance." />
          ) : (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
                <div style={{ textAlign: 'center', padding: 10, background: '#F7F9FA', borderRadius: 8 }}>
                  <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>
                    {myCampaigns.filter((c: any) => c.status === 'active' || c.status === 'pending_payment').length}
                  </p>
                  <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Active</p>
                </div>
                <div style={{ textAlign: 'center', padding: 10, background: '#F7F9FA', borderRadius: 8 }}>
                  <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>
                    ₹{myCampaigns.reduce((sum: number, c: any) => sum + (c.totalCost || c.amount || 0), 0).toLocaleString('en-IN')}
                  </p>
                  <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Total Spend</p>
                </div>
                <div style={{ textAlign: 'center', padding: 10, background: '#F7F9FA', borderRadius: 8 }}>
                  <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>
                    {impressionLog.filter(i => myCampaigns.some((c: any) => c.id === i.contentId) && i.type === 'impression').length.toLocaleString('en-IN')}
                  </p>
                  <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Ad Impressions</p>
                </div>
              </div>
              {myCampaigns.slice(0, 5).map((camp: any) => {
                const typeNames: Record<string, string> = {
                  social_feed: 'Social Feed', web_network: 'Web Network',
                  videos: 'Video Ads', clubs: 'Clubs',
                  finance_office: 'Finance Office', profile: 'Profile',
                };
                const campImpressions = impressionLog.filter(
                  i => i.contentId === camp.id && i.type === 'impression'
                ).length;
                return (
                  <div key={camp.id} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '8px 0', borderBottom: '1px solid #F7F9FA',
                  }}>
                    <div>
                      <p style={{ fontSize: 13, fontWeight: 600, margin: 0 }}>{typeNames[camp.type] || camp.type}</p>
                      <p style={{ fontSize: 11, color: '#536471', margin: '2px 0 0' }}>
                        ₹{(camp.totalCost || camp.amount || 0).toLocaleString('en-IN')} · {campImpressions} impressions
                      </p>
                    </div>
                    <span style={{
                      padding: '2px 8px', borderRadius: 9999, fontSize: 10, fontWeight: 600,
                      background: camp.status === 'active' ? '#E8F5E9' : '#FFF8E1',
                      color: camp.status === 'active' ? '#2E7D32' : '#F57F17',
                    }}>{camp.status === 'active' ? 'Active' : 'Pending'}</span>
                  </div>
                );
              })}
            </div>
          )}
        </CompanySection>

        {/* ── CONTENT PERFORMANCE ── */}
        <CompanySection title="Content Performance" icon="📋">
          {myPosts.length === 0 ? (
            <CompanyEmpty text="Publish posts to see content performance." />
          ) : (() => {
            const totalEngagement = myPosts.reduce((sum: number, p: any) =>
              sum + (p.likes?.length || 0) + (p.comments?.length || 0) + (p.reposts?.length || 0), 0);
            const totalImp = myPosts.reduce((sum: number, p: any) => sum + (p.impressions || 0), 0);
            const engagementRate = totalImp > 0 ? ((totalEngagement / totalImp) * 100).toFixed(1) : '0.0';

            const codeSnippetPosts = myPosts.filter((p: any) => p.codeSnippets?.length > 0);
            const mediaPosts = myPosts.filter((p: any) => p.media || p.image || p.video);
            const textPosts = myPosts.filter((p: any) => !p.codeSnippets?.length && !p.media && !p.image && !p.video);

            function avgEngagement(posts: any[]) {
              if (posts.length === 0) return '0.0';
              const eng = posts.reduce((s: number, p: any) => s + (p.likes?.length || 0) + (p.comments?.length || 0), 0);
              const imp = posts.reduce((s: number, p: any) => s + (p.impressions || 1), 0);
              return ((eng / imp) * 100).toFixed(1);
            }

            const contentTypes = [
              { label: 'Code Snippets', rate: avgEngagement(codeSnippetPosts), count: codeSnippetPosts.length },
              { label: 'Media Posts', rate: avgEngagement(mediaPosts), count: mediaPosts.length },
              { label: 'Text Posts', rate: avgEngagement(textPosts), count: textPosts.length },
            ].filter(c => c.count > 0).sort((a, b) => parseFloat(b.rate) - parseFloat(a.rate));

            return (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
                  <div style={{ textAlign: 'center', padding: 10, background: '#F7F9FA', borderRadius: 8 }}>
                    <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>{myPosts.length}</p>
                    <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Total Posts</p>
                  </div>
                  <div style={{ textAlign: 'center', padding: 10, background: '#F7F9FA', borderRadius: 8 }}>
                    <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>{engagementRate}%</p>
                    <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Engagement Rate</p>
                  </div>
                  <div style={{ textAlign: 'center', padding: 10, background: '#F7F9FA', borderRadius: 8 }}>
                    <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 2px' }}>{totalEngagement}</p>
                    <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>Total Engagement</p>
                  </div>
                </div>
                {contentTypes.length > 0 && (
                  <div>
                    <p style={{ fontSize: 12, color: '#536471', marginBottom: 8, fontWeight: 600 }}>Engagement by Content Type</p>
                    {contentTypes.map(ct => (
                      <div key={ct.label} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '6px 0', borderBottom: '1px solid #F7F9FA',
                      }}>
                        <span style={{ fontSize: 13 }}>{ct.label} ({ct.count})</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#1D9BF0' }}>{ct.rate}% engagement</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </CompanySection>

        {/* ── COMPANY PROFILE COMPLETENESS ── */}
        <CompanySection title="Company Profile Completeness" icon="✅">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div style={{ flex: 1, height: 10, borderRadius: 5, background: '#EFF3F4', overflow: 'hidden' }}>
                <div style={{
                  height: '100%', width: profilePct + '%', borderRadius: 5,
                  background: profilePct >= 80 ? '#2E7D32' : profilePct >= 50 ? '#F97316' : '#DC2626',
                  transition: 'width 0.5s',
                }} />
              </div>
              <span style={{ fontSize: 16, fontWeight: 800, color: '#0F1419' }}>{profilePct}%</span>
            </div>
            {missingFields.length > 0 && (
              <div>
                <p style={{ fontSize: 12, color: '#536471', marginBottom: 6 }}>Missing:</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {missingFields.map(f => (
                    <span key={f.label} style={{
                      padding: '4px 10px', borderRadius: 9999, fontSize: 12,
                      background: '#FFF5F5', color: '#DC2626', fontWeight: 500,
                    }}>{f.label}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </CompanySection>

        {/* ── QUICK ACTIONS ── */}
        <div style={{ marginTop: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#536471', marginBottom: 12, fontWeight: 500 }}>
            Quick Actions
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="quick-actions">
            {companyQuickActions.map(action => (
              <button
                key={action.label}
                onClick={() => navigate(action.path)}
                style={{
                  padding: '8px 16px', borderRadius: 9999, fontSize: 13, fontWeight: 600,
                  background: '#FFFFFF', color: '#0F1419', border: '1px solid #CFD9DE',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                }}
                onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.background = '#F7F9FA'}
                onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.background = '#FFFFFF'}
              >
                <span>{action.icon}</span> {action.label}
              </button>
            ))}
          </div>
        </div>

      </div>

      {/* Mobile CSS */}
      <style>{`
        @media (max-width: 768px) {
          .company-stats-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
          .quick-actions {
            overflow-x: auto !important;
            flex-wrap: nowrap !important;
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
          }
          .quick-actions::-webkit-scrollbar { display: none !important; }
        }
      `}</style>

    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// DASHBOARD ROUTER — detects account type and renders correct view
// ─────────────────────────────────────────────────────────────────
export default function EnhancedDashboard() {
  const currentUser = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('lokips_current_user') || '{}'); }
    catch { return {}; }
  }, []);

  const isCompany =
    currentUser.accountType === 'company' ||
    currentUser.isCompany === true;

  if (isCompany) {
    return <CompanyAnalyticsDashboard />;
  }

  return <AnalyticsDashboard />;
}
