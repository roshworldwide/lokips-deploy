import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { SEO } from '@/components/SEO';
import {
  fetchFundingListings,
  createFundingListing,
  deleteFundingListing,
  markInterestInFunding,
  type ApiFundingListing,
} from '@/lib/api/funding';

// Adapt a backend listing to the shape the page renders (adds interestedUsers
// so `l.interestedUsers?.length` keeps working).
function adaptListing(l: ApiFundingListing) {
  return { ...l, interestedUsers: Array(l.interestedCount ?? 0).fill('') as string[] };
}

// Utility function for time ago
function getTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// Demo listings
function getDemoListings() {
  return [
    {
      id: 'fund-demo-1', companyName: 'TechVision AI', tagline: 'AI-powered analytics for enterprises',
      description: 'We build AI-powered analytics dashboards that help enterprises make data-driven decisions in real-time. Currently serving 50+ B2B clients across India with MRR of ₹15L. Looking to expand to Southeast Asian markets.',
      fundingType: 'Equity', fundingStage: 'Series A', fundingAmount: '₹5 Crore',
      businessStage: 'Growing', industry: 'AI & ML, SaaS, B2B',
      revenue: '₹1.8 Cr/yr', ebitda: '15%', valuation: '₹25 Crore',
      numberOfDirectors: '3', teamSize: '22', foundedYear: '2023',
      website: 'https://techvision.ai', pitchDeck: '', address: 'HSR Layout, Bangalore',
      contactEmail: 'ceo@techvision.ai', contactPhone: '+91 98765 43210',
      tags: ['AI', 'SaaS', 'B2B', 'Analytics', 'Enterprise'],
      publisherId: 'mock-founder-1', publisherName: 'Rohit Sharma', publisherHandle: 'rohit_ceo', publisherAvatar: null as string | null,
      interestedUsers: [] as string[], views: 156, status: 'active', createdAt: Date.now() - 3600000,
    },
    {
      id: 'fund-demo-2', companyName: 'FinLit', tagline: 'Making financial literacy accessible to everyone',
      description: 'EdTech platform teaching financial literacy through gamified micro-courses. 200K+ app downloads, 45K MAU. Seeking debt funding to scale marketing and content production without diluting equity.',
      fundingType: 'Debt', fundingStage: 'Seed', fundingAmount: '₹1.5 Crore',
      businessStage: 'Early Revenue', industry: 'EdTech, Fintech',
      revenue: '₹40L/yr', ebitda: '', valuation: '₹8 Crore',
      numberOfDirectors: '2', teamSize: '8', foundedYear: '2024',
      website: '', pitchDeck: '', address: 'Koramangala, Bangalore',
      contactEmail: '', contactPhone: '',
      tags: ['EdTech', 'Fintech', 'Mobile App', 'D2C'],
      publisherId: 'mock-founder-2', publisherName: 'Priya Patel', publisherHandle: 'priya_finlit', publisherAvatar: null as string | null,
      interestedUsers: [] as string[], views: 89, status: 'active', createdAt: Date.now() - 14400000,
    },
    {
      id: 'fund-demo-3', companyName: 'GreenCharge', tagline: 'EV charging infrastructure for Tier 2 cities',
      description: 'Building affordable EV charging stations across Tier 2 and Tier 3 cities in India. 12 stations live, 50 more planned. Revenue from charging fees + advertising on station screens.',
      fundingType: 'Equity', fundingStage: 'Pre-Seed', fundingAmount: '₹75 Lakh',
      businessStage: 'MVP', industry: 'CleanTech, EV, Infrastructure',
      revenue: '₹8L/yr', ebitda: '', valuation: '',
      numberOfDirectors: '2', teamSize: '5', foundedYear: '2025',
      website: '', pitchDeck: '', address: 'Pune, Maharashtra',
      contactEmail: '', contactPhone: '',
      tags: ['CleanTech', 'EV', 'Hardware', 'Infrastructure'],
      publisherId: 'mock-founder-3', publisherName: 'Amit Deshmukh', publisherHandle: 'amit_green', publisherAvatar: null as string | null,
      interestedUsers: [] as string[], views: 234, status: 'active', createdAt: Date.now() - 28800000,
    },
    {
      id: 'fund-demo-4', companyName: 'CodeBridge', tagline: 'No-code platform for API integrations',
      description: 'Drag-and-drop platform that lets non-technical teams build API integrations in minutes. 500+ paying users. Competing with Zapier but focused on Indian SMB market with local payment and CRM integrations.',
      fundingType: 'Equity', fundingStage: 'Seed', fundingAmount: '$200K',
      businessStage: 'Growing', industry: 'SaaS, No-Code, Developer Tools',
      revenue: '$5K MRR', ebitda: 'Breakeven', valuation: '$1.5M',
      numberOfDirectors: '2', teamSize: '10', foundedYear: '2024',
      website: '', pitchDeck: '', address: 'Remote (India)',
      contactEmail: '', contactPhone: '',
      tags: ['SaaS', 'No-Code', 'API', 'SMB', 'Developer Tools'],
      publisherId: 'mock-founder-4', publisherName: 'Sneha Kulkarni', publisherHandle: 'sneha_code', publisherAvatar: null as string | null,
      interestedUsers: [] as string[], views: 178, status: 'active', createdAt: Date.now() - 43200000,
    },
  ];
}

