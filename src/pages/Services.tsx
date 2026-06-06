import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SEO } from '@/components/SEO';
import { ROUTE_PATHS } from '@/lib/index';
import { createServiceBooking } from '@/lib/api/services';

// ─── Types ────────────────────────────────────────────────────────────────────
interface ServiceStat {
  value: string;
  label: string;
}

interface ServiceStep {
  title: string;
  desc: string;
}

interface ServiceComparison {
  others: string[];
  lokips: string[];
}

interface Service {
  id: string;
  name: string;
  icon: string;
  category: string;
  price: number;
  priceNote?: string;
  responseTime?: string;
  tagline: string;
  shortDesc: string;
  problemText?: string;
  solutionText?: string;
  stats?: ServiceStat[];
  includes: string[];
  comparison?: ServiceComparison;
  steps?: ServiceStep[];
}

// ─── Data ────────────────────────────────────────────────────────────────────
function getServicesData(): Service[] {
  return [
    {
      id: 'srv-1',
      name: 'Developer Consultation',
      icon: '💻',
      category: 'Consultation',
      price: 199,
      priceNote: 'per call',
      responseTime: 'Callback in 5 min',
      tagline: 'One call. One expert. Problem solved.',
      problemText: "Developers waste hours on Stack Overflow and forums for one bug. Hiring a freelancer costs ₹5,000-15,000 per issue. A development company charges ₹25,000+ just for consultation. That's not affordable for students and indie builders.",
      solutionText: 'With Lokips, you get a callback from an experienced developer within 5 minutes. They screen-share with you, understand your problem, and solve it — live on the call. React bugs, Python errors, API failures, database issues — our developers have seen it all. One call. ₹199. Done.',
      stats: [
        { value: '5 min', label: 'Callback time' },
        { value: '₹199', label: 'Per session' },
        { value: '10x', label: 'Cheaper than freelancers' },
      ],
      includes: [
        'Callback within 5 minutes from a senior developer',
        'Live screen-sharing debug session',
        'All major tech stacks — React, Python, Node, Flutter, Java, etc.',
        'Solution summary sent after the call',
        'No contracts — pay only when you need help',
      ],
      comparison: {
        others: [
          'Freelancer: ₹5,000-15,000 per issue',
          'Dev company: ₹25,000+ for consultation',
          'Wait 2-5 days for response',
          'Hire someone for one bug? Overkill',
        ],
        lokips: [
          'Just ₹199 per call',
          'Callback in 5 minutes',
          'Expert solves it live with you',
          'No commitment, no contract',
        ],
      },
      steps: [
        { title: 'Click "Book Now"', desc: 'Select Developer Consultation and describe your issue briefly.' },
        { title: 'Get a callback in 5 minutes', desc: 'An experienced developer calls you back and joins a screen-share.' },
        { title: 'Problem solved', desc: 'Debug together live. Get a solution summary after the call.' },
      ],
      shortDesc: 'One-click call to an experienced developer. Get bugs, errors, version issues solved in minutes — 10x cheaper than a freelancer.',
    },
    {
      id: 'srv-2',
      name: 'Incorporation Certificate',
      icon: '📋',
      category: 'Registration',
      price: 0,
      priceNote: 'only govt fees apply',
      responseTime: 'Process starts in 24 hrs',
      tagline: 'Your project deserves to be a company. We make it free.',
      problemText: "CA firms charge ₹8,000-15,000 for company incorporation. Online services charge ₹5,000-10,000. For a developer turning a side project into a business, that's money better spent on building.",
      solutionText: 'Lokips handles your entire incorporation process — documentation, MCA filing, follow-up — completely free. You only pay what the government charges (fees and taxes). As a Lokips user, this is our loyalty benefit to help developers turn projects into registered companies, hassle-free.',
      stats: [
        { value: '₹0', label: 'Service charge' },
        { value: '100%', label: 'Paperwork handled' },
        { value: '24 hrs', label: 'Process starts' },
      ],
      includes: [
        'Guidance on company type — Pvt Ltd, LLP, or OPC',
        'Complete documentation preparation and review',
        'Filing with Ministry of Corporate Affairs (MCA)',
        'Follow-up until certificate is issued',
        'Zero service charge — only government fees apply',
      ],
      comparison: {
        others: [
          'CA firms: ₹8,000-15,000',
          'Online services: ₹5,000-10,000',
          'Hidden charges after initial quote',
          'Weeks of back and forth',
        ],
        lokips: [
          'Completely FREE for Lokips users',
          'Only mandatory govt fees',
          'We handle all the paperwork',
          'Process starts within 24 hours',
        ],
      },
      steps: [
        { title: 'Click "Get Started"', desc: 'Tell us your company name and type (Pvt Ltd, LLP, OPC).' },
        { title: 'We prepare everything', desc: 'Our team handles documentation, drafting, and MCA filing.' },
        { title: 'You get your certificate', desc: "Receive your incorporation certificate. You're officially a company." },
      ],
      shortDesc: 'Free incorporation certificate for Lokips users. We handle the paperwork — you only pay government fees. Turn your project into a company.',
    },
    {
      id: 'srv-3',
      name: 'Startup Consultation',
      icon: '🚀',
      category: 'Consultation',
      price: 1999,
      priceNote: 'per session',
      responseTime: 'First session in 48 hrs',
      tagline: 'Honest guidance. No scams. No fake promises.',
      problemText: "Indian auditing companies sell overpriced compliance packages to non-finance founders at 2-3x the actual cost. They promise government-backed seed funding, charge heavy fees, and deliver nothing. Founders feel helpless because they don't know what GST, compliance, and audits should actually cost.",
      solutionText: "Lokips Startup Consultation gives founders honest, practical guidance. We help you choose the right compliance partner without getting scammed, understand GST and filings in simple language, apply for government grants yourself for free, and navigate fundraising without paying someone lakhs for an introduction.",
      stats: [
        { value: '₹1,999', label: 'Per session' },
        { value: '10x', label: 'Cheaper than consultants' },
        { value: '0', label: 'Fake promises' },
      ],
      includes: [
        '1:1 session with a startup advisor',
        'Compliance partner evaluation — avoid scams',
        'GST and filing basics in non-finance language',
        'Government grant and scheme guidance — how to apply free',
        'Fundraising strategy and investor approach planning',
        'Follow-up support via Lokips messaging',
      ],
      comparison: {
        others: [
          'Startup consultants: ₹15,000-50,000',
          'Fake seed funding promises',
          'Overpriced compliance packages',
          'Non-transparent pricing',
        ],
        lokips: [
          'Just ₹1,999 per session',
          'Zero fake promises — honest advice only',
          'Guide you to do it yourself when possible',
          'Follow-up support included',
        ],
      },
      steps: [
        { title: 'Book a session', desc: 'Tell us about your startup stage and what you need help with.' },
        { title: 'Meet your advisor', desc: "1:1 video call with someone who's been through the startup journey." },
        { title: 'Get a clear roadmap', desc: 'Walk away with actionable steps, not vague advice.' },
      ],
      shortDesc: 'Honest guidance for founders on compliance, audits, fundraising, and growth. No overpriced packages. No fake funding promises.',
    },
    {
      id: 'srv-4',
      name: 'AI for Everyone',
      icon: '🤖',
      category: 'Courses',
      price: 4999,
      priceNote: 'one-time fee',
      responseTime: 'Access in 24 hrs',
      tagline: 'Learn AI. Your way. For your career.',
      includes: [],
      shortDesc: 'Personalised AI course for students, working professionals, and business owners. Learn to implement AI in your career — your way.',
    },
    {
      id: 'srv-5',
      name: 'Mock Startup Pitch',
      icon: '🎤',
      category: 'Consultation',
      price: 1499,
      priceNote: 'per session',
      responseTime: 'Scheduled in 48 hrs',
      tagline: "Practice before the real thing. Don't walk in unprepared.",
      problemText: "Most founders practice their pitch in front of a mirror or friends who say \"looks great!\" That doesn't prepare you for real investors who will challenge your numbers, question your moat, and push back on everything.",
      solutionText: "We run a realistic mock pitch session with experienced evaluators who act like real investors. They'll grill you, challenge your ask, and give you detailed feedback on your deck, delivery, and how you handled tough questions. Fix your weak spots before the real meeting.",
      stats: [
        { value: '30 min', label: 'Mock session' },
        { value: '₹1,499', label: 'Per session' },
        { value: '100%', label: 'Realistic Q&A' },
      ],
      includes: [
        '30-minute mock pitch with experienced evaluators',
        'Realistic investor-style tough questions',
        'Written feedback on deck, delivery, and Q&A',
        'Pitch deck review and improvement suggestions',
        'One follow-up call to review improvements',
      ],
      comparison: {
        others: [
          'Pitch coaches: ₹15,000-50,000',
          'Generic feedback',
          'No real investor perspective',
          'Weeks of waiting',
        ],
        lokips: [
          'Just ₹1,499',
          'Realistic investor simulation',
          'Detailed written feedback',
          'Session within 48 hours',
        ],
      },
      steps: [
        { title: 'Book and share your deck', desc: 'Upload your pitch deck and tell us about your startup.' },
        { title: 'Mock pitch session', desc: '30-minute realistic simulation with tough questions.' },
        { title: 'Get detailed feedback', desc: "Written report on what worked, what didn't, and how to improve." },
      ],
      shortDesc: 'Practice your startup pitch with realistic investor simulation. Get detailed feedback on your deck and delivery.',
    },
    {
      id: 'srv-6',
      name: 'A Day Before Interview',
      icon: '📝',
      category: 'Interview',
      price: 999,
      priceNote: 'per session',
      responseTime: 'Same day if booked by 2 PM',
      tagline: "Interview tomorrow? We've got you.",
      problemText: "You have an interview tomorrow. You're nervous. You've been grinding LeetCode but you don't know if it's enough. You don't know what format they use. Interview coaching costs ₹5,000-15,000 and requires weeks of booking.",
      solutionText: "Book a session and get paired with a senior developer who knows your target company's interview format. Mock interview, resume review, system design walkthrough, DSA session, and tactical advice — all in one session, the day before your interview. Book before 2 PM, get the session same day.",
      stats: [
        { value: '₹999', label: 'Per session' },
        { value: 'Same day', label: 'If booked by 2 PM' },
        { value: '1:1', label: 'Personalised prep' },
      ],
      includes: [
        'Mock interview matching target company format',
        'Resume review and quick improvements',
        'System design walkthrough (if applicable)',
        'DSA problem-solving session',
        'Tactical advice for your specific company and role',
        'Interview day checklist and confidence tips',
      ],
      comparison: {
        others: [
          'Interview coaching: ₹5,000-15,000',
          'Requires weeks of advance booking',
          'Generic preparation',
          'No last-minute availability',
        ],
        lokips: [
          'Just ₹999',
          'Same-day sessions available',
          'Personalised to your target company',
          'Mock interview + resume + strategy',
        ],
      },
      steps: [
        { title: 'Book your session', desc: 'Tell us the company, role, and interview date.' },
        { title: 'Get matched with an expert', desc: 'A senior developer who knows your target company preps with you.' },
        { title: 'Walk in confident', desc: "Mock interview done, resume polished, strategy clear. You're ready." },
      ],
      shortDesc: 'Personalised interview prep the day before your interview. Mock interview + resume review + strategy.',
    },
    {
      id: 'srv-7',
      name: 'Pitch Your Project',
      icon: '💡',
      category: 'Consultation',
      price: 4999,
      priceNote: 'per pitch facilitation',
      responseTime: 'Facilitation in 7 days',
      tagline: 'Your project deserves to be seen by real investors.',
      problemText: 'Indian companies charge ₹50,000-2,00,000 for pitching opportunities. They promise investor meetings, take your money, and often deliver nothing. Great projects die because founders can\'t afford to pitch them.',
      solutionText: 'Lokips reviews your project, helps prepare pitch materials, and facilitates introductions to investors in our network who match your domain. Every pitch gets guaranteed written feedback — whether they invest or not. No ghosting. No empty promises. ₹4,999 — that\'s 10x-40x cheaper.',
      stats: [
        { value: '₹4,999', label: 'Total cost' },
        { value: '100%', label: 'Guaranteed feedback' },
        { value: '7 days', label: 'Facilitation time' },
      ],
      includes: [
        'Project review and pitch material preparation',
        'Introduction to relevant investors from Lokips network',
        'Pitch facilitation and scheduling',
        'Guaranteed written feedback from investors',
        'Follow-up support for investor discussions',
        'Access to Finance Office for ongoing fundraising',
      ],
      comparison: {
        others: [
          'Pitch facilitation: ₹50,000-2,00,000',
          'No guarantee of feedback',
          'Often deliver nothing',
          'Scam-heavy industry',
        ],
        lokips: [
          'Just ₹4,999',
          'Guaranteed written feedback',
          'Real investor introductions',
          'Follow-up support included',
        ],
      },
      steps: [
        { title: 'Submit your project', desc: "Share your project details and what kind of investor you're looking for." },
        { title: 'We prepare and match', desc: 'Our team reviews your pitch and identifies matching investors.' },
        { title: 'Pitch and get feedback', desc: 'Present to investors. Get guaranteed feedback regardless of outcome.' },
      ],
      shortDesc: 'We facilitate your pitch to real investors. Guaranteed feedback — 10x cheaper than what others charge.',
    },
    {
      id: 'srv-8',
      name: 'Full Stack Web Development',
      icon: '🌐',
      category: 'Development',
      price: 4999,
      priceNote: 'starting price',
      responseTime: 'Kickoff in 3 days',
      tagline: 'Your web app. Built fast. Built right. Built affordable.',
      problemText: 'Hiring a web development agency costs ₹2-10 lakhs. Freelancers are unreliable and disappear halfway. Building it yourself takes months when you should focus on your business.',
      solutionText: 'Lokips developers build your web application end-to-end — frontend, backend, database, deployment. Modern tech stacks, milestone-based delivery, regular updates, and 30 days post-launch support. Professional quality at startup-friendly pricing.',
      stats: [
        { value: '₹4,999', label: 'Starting price' },
        { value: '3 days', label: 'Project kickoff' },
        { value: '30 days', label: 'Post-launch support' },
      ],
      includes: [
        'Requirements analysis and project scoping',
        'UI/UX design and wireframing',
        'Frontend — React, Next.js, Vue',
        'Backend — Node.js, Python, Java',
        'Database design and setup',
        'Deployment and hosting configuration',
        '30 days post-launch support',
      ],
      comparison: {
        others: [
          'Agencies: ₹2-10 lakhs',
          'Freelancers: unreliable, disappear',
          'No milestone tracking',
          'Weeks of miscommunication',
        ],
        lokips: [
          'Starting ₹4,999',
          'Milestone-based delivery',
          'Regular progress updates',
          '30 days free support after launch',
        ],
      },
      steps: [
        { title: 'Share your requirements', desc: 'Tell us what you want to build — features, design inspiration, timeline.' },
        { title: 'Get a scope and quote', desc: 'We define milestones, timeline, and final pricing.' },
        { title: 'We build, you review', desc: 'Regular updates at each milestone. You review and approve before we proceed.' },
      ],
      shortDesc: 'End-to-end web application development. Frontend + backend + deployment.',
    },
    {
      id: 'srv-9',
      name: 'Android / iOS Development',
      icon: '📱',
      category: 'Development',
      price: 7999,
      priceNote: 'starting price',
      responseTime: 'Kickoff in 3 days',
      tagline: 'Your mobile app. Both platforms. One team.',
      problemText: 'Mobile app agencies charge ₹5-20 lakhs. Freelancers take months and vanish. You need an app for your business but the cost is prohibitive for early-stage startups.',
      solutionText: 'Lokips mobile developers build your Android and iOS app using React Native or Flutter for cross-platform efficiency. From concept to App Store and Play Store deployment — transparent pricing, milestone delivery, and 30 days support.',
      stats: [
        { value: '₹7,999', label: 'Starting price' },
        { value: '2', label: 'Platforms (iOS + Android)' },
        { value: '30 days', label: 'Post-launch support' },
      ],
      includes: [
        'Requirements analysis and feature scoping',
        'UI/UX design for mobile',
        'Cross-platform or native development',
        'Backend API development and integration',
        'App Store and Play Store deployment',
        'Push notifications and analytics setup',
        '30 days post-launch support',
      ],
      comparison: {
        others: [
          'Agencies: ₹5-20 lakhs',
          'Freelancers: unreliable',
          'Separate iOS and Android teams',
          'No post-launch support',
        ],
        lokips: [
          'Starting ₹7,999',
          'Both platforms, one codebase',
          'Milestone-based delivery',
          '30 days free support',
        ],
      },
      steps: [
        { title: 'Share your app idea', desc: 'Features, target users, design references, timeline.' },
        { title: 'Scope and quote', desc: 'We define what gets built, when, and for how much.' },
        { title: 'Build, test, launch', desc: 'Regular milestone updates. We deploy to both app stores.' },
      ],
      shortDesc: 'Professional mobile app development for Android and iOS. Cross-platform or native.',
    },
    {
      id: 'srv-10',
      name: 'Mental Health Consultation',
      icon: '🧠',
      category: 'Consultation',
      price: 10,
      priceNote: 'per session',
      responseTime: 'Session in 24 hrs',
      tagline: 'Your mind matters as much as your code.',
      problemText: "Tech is high-pressure. Deadlines, bugs that won't fix, funding that doesn't come. Burnout, anxiety, and imposter syndrome are occupational hazards — not weakness. Regular therapy costs ₹2,000-5,000 per session and most therapists don't understand tech culture.",
      solutionText: "Lokips Mental Health Consultation connects you with professional counsellors who understand the tech and startup world. They've worked with developers, founders, and tech professionals. Confidential. Non-judgmental. Contextual. ₹10 — because mental health shouldn't be a luxury.",
      stats: [
        { value: '₹10', label: 'Per session' },
        { value: '45 min', label: 'Session length' },
        { value: '100%', label: 'Confidential' },
      ],
      includes: [
        '45-minute confidential consultation',
        'Counsellor experienced with tech professionals',
        'Burnout, anxiety, stress, and work-life support',
        'Coping strategies and resources',
        'Option for recurring sessions',
      ],
      comparison: {
        others: [
          'Therapy: ₹2,000-5,000 per session',
          "Therapists don't understand tech",
          'Long wait times',
          'Stigma around seeking help',
        ],
        lokips: [
          'Just ₹10',
          'Counsellors who understand tech',
          'Session within 24 hours',
          "Zero stigma. We've all been there.",
        ],
      },
      steps: [
        { title: 'Book a session', desc: 'Choose a time. Everything is confidential.' },
        { title: 'Talk to someone who gets it', desc: '45-minute session with a counsellor who understands tech.' },
        { title: 'Feel better. Build better.', desc: 'Get coping strategies. Book recurring sessions if you need them.' },
      ],
      shortDesc: 'Confidential mental health support for tech professionals. Counsellors who understand burnout and startup pressure.',
    },
  ];
}