// Field component
function Field({ label, value, onChange, placeholder, hint, type = 'text', style = {} }: any) {
  return (
    <div style={style}>
      <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', marginBottom: 6, display: 'block' }}>{label}</label>
      <input type={type} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)}
        style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #CFD9DE', fontSize: 14, outline: 'none' }}
      />
      {hint && <p style={{ fontSize: 12, color: '#536471', marginTop: 4 }}>{hint}</p>}
    </div>
  );
}

// Fund Card Component
function FundCard({ listing, onClick }: any) {
  return (
    <div onClick={onClick} style={{
      padding: 16, borderBottom: '1px solid #EFF3F4', cursor: 'pointer',
    }}
    onMouseEnter={(e) => (e.currentTarget as HTMLElement).style.background = '#F7F9F9'}
    onMouseLeave={(e) => (e.currentTarget as HTMLElement).style.background = 'transparent'}
    >
      {/* Company name */}
      <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
        🏢 {listing.companyName}
      </h3>

      {/* User info */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <div style={{
          width: 32, height: 32, borderRadius: '50%', background: '#1D9BF0',
          color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 13, fontWeight: 700, flexShrink: 0, overflow: 'hidden',
        }}>
          {listing.publisherAvatar 
            ? <img src={listing.publisherAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : (listing.publisherName || '?')[0].toUpperCase()
          }
        </div>
        <span style={{ fontSize: 14, fontWeight: 600, color: '#0F1419' }}>{listing.publisherName}</span>
        <span style={{ fontSize: 13, color: '#536471' }}>@{listing.publisherHandle}</span>
        <span style={{ fontSize: 13, color: '#536471' }}>· {getTimeAgo(listing.createdAt)}</span>
      </div>

      {/* Description preview */}
      <p style={{
        fontSize: 14, color: '#0F1419', lineHeight: 1.4, margin: '0 0 10px',
        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
      }}>
        {listing.description}
      </p>

      {/* Key metrics */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 13, color: '#536471', marginBottom: 10 }}>
        <span>💰 {listing.fundingType} · Seeking {listing.fundingAmount}</span>
        {listing.revenue && <span>📊 Revenue: {listing.revenue}</span>}
        {listing.ebitda && <span>📈 EBITDA: {listing.ebitda}</span>}
        {listing.valuation && <span>🏷️ Valuation: {listing.valuation}</span>}
        {listing.address && <span>📍 {listing.address}</span>}
      </div>

      {/* Tags */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ padding: '3px 10px', borderRadius: 9999, background: listing.fundingType === 'Equity' ? '#E8F5E9' : '#FFF8E1', color: listing.fundingType === 'Equity' ? '#2E7D32' : '#F57F17', fontSize: 12, fontWeight: 500 }}>
          {listing.fundingType}
        </span>
        {listing.fundingStage && (
          <span style={{ padding: '3px 10px', borderRadius: 9999, background: '#E3F2FD', color: '#1565C0', fontSize: 12, fontWeight: 500 }}>
            {listing.fundingStage}
          </span>
        )}
        {listing.industry && (
          <span style={{ padding: '3px 10px', borderRadius: 9999, background: '#F3E5F5', color: '#7B1FA2', fontSize: 12, fontWeight: 500 }}>
            {listing.industry}
          </span>
        )}
        {listing.tags?.slice(0, 3).map((tag: string) => (
          <span key={tag} style={{ padding: '3px 10px', borderRadius: 9999, background: '#EFF3F4', color: '#536471', fontSize: 12 }}>{tag}</span>
        ))}
      </div>

      {/* View Details */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: '#1D9BF0' }}>View Details →</span>
      </div>
    </div>
  );
}

// Raise Funds Page
function RaiseFundsPage({ onBack }: any) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [form, setForm] = useState({
    companyName: '',
    tagline: '',
    description: '',
    fundingType: 'Equity',
    fundingStage: '',
    fundingAmount: '',
    industry: '',
    businessStage: 'MVP',
    revenue: '',
    ebitda: '',
    valuation: '',
    numberOfDirectors: '',
    teamSize: '',
    foundedYear: '',
    website: '',
    pitchDeck: '',
    address: '',
    contactEmail: currentUser.email || '',
    contactPhone: currentUser.phone || '',
    tags: '',
  });

  async function handleSubmit() {
    if (!form.companyName.trim() || !form.description.trim() || !form.fundingAmount.trim()) {
      alert('Please fill in Company Name, Description, and Funding Amount.');
      return;
    }
    try {
      await createFundingListing({
        companyName: form.companyName,
        tagline: form.tagline || undefined,
        description: form.description,
        fundingType: form.fundingType || 'Equity',
        fundingStage: form.fundingStage || undefined,
        fundingAmount: form.fundingAmount,
        businessStage: form.businessStage || 'MVP',
        industry: form.industry || undefined,
        revenue: form.revenue || undefined,
        ebitda: form.ebitda || undefined,
        valuation: form.valuation || undefined,
        numberOfDirectors: form.numberOfDirectors || undefined,
        teamSize: form.teamSize || undefined,
        foundedYear: form.foundedYear || undefined,
        website: form.website || undefined,
        pitchDeck: form.pitchDeck || undefined,
        address: form.address || undefined,
        contactEmail: form.contactEmail || undefined,
        contactPhone: form.contactPhone || undefined,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      alert('Funding request published!');
      onBack();
    } catch (e) {
      alert('Could not publish: ' + (e as Error).message);
    }
  }

  return (
    <div style={{ maxWidth: 600, margin: '0 auto', padding: '0 16px 80px' }}>
      <SEO title="Raise Funds - Finance Office" description="Submit your funding request" />
      
      <div style={{ padding: '16px 0', borderBottom: '1px solid #EFF3F4', display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10 }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>←</button>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Raise Funds</h2>
      </div>

      <div style={{ padding: '20px 0', display: 'flex', flexDirection: 'column', gap: 16 }}>

        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '8px 0' }}>Basic Information</h3>

        <Field label="Company / Startup Name *" value={form.companyName} onChange={(v: string) => setForm({...form, companyName: v})} placeholder="e.g. TechVision AI" />
        <Field label="Tagline" value={form.tagline} onChange={(v: string) => setForm({...form, tagline: v})} placeholder="e.g. AI-powered analytics for enterprises" hint="One-line pitch" />
        
        <div>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', marginBottom: 6, display: 'block' }}>Business Description *</label>
          <textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})}
            placeholder="What does your company do? What problem are you solving? Who is your target market? What traction do you have?"
            rows={5} style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #CFD9DE', fontSize: 14, resize: 'vertical', lineHeight: 1.5 }}
          />
        </div>

        {/* Industry Dropdown */}
        <div>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', marginBottom: 6, display: 'block' }}>Industry / Sector</label>
          <select value={form.industry} onChange={e => setForm({...form, industry: e.target.value})}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #CFD9DE', fontSize: 14, background: '#FFFFFF' }}>
            <option value="">Select industry</option>
            <option value="AI & ML">AI & ML</option>
            <option value="Fintech">Fintech</option>
            <option value="Healthcare">Healthcare</option>
            <option value="EdTech">EdTech</option>
            <option value="E-commerce">E-commerce</option>
            <option value="SaaS">SaaS</option>
            <option value="CleanTech">CleanTech</option>
            <option value="AgriTech">AgriTech</option>
            <option value="FoodTech">FoodTech</option>
            <option value="Logistics">Logistics</option>
            <option value="Real Estate">Real Estate</option>
            <option value="Travel & Hospitality">Travel & Hospitality</option>
            <option value="Media & Entertainment">Media & Entertainment</option>
            <option value="Gaming">Gaming</option>
            <option value="Fashion & Lifestyle">Fashion & Lifestyle</option>
            <option value="Sports & Fitness">Sports & Fitness</option>
            <option value="Legal Tech">Legal Tech</option>
            <option value="HR Tech">HR Tech</option>
            <option value="Marketing Tech">Marketing Tech</option>
            <option value="Cybersecurity">Cybersecurity</option>
            <option value="Blockchain & Crypto">Blockchain & Crypto</option>
            <option value="IoT">IoT</option>
            <option value="Robotics">Robotics</option>
            <option value="Biotech">Biotech</option>
            <option value="Manufacturing">Manufacturing</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '16px 0 8px' }}>Funding Details</h3>

        {/* Funding Type */}
        <div>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', marginBottom: 6, display: 'block' }}>Funding Type *</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {['Equity', 'Debt', 'Convertible Note', 'Revenue Based', 'Grant'].map(type => (
              <button key={type} onClick={() => setForm({...form, fundingType: type})} style={{
                padding: '8px 16px', borderRadius: 9999, fontSize: 14, fontWeight: 500, cursor: 'pointer',
                background: form.fundingType === type ? '#1D9BF0' : '#FFFFFF',
                color: form.fundingType === type ? '#FFFFFF' : '#0F1419',
                border: `1px solid ${form.fundingType === type ? '#1D9BF0' : '#CFD9DE'}`,
              }}>{type}</button>
            ))}
          </div>
        </div>

        {/* Funding Stage */}
        <div>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', marginBottom: 6, display: 'block' }}>Funding Stage</label>
          <select value={form.fundingStage} onChange={e => setForm({...form, fundingStage: e.target.value})}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #CFD9DE', fontSize: 14, background: '#FFFFFF' }}>
            <option value="">Select stage</option>
            <option value="Pre-Seed">Pre-Seed</option>
            <option value="Seed">Seed</option>
            <option value="Series A">Series A</option>
            <option value="Series B">Series B</option>
            <option value="Series C+">Series C+</option>
            <option value="Bridge Round">Bridge Round</option>
            <option value="Growth">Growth</option>
          </select>
        </div>

        <Field label="Funding Amount Seeking *" value={form.fundingAmount} onChange={(v: string) => setForm({...form, fundingAmount: v})} placeholder="e.g. ₹5 Crore, $500K, €200K" />

        {/* Business Stage */}
        <div>
          <label style={{ fontSize: 14, fontWeight: 600, color: '#0F1419', marginBottom: 6, display: 'block' }}>Business Stage</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {['Idea', 'MVP', 'Early Revenue', 'Growing', 'Profitable', 'Scaling'].map(stage => (
              <button key={stage} onClick={() => setForm({...form, businessStage: stage})} style={{
                padding: '6px 14px', borderRadius: 9999, fontSize: 13, cursor: 'pointer',
                background: form.businessStage === stage ? '#0F1419' : '#FFFFFF',
                color: form.businessStage === stage ? '#FFFFFF' : '#0F1419',
                border: `1px solid ${form.businessStage === stage ? '#0F1419' : '#CFD9DE'}`,
              }}>{stage}</button>
            ))}
          </div>
        </div>

        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '16px 0 8px' }}>Financial Details (Optional)</h3>

        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Annual Revenue" value={form.revenue} onChange={(v: string) => setForm({...form, revenue: v})} placeholder="e.g. ₹1.2 Cr/yr" style={{ flex: 1 }} />
          <Field label="EBITDA" value={form.ebitda} onChange={(v: string) => setForm({...form, ebitda: v})} placeholder="e.g. 15% or ₹18L" style={{ flex: 1 }} />
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Valuation" value={form.valuation} onChange={(v: string) => setForm({...form, valuation: v})} placeholder="e.g. ₹25 Crore" style={{ flex: 1 }} />
          <Field label="Founded Year" value={form.foundedYear} onChange={(v: string) => setForm({...form, foundedYear: v})} placeholder="e.g. 2024" style={{ flex: 1 }} />
        </div>

        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '16px 0 8px' }}>Company Details (Optional)</h3>

        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Number of Directors" value={form.numberOfDirectors} onChange={(v: string) => setForm({...form, numberOfDirectors: v})} placeholder="e.g. 3" style={{ flex: 1 }} />
          <Field label="Team Size" value={form.teamSize} onChange={(v: string) => setForm({...form, teamSize: v})} placeholder="e.g. 15" style={{ flex: 1 }} />
        </div>

        <Field label="Company Address" value={form.address} onChange={(v: string) => setForm({...form, address: v})} placeholder="e.g. HSR Layout, Bangalore, Karnataka" />
        <Field label="Website" value={form.website} onChange={(v: string) => setForm({...form, website: v})} placeholder="https://company.com" />
        <Field label="Pitch Deck URL" value={form.pitchDeck} onChange={(v: string) => setForm({...form, pitchDeck: v})} placeholder="Google Drive / Docsend link" hint="Share your pitch deck for investors" />

        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '16px 0 8px' }}>Contact</h3>

        <Field label="Contact Email" value={form.contactEmail} onChange={(v: string) => setForm({...form, contactEmail: v})} placeholder="ceo@company.com" />
        <Field label="Contact Phone" value={form.contactPhone} onChange={(v: string) => setForm({...form, contactPhone: v})} placeholder="+91 98765 43210" />

        {/* Submit */}
        <button onClick={handleSubmit} style={{
          width: '100%', padding: 14, borderRadius: 9999,
          background: '#1D9BF0', color: '#FFFFFF', fontSize: 16,
          fontWeight: 700, border: 'none', cursor: 'pointer', marginTop: 8,
        }}>
          Publish Funding Request
        </button>
      </div>
    </div>
  );
}