// ─── Startup Industries ───────────────────────────────────────────────────────
const STARTUP_INDUSTRIES = [
  'Agriculture & Agritech',
  'Artificial Intelligence & Machine Learning',
  'Automotive & Electric Vehicles',
  'Biotechnology & Life Sciences',
  'Blockchain & Web3',
  'Climate Tech & Clean Energy',
  'Construction & Real Estate',
  'Consumer Goods & Retail',
  'Cybersecurity',
  'Defence & Aerospace',
  'E-Commerce',
  'Education & Edtech',
  'Fashion & Apparel',
  'Fintech & Financial Services',
  'Food & Beverage',
  'Gaming & Esports',
  'Government & Public Services',
  'Healthcare & Healthtech',
  'Hospitality & Travel',
  'HR Tech & Recruitment',
  'Legal Tech',
  'Logistics & Supply Chain',
  'Manufacturing & Industry 4.0',
  'Media & Entertainment',
  'Mental Health & Wellness',
  'Non-Profit & Social Impact',
  'Pharmaceutical',
  'SaaS & Enterprise Software',
  'Sports & Fitness',
  'Telecommunications',
  'Other',
];

// ─── India States & UTs ──────────────────────────────────────────────────────
const INDIA_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  // Union Territories
  'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi (National Capital Territory)',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

const INCORPORATION_TYPES = [
  { value: 'pvt_ltd', label: 'Private Limited Company' },
  { value: 'pub_ltd', label: 'Public Limited Company' },
  { value: 'llp', label: 'Limited Liability Partnership' },
  { value: 'opc', label: 'One Person Company' },
  { value: 'partnership', label: 'Partnership Firm' },
  { value: 'sole_prop', label: 'Sole Proprietorship' },
  { value: 'section8', label: 'Section 8 Company (Non-Profit)' },
  { value: 'nidhi', label: 'Nidhi Company' },
  { value: 'producer', label: 'Producer Company' },
  { value: 'not_sure', label: "Not Sure — Help Me Decide" },
];