// Metric Card
function MetricCard({ icon, label, value }: any) {
  return (
    <div style={{ padding: 12, borderRadius: 10, border: '1px solid #EFF3F4', background: '#FAFAFA' }}>
      <p style={{ fontSize: 12, color: '#536471', margin: '0 0 4px' }}>{icon} {label}</p>
      <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: 0 }}>{value}</p>
    </div>
  );
}

// Section
function Section({ title, content }: any) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{title}</h3>
      <p style={{ fontSize: 14, color: '#0F1419', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{content}</p>
    </div>
  );
}

// Listing Detail Page
function ListingDetailPage({ listing, onBack }: any) {
  const navigate = useNavigate();
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const isSelf = listing.publisherId === currentUser.id;
  const [detailSelfMsgError, setDetailSelfMsgError] = useState(false);

  useEffect(() => {
    if (!detailSelfMsgError) return;
    const t = setTimeout(() => setDetailSelfMsgError(false), 3000);
    return () => clearTimeout(t);
  }, [detailSelfMsgError]);

  function handleDetailSendMessage() {
    const isSelfByHandle = listing.publisherHandle && listing.publisherHandle === currentUser.username;
    const isSelfById = listing.publisherId && listing.publisherId === currentUser.id;
    if (isSelf || isSelfByHandle || isSelfById) {
      setDetailSelfMsgError(true);
      return;
    }
    navigate(`/messages?to=${listing.publisherHandle}&user=${encodeURIComponent(listing.publisherId || '')}&name=${encodeURIComponent(listing.publisherName || '')}&username=${encodeURIComponent(listing.publisherHandle)}&avatar=${encodeURIComponent(listing.publisherAvatar || '')}`);
  }

  async function handleContact() {
    // Records interest server-side and opens a DM with the publisher.
    try {
      await markInterestInFunding(listing.id);
    } catch {
      /* still show contact info below */
    }
    alert(`Contact Information:\n\nEmail: ${listing.contactEmail || 'Not provided'}\nPhone: ${listing.contactPhone || 'Not provided'}\n\nYou can also send them a direct message from their profile.`);
  }

  return (
    <div style={{ maxWidth: 600, margin: '0 auto', padding: '0 16px 80px' }}>
      <SEO title={`${listing.companyName} - Finance Office`} description={listing.tagline || listing.description} />
      
      {/* Self-message error toast for detail page */}
      {detailSelfMsgError && (
        <div style={{
          position: 'fixed', bottom: 90, left: '50%', transform: 'translateX(-50%)',
          background: '#0F1419', color: '#FFFFFF', padding: '10px 20px',
          borderRadius: 9999, fontSize: 14, fontWeight: 600, zIndex: 9999,
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)', whiteSpace: 'nowrap',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ color: '#F4212E', fontSize: 16 }}>✕</span>
          Self-messaging is not supported
        </div>
      )}

      <div style={{ padding: '16px 0', borderBottom: '1px solid #EFF3F4', display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10 }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>←</button>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, flex: 1 }}>Funding Details</h2>
        {listing.publisherHandle && (
          <button
            onClick={handleDetailSendMessage}
            style={{
              padding: '7px 16px', borderRadius: 9999,
              background: '#1D9BF0', color: '#FFFFFF',
              fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer', flexShrink: 0,
            }}
          >Send Message</button>
        )}
      </div>

      <div style={{ padding: '20px 0' }}>
        {/* Company name */}
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px' }}>🏢 {listing.companyName}</h1>
        {listing.tagline && <p style={{ fontSize: 16, color: '#536471', margin: '0 0 16px' }}>{listing.tagline}</p>}

        {/* Publisher info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#1D9BF0', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700 }}>
            {(listing.publisherName || '?')[0].toUpperCase()}
          </div>
          <div>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{listing.publisherName}</span>
            <span style={{ fontSize: 13, color: '#536471', marginLeft: 4 }}>@{listing.publisherHandle}</span>
          </div>
          <span style={{ fontSize: 13, color: '#536471', marginLeft: 'auto' }}>Posted {getTimeAgo(listing.createdAt)}</span>
        </div>

        {/* Key metrics cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 20 }}>
          <MetricCard icon="💰" label="Funding Type" value={listing.fundingType} />
          <MetricCard icon="🎯" label="Seeking" value={listing.fundingAmount} />
          {listing.fundingStage && <MetricCard icon="📊" label="Stage" value={listing.fundingStage} />}
          {listing.businessStage && <MetricCard icon="🚀" label="Business Stage" value={listing.businessStage} />}
          {listing.revenue && <MetricCard icon="💵" label="Revenue/Year" value={listing.revenue} />}
          {listing.ebitda && <MetricCard icon="📈" label="EBITDA" value={listing.ebitda} />}
          {listing.valuation && <MetricCard icon="🏷️" label="Valuation" value={listing.valuation} />}
          {listing.teamSize && <MetricCard icon="👥" label="Team Size" value={listing.teamSize} />}
          {listing.numberOfDirectors && <MetricCard icon="🏛️" label="Directors" value={listing.numberOfDirectors} />}
          {listing.foundedYear && <MetricCard icon="📅" label="Founded" value={listing.foundedYear} />}
        </div>

        {/* Contact / Interest button */}
        {!isSelf && (
          <button onClick={handleContact} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF', fontSize: 16,
            fontWeight: 700, border: 'none', cursor: 'pointer', marginBottom: 24,
          }}>
            I'm Interested — Contact Founder
          </button>
        )}

        {/* Tags */}
        {listing.tags?.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 20 }}>
            {listing.tags.map((tag: string) => (
              <span key={tag} style={{ padding: '4px 12px', borderRadius: 9999, background: '#EFF3F4', color: '#0F1419', fontSize: 13 }}>{tag}</span>
            ))}
          </div>
        )}

        {/* Description */}
        <Section title="About the Business" content={listing.description} />

        {/* Address */}
        {listing.address && <p style={{ fontSize: 14, color: '#536471', marginBottom: 16 }}>📍 {listing.address}</p>}

        {/* Links */}
        <div style={{ padding: 16, borderRadius: 12, background: '#F8FBFE', border: '1px solid #E1ECF4', marginTop: 20 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Links & Contact</h3>
          {listing.website && <p style={{ fontSize: 14, margin: '6px 0' }}>🌐 <a href={listing.website} target="_blank" rel="noopener noreferrer" style={{ color: '#1D9BF0' }}>{listing.website}</a></p>}
          {listing.pitchDeck && <p style={{ fontSize: 14, margin: '6px 0' }}>📑 <a href={listing.pitchDeck} target="_blank" rel="noopener noreferrer" style={{ color: '#1D9BF0' }}>View Pitch Deck</a></p>}
          {listing.contactEmail && <p style={{ fontSize: 14, margin: '6px 0' }}>📧 {listing.contactEmail}</p>}
          {listing.contactPhone && <p style={{ fontSize: 14, margin: '6px 0' }}>📱 {listing.contactPhone}</p>}
        </div>


      </div>
    </div>
  );
}

// My Listings Page
function MyListingsPage({ onBack }: any) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [myListings, setMyListings] = useState<any[]>([]);

  useEffect(() => {
    if (!currentUser.id) return;
    fetchFundingListings({ publisherId: currentUser.id })
      .then((list) => setMyListings(list.map(adaptListing)))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function deleteListing(id: string) {
    if (!confirm('Remove this listing?')) return;
    try {
      await deleteFundingListing(id);
      setMyListings((prev) => prev.filter((l) => l.id !== id));
    } catch (e) {
      alert('Could not remove: ' + (e as Error).message);
    }
  }

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <SEO title="My Listings - Finance Office" description="Manage your fundraising listings" />
      
      <div style={{ padding: 16, borderBottom: '1px solid #EFF3F4', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>←</button>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>My Listings</h2>
      </div>

      {myListings.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ fontSize: 16, color: '#536471' }}>You haven't listed any funding requests yet.</p>
        </div>
      ) : myListings.map((l: any) => (
        <div key={l.id} style={{ padding: '14px 16px', borderBottom: '1px solid #EFF3F4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px' }}>🏢 {l.companyName}</h3>
              <p style={{ fontSize: 14, color: '#536471', margin: '0 0 6px' }}>{l.fundingType} · {l.fundingAmount}</p>
              <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#536471', marginTop: 4 }}>
                <span>👁️ {l.views || 0} views</span>
                <span>🤝 {l.interestedUsers?.length || 0} interested</span>
                <span>Posted {getTimeAgo(l.createdAt)}</span>
              </div>
            </div>
            <button onClick={() => deleteListing(l.id)} style={{
              background: 'none', border: 'none', color: '#F4212E', fontSize: 13, cursor: 'pointer',
            }}>Remove</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// Main Finance Office Component
export default function FinanceOffice() {
  const navigate = useNavigate();
  const [listings, setListings] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [selectedListing, setSelectedListing] = useState<any>(null);
  const [showRaiseFunds, setShowRaiseFunds] = useState(false);
  const [showMyListings, setShowMyListings] = useState(false);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [selfMsgError, setSelfMsgError] = useState(false);
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');

  // Auto-dismiss self-message error after 3s
  useEffect(() => {
    if (!selfMsgError) return;
    const t = setTimeout(() => setSelfMsgError(false), 3000);
    return () => clearTimeout(t);
  }, [selfMsgError]);

  function handleSendMessageToPromoter(id: string, handle: string, name: string, avatar: string) {
    // Self-message check — match by id OR by username
    if (
      (id && id === currentUser.id) ||
      (handle && handle === currentUser.username)
    ) {
      setSelfMsgError(true);
      return;
    }
    navigate(`/messages?to=${handle}&user=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}&username=${encodeURIComponent(handle)}&avatar=${encodeURIComponent(avatar)}`);
  }

  useEffect(() => {
    fetchFundingListings()
      .then((list) => setListings(list.map(adaptListing)))
      .catch(() => {});
  }, []);

  function reload() {
    fetchFundingListings()
      .then((list) => setListings(list.map(adaptListing)))
      .catch(() => {});
  }

  // Filter
  const filtered = listings.filter(l => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matches = l.companyName?.toLowerCase().includes(q) ||
        l.description?.toLowerCase().includes(q) ||
        l.industry?.toLowerCase().includes(q) ||
        l.tags?.some((t: string) => t.toLowerCase().includes(q)) ||
        l.fundingType?.toLowerCase().includes(q);
      if (!matches) return false;
    }
    if (activeFilters.length > 0) {
      const matches = activeFilters.some(f => {
        const fl = f.toLowerCase();
        return l.fundingType?.toLowerCase() === fl ||
          l.fundingStage?.toLowerCase() === fl ||
          l.tags?.some((t: string) => t.toLowerCase().includes(fl));
      });
      if (!matches) return false;
    }
    return true;
  });

  if (showRaiseFunds) return <RaiseFundsPage onBack={() => { setShowRaiseFunds(false); reload(); }} />;
  if (showMyListings) return <MyListingsPage onBack={() => { setShowMyListings(false); reload(); }} />;
  if (selectedListing) return <ListingDetailPage listing={selectedListing} onBack={() => setSelectedListing(null)} />;

  const FILTERS = ['All', 'Equity', 'Debt', 'Pre-Seed', 'Seed', 'Series A', 'Series B+', 'Revenue Based', 'Convertible Note'];

  return (
    <div style={{ maxWidth: 700, margin: '0 auto' }}>
      <SEO title="Finance Office - Fundraising Platform" description="Browse startups and companies raising funds" />

      {/* Self-message error toast */}
      {selfMsgError && (
        <div style={{
          position: 'fixed', bottom: 90, left: '50%', transform: 'translateX(-50%)',
          background: '#0F1419', color: '#FFFFFF', padding: '10px 20px',
          borderRadius: 9999, fontSize: 14, fontWeight: 600, zIndex: 9999,
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)', whiteSpace: 'nowrap',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ color: '#F4212E', fontSize: 16 }}>✕</span>
          Self-messaging is not supported
        </div>
      )}
      
      {/* Header */}
      <div style={{
        padding: 16, borderBottom: '1px solid #EFF3F4',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
      }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Finance Office</h1>
        <button onClick={() => setShowMyListings(true)} style={{
          padding: '6px 14px', borderRadius: 9999, border: '1px solid #CFD9DE',
          background: '#FFFFFF', fontSize: 13, fontWeight: 600, cursor: 'pointer', color: '#0F1419',
        }}>My Listings</button>
      </div>

      {/* Search */}
      <div style={{ padding: '12px 16px' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <svg style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#536471" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <path d="m21 21-4.35-4.35"></path>
            </svg>
            <input type="text" placeholder="Search startups, companies, industries..."
              value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', padding: '11px 16px 11px 40px', borderRadius: 20, border: '1px solid #CFD9DE', fontSize: 15, outline: 'none', background: '#EFF3F4' }}
            />
          </div>
          {/* Filter icon button — always visible */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setShowFilterDropdown(!showFilterDropdown)}
              style={{
                padding: '11px 14px',
                borderRadius: 20,
                border: '1px solid #CFD9DE',
                background: showFilterDropdown || activeFilters.length > 0 ? '#0F1419' : '#EFF3F4',
                color: showFilterDropdown || activeFilters.length > 0 ? '#FFFFFF' : '#0F1419',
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
              {activeFilters.length > 0 && (
                <span style={{ fontSize: 11, fontWeight: 700, background: '#1D9BF0', color: '#fff', borderRadius: '50%', width: 16, height: 16, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  {activeFilters.length}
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
                {FILTERS.map(f => (
                  <button key={f} onClick={() => {
                    if (f === 'All') { setActiveFilters([]); setShowFilterDropdown(false); }
                    else { setActiveFilters(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f]); }
                  }} style={{
                    width: '100%',
                    padding: '11px 16px',
                    textAlign: 'left',
                    border: 'none',
                    borderBottom: '1px solid #EFF3F4',
                    background: (f === 'All' && !activeFilters.length) || activeFilters.includes(f) ? '#E8F5FD' : 'transparent',
                    color: '#0F1419',
                    fontSize: 14,
                    fontWeight: (f === 'All' && !activeFilters.length) || activeFilters.includes(f) ? 600 : 400,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}>
                    <span>{f}</span>
                    {((f === 'All' && !activeFilters.length) || activeFilters.includes(f)) && (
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


      {/* Listings */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ fontSize: 32, margin: '0 0 8px' }}>💰</p>
          <p style={{ fontSize: 18, fontWeight: 600, margin: '0 0 4px' }}>No listings found</p>
          <p style={{ fontSize: 14, color: '#536471', margin: 0 }}>{searchQuery ? 'Try different keywords' : 'Be the first to raise funds!'}</p>
        </div>
      ) : filtered.map(listing => (
        <FundCard key={listing.id} listing={listing} onClick={() => setSelectedListing(listing)} />
      ))}

      {/* Floating button */}
      <button onClick={() => setShowRaiseFunds(true)} className="floating-btn" style={{
        position: 'fixed', bottom: 80, right: 20, width: 56, height: 56,
        borderRadius: '50%', background: '#1D9BF0', color: '#FFFFFF', border: 'none',
        fontSize: 28, cursor: 'pointer', boxShadow: '0 4px 12px rgba(29,155,240,0.4)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50,
      }}>➕</button>
    </div>
  );
}