// ─── Incorporation Modal (srv-2) ──────────────────────────────────────────────
function IncorporationModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [companyName, setCompanyName] = useState('');
  const [directors, setDirectors] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [incType, setIncType] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center',
    paddingRight: 36,
  };

  if (submitted) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
      }} onClick={onClose}>
        <div style={{
          background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420, padding: 32,
          textAlign: 'center',
        }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
          <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 10px' }}>Application Submitted!</h3>
          <p style={{ fontSize: 15, color: '#536471', margin: '0 0 24px', lineHeight: 1.6 }}>
            We've received your incorporation request for <strong>{companyName || 'your company'}</strong>. Our team will contact you within <strong>24 hours</strong> to begin the process.
          </p>
          <button onClick={onClose} style={{
            padding: '14px 36px', borderRadius: 9999,
            background: '#0F1419', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Done</button>
        </div>
      </div>
    );
  }

  const handleSubmit = async () => {
    if (!companyName.trim()) { alert('Please enter the proposed company name.'); return; }
    if (!directors.trim() || isNaN(Number(directors)) || Number(directors) < 1) { alert('Please enter a valid number of directors.'); return; }
    if (!city.trim()) { alert('Please enter the city.'); return; }
    if (!state) { alert('Please select a state.'); return; }
    if (!pincode.trim() || pincode.length !== 6) { alert('Please enter a valid 6-digit pincode.'); return; }
    if (!incType) { alert('Please select an incorporation type.'); return; }
    try {
      await createServiceBooking('srv-2', {
        companyName: companyName.trim(),
        directors: Number(directors),
        city: city.trim(),
        state,
        pincode: pincode.trim(),
        incType,
      });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setSubmitted(true);
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Get Started — {service.name}</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>Free service · Only govt fees apply</p>
          </div>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471',
          }}>✕</button>
        </div>
        {/* Form */}
        <div style={{ padding: '16px 20px' }}>
          {/* Company Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Proposed Company Name
            </label>
            <input
              value={companyName}
              onChange={e => setCompanyName(e.target.value)}
              placeholder="e.g. Lokips Technologies"
              style={inputStyle}
            />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>MCA will verify availability during filing</p>
          </div>
          {/* Number of Directors */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Number of Directors
            </label>
            <input
              value={directors}
              onChange={e => setDirectors(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 2"
              type="number"
              min="1"
              style={inputStyle}
            />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>Minimum 2 for Pvt Ltd, 1 for OPC</p>
          </div>
          {/* City */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              City
            </label>
            <input
              value={city}
              onChange={e => setCity(e.target.value)}
              placeholder="e.g. Bengaluru"
              style={inputStyle}
            />
          </div>
          {/* State */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              State / Union Territory
            </label>
            <div style={{ position: 'relative' }}>
              <select
                value={state}
                onChange={e => setState(e.target.value)}
                style={selectStyle}
              >
                <option value="">Select state or union territory</option>
                {INDIA_STATES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          {/* Pincode */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Pincode
            </label>
            <input
              value={pincode}
              onChange={e => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit pincode"
              type="text"
              maxLength={6}
              style={inputStyle}
            />
          </div>
          {/* Incorporation Type */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Incorporation Type
            </label>
            <div style={{ position: 'relative' }}>
              <select
                value={incType}
                onChange={e => setIncType(e.target.value)}
                style={selectStyle}
              >
                <option value="">Select incorporation type</option>
                {INCORPORATION_TYPES.map(t => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            {incType === 'not_sure' && (
              <p style={{ fontSize: 12, color: '#1D9BF0', margin: '6px 0 0', lineHeight: 1.5 }}>
                No problem! Our team will explain all options and help you choose the right one during the consultation.
              </p>
            )}
          </div>
          {/* Submit */}
          <button
            onClick={handleSubmit}
            style={{
              width: '100%', padding: 14, borderRadius: 9999,
              background: '#0F1419', color: '#FFFFFF',
              border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
            }}
          >
            Submit Application →
          </button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            Our team will contact you within 24 hours to begin the process
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Startup Consultation Modal (srv-3) ───────────────────────────────────────
function StartupConsultationModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [legalName, setLegalName] = useState('');
  const [industry, setIndustry] = useState('');
  const [directors, setDirectors] = useState('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState('Maharashtra');
  const [city, setCity] = useState('Mumbai');
  const [submitted, setSubmitted] = useState(false);
  const [showPayment, setShowPayment] = useState(false);

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center',
    paddingRight: 36,
  };

  if (submitted) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
      }} onClick={onClose}>
        <div style={{
          background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420, padding: 32,
          textAlign: 'center',
        }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
          <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 10px' }}>Booking Confirmed!</h3>
          <p style={{ fontSize: 15, color: '#536471', margin: '0 0 24px', lineHeight: 1.6 }}>
            We've received your booking for <strong>{service.name}</strong>. An advisor will reach out within <strong>48 hours</strong> to schedule your session.
          </p>
          <button onClick={onClose} style={{
            padding: '14px 36px', borderRadius: 9999,
            background: '#0F1419', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Done</button>
        </div>
      </div>
    );
  }

  if (showPayment) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
      }} onClick={onClose}>
        <div style={{
          background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420,
          maxHeight: '90vh', overflow: 'auto',
        }} onClick={e => e.stopPropagation()}>
          <div style={{
            padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <button onClick={() => setShowPayment(false)} style={{
              background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#0F1419',
            }}>←</button>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Complete Payment</h3>
            <button onClick={onClose} style={{
              background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471',
            }}>✕</button>
          </div>
          <div style={{ padding: '20px 20px 12px' }}>
            <div style={{ background: '#F7F9FA', borderRadius: 14, padding: '16px 18px', marginBottom: 20 }}>
              <p style={{ fontSize: 13, color: '#536471', margin: '0 0 6px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Order Summary</p>
              <p style={{ fontSize: 16, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{service.name}</p>
              <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>1:1 session with a startup advisor</p>
              <div style={{ borderTop: '1px solid #EFF3F4', marginTop: 12, paddingTop: 12, display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 15, color: '#0F1419', fontWeight: 600 }}>Total</span>
                <span style={{ fontSize: 18, fontWeight: 800, color: '#0F1419' }}>₹{service.price.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <p style={{ fontSize: 13, color: '#536471', margin: '0 0 14px', fontWeight: 600 }}>Select Payment Method</p>
            {[
              { icon: '📱', label: 'UPI (GPay, PhonePe, Paytm)' },
              { icon: '💳', label: 'Credit / Debit Card' },
              { icon: '🏦', label: 'Net Banking' },
            ].map((method, i) => (
              <div key={i} style={{
                padding: '14px 16px', borderRadius: 12, marginBottom: 8,
                border: '1px solid #EFF3F4', background: '#FFFFFF',
                display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer',
              }} onClick={() => setSubmitted(true)}>
                <span style={{ fontSize: 22 }}>{method.icon}</span>
                <span style={{ fontSize: 14, fontWeight: 500, color: '#0F1419' }}>{method.label}</span>
                <span style={{ marginLeft: 'auto', color: '#CFD9DE', fontSize: 16 }}>›</span>
              </div>
            ))}
          </div>
          <div style={{ padding: '4px 20px 24px' }}>
            <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: 0 }}>
              🔒 Payments are secure and encrypted.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async () => {
    if (!legalName.trim()) { alert('Please enter the startup legal name.'); return; }
    if (!industry) { alert('Please select an industry.'); return; }
    if (!directors.trim() || isNaN(Number(directors)) || Number(directors) < 1) { alert('Please enter a valid number of directors.'); return; }
    if (!description.trim()) { alert('Please provide a brief description of your startup.'); return; }
    if (!city.trim()) { alert('Please enter the city.'); return; }
    try {
      await createServiceBooking('srv-3', {
        legalName: legalName.trim(),
        industry,
        directors: Number(directors),
        description: description.trim(),
        state,
        city: city.trim(),
      });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setShowPayment(true);
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Book {service.name}</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>₹{service.price.toLocaleString('en-IN')} {service.priceNote || 'per session'}</p>
          </div>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471',
          }}>✕</button>
        </div>
        {/* Form */}
        <div style={{ padding: '16px 20px' }}>
          {/* Legal Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Startup Legal Name
            </label>
            <input
              value={legalName}
              onChange={e => setLegalName(e.target.value)}
              placeholder="e.g. Acme Technologies Private Limited"
              style={inputStyle}
            />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>As registered or planned to be registered</p>
          </div>
          {/* Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Industry
            </label>
            <div style={{ position: 'relative' }}>
              <select value={industry} onChange={e => setIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select your industry</option>
                {STARTUP_INDUSTRIES.map(ind => (
                  <option key={ind} value={ind}>{ind}</option>
                ))}
              </select>
            </div>
          </div>
          {/* Number of Directors */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Number of Directors / Founders
            </label>
            <input
              value={directors}
              onChange={e => setDirectors(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 2"
              type="number"
              min="1"
              style={inputStyle}
            />
          </div>
          {/* Startup Description */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Startup Description
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Briefly describe what your startup does, your current stage, and what you need help with..."
              rows={4}
              style={{ ...inputStyle, resize: 'none', lineHeight: 1.5 }}
            />
          </div>
          {/* State */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              State / Union Territory
            </label>
            <div style={{ position: 'relative' }}>
              <select value={state} onChange={e => setState(e.target.value)} style={selectStyle}>
                {INDIA_STATES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          {/* City */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              City
            </label>
            <input
              value={city}
              onChange={e => setCity(e.target.value)}
              placeholder="Mumbai"
              style={inputStyle}
            />
          </div>
          {/* Submit */}
          <button
            onClick={handleSubmit}
            style={{
              width: '100%', padding: 14, borderRadius: 9999,
              background: '#0F1419', color: '#FFFFFF',
              border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
            }}
          >
            Submit & Pay ₹{service.price.toLocaleString('en-IN')} →
          </button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            🔒 Secure payment • Session scheduled within 48 hours after payment
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Shared payment screen used by pitch / interview modals ──────────────────
function SharedPaymentScreen({
  service, onBack, onClose, onPaid,
}: { service: Service; onBack: () => void; onClose: () => void; onPaid: () => void }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420,
        maxHeight: '90vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <button onClick={onBack} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#0F1419' }}>←</button>
          <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Complete Payment</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '20px 20px 12px' }}>
          <div style={{ background: '#F7F9FA', borderRadius: 14, padding: '16px 18px', marginBottom: 20 }}>
            <p style={{ fontSize: 13, color: '#536471', margin: '0 0 6px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Order Summary</p>
            <p style={{ fontSize: 16, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{service.name}</p>
            <div style={{ borderTop: '1px solid #EFF3F4', marginTop: 12, paddingTop: 12, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 15, color: '#0F1419', fontWeight: 600 }}>Total</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#0F1419' }}>₹{service.price.toLocaleString('en-IN')}</span>
            </div>
          </div>
          <p style={{ fontSize: 13, color: '#536471', margin: '0 0 14px', fontWeight: 600 }}>Select Payment Method</p>
          {[
            { icon: '📱', label: 'UPI (GPay, PhonePe, Paytm)' },
            { icon: '💳', label: 'Credit / Debit Card' },
            { icon: '🏦', label: 'Net Banking' },
          ].map((method, i) => (
            <div key={i} style={{
              padding: '14px 16px', borderRadius: 12, marginBottom: 8,
              border: '1px solid #EFF3F4', background: '#FFFFFF',
              display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer',
            }} onClick={onPaid}>
              <span style={{ fontSize: 22 }}>{method.icon}</span>
              <span style={{ fontSize: 14, fontWeight: 500, color: '#0F1419' }}>{method.label}</span>
              <span style={{ marginLeft: 'auto', color: '#CFD9DE', fontSize: 16 }}>›</span>
            </div>
          ))}
        </div>
        <div style={{ padding: '4px 20px 24px' }}>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: 0 }}>🔒 Payments are secure and encrypted.</p>
        </div>
      </div>
    </div>
  );
}

function SharedConfirmScreen({ service, onClose, message }: { service: Service; onClose: () => void; message: string }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420, padding: 32, textAlign: 'center',
      }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
        <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 10px' }}>Booking Confirmed!</h3>
        <p style={{ fontSize: 15, color: '#536471', margin: '0 0 24px', lineHeight: 1.6 }}>{message}</p>
        <button onClick={onClose} style={{
          padding: '14px 36px', borderRadius: 9999, background: '#0F1419', color: '#FFFFFF',
          border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
        }}>Done</button>
      </div>
    </div>
  );
}

// ─── Mock Startup Pitch Modal (srv-5) ─────────────────────────────────────────
function MockPitchModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [legalName, setLegalName] = useState('');
  const [industry, setIndustry] = useState('');
  const [directors, setDirectors] = useState('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState('Maharashtra');
  const [city, setCity] = useState('Mumbai');
  const [pitchDeck, setPitchDeck] = useState<File | null>(null);
  const [step, setStep] = useState<'form' | 'payment' | 'done'>('form');

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
  };

  if (step === 'done') return <SharedConfirmScreen service={service} onClose={onClose} message={`We've received your booking for ${service.name}. An evaluator will reach out within 48 hours to schedule your mock session.`} />;
  if (step === 'payment') return <SharedPaymentScreen service={service} onBack={() => setStep('form')} onClose={onClose} onPaid={() => setStep('done')} />;

  const handleSubmit = async () => {
    if (!legalName.trim()) { alert('Please enter the startup legal name.'); return; }
    if (!industry) { alert('Please select an industry.'); return; }
    if (!directors.trim() || isNaN(Number(directors)) || Number(directors) < 1) { alert('Please enter a valid number of directors.'); return; }
    if (!description.trim()) { alert('Please provide a brief description of your startup.'); return; }
    if (!city.trim()) { alert('Please enter the city.'); return; }
    try {
      await createServiceBooking(service.id, { legalName, industry, directors: Number(directors), description, city });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setStep('payment');
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Book {service.name}</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>₹{service.price.toLocaleString('en-IN')} {service.priceNote || 'per session'}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Startup Legal Name</label>
            <input value={legalName} onChange={e => setLegalName(e.target.value)} placeholder="e.g. Acme Technologies Private Limited" style={inputStyle} />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>As registered or planned to be registered</p>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Industry</label>
            <div style={{ position: 'relative' }}>
              <select value={industry} onChange={e => setIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select your industry</option>
                {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Number of Directors / Founders</label>
            <input value={directors} onChange={e => setDirectors(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 2" type="number" min="1" style={inputStyle} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Startup Description</label>
            <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Briefly describe what your startup does, current stage, and what you need help with..." rows={4} style={{ ...inputStyle, resize: 'none', lineHeight: 1.5 }} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>State / Union Territory</label>
            <div style={{ position: 'relative' }}>
              <select value={state} onChange={e => setState(e.target.value)} style={selectStyle}>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>City</label>
            <input value={city} onChange={e => setCity(e.target.value)} placeholder="Mumbai" style={inputStyle} />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Pitch Deck <span style={{ color: '#536471', fontWeight: 400 }}>(PDF only)</span></label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
              borderRadius: 10, border: `2px dashed ${pitchDeck ? '#1D9BF0' : '#CFD9DE'}`,
              background: pitchDeck ? '#F0F9FF' : '#FAFAFA', cursor: 'pointer',
            }}>
              <input type="file" accept=".pdf" style={{ display: 'none' }} onChange={e => {
                const f = e.target.files?.[0];
                if (f && f.type !== 'application/pdf') { alert('Please upload a PDF file only.'); return; }
                setPitchDeck(f || null);
              }} />
              <span style={{ fontSize: 20 }}>{pitchDeck ? '📄' : '⬆️'}</span>
              <span style={{ fontSize: 13, color: pitchDeck ? '#1D9BF0' : '#536471' }}>
                {pitchDeck ? pitchDeck.name : 'Click to upload pitch deck (PDF)'}
              </span>
              {pitchDeck && <span style={{ marginLeft: 'auto', fontSize: 12, color: '#536471' }}>{(pitchDeck.size / 1024 / 1024).toFixed(1)} MB</span>}
            </label>
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>Max 20 MB • PDF format only</p>
          </div>
          <button onClick={handleSubmit} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#0F1419', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Submit & Pay ₹{service.price.toLocaleString('en-IN')} →</button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            🔒 Secure payment • Session scheduled within 48 hours after payment
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Pitch Your Project Modal (srv-7) — same form as MockPitch ────────────────
function PitchYourProjectModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [legalName, setLegalName] = useState('');
  const [industry, setIndustry] = useState('');
  const [directors, setDirectors] = useState('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState('Maharashtra');
  const [city, setCity] = useState('Mumbai');
  const [pitchDeck, setPitchDeck] = useState<File | null>(null);
  const [step, setStep] = useState<'form' | 'payment' | 'done'>('form');

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
  };

  if (step === 'done') return <SharedConfirmScreen service={service} onClose={onClose} message={`We've received your project pitch submission for ${service.name}. Our team will review your deck and reach out within 7 days with investor matches.`} />;
  if (step === 'payment') return <SharedPaymentScreen service={service} onBack={() => setStep('form')} onClose={onClose} onPaid={() => setStep('done')} />;

  const handleSubmit = async () => {
    if (!legalName.trim()) { alert('Please enter the startup legal name.'); return; }
    if (!industry) { alert('Please select an industry.'); return; }
    if (!directors.trim() || isNaN(Number(directors)) || Number(directors) < 1) { alert('Please enter a valid number of directors.'); return; }
    if (!description.trim()) { alert('Please provide a brief description of your startup.'); return; }
    if (!city.trim()) { alert('Please enter the city.'); return; }
    try {
      await createServiceBooking(service.id, { legalName, industry, directors: Number(directors), description, city });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setStep('payment');
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Submit Your Pitch</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>₹{service.price.toLocaleString('en-IN')} {service.priceNote || 'per pitch facilitation'}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Startup Legal Name</label>
            <input value={legalName} onChange={e => setLegalName(e.target.value)} placeholder="e.g. Acme Technologies Private Limited" style={inputStyle} />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>As registered or planned to be registered</p>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Industry</label>
            <div style={{ position: 'relative' }}>
              <select value={industry} onChange={e => setIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select your industry</option>
                {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Number of Directors / Founders</label>
            <input value={directors} onChange={e => setDirectors(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 2" type="number" min="1" style={inputStyle} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Startup Description</label>
            <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe your startup, traction so far, funding ask, and the type of investors you're looking for..." rows={4} style={{ ...inputStyle, resize: 'none', lineHeight: 1.5 }} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>State / Union Territory</label>
            <div style={{ position: 'relative' }}>
              <select value={state} onChange={e => setState(e.target.value)} style={selectStyle}>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>City</label>
            <input value={city} onChange={e => setCity(e.target.value)} placeholder="Mumbai" style={inputStyle} />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Pitch Deck <span style={{ color: '#536471', fontWeight: 400 }}>(PDF only)</span></label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
              borderRadius: 10, border: `2px dashed ${pitchDeck ? '#1D9BF0' : '#CFD9DE'}`,
              background: pitchDeck ? '#F0F9FF' : '#FAFAFA', cursor: 'pointer',
            }}>
              <input type="file" accept=".pdf" style={{ display: 'none' }} onChange={e => {
                const f = e.target.files?.[0];
                if (f && f.type !== 'application/pdf') { alert('Please upload a PDF file only.'); return; }
                setPitchDeck(f || null);
              }} />
              <span style={{ fontSize: 20 }}>{pitchDeck ? '📄' : '⬆️'}</span>
              <span style={{ fontSize: 13, color: pitchDeck ? '#1D9BF0' : '#536471' }}>
                {pitchDeck ? pitchDeck.name : 'Click to upload pitch deck (PDF)'}
              </span>
              {pitchDeck && <span style={{ marginLeft: 'auto', fontSize: 12, color: '#536471' }}>{(pitchDeck.size / 1024 / 1024).toFixed(1)} MB</span>}
            </label>
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>Max 20 MB • PDF format only</p>
          </div>
          <button onClick={handleSubmit} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#0F1419', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Submit & Pay ₹{service.price.toLocaleString('en-IN')} →</button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            🔒 Secure payment • Investor introductions start within 7 days after payment
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Job Types ────────────────────────────────────────────────────────────────
const JOB_TYPES = [
  'Full-Time (On-site)',
  'Full-Time (Hybrid)',
  'Full-Time (Remote)',
  'Part-Time',
  'Contract Based',
  'Freelance',
  'Internship',
  'Apprenticeship',
];

// ─── Day Before Interview Modal (srv-6) ───────────────────────────────────────
function DayBeforeInterviewModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [name, setName] = useState(currentUser.name || '');
  const [phone, setPhone] = useState((currentUser.phoneVerified && currentUser.phone) ? currentUser.phone : '');
  const [currentCompany, setCurrentCompany] = useState('');
  const [currentIndustry, setCurrentIndustry] = useState('');
  const [appliedCompany, setAppliedCompany] = useState('');
  const [appliedIndustry, setAppliedIndustry] = useState('');
  const [jobType, setJobType] = useState('');
  const [currentCtc, setCurrentCtc] = useState('');
  const [expectedCtc, setExpectedCtc] = useState('');
  const [resume, setResume] = useState<File | null>(null);
  const [step, setStep] = useState<'form' | 'payment' | 'done'>('form');

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
  };

  if (step === 'done') return <SharedConfirmScreen service={service} onClose={onClose} message={`We've received your booking for ${service.name}. A senior developer who knows your target company will reach out to confirm your session time.`} />;
  if (step === 'payment') return <SharedPaymentScreen service={service} onBack={() => setStep('form')} onClose={onClose} onPaid={() => setStep('done')} />;

  const handleSubmit = async () => {
    if (!name.trim()) { alert('Please enter your name.'); return; }
    if (!phone.trim()) { alert('Please enter your phone number.'); return; }
    if (!currentCompany.trim()) { alert('Please enter your current company.'); return; }
    if (!currentIndustry) { alert('Please select your current industry.'); return; }
    if (!appliedCompany.trim()) { alert('Please enter the company you applied to.'); return; }
    if (!appliedIndustry) { alert('Please select the applied company\'s industry.'); return; }
    if (!jobType) { alert('Please select a job type.'); return; }
    if (!currentCtc.trim()) { alert('Please enter your current CTC.'); return; }
    if (!expectedCtc.trim()) { alert('Please enter your expected CTC.'); return; }
    try {
      await createServiceBooking(service.id, { name, phone, currentCompany, currentIndustry, appliedCompany, appliedIndustry, jobType, currentCtc, expectedCtc });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setStep('payment');
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Book {service.name}</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>₹{service.price.toLocaleString('en-IN')} {service.priceNote || 'per session'}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Full Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" style={inputStyle} />
          </div>
          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Phone Number</label>
            <input value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile number" type="tel" style={inputStyle} />
          </div>
          {/* Section divider */}
          <p style={{ fontSize: 12, fontWeight: 700, color: '#536471', textTransform: 'uppercase', letterSpacing: 1, margin: '4px 0 12px', borderTop: '1px solid #EFF3F4', paddingTop: 12 }}>Current Position</p>
          {/* Current Company */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Current Company</label>
            <input value={currentCompany} onChange={e => setCurrentCompany(e.target.value)} placeholder="e.g. Infosys, Startup, Fresher" style={inputStyle} />
          </div>
          {/* Current Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Current Industry</label>
            <div style={{ position: 'relative' }}>
              <select value={currentIndustry} onChange={e => setCurrentIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select industry</option>
                {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
          </div>
          {/* Current CTC */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Current CTC</label>
            <input value={currentCtc} onChange={e => setCurrentCtc(e.target.value)} placeholder="e.g. ₹6 LPA or Fresher" style={inputStyle} />
          </div>
          {/* Section divider */}
          <p style={{ fontSize: 12, fontWeight: 700, color: '#536471', textTransform: 'uppercase', letterSpacing: 1, margin: '4px 0 12px', borderTop: '1px solid #EFF3F4', paddingTop: 12 }}>Applied Position</p>
          {/* Applied Company */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Company You Applied To</label>
            <input value={appliedCompany} onChange={e => setAppliedCompany(e.target.value)} placeholder="e.g. Google, Amazon, Razorpay" style={inputStyle} />
          </div>
          {/* Applied Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Applied Company Industry</label>
            <div style={{ position: 'relative' }}>
              <select value={appliedIndustry} onChange={e => setAppliedIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select industry</option>
                {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
          </div>
          {/* Job Type */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Job Type</label>
            <div style={{ position: 'relative' }}>
              <select value={jobType} onChange={e => setJobType(e.target.value)} style={selectStyle}>
                <option value="">Select job type</option>
                {JOB_TYPES.map(jt => <option key={jt} value={jt}>{jt}</option>)}
              </select>
            </div>
          </div>
          {/* Expected CTC */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Expected CTC</label>
            <input value={expectedCtc} onChange={e => setExpectedCtc(e.target.value)} placeholder="e.g. ₹12 LPA" style={inputStyle} />
          </div>
          {/* Resume Upload */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Resume <span style={{ color: '#536471', fontWeight: 400 }}>(PDF only)</span></label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
              borderRadius: 10, border: `2px dashed ${resume ? '#1D9BF0' : '#CFD9DE'}`,
              background: resume ? '#F0F9FF' : '#FAFAFA', cursor: 'pointer',
            }}>
              <input type="file" accept=".pdf" style={{ display: 'none' }} onChange={e => {
                const f = e.target.files?.[0];
                if (f && f.type !== 'application/pdf') { alert('Please upload a PDF file only.'); return; }
                setResume(f || null);
              }} />
              <span style={{ fontSize: 20 }}>{resume ? '📄' : '⬆️'}</span>
              <span style={{ fontSize: 13, color: resume ? '#1D9BF0' : '#536471' }}>
                {resume ? resume.name : 'Click to upload your resume (PDF)'}
              </span>
              {resume && <span style={{ marginLeft: 'auto', fontSize: 12, color: '#536471' }}>{(resume.size / 1024 / 1024).toFixed(1)} MB</span>}
            </label>
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>Max 10 MB • PDF format only</p>
          </div>
          <button onClick={handleSubmit} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#0F1419', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Submit & Pay ₹{service.price.toLocaleString('en-IN')} →</button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            🔒 Secure payment • Same-day session if booked before 2 PM
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── AI for Everyone — Career Paths & Streams ─────────────────────────────────
const CAREER_PATHS = [
  'Software Engineer / Developer',
  'Doctor / Medical Professional',
  'Lawyer / Legal Professional',
  'Architect / Civil Engineer',
  'Teacher / Educator',
  'Chartered Accountant / Finance',
  'Entrepreneur / Business Owner',
  'Graphic Designer / Creative',
  'Mechanical / Electrical Engineer',
  'Data Scientist / Analyst',
  'Marketing / Digital Marketing',
  'Journalist / Content Creator',
  'Pilot / Aerospace',
  'Nurse / Healthcare Worker',
  'Psychologist / Counsellor',
  'Fashion Designer',
  'Film / Media Professional',
  'Government / Civil Services (IAS/IPS/IFS)',
  'HR / Management',
  'Research Scientist',
  'Not sure yet — exploring options',
  'Other',
];

const STUDENT_STREAMS = [
  'Engineering (B.Tech / B.E.)',
  'Medical (MBBS / BDS / BAMS)',
  'Architecture',
  'Computer Science / IT',
  'Commerce (B.Com / CA / CS)',
  'Arts & Humanities',
  'Science (B.Sc)',
  'Law (LLB)',
  'Management (BBA / MBA)',
  'Pharmacy',
  'Education (B.Ed)',
  'Agriculture',
  'Design (Fashion / Graphic / Interior)',
  'Media & Journalism',
  'Aerospace / Aviation',
  'Fine Arts / Performing Arts',
  'Psychology',
  'Hotel Management / Hospitality',
  'Other',
];

// ─── Shared Application Success Popup ────────────────────────────────────────
function AiApplicationSuccessPopup({ onClose }: { onClose: () => void }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 3000, padding: 20,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 24, width: '100%', maxWidth: 380,
        padding: '36px 28px', textAlign: 'center',
      }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 56, marginBottom: 16 }}>🎉</div>
        <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 12px' }}>
          Application Submitted!
        </h3>
        <p style={{ fontSize: 15, color: '#536471', margin: '0 0 8px', lineHeight: 1.6 }}>
          Your application has been received successfully.
        </p>
        <p style={{ fontSize: 14, color: '#536471', margin: '0 0 28px', lineHeight: 1.6 }}>
          Our team will review your details and reach out within <strong>24–48 hours</strong> to get you started on your personalised AI learning journey.
        </p>
        <button
          onClick={onClose}
          style={{
            width: '100%', padding: '14px 28px', borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}
        >Great, Thanks!</button>
      </div>
    </div>
  );
}

// ─── AI Student Application Modal ────────────────────────────────────────────
function AiStudentModal({ onClose }: { onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const phoneVerified = currentUser.phoneVerified || currentUser.phone_verified || false;
  const [name, setName] = useState(currentUser.name || currentUser.displayName || '');
  const [phone, setPhone] = useState(phoneVerified ? (currentUser.phone || '') : '');
  const [academicLevel, setAcademicLevel] = useState('');
  const [schoolCollegeName, setSchoolCollegeName] = useState('');
  const [stateUT, setStateUT] = useState('Maharashtra');
  const [city, setCity] = useState('Mumbai');
  const [pincode, setPincode] = useState('400031');
  const [careerPath, setCareerPath] = useState('');
  const [customCareer, setCustomCareer] = useState('');
  const [stream, setStream] = useState('');
  const [customStream, setCustomStream] = useState('');
  const [wantsToBe, setWantsToBe] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
  };

  const isHighSchool = academicLevel === 'High School Student (Class 9–12)';
  const isCollegeOrAbove = ['Undergraduate (UG)', 'Postgraduate (PG)', 'Diploma / Polytechnic'].includes(academicLevel);

  const handleSubmit = async () => {
    if (!name.trim()) { alert('Please enter your name.'); return; }
    if (!phone.trim()) { alert('Please enter your phone number.'); return; }
    if (!academicLevel) { alert('Please select your academic level.'); return; }
    if (!schoolCollegeName.trim()) { alert('Please enter your school / college name.'); return; }
    if (!city.trim()) { alert('Please enter your city.'); return; }
    if (!pincode.trim()) { alert('Please enter your pincode.'); return; }
    if (isHighSchool && !careerPath) { alert('Please select your career path.'); return; }
    if (isCollegeOrAbove && !stream) { alert('Please select your stream.'); return; }
    try {
      await createServiceBooking('srv-4', { plan: 'student', name, phone, academicLevel, schoolCollegeName, city, pincode, careerPath, stream });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setShowSuccess(true);
  };

  if (showSuccess) return <AiApplicationSuccessPopup onClose={onClose} />;

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Student Application</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>AI for Everyone — Student Track</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Full Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" style={inputStyle} />
          </div>
          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Phone Number {phoneVerified && <span style={{ fontSize: 11, color: '#2E7D32', fontWeight: 400 }}>✓ auto-filled from profile</span>}
            </label>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 XXXXXXXXXX" type="tel" style={inputStyle} readOnly={phoneVerified} />
          </div>
          {/* Academic Level */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Academic Level</label>
            <div style={{ position: 'relative' }}>
              <select value={academicLevel} onChange={e => setAcademicLevel(e.target.value)} style={selectStyle}>
                <option value="">Select academic level</option>
                <option>High School Student (Class 9–12)</option>
                <option>Undergraduate (UG)</option>
                <option>Postgraduate (PG)</option>
                <option>Diploma / Polytechnic</option>
                <option>Doctoral (PhD)</option>
              </select>
            </div>
          </div>
          {/* School/College Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>School / College Name</label>
            <input value={schoolCollegeName} onChange={e => setSchoolCollegeName(e.target.value)} placeholder="e.g. St. Xavier's College" style={inputStyle} />
          </div>
          {/* State */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>State / Union Territory</label>
            <div style={{ position: 'relative' }}>
              <select value={stateUT} onChange={e => setStateUT(e.target.value)} style={selectStyle}>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          {/* City */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>City</label>
            <input value={city} onChange={e => setCity(e.target.value)} placeholder="Mumbai" style={inputStyle} />
          </div>
          {/* Pincode */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Pincode</label>
            <input value={pincode} onChange={e => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="400031" maxLength={6} style={inputStyle} />
          </div>
          {/* High School: Career Path */}
          {isHighSchool && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>What do you want to become?</label>
              <div style={{ position: 'relative' }}>
                <select value={careerPath} onChange={e => setCareerPath(e.target.value)} style={selectStyle}>
                  <option value="">Select career path</option>
                  {CAREER_PATHS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {careerPath === 'Other' && (
                <input value={customCareer} onChange={e => setCustomCareer(e.target.value)} placeholder="Tell us your career goal" style={{ ...inputStyle, marginTop: 8 }} />
              )}
            </div>
          )}
          {/* College/Graduate: Stream */}
          {isCollegeOrAbove && (
            <>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Stream / Course</label>
                <div style={{ position: 'relative' }}>
                  <select value={stream} onChange={e => setStream(e.target.value)} style={selectStyle}>
                    <option value="">Select your stream</option>
                    {STUDENT_STREAMS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                {stream === 'Other' && (
                  <input value={customStream} onChange={e => setCustomStream(e.target.value)} placeholder="Enter your stream" style={{ ...inputStyle, marginTop: 8 }} />
                )}
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>What do you want to become in life?</label>
                <input value={wantsToBe} onChange={e => setWantsToBe(e.target.value)} placeholder="e.g. AI researcher, Product Manager, Entrepreneur..." style={inputStyle} />
              </div>
            </>
          )}
          {/* Submit */}
          <button onClick={handleSubmit} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer', marginTop: 6,
          }}>Submit Application →</button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            No payment now • Our team will contact you within 24–48 hours
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── AI Working Professionals Application Modal ───────────────────────────────
function AiProfessionalModal({ onClose }: { onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const phoneVerified = currentUser.phoneVerified || currentUser.phone_verified || false;
  const [name, setName] = useState(currentUser.name || currentUser.displayName || '');
  const [phone, setPhone] = useState(phoneVerified ? (currentUser.phone || '') : '');
  const [industry, setIndustry] = useState('');
  const [stateUT, setStateUT] = useState('Maharashtra');
  const [city, setCity] = useState('Mumbai');
  const [pincode, setPincode] = useState('400031');
  const [workingAs, setWorkingAs] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
  };

  const handleSubmit = async () => {
    if (!name.trim()) { alert('Please enter your name.'); return; }
    if (!phone.trim()) { alert('Please enter your phone number.'); return; }
    if (!industry) { alert('Please select your industry.'); return; }
    if (!city.trim()) { alert('Please enter your city.'); return; }
    if (!pincode.trim()) { alert('Please enter your pincode.'); return; }
    if (!workingAs.trim()) { alert('Please enter your current role.'); return; }
    try {
      await createServiceBooking('srv-4', { plan: 'professional', name, phone, industry, city, pincode, workingAs });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setShowSuccess(true);
  };

  if (showSuccess) return <AiApplicationSuccessPopup onClose={onClose} />;

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Professional Application</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>AI for Everyone — Working Professionals Track</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Full Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" style={inputStyle} />
          </div>
          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Phone Number {phoneVerified && <span style={{ fontSize: 11, color: '#2E7D32', fontWeight: 400 }}>✓ auto-filled from profile</span>}
            </label>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 XXXXXXXXXX" type="tel" style={inputStyle} readOnly={phoneVerified} />
          </div>
          {/* Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Current Industry</label>
            <div style={{ position: 'relative' }}>
              <select value={industry} onChange={e => setIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select your industry</option>
                {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
          </div>
          {/* State */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>State / Union Territory</label>
            <div style={{ position: 'relative' }}>
              <select value={stateUT} onChange={e => setStateUT(e.target.value)} style={selectStyle}>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          {/* City */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>City</label>
            <input value={city} onChange={e => setCity(e.target.value)} placeholder="Mumbai" style={inputStyle} />
          </div>
          {/* Pincode */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Pincode</label>
            <input value={pincode} onChange={e => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="400031" maxLength={6} style={inputStyle} />
          </div>
          {/* Working As */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Working As</label>
            <input value={workingAs} onChange={e => setWorkingAs(e.target.value)} placeholder="Software Engineer" style={inputStyle} />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>Your current job title or role</p>
          </div>
          {/* Submit */}
          <button onClick={handleSubmit} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Submit Application →</button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            No payment now • Our team will contact you within 24–48 hours
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── AI Business Owners Application Modal ────────────────────────────────────
function AiBusinessModal({ onClose }: { onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const phoneVerified = currentUser.phoneVerified || currentUser.phone_verified || false;
  const [name, setName] = useState(currentUser.name || currentUser.displayName || '');
  const [phone, setPhone] = useState(phoneVerified ? (currentUser.phone || '') : '');
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('');
  const [stateUT, setStateUT] = useState('Maharashtra');
  const [city, setCity] = useState('Mumbai');
  const [pincode, setPincode] = useState('400031');
  const [teamSize, setTeamSize] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: 10,
    border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
    background: '#FFFFFF', outline: 'none',
  };
  const selectStyle: React.CSSProperties = {
    ...inputStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
  };

  const handleSubmit = async () => {
    if (!name.trim()) { alert('Please enter your name.'); return; }
    if (!phone.trim()) { alert('Please enter your phone number.'); return; }
    if (!businessName.trim()) { alert('Please enter your business name.'); return; }
    if (!industry) { alert('Please select your industry.'); return; }
    if (!city.trim()) { alert('Please enter your city.'); return; }
    if (!pincode.trim()) { alert('Please enter your pincode.'); return; }
    try {
      await createServiceBooking('srv-4', { plan: 'business', name, phone, businessName, industry, city, pincode, teamSize });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setShowSuccess(true);
  };

  if (showSuccess) return <AiApplicationSuccessPopup onClose={onClose} />;

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 440,
        maxHeight: '92vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Business Owner Application</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>AI for Everyone — Business Owners Track</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
        <div style={{ padding: '16px 20px' }}>
          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Your Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" style={inputStyle} />
          </div>
          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Phone Number {phoneVerified && <span style={{ fontSize: 11, color: '#2E7D32', fontWeight: 400 }}>✓ auto-filled from profile</span>}
            </label>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 XXXXXXXXXX" type="tel" style={inputStyle} readOnly={phoneVerified} />
          </div>
          {/* Business Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Business Name</label>
            <input value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="e.g. Sharma Traders Pvt Ltd" style={inputStyle} />
          </div>
          {/* Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Business Industry</label>
            <div style={{ position: 'relative' }}>
              <select value={industry} onChange={e => setIndustry(e.target.value)} style={selectStyle}>
                <option value="">Select your industry</option>
                {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </div>
          </div>
          {/* State */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>State / Union Territory</label>
            <div style={{ position: 'relative' }}>
              <select value={stateUT} onChange={e => setStateUT(e.target.value)} style={selectStyle}>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          {/* City */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>City</label>
            <input value={city} onChange={e => setCity(e.target.value)} placeholder="Mumbai" style={inputStyle} />
          </div>
          {/* Pincode */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Pincode</label>
            <input value={pincode} onChange={e => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="400031" maxLength={6} style={inputStyle} />
          </div>
          {/* Team Size */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>Team Size <span style={{ color: '#9CA3AF', fontWeight: 400 }}>(optional)</span></label>
            <div style={{ position: 'relative' }}>
              <select value={teamSize} onChange={e => setTeamSize(e.target.value)} style={selectStyle}>
                <option value="">Select team size</option>
                <option>Solo (just me)</option>
                <option>2–5 people</option>
                <option>6–15 people</option>
                <option>16–50 people</option>
                <option>50+ people</option>
              </select>
            </div>
          </div>
          {/* Submit */}
          <button onClick={handleSubmit} style={{
            width: '100%', padding: 14, borderRadius: 9999,
            background: '#1D9BF0', color: '#FFFFFF',
            border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
          }}>Submit Application →</button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            No payment now • Our team will contact you within 24–48 hours
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── AI for Everyone — Three-Section Panel (rendered inside ServiceDetailPage) ─
function AiForEveryoneSection() {
  const [activeTab, setActiveTab] = useState<'student' | 'professional' | 'business'>('student');
  const [openStudent, setOpenStudent] = useState(false);
  const [openProfessional, setOpenProfessional] = useState(false);
  const [openBusiness, setOpenBusiness] = useState(false);

  const sectionHeaderStyle = (color: string): React.CSSProperties => ({
    fontSize: 11, letterSpacing: 3, textTransform: 'uppercase',
    color, marginBottom: 12, fontWeight: 700, margin: '0 0 10px',
  });

  const applyBtnStyle: React.CSSProperties = {
    display: 'inline-block', padding: '12px 28px', borderRadius: 9999,
    background: '#1D9BF0', color: '#FFFFFF',
    border: 'none', fontSize: 14, fontWeight: 700,
    cursor: 'pointer', marginTop: 20, transition: 'background 0.2s',
  };

  const bulletStyle: React.CSSProperties = {
    fontSize: 14, color: '#0F1419', margin: '0 0 8px', lineHeight: 1.5,
    display: 'flex', alignItems: 'flex-start', gap: 8,
  };

  const tabs: { key: 'student' | 'professional' | 'business'; label: string; emoji: string; color: string }[] = [
    { key: 'student', label: 'For Students', emoji: '🎓', color: '#1D9BF0' },
    { key: 'professional', label: 'For Professionals', emoji: '💼', color: '#7C3AED' },
    { key: 'business', label: 'For Business', emoji: '🏢', color: '#059669' },
  ];

  return (
    <>
      {/* ── Tab Selector (horizontal scroll) ── */}
      <div style={{
        padding: '0 0 0 0',
        borderBottom: '1px solid #EFF3F4',
        position: 'sticky', top: 49, zIndex: 50,
        background: '#FFFFFF',
      }}>
        <div style={{
          display: 'flex',
          overflowX: 'auto',
          scrollbarWidth: 'none',
          WebkitOverflowScrolling: 'touch',
        }}>
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                flexShrink: 0,
                padding: '14px 20px',
                fontSize: 13, fontWeight: 700,
                border: 'none', background: 'none',
                cursor: 'pointer',
                color: activeTab === tab.key ? tab.color : '#536471',
                borderBottom: activeTab === tab.key ? `3px solid ${tab.color}` : '3px solid transparent',
                transition: 'all 0.2s',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.emoji} {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Section 1: For Students ── */}
      {activeTab === 'student' && (
      <div style={{ padding: '32px 20px', borderBottom: '1px solid #EFF3F4' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{
            width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
            background: '#EFF3F4', display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 20,
          }}>🎓</div>
          <div>
            <p style={sectionHeaderStyle('#1D9BF0')}>Track 1</p>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>For Students</h2>
          </div>
        </div>

        <p style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: '0 0 10px', lineHeight: 1.4 }}>
          AI will transform your career — whether you're in engineering, medicine, law, arts, or anything in between.
        </p>
        <p style={{ fontSize: 14, color: '#536471', lineHeight: 1.7, margin: '0 0 16px' }}>
          The job market is shifting faster than textbooks can keep up. By the time you graduate, AI will be the #1 skill that separates those who get hired from those who don't. It doesn't matter what you study — a doctor who uses AI diagnoses better, a lawyer who uses AI researches faster, a designer who uses AI creates more. <strong>The field doesn't matter. AI matters everywhere.</strong>
        </p>

        <div style={{ background: '#FFF9EC', borderRadius: 12, padding: '16px', marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#92400E', margin: '0 0 10px' }}>⚠️ What happens if you fall behind?</p>
          <p style={{ ...bulletStyle, color: '#92400E', margin: '0 0 6px' }}><span>•</span> Classmates who learn AI will get hired first — regardless of grades.</p>
          <p style={{ ...bulletStyle, color: '#92400E', margin: '0 0 6px' }}><span>•</span> Companies are already filtering candidates who can work with AI tools.</p>
          <p style={{ ...bulletStyle, color: '#92400E', margin: 0 }}><span>•</span> Those who adapt early will earn 2–5x more in the same field.</p>
        </div>

        <p style={{ fontSize: 14, fontWeight: 700, color: '#0F1419', margin: '0 0 10px' }}>How Lokips makes the difference:</p>
        {[
          'We don\'t teach generic AI — we teach AI relevant to YOUR career path',
          'Whether you\'re a future doctor, coder, or architect, we personalise your learning',
          'Hands-on, practical — not lectures and theory',
          'Our mentors are real professionals using AI in your chosen field daily',
          'Finish with a portfolio of actual AI-powered projects on your CV',
        ].map((point, i) => (
          <p key={i} style={bulletStyle}><span style={{ color: '#1D9BF0', fontWeight: 700, flexShrink: 0 }}>✓</span> {point}</p>
        ))}

        <p style={{ fontSize: 14, color: '#536471', lineHeight: 1.6, margin: '16px 0 0' }}>
          Students who apply AI in their career consistently outperform those who don't. Your future self will thank you for starting today. <strong>Don't be the last one in your batch to figure this out.</strong>
        </p>

        <div style={{ marginTop: 20 }}>
          <button
            onClick={() => setOpenStudent(true)}
            style={applyBtnStyle}
            onMouseEnter={e => (e.currentTarget.style.background = '#1A8CD8')}
            onMouseLeave={e => (e.currentTarget.style.background = '#1D9BF0')}
          >Apply as Student →</button>
          <p style={{ fontSize: 12, color: '#9CA3AF', margin: '8px 0 0' }}>Free to apply • No payment required now</p>
        </div>
      </div>
      )}

      {/* ── Section 2: For Working Professionals ── */}
      {activeTab === 'professional' && (
      <div style={{ padding: '32px 20px', borderBottom: '1px solid #EFF3F4' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{
            width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
            background: '#EFF3F4', display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 20,
          }}>💼</div>
          <div>
            <p style={sectionHeaderStyle('#7C3AED')}>Track 2</p>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>For Working Professionals</h2>
          </div>
        </div>

        <p style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: '0 0 10px', lineHeight: 1.4 }}>
          Spend 10 hours a week on tasks AI can do in 10 minutes. Work smarter, not harder.
        </p>
        <p style={{ fontSize: 14, color: '#536471', lineHeight: 1.7, margin: '0 0 16px' }}>
          Your job is more demanding than ever. Deadlines, meetings, reports, emails — and your company expects more with fewer resources. AI can silently handle your most time-consuming tasks, giving you hours back every day. The professionals who master AI first will get promoted faster, manage more with less stress, and become indispensable to their organisation.
        </p>

        <div style={{ background: '#F5F3FF', borderRadius: 12, padding: '16px', marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#4C1D95', margin: '0 0 10px' }}>💡 What AI can do for your workday:</p>
          {[
            'Draft emails, reports, and presentations in seconds',
            'Analyse data and generate insights without knowing Excel formulas',
            'Automate repetitive tasks that drain hours of your day',
            'Research any topic faster than any intern ever could',
            'Prepare for meetings, interviews, and pitches in minutes',
          ].map((point, i) => (
            <p key={i} style={{ ...bulletStyle, color: '#4C1D95', margin: '0 0 6px' }}><span>•</span> {point}</p>
          ))}
        </div>

        <p style={{ fontSize: 14, fontWeight: 700, color: '#0F1419', margin: '0 0 10px' }}>Why Lokips is different for professionals:</p>
        {[
          'We study YOUR industry and YOUR role before building your learning path',
          'No generic AI theory — only practical tools relevant to what you do daily',
          'Learn at your own pace — evenings, weekends, lunch breaks',
          'Our AI toolkit is curated for your specific corporate function',
          'You\'ll see results in your work from the very first week',
        ].map((point, i) => (
          <p key={i} style={bulletStyle}><span style={{ color: '#7C3AED', fontWeight: 700, flexShrink: 0 }}>✓</span> {point}</p>
        ))}

        <p style={{ fontSize: 14, color: '#536471', lineHeight: 1.6, margin: '16px 0 0' }}>
          The companies that don't adapt to AI will be disrupted. The professionals who don't adapt will be replaced. <strong>Be the person in your team who makes their colleagues ask, "How do you get so much done?"</strong>
        </p>

        <div style={{ marginTop: 20 }}>
          <button
            onClick={() => setOpenProfessional(true)}
            style={{ ...applyBtnStyle, background: '#7C3AED' }}
            onMouseEnter={e => (e.currentTarget.style.background = '#6D28D9')}
            onMouseLeave={e => (e.currentTarget.style.background = '#7C3AED')}
          >Apply as Professional →</button>
          <p style={{ fontSize: 12, color: '#9CA3AF', margin: '8px 0 0' }}>Free to apply • No payment required now</p>
        </div>
      </div>
      )}

      {/* ── Section 3: For Business Owners ── */}
      {activeTab === 'business' && (
      <div style={{ padding: '32px 20px', borderBottom: '1px solid #EFF3F4' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{
            width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
            background: '#EFF3F4', display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 20,
          }}>🏢</div>
          <div>
            <p style={sectionHeaderStyle('#059669')}>Track 3</p>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>For Business Owners</h2>
          </div>
        </div>

        <p style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', margin: '0 0 10px', lineHeight: 1.4 }}>
          AI can do what a 5-person team does — at the cost of a software subscription.
        </p>
        <p style={{ fontSize: 14, color: '#536471', lineHeight: 1.7, margin: '0 0 16px' }}>
          Running a business means you're constantly doing more with less. Marketing, customer support, operations, finance — there's always more to do than hours in the day. AI can transform every department of your business: automate customer queries, generate marketing content, analyse your sales data, streamline operations, and free you up to focus on growth. <strong>Businesses that adopt AI early will outpace competitors who don't.</strong>
        </p>

        <div style={{ background: '#ECFDF5', borderRadius: 12, padding: '16px', marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#065F46', margin: '0 0 10px' }}>🚀 What AI can transform in your business:</p>
          {[
            'Customer support — AI chatbots handle 80% of routine queries 24/7',
            'Marketing — generate ad copy, social posts, and email campaigns in minutes',
            'Sales — AI-powered lead scoring and personalised follow-ups',
            'Operations — automate invoicing, scheduling, and reporting',
            'Hiring — AI screens resumes and ranks candidates faster and better',
          ].map((point, i) => (
            <p key={i} style={{ ...bulletStyle, color: '#065F46', margin: '0 0 6px' }}><span>•</span> {point}</p>
          ))}
        </div>

        <p style={{ fontSize: 14, fontWeight: 700, color: '#0F1419', margin: '0 0 10px' }}>How Lokips personalises AI training for your business:</p>
        {[
          'We understand your business model, industry, and team before we begin',
          'We identify the 3–5 AI tools that will give you the biggest ROI immediately',
          'We train you and your team — not just give you a list of tools',
          'You get an AI implementation roadmap specific to your business',
          'Ongoing support as your business evolves and AI capabilities grow',
        ].map((point, i) => (
          <p key={i} style={bulletStyle}><span style={{ color: '#059669', fontWeight: 700, flexShrink: 0 }}>✓</span> {point}</p>
        ))}

        <p style={{ fontSize: 14, color: '#536471', lineHeight: 1.6, margin: '16px 0 0' }}>
          Every month you delay AI adoption is a month your AI-empowered competitors grow ahead of you. <strong>The businesses that win the next decade are the ones that start their AI journey today.</strong>
        </p>

        <div style={{ marginTop: 20 }}>
          <button
            onClick={() => setOpenBusiness(true)}
            style={{ ...applyBtnStyle, background: '#059669' }}
            onMouseEnter={e => (e.currentTarget.style.background = '#047857')}
            onMouseLeave={e => (e.currentTarget.style.background = '#059669')}
          >Apply as Business Owner →</button>
          <p style={{ fontSize: 12, color: '#9CA3AF', margin: '8px 0 0' }}>Free to apply • No payment required now</p>
        </div>
      </div>
      )}

      {/* Modals */}
      {openStudent && <AiStudentModal onClose={() => setOpenStudent(false)} />}
      {openProfessional && <AiProfessionalModal onClose={() => setOpenProfessional(false)} />}
      {openBusiness && <AiBusinessModal onClose={() => setOpenBusiness(false)} />}
    </>
  );
}

// ─── Booking Form Modal (Developer Consultation) ─────────────────────────────
function BookingModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const [name, setName] = useState(currentUser.name || '');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(
    (currentUser.phoneVerified && currentUser.phone) ? currentUser.phone : ''
  );
  const [issue, setIssue] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (submitted) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
      }} onClick={onClose}>
        <div style={{
          background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420, padding: 32,
          textAlign: 'center',
        }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
          <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 10px' }}>Booking Confirmed!</h3>
          <p style={{ fontSize: 15, color: '#536471', margin: '0 0 24px', lineHeight: 1.6 }}>
            We've received your booking for <strong>{service.name}</strong>. A senior developer will call you back within <strong>5 minutes</strong>.
          </p>
          <button
            onClick={onClose}
            style={{
              padding: '14px 36px', borderRadius: 9999,
              background: '#0F1419', color: '#FFFFFF',
              border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
            }}
          >Done</button>
        </div>
      </div>
    );
  }

  if (showPayment) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
      }} onClick={onClose}>
        <div style={{
          background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420,
          maxHeight: '90vh', overflow: 'auto',
        }} onClick={e => e.stopPropagation()}>
          {/* Header */}
          <div style={{
            padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <button onClick={() => setShowPayment(false)} style={{
              background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#0F1419',
            }}>←</button>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Complete Payment</h3>
            <button onClick={onClose} style={{
              background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471',
            }}>✕</button>
          </div>
          {/* Order summary */}
          <div style={{ padding: '20px 20px 12px' }}>
            <div style={{
              background: '#F7F9FA', borderRadius: 14, padding: '16px 18px', marginBottom: 20,
            }}>
              <p style={{ fontSize: 13, color: '#536471', margin: '0 0 6px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Order Summary</p>
              <p style={{ fontSize: 16, fontWeight: 800, color: '#0F1419', margin: '0 0 4px' }}>{service.name}</p>
              <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>Callback within 5 minutes • Screen-sharing session</p>
              <div style={{ borderTop: '1px solid #EFF3F4', marginTop: 12, paddingTop: 12, display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 15, color: '#0F1419', fontWeight: 600 }}>Total</span>
                <span style={{ fontSize: 18, fontWeight: 800, color: '#0F1419' }}>₹{service.price.toLocaleString('en-IN')}</span>
              </div>
            </div>
            {/* Payment methods */}
            <p style={{ fontSize: 13, color: '#536471', margin: '0 0 14px', fontWeight: 600 }}>Select Payment Method</p>
            {[
              { icon: '📱', label: 'UPI (GPay, PhonePe, Paytm)' },
              { icon: '💳', label: 'Credit / Debit Card' },
              { icon: '🏦', label: 'Net Banking' },
            ].map((method, i) => (
              <div key={i} style={{
                padding: '14px 16px', borderRadius: 12, marginBottom: 8,
                border: '1px solid #EFF3F4', background: '#FFFFFF',
                display: 'flex', alignItems: 'center', gap: 12,
                cursor: 'pointer',
              }}
                onClick={() => setSubmitted(true)}
              >
                <span style={{ fontSize: 22 }}>{method.icon}</span>
                <span style={{ fontSize: 14, fontWeight: 500, color: '#0F1419' }}>{method.label}</span>
                <span style={{ marginLeft: 'auto', color: '#CFD9DE', fontSize: 16 }}>›</span>
              </div>
            ))}
          </div>
          <div style={{ padding: '4px 20px 24px' }}>
            <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: 0 }}>
              🔒 Payments are secure and encrypted. You'll be notified once payment is confirmed.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async () => {
    if (!name.trim()) { alert('Please enter your name.'); return; }
    if (!email.trim()) { alert('Please enter your email.'); return; }
    if (!issue.trim()) { alert('Please briefly describe your issue.'); return; }
    try {
      await createServiceBooking(service.id, { name: name.trim(), email: email.trim(), phone: phone.trim(), issue: issue.trim() });
    } catch (e) {
      alert('Could not create booking: ' + (e as Error).message);
      return;
    }
    setShowPayment(true);
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420,
        maxHeight: '90vh', overflow: 'auto',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid #EFF3F4',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 800, margin: '0 0 2px' }}>Book {service.name}</h3>
            <p style={{ fontSize: 12, color: '#536471', margin: 0 }}>₹{service.price.toLocaleString('en-IN')} {service.priceNote || 'per session'}</p>
          </div>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471',
          }}>✕</button>
        </div>
        {/* Form */}
        <div style={{ padding: '16px 20px' }}>
          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Your Name
            </label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Full name"
              style={{
                width: '100%', padding: '11px 14px', borderRadius: 10,
                border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
            background: '#FFFFFF',
              }}
            />
          </div>
          {/* Email */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Email Address
            </label>
            <input
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com"
              type="email"
              style={{
                width: '100%', padding: '11px 14px', borderRadius: 10,
                border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
                background: '#FFFFFF',
              }}
            />
          </div>
          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Phone Number
            </label>
            <input
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="+91 XXXXXXXXXX"
              type="tel"
              style={{
                width: '100%', padding: '11px 14px', borderRadius: 10,
                border: '1px solid #CFD9DE', fontSize: 14, boxSizing: 'border-box',
              }}
            />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>We'll call you on this number within 5 minutes</p>
          </div>
          {/* Issue description */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#0F1419', display: 'block', marginBottom: 6 }}>
              Explain your issue briefly
            </label>
            <textarea
              value={issue}
              onChange={e => setIssue(e.target.value)}
              placeholder="e.g. My React app crashes with TypeError when fetching API data. Using React 18 + Node.js..."
              rows={4}
              style={{
                width: '100%', padding: '11px 14px', borderRadius: 10,
                border: '1px solid #CFD9DE', fontSize: 14,
                resize: 'none', boxSizing: 'border-box', lineHeight: 1.5,
              }}
            />
            <p style={{ fontSize: 11, color: '#9CA3AF', margin: '4px 0 0' }}>The more detail you share, the faster we solve it</p>
          </div>
          {/* Submit */}
          <button
            onClick={handleSubmit}
            style={{
              width: '100%', padding: 14, borderRadius: 9999,
              background: '#0F1419', color: '#FFFFFF',
              border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer',
            }}
          >
            Submit & Pay ₹{service.price.toLocaleString('en-IN')} →
          </button>
          <p style={{ fontSize: 11, color: '#9CA3AF', textAlign: 'center', margin: '10px 0 0' }}>
            🔒 Secure payment • Callback within 5 min after payment
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Service Card ─────────────────────────────────────────────────────────────
function ServiceCard({ service, onViewDetails, onBookNow }: { service: Service; onViewDetails: () => void; onBookNow: () => void }) {
  const [cardHover, setCardHover] = useState(false);
  const [viewHover, setViewHover] = useState(false);
  const [bookHover, setBookHover] = useState(false);

  return (
    <div
      onClick={onViewDetails}
      style={{
        padding: 16,
        borderBottom: '1px solid #EFF3F4',
        background: cardHover ? '#F7F9F9' : 'transparent',
        transition: 'background 0.2s',
        cursor: 'pointer',
      }}
      onMouseEnter={() => setCardHover(true)}
      onMouseLeave={() => setCardHover(false)}
    >
      {/* Name */}
      <div style={{ marginBottom: 10 }}>
        <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F1419', margin: 0 }}>{service.name}</h3>
      </div>

      {/* Short description — 3-line clamp */}
      <p style={{
        fontSize: 14, color: '#536471', lineHeight: 1.5, margin: '0 0 14px',
        display: '-webkit-box',
        WebkitLineClamp: 3,
        WebkitBoxOrient: 'vertical' as const,
        overflow: 'hidden',
      }}>
        {service.shortDesc}
      </p>

      {/* Price */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        {service.price === 0 ? (
          <span style={{
            padding: '3px 10px', borderRadius: 9999, fontSize: 12, fontWeight: 700,
            background: '#E8F5E9', color: '#2E7D32',
          }}>FREE</span>
        ) : (
          <span style={{ fontSize: 20, fontWeight: 800, color: '#0F1419' }}>
            ₹{service.price.toLocaleString('en-IN')}
          </span>
        )}
      </div>

      {/* Action buttons */}
      <div className="service-buttons" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button
          onClick={(e) => { e.stopPropagation(); onViewDetails(); }}
          style={{
            padding: '8px 20px', borderRadius: 9999, fontSize: 13, fontWeight: 600,
            background: viewHover ? '#F7F9F9' : '#FFFFFF',
            color: '#0F1419', border: '1px solid #CFD9DE',
            cursor: 'pointer', transition: 'all 0.2s',
          }}
          onMouseEnter={() => setViewHover(true)}
          onMouseLeave={() => setViewHover(false)}
        >View Details</button>

        {/* For srv-4: Apply Now goes to detail page; for others: Book Now triggers booking flow */}
        {service.id === 'srv-4' ? (
          <button
            onClick={(e) => { e.stopPropagation(); onViewDetails(); }}
            style={{
              padding: '8px 20px', borderRadius: 9999, fontSize: 13, fontWeight: 700,
              background: bookHover ? '#1A8CD8' : '#1D9BF0',
              color: '#FFFFFF', border: '1px solid #1D9BF0',
              cursor: 'pointer', transition: 'all 0.2s',
            }}
            onMouseEnter={() => setBookHover(true)}
            onMouseLeave={() => setBookHover(false)}
          >Apply Now →</button>
        ) : (
          <button
            onClick={(e) => { e.stopPropagation(); onBookNow(); }}
            style={{
              padding: '8px 20px', borderRadius: 9999, fontSize: 13, fontWeight: 700,
              background: bookHover ? '#1A8CD8' : '#1D9BF0',
              color: '#FFFFFF', border: '1px solid #1D9BF0',
              cursor: 'pointer', transition: 'all 0.2s',
            }}
            onMouseEnter={() => setBookHover(true)}
            onMouseLeave={() => setBookHover(false)}
          >
            {service.price === 0 ? 'Get Started →' : 'Book Now →'}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Service Detail Page (Marketing Style) ────────────────────────────────────
function ServiceDetailPage({ service, onBack }: { service: Service; onBack: () => void }) {
  return (
    <div style={{ maxWidth: 600, margin: '0 auto', paddingBottom: 100 }}>
      <SEO title={`${service.name} — Lokips Services`} description={service.shortDesc} />

      {/* ===== STICKY HEADER ===== */}
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid #EFF3F4',
        display: 'flex', alignItems: 'center', gap: 12,
        position: 'sticky', top: 0,
        background: 'rgba(255,255,255,0.92)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        zIndex: 100,
      }}>
        <button
          onClick={onBack}
          style={{
            background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer',
            color: '#0F1419', width: 36, height: 36, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'background 0.2s',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#E7E7E8')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >←</button>
        <span style={{ fontSize: 15, fontWeight: 700, color: '#0F1419' }}>{service.name}</span>
      </div>

      {/* ===== HERO SECTION ===== */}
      <div style={{
        padding: '40px 20px 32px',
        borderBottom: '1px solid #EFF3F4',
      }}>
        {/* Category pill */}
        <span style={{
          display: 'inline-block', padding: '4px 12px', borderRadius: 9999,
          background: '#EFF3F4', color: '#536471', fontSize: 12, fontWeight: 500,
          marginBottom: 12,
        }}>{service.category}</span>

        {/* Service name */}
        <h1 style={{
          fontSize: 28, fontWeight: 800, color: '#0F1419',
          lineHeight: 1.2, margin: '0 0 8px', letterSpacing: -0.5,
        }}>{service.name}</h1>

        {/* Tagline */}
        <p style={{
          fontSize: 16, color: '#536471', lineHeight: 1.5, margin: '0 0 20px',
        }}>{service.tagline}</p>

        {/* Price + Response time */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          {service.price === 0 ? (
            <span style={{ fontSize: 32, fontWeight: 800, color: '#2E7D32' }}>FREE</span>
          ) : (
            <span style={{ fontSize: 32, fontWeight: 800, color: '#0F1419' }}>
              ₹{service.price.toLocaleString('en-IN')}
            </span>
          )}
          {service.responseTime && (
            <span style={{
              fontSize: 13, color: '#536471',
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '6px 12px', background: '#F7F9FA', borderRadius: 8,
            }}>{service.responseTime}</span>
          )}
        </div>
      </div>

      {/* ===== THE PROBLEM — Dark block (not for srv-4) ===== */}
      {service.id !== 'srv-4' && service.problemText && (
        <div style={{
          margin: 0, padding: '28px 20px',
          background: '#0F1419', color: '#FFFFFF',
        }}>
          <p style={{
            fontSize: 11, letterSpacing: 3, textTransform: 'uppercase',
            color: '#9CA3AF', marginBottom: 12, fontWeight: 500, margin: '0 0 12px',
          }}>The Problem</p>
          <p style={{
            fontSize: 18, fontWeight: 700, lineHeight: 1.5, margin: 0,
          }}>{service.problemText}</p>
        </div>
      )}

      {/* ===== THE SOLUTION (not for srv-4) ===== */}
      {service.id !== 'srv-4' && service.solutionText && (
        <div style={{
          padding: '28px 20px',
          borderBottom: '1px solid #EFF3F4',
        }}>
          <p style={{
            fontSize: 11, letterSpacing: 3, textTransform: 'uppercase',
            color: '#536471', marginBottom: 12, fontWeight: 500, margin: '0 0 12px',
          }}>How Lokips Solves It</p>
          <p style={{
            fontSize: 16, color: '#0F1419', lineHeight: 1.7, margin: 0,
          }}>{service.solutionText}</p>
        </div>
      )}

      {/* ===== STATS ROW — Big numbers (not for srv-4) ===== */}
      {service.id !== 'srv-4' && service.stats && service.stats.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${service.stats.length}, 1fr)`,
          borderBottom: '1px solid #EFF3F4',
        }}>
          {service.stats.map((stat, i) => (
            <div key={i} style={{
              padding: '24px 16px', textAlign: 'center',
              borderRight: i < (service.stats?.length ?? 0) - 1 ? '1px solid #EFF3F4' : 'none',
            }}>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#0F1419', lineHeight: 1 }}>
                {stat.value}
              </div>
              <div style={{ fontSize: 12, color: '#536471', marginTop: 4 }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ===== WHAT'S INCLUDED — Visual checklist ===== */}
      {service.includes && service.includes.length > 0 && (
        <div style={{ padding: '28px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{
            fontSize: 11, letterSpacing: 3, textTransform: 'uppercase',
            color: '#536471', marginBottom: 20, fontWeight: 500, margin: '0 0 20px',
          }}>What's Included</p>
          {service.includes.map((item, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'flex-start', gap: 12,
              padding: '12px 0',
              borderBottom: i < service.includes.length - 1 ? '1px solid #F7F9FA' : 'none',
            }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                background: '#F0FFF4', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, color: '#2E7D32', fontWeight: 700,
              }}>✓</div>
              <p style={{ fontSize: 14, color: '#0F1419', margin: 0, lineHeight: 1.5, paddingTop: 4 }}>
                {item}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* ===== COMPARISON BLOCK — Others vs Lokips (not for srv-4) ===== */}
      {service.id !== 'srv-4' && service.comparison && (
        <div style={{ padding: '28px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{
            fontSize: 11, letterSpacing: 3, textTransform: 'uppercase',
            color: '#536471', marginBottom: 20, fontWeight: 500, margin: '0 0 20px',
          }}>Why Lokips?</p>
          <div className="comparison-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            {/* Others column */}
            <div style={{
              background: '#FFF5F5', padding: '20px 16px', borderRadius: '12px 0 0 12px',
            }}>
              <p style={{
                fontSize: 12, fontWeight: 700, color: '#DC2626',
                textTransform: 'uppercase', letterSpacing: 1, margin: '0 0 14px',
              }}>❌ Others</p>
              {service.comparison.others.map((item, i) => (
                <p key={i} style={{
                  fontSize: 13, color: '#7F1D1D', margin: '0 0 8px', lineHeight: 1.4,
                  display: 'flex', alignItems: 'flex-start', gap: 6,
                }}>
                  <span style={{ flexShrink: 0 }}>•</span> {item}
                </p>
              ))}
            </div>
            {/* Lokips column */}
            <div style={{
              background: '#F0FFF4', padding: '20px 16px', borderRadius: '0 12px 12px 0',
            }}>
              <p style={{
                fontSize: 12, fontWeight: 700, color: '#2E7D32',
                textTransform: 'uppercase', letterSpacing: 1, margin: '0 0 14px',
              }}>✓ Lokips</p>
              {service.comparison.lokips.map((item, i) => (
                <p key={i} style={{
                  fontSize: 13, color: '#14532D', margin: '0 0 8px', lineHeight: 1.4,
                  display: 'flex', alignItems: 'flex-start', gap: 6,
                }}>
                  <span style={{ flexShrink: 0 }}>•</span> {item}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===== HOW IT WORKS — Numbered steps (not for srv-4) ===== */}
      {service.id !== 'srv-4' && service.steps && service.steps.length > 0 && (
        <div style={{ padding: '28px 20px', borderBottom: '1px solid #EFF3F4' }}>
          <p style={{
            fontSize: 11, letterSpacing: 3, textTransform: 'uppercase',
            color: '#536471', marginBottom: 20, fontWeight: 500, margin: '0 0 20px',
          }}>How It Works</p>
          {service.steps.map((step, i) => (
            <div key={i} style={{
              display: 'flex', gap: 14,
              marginBottom: i < (service.steps?.length ?? 0) - 1 ? 20 : 0,
            }}>
              {/* Number circle */}
              <div style={{
                width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                background: '#0F1419', color: '#FFFFFF',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 14, fontWeight: 700,
              }}>{i + 1}</div>
              {/* Text */}
              <div style={{ paddingTop: 6 }}>
                <p style={{ fontSize: 15, fontWeight: 700, color: '#0F1419', margin: '0 0 4px' }}>{step.title}</p>
                <p style={{ fontSize: 13, color: '#536471', margin: 0, lineHeight: 1.5 }}>{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ===== AI FOR EVERYONE — Three Audience Sections (srv-4 only) ===== */}
      {service.id === 'srv-4' && <AiForEveryoneSection />}

      {/* ===== TRUST SIGNALS (not for srv-4) ===== */}
      {service.id !== 'srv-4' && (
        <div style={{
          padding: '20px',
          display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap',
          borderBottom: '1px solid #EFF3F4',
        }}>
          {['🔒 Secure Payment', '💬 24hr Support', '⭐ 4.8/5 Rating'].map((signal, i) => (
            <span key={i} style={{
              fontSize: 12, color: '#536471', padding: '6px 12px',
              background: '#F7F9FA', borderRadius: 8,
            }}>{signal}</span>
          ))}
        </div>
      )}

      {/* ===== STICKY BOTTOM CTA (not for srv-4) ===== */}
      {service.id !== 'srv-4' && <DetailStickyBookingCTA service={service} />}

      {/* Mobile styles */}
      <style>{`
        @media (max-width: 600px) {
          .comparison-grid {
            grid-template-columns: 1fr !important;
          }
          .comparison-grid > div:first-child {
            border-radius: 12px 12px 0 0 !important;
          }
          .comparison-grid > div:last-child {
            border-radius: 0 0 12px 12px !important;
          }
        }
      `}</style>
    </div>
  );
}

// ─── Detail Page sticky CTA — extracted to support its own booking modal state ─
function DetailStickyBookingCTA({ service }: { service: Service }) {
  const [showBooking, setShowBooking] = useState(false);
  const [showIncorporation, setShowIncorporation] = useState(false);
  const [showStartupConsultation, setShowStartupConsultation] = useState(false);
  const [showMockPitch, setShowMockPitch] = useState(false);
  const [showPitchProject, setShowPitchProject] = useState(false);
  const [showDayBeforeInterview, setShowDayBeforeInterview] = useState(false);
  const [showWebDev, setShowWebDev] = useState(false);
  const [showMobileApp, setShowMobileApp] = useState(false);

  const handleBookNow = () => {
    if (service.id === 'srv-1') {
      setShowBooking(true);
    } else if (service.id === 'srv-2') {
      setShowIncorporation(true);
    } else if (service.id === 'srv-3') {
      setShowStartupConsultation(true);
    } else if (service.id === 'srv-5') {
      setShowMockPitch(true);
    } else if (service.id === 'srv-6') {
      setShowDayBeforeInterview(true);
    } else if (service.id === 'srv-7') {
      setShowPitchProject(true);
    } else if (service.id === 'srv-8') {
      setShowWebDev(true);
    } else if (service.id === 'srv-9') {
      setShowMobileApp(true);
    } else {
      alert(
        service.price === 0
          ? `Starting ${service.name} — our team will contact you within 24 hours.`
          : `Booking ${service.name} — ₹${service.price.toLocaleString('en-IN')}. Payment gateway coming soon.`
      );
    }
  };
  return (
    <>
      <div style={{
        position: 'fixed', bottom: 0, left: 0, right: 0,
        background: 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        padding: '12px 20px',
        borderTop: '1px solid #EFF3F4',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        zIndex: 100,
      }}>
        <div>
          {service.price === 0 ? (
            <span style={{ fontSize: 22, fontWeight: 800, color: '#2E7D32' }}>FREE</span>
          ) : (
            <span style={{ fontSize: 22, fontWeight: 800, color: '#0F1419' }}>
              ₹{service.price.toLocaleString('en-IN')}
            </span>
          )}
          <p style={{ fontSize: 11, color: '#536471', margin: 0 }}>{service.priceNote || 'per session'}</p>
        </div>
        <button
          onClick={handleBookNow}
          style={{
            padding: '14px 32px', borderRadius: 9999,
            background: '#0F1419', color: '#FFFFFF', fontSize: 15,
            fontWeight: 700, border: 'none', cursor: 'pointer',
            transition: 'background 0.2s',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#2F3336')}
          onMouseLeave={(e) => (e.currentTarget.style.background = '#0F1419')}
        >
          {service.price === 0 ? 'Get Started →' : 'Book Now →'}
        </button>
      </div>
      {showBooking && service.id === 'srv-1' && (
        <BookingModal service={service} onClose={() => setShowBooking(false)} />
      )}
      {showIncorporation && service.id === 'srv-2' && (
        <IncorporationModal service={service} onClose={() => setShowIncorporation(false)} />
      )}
      {showStartupConsultation && service.id === 'srv-3' && (
        <StartupConsultationModal service={service} onClose={() => setShowStartupConsultation(false)} />
      )}
      {showMockPitch && service.id === 'srv-5' && (
        <MockPitchModal service={service} onClose={() => setShowMockPitch(false)} />
      )}
      {showDayBeforeInterview && service.id === 'srv-6' && (
        <DayBeforeInterviewModal service={service} onClose={() => setShowDayBeforeInterview(false)} />
      )}
      {showPitchProject && service.id === 'srv-7' && (
        <PitchYourProjectModal service={service} onClose={() => setShowPitchProject(false)} />
      )}
      {showWebDev && service.id === 'srv-8' && (
        <WebDevBookingModal service={service} onClose={() => setShowWebDev(false)} />
      )}
      {showMobileApp && service.id === 'srv-9' && (
        <MobileAppBookingModal service={service} onClose={() => setShowMobileApp(false)} />
      )}
    </>
  );
}

// ─── Shared form styles for web/mobile dev modals ────────────────────────────

// ─── Shared form styles ───────────────────────────────────────────────────────
const fStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', borderRadius: 10,
  border: '1.5px solid #EFF3F4', fontSize: 14, color: '#0F1419',
  background: '#FAFAFA', outline: 'none', boxSizing: 'border-box',
};
const fSelectStyle: React.CSSProperties = {
  ...fStyle, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23536471' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 36,
};
const fLabelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: '#0F1419', marginBottom: 5, display: 'block' };

// ─── Full Stack Web Dev Booking Modal (srv-8) ─────────────────────────────────
function WebDevBookingModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pages, setPages] = useState('');
  const [industry, setIndustry] = useState('');
  const [background, setBackground] = useState('');
  const [description, setDescription] = useState('');

  const canSubmit = name.trim() && phone.trim() && city.trim() && state && pages && industry && background && description.trim();

  const handleSubmit = async () => {
    if (!canSubmit) return;
    try {
      await createServiceBooking(service.id, { name, phone, city, state, pages, industry, background, description });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3000, padding: 16 }} onClick={onClose}>
        <div style={{ background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420, padding: 36, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 52, marginBottom: 14 }}>✅</div>
          <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 10px' }}>Request Submitted!</h3>
          <p style={{ fontSize: 15, color: '#536471', margin: '0 0 24px', lineHeight: 1.6 }}>
            Web application development service requested. Our team will contact you within 48 hours.
          </p>
          <button onClick={onClose} style={{ padding: '13px 36px', borderRadius: 9999, background: '#1D9BF0', color: '#FFFFFF', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Done</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3000, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 520, maxHeight: '92vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #EFF3F4', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 1 }}>
          <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0, color: '#0F1419' }}>🌐 Full Stack Web Development</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471', lineHeight: 1 }}>✕</button>
        </div>

        <div style={{ padding: '20px 22px 8px' }}>
          <p style={{ fontSize: 13, color: '#536471', margin: '0 0 20px', lineHeight: 1.5 }}>
            Tell us about your project. No payment required — we'll review your requirements and contact you with a detailed quote.
          </p>

          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Full Name *</label>
            <input style={fStyle} value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
          </div>

          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>
              Phone Number *
              {currentUser?.phone && <span style={{ fontWeight: 400, color: '#1D9BF0', marginLeft: 6, fontSize: 11 }}>✓ auto-filled from profile</span>}
            </label>
            <input style={fStyle} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 XXXXX XXXXX" />
          </div>

          {/* City & State row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div>
              <label style={fLabelStyle}>City *</label>
              <input style={fStyle} value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Mumbai" />
            </div>
            <div>
              <label style={fLabelStyle}>State / Union Territory *</label>
              <select style={fSelectStyle} value={state} onChange={e => setState(e.target.value)}>
                <option value="">Select state</option>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          {/* Number of pages */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Number of Pages / Screens *</label>
            <select style={fSelectStyle} value={pages} onChange={e => setPages(e.target.value)}>
              <option value="">Select approximate count</option>
              <option value="2">2 pages</option>
              <option value="4">4 pages</option>
              <option value="6">6 pages</option>
              <option value="8">8 pages</option>
              <option value="10+">10+ pages</option>
            </select>
          </div>

          {/* Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Industry *</label>
            <select style={fSelectStyle} value={industry} onChange={e => setIndustry(e.target.value)}>
              <option value="">Select your industry</option>
              {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
            </select>
          </div>

          {/* Background */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Your Background *</label>
            <div style={{ display: 'flex', gap: 10 }}>
              {['Tech', 'Non-Tech'].map(opt => (
                <button key={opt} onClick={() => setBackground(opt)} style={{
                  flex: 1, padding: '10px 0', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  border: `2px solid ${background === opt ? '#1D9BF0' : '#EFF3F4'}`,
                  background: background === opt ? '#E8F5FE' : '#FAFAFA',
                  color: background === opt ? '#1D9BF0' : '#536471',
                }}>{opt}</button>
              ))}
            </div>
          </div>

          {/* Describe what you want to build */}
          <div style={{ marginBottom: 6 }}>
            <label style={fLabelStyle}>Describe What You Want to Build * <span style={{ fontWeight: 400, color: '#536471' }}>({description.length}/500)</span></label>
            <textarea
              style={{ ...fStyle, minHeight: 110, resize: 'vertical' }}
              maxLength={500}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Briefly describe your project — features, goals, any tech preferences, design references, etc."
            />
          </div>

          {/* Disclaimer */}
          <p style={{ fontSize: 12, color: '#AAB8C2', textAlign: 'center', margin: '10px 0 18px', fontStyle: 'italic' }}>
            Actual time frame and cost may vary depending upon your needs.
          </p>

          {/* Submit */}
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            style={{
              width: '100%', padding: '14px 0', borderRadius: 9999,
              background: canSubmit ? '#1D9BF0' : '#AAB8C2',
              color: '#FFFFFF', border: 'none', fontSize: 15, fontWeight: 700,
              cursor: canSubmit ? 'pointer' : 'not-allowed', marginBottom: 20,
            }}
          >
            Submit Request
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Mobile App Dev Booking Modal (srv-9) ─────────────────────────────────────
function MobileAppBookingModal({ service, onClose }: { service: Service; onClose: () => void }) {
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pages, setPages] = useState('');
  const [industry, setIndustry] = useState('');
  const [background, setBackground] = useState('');
  const [hasWebsite, setHasWebsite] = useState('');
  const [description, setDescription] = useState('');

  const canSubmit = name.trim() && phone.trim() && city.trim() && state && pages && industry && background && hasWebsite && description.trim();

  const handleSubmit = async () => {
    if (!canSubmit) return;
    try {
      await createServiceBooking(service.id, { name, phone, city, state, pages, industry, background, hasWebsite, description });
    } catch (e) {
      alert('Could not submit: ' + (e as Error).message);
      return;
    }
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3000, padding: 16 }} onClick={onClose}>
        <div style={{ background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 420, padding: 36, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 52, marginBottom: 14 }}>✅</div>
          <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 10px' }}>Request Submitted!</h3>
          <p style={{ fontSize: 15, color: '#536471', margin: '0 0 24px', lineHeight: 1.6 }}>
            Mobile app development service request submitted. Our team will contact you within 48 hours.
          </p>
          <button onClick={onClose} style={{ padding: '13px 36px', borderRadius: 9999, background: '#1D9BF0', color: '#FFFFFF', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Done</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3000, padding: 16 }} onClick={onClose}>
      <div style={{ background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 520, maxHeight: '92vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #EFF3F4', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 1 }}>
          <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0, color: '#0F1419' }}>📱 Android / iOS Development</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#536471', lineHeight: 1 }}>✕</button>
        </div>

        <div style={{ padding: '20px 22px 8px' }}>
          <p style={{ fontSize: 13, color: '#536471', margin: '0 0 20px', lineHeight: 1.5 }}>
            Tell us about your app idea. No payment required — we'll review your requirements and contact you with a detailed quote.
          </p>

          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Full Name *</label>
            <input style={fStyle} value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
          </div>

          {/* Phone */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>
              Phone Number *
              {currentUser?.phone && <span style={{ fontWeight: 400, color: '#1D9BF0', marginLeft: 6, fontSize: 11 }}>✓ auto-filled from profile</span>}
            </label>
            <input style={fStyle} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 XXXXX XXXXX" />
          </div>

          {/* City & State */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div>
              <label style={fLabelStyle}>City *</label>
              <input style={fStyle} value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Bengaluru" />
            </div>
            <div>
              <label style={fLabelStyle}>State / Union Territory *</label>
              <select style={fSelectStyle} value={state} onChange={e => setState(e.target.value)}>
                <option value="">Select state</option>
                {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          {/* Number of screens */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Number of Screens / Sections *</label>
            <select style={fSelectStyle} value={pages} onChange={e => setPages(e.target.value)}>
              <option value="">Select approximate count</option>
              <option value="2">2 screens</option>
              <option value="4">4 screens</option>
              <option value="6">6 screens</option>
              <option value="8">8 screens</option>
              <option value="10+">10+ screens</option>
            </select>
          </div>

          {/* Industry */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Industry *</label>
            <select style={fSelectStyle} value={industry} onChange={e => setIndustry(e.target.value)}>
              <option value="">Select your industry</option>
              {STARTUP_INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
            </select>
          </div>

          {/* Background */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Your Background *</label>
            <div style={{ display: 'flex', gap: 10 }}>
              {['Tech', 'Non-Tech'].map(opt => (
                <button key={opt} onClick={() => setBackground(opt)} style={{
                  flex: 1, padding: '10px 0', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  border: `2px solid ${background === opt ? '#1D9BF0' : '#EFF3F4'}`,
                  background: background === opt ? '#E8F5FE' : '#FAFAFA',
                  color: background === opt ? '#1D9BF0' : '#536471',
                }}>{opt}</button>
              ))}
            </div>
          </div>

          {/* Do you have a website? */}
          <div style={{ marginBottom: 14 }}>
            <label style={fLabelStyle}>Do You Have an Existing Website? *</label>
            <select style={fSelectStyle} value={hasWebsite} onChange={e => setHasWebsite(e.target.value)}>
              <option value="">Select an option</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </div>

          {/* Describe the app */}
          <div style={{ marginBottom: 6 }}>
            <label style={fLabelStyle}>Describe What You Want to Build * <span style={{ fontWeight: 400, color: '#536471' }}>({description.length}/500)</span></label>
            <textarea
              style={{ ...fStyle, minHeight: 110, resize: 'vertical' }}
              maxLength={500}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Briefly describe your app — features, target audience, platforms, any design references, etc."
            />
          </div>

          {/* Disclaimer */}
          <p style={{ fontSize: 12, color: '#AAB8C2', textAlign: 'center', margin: '10px 0 18px', fontStyle: 'italic' }}>
            Actual time frame and cost may vary depending upon your needs.
          </p>

          {/* Submit */}
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            style={{
              width: '100%', padding: '14px 0', borderRadius: 9999,
              background: canSubmit ? '#1D9BF0' : '#AAB8C2',
              color: '#FFFFFF', border: 'none', fontSize: 15, fontWeight: 700,
              cursor: canSubmit ? 'pointer' : 'not-allowed', marginBottom: 20,
            }}
          >
            Submit Request
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Services Page ───────────────────────────────────────────────────────
export default function Services() {
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [bookingService, setBookingService] = useState<Service | null>(null);
  const navigate = useNavigate();

  const services = getServicesData();

  const [incorporationService, setIncorporationService] = useState<Service | null>(null);
  const [startupConsultationService, setStartupConsultationService] = useState<Service | null>(null);
  const [mockPitchService, setMockPitchService] = useState<Service | null>(null);
  const [pitchProjectService, setPitchProjectService] = useState<Service | null>(null);
  const [dayBeforeInterviewService, setDayBeforeInterviewService] = useState<Service | null>(null);
  const [webDevService, setWebDevService] = useState<Service | null>(null);
  const [mobileAppService, setMobileAppService] = useState<Service | null>(null);

  const handleBookNow = (service: Service) => {
    if (service.id === 'srv-4') {
      setSelectedService(service);
    } else if (service.id === 'srv-1') {
      setBookingService(service);
    } else if (service.id === 'srv-2') {
      setIncorporationService(service);
    } else if (service.id === 'srv-3') {
      setStartupConsultationService(service);
    } else if (service.id === 'srv-5') {
      setMockPitchService(service);
    } else if (service.id === 'srv-6') {
      setDayBeforeInterviewService(service);
    } else if (service.id === 'srv-7') {
      setPitchProjectService(service);
    } else if (service.id === 'srv-8') {
      setWebDevService(service);
    } else if (service.id === 'srv-9') {
      setMobileAppService(service);
    } else {
      alert(
        service.price === 0
          ? `Starting ${service.name} — our team will contact you within 24 hours.`
          : `Booking ${service.name} — ₹${service.price.toLocaleString('en-IN')}. Payment gateway coming soon.`
      );
    }
  };

  if (selectedService) {
    return <ServiceDetailPage service={selectedService} onBack={() => setSelectedService(null)} />;
  }

  return (
    <div style={{ maxWidth: 700, margin: '0 auto' }}>
      <SEO title="Services — Lokips" description="Expert services for developers and founders — consultation, development, courses, and more." />

      {/* Sticky header with back button */}
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid #EFF3F4',
        position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 10,
        display: 'flex', alignItems: 'center', gap: 12,
      }}>
        <button
          onClick={() => navigate(ROUTE_PATHS.SOCIAL)}
          style={{
            background: 'transparent', border: 'none', cursor: 'pointer',
            color: '#0F1419', width: 36, height: 36, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 20, flexShrink: 0, transition: 'background 0.2s',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = '#EFF3F4')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >←</button>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F1419', margin: 0 }}>Services</h2>
      </div>

      {/* All service cards — no filter */}
      {services.map(service => (
        <ServiceCard
          key={service.id}
          service={service}
          onViewDetails={() => setSelectedService(service)}
          onBookNow={() => handleBookNow(service)}
        />
      ))}

      {/* Booking modal for service cards list (Developer Consultation) */}
      {bookingService && (
        <BookingModal service={bookingService} onClose={() => setBookingService(null)} />
      )}
      {/* Incorporation modal */}
      {incorporationService && (
        <IncorporationModal service={incorporationService} onClose={() => setIncorporationService(null)} />
      )}
      {/* Startup Consultation modal */}
      {startupConsultationService && (
        <StartupConsultationModal service={startupConsultationService} onClose={() => setStartupConsultationService(null)} />
      )}
      {/* Mock Startup Pitch modal */}
      {mockPitchService && (
        <MockPitchModal service={mockPitchService} onClose={() => setMockPitchService(null)} />
      )}
      {/* Day Before Interview modal */}
      {dayBeforeInterviewService && (
        <DayBeforeInterviewModal service={dayBeforeInterviewService} onClose={() => setDayBeforeInterviewService(null)} />
      )}
      {/* Pitch Your Project modal */}
      {pitchProjectService && (
        <PitchYourProjectModal service={pitchProjectService} onClose={() => setPitchProjectService(null)} />
      )}
      {/* Full Stack Web Dev modal */}
      {webDevService && (
        <WebDevBookingModal service={webDevService} onClose={() => setWebDevService(null)} />
      )}
      {/* Mobile App Dev modal */}
      {mobileAppService && (
        <MobileAppBookingModal service={mobileAppService} onClose={() => setMobileAppService(null)} />
      )}

      {/* Mobile styles */}
      <style>{`
        @media (max-width: 768px) {
          .service-buttons {
            flex-direction: column !important;
            gap: 8px !important;
          }
          .service-buttons button {
            width: 100% !important;
            text-align: center !important;
            justify-content: center !important;
          }
        }
      `}</style>
    </div>
  );
}