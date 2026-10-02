import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

// Help Categories
const HELP_CATEGORIES = [
  { id: 'getting-started', icon: '🚀', label: 'Getting Started' },
  { id: 'account', icon: '👤', label: 'Account & Profile' },
  { id: 'feed', icon: '📱', label: 'Feed & Posts' },
  { id: 'tools', icon: '🔧', label: 'AI Tools & Publishing' },
  { id: 'opinions', icon: '💭', label: 'Opinions & L.Topics' },
  { id: 'messages', icon: '✉️', label: 'Messages' },
  { id: 'privacy', icon: '🔒', label: 'Privacy & Safety' },
  { id: 'billing', icon: '💰', label: 'Finance & Billing' },
];

// All FAQs
const ALL_FAQS = [
  // Getting Started
  { category: 'getting-started', question: 'What is Lokips?', answer: 'Lokips is a social + tech networking platform where you can micro-blog, upload AI tools, models, and projects, start L.Topics, and collaborate with developers and creators. Think of it as X.com meets GitHub meets Product Hunt.' },
  { category: 'getting-started', question: 'How do I create an account?', answer: 'Click "Sign Up" on the auth page. Enter your name, username, and password. Then complete the onboarding by selecting topics you\'re interested in and following some accounts. Your personalized feed will be ready immediately.' },
  { category: 'getting-started', question: 'How do I navigate the platform?', answer: 'Use the sidebar (desktop) or bottom navigation bar (mobile). The main sections are: Social (feed), Opinions (L.Topics), Web Network (AI tools marketplace), Messages (DMs), Profile, and more.' },
  { category: 'getting-started', question: 'Is Lokips free to use?', answer: 'Yes! Lokips is free to use. You can post, browse tools, share opinions, and message others at no cost. Some premium features may be introduced in the future.' },
  
  // Account & Profile
  { category: 'account', question: 'How do I edit my profile?', answer: 'Go to your Profile page and click "Edit Profile". You can change your display name, bio, profile picture, banner image, and other details.' },
  { category: 'account', question: 'How do I change my username?', answer: 'Go to Settings & Privacy → Account → Username → Edit. Your username must be unique and can contain letters, numbers, and underscores.' },
  { category: 'account', question: 'How do I change my password?', answer: 'Go to Settings & Privacy → Account → Password → Change. You\'ll need to enter your current password and then your new password twice.' },
  { category: 'account', question: 'How do I delete my account?', answer: 'Go to Settings & Privacy → Account → Delete your account, choose a reason, and confirm your password. Your account is permanently deleted after a 31-day grace period — you can cancel anytime before then by logging back in. To hide your account without a countdown, use Deactivate instead, which is reversible at any time.' },
  { category: 'account', question: 'How do I make my account private?', answer: 'Go to Settings & Privacy → Privacy & Safety → toggle "Private Account". When enabled, only approved followers can see your posts.' },
  
  // Feed & Posts
  { category: 'feed', question: 'How do I create a post?', answer: 'Click on the "What\'s going on?" composer at the top of your Social feed. Type your content, optionally add images, and click "Post". You can also create thread posts by clicking the thread icon.' },
  { category: 'feed', question: 'How do I use hashtags?', answer: 'Add # before a word in your post (e.g., #AI, #WebDev). Hashtags make your posts discoverable. Clicking a hashtag shows all posts with that tag.' },
  { category: 'feed', question: 'How does the feed algorithm work?', answer: 'Your feed is personalized based on: topics you selected during onboarding, accounts you follow, posts you\'ve liked and engaged with, and trending content on the platform.' },
  { category: 'feed', question: 'How do I save a post?', answer: 'Click the bookmark icon on any post. Saved posts appear in your Profile → Saved tab.' },
  { category: 'feed', question: 'How do I report a post?', answer: 'Click the ⋯ (three dots) menu on any post and select "Report post". Choose the reason and submit. Our team will review it.' },
  { category: 'feed', question: 'Can I pin a post to my profile?', answer: 'Yes! Click ⋯ on your own post and select "Pin to profile". The pinned post appears at the top of your profile for all visitors.' },
  { category: 'feed', question: 'What is fact-checking?', answer: 'Click ⋯ on any post and select "Request fact check". Our team reviews the post and may add a community note visible to all users — similar to X.com\'s Community Notes.' },
  
  // AI Tools & Publishing
  { category: 'tools', question: 'How do I publish an AI tool?', answer: 'Go to the Publish page from the sidebar. Fill in your tool\'s name, description, category, website URL, and upload a code library (.zip file). The platform will auto-detect the tech stack used.' },
  { category: 'tools', question: 'What file formats can I upload?', answer: 'You can upload .zip and .rar files as code libraries. The platform extracts and displays the file structure like GitHub, and auto-detects technologies used (React, Python, Node.js, etc.).' },
  { category: 'tools', question: 'How do I find AI tools?', answer: 'Go to Web Network from the sidebar. Browse by category, search by keyword, or use the voice/image search features. Featured tools appear at the top.' },
  { category: 'tools', question: 'How does the smart search work?', answer: 'The Web Network search understands natural language. Type tool names for instant results, or describe what you need (like "I need text to speech tools") and the platform finds matching tools.' },
  { category: 'tools', question: 'Can I monetize my tools?', answer: 'Yes! When publishing a tool, you can set a price and add your subscription URL. Users who click "Purchase" are redirected to your payment page.' },
  
  // Opinions & L.Topics
  { category: 'opinions', question: 'What is an L.Topic?', answer: 'An L.Topic is a question or prompt you put to the community. Your name is shown on it, and it appears on your profile under the L.Topics tab. Anyone can reply to it with an opinion.' },
  { category: 'opinions', question: 'How do I create an L.Topic?', answer: 'Go to Opinions and tap the + button. Topic names start with "L." and use letters and numbers only — L.diwali2026, for example. Add a short description, optionally pick a category, and it goes live immediately.' },
  { category: 'opinions', question: 'Are opinions anonymous?', answer: 'Your name, username and avatar are never attached to an opinion, and nobody — including the person who created the topic — can look up who wrote one. But opinions are not fully anonymous: each one shows your Opinion ID, which is the same every time you post. Anyone reading two of your opinions can tell they came from the same person, even across different topics. Keep that in mind if you write something that, combined with your other opinions, would identify you.' },
  { category: 'opinions', question: 'What is my Opinion ID?', answer: 'It\'s a permanent handle like "opinion7k2xq9" that Lokips generates for your account automatically — every account has one, including accounts created before the feature existed. It appears on every opinion you post. It is not shown on your profile and is not linked to your username anywhere.' },
  { category: 'opinions', question: 'Where can I see the opinions I\'ve written?', answer: 'Go to Opinions and open the "My Opinions" tab. Only you can see that list, and it shows your own Opinion ID at the top. Your opinions never appear on your profile.' },
  { category: 'opinions', question: 'Can I delete an opinion I wrote?', answer: 'Yes. Open "My Opinions" and delete it from there. Deleting is permanent.' },
  { category: 'opinions', question: 'What happened to Clubs?', answer: 'Clubs are no longer part of the Lokips website. The L.Topics tab on your profile has taken their place.' },
  
  // Messages
  { category: 'messages', question: 'How do I send a direct message?', answer: 'Go to Messages from the sidebar. Click the "+" button, search for a user, and start chatting. You can also start a DM from someone\'s profile page.' },
  { category: 'messages', question: 'Can I send images and files in messages?', answer: 'Yes! Click the "+" button in the chat input to attach photos, videos, documents, or share your location.' },
  { category: 'messages', question: 'How do I reply to a specific message?', answer: 'Double-tap (or long-press on mobile) on any message to reply to it. Your reply will show a reference to the original message.' },
  { category: 'messages', question: 'Can I control who messages me?', answer: 'Yes! Go to Settings & Privacy → Privacy & Safety → "Who can send you direct messages". Options: Everyone, People you follow, or Nobody.' },
  
  // Privacy & Safety
  { category: 'privacy', question: 'How do I block someone?', answer: 'Click ⋯ on their post → click their @username → select "Block". Blocked users can\'t see your profile or interact with your content.' },
  { category: 'privacy', question: 'How do I mute someone?', answer: 'Click ⋯ on their post → click their @username → select "Mute". Muted users\' posts won\'t appear in your feed, but they can still follow you.' },
  { category: 'privacy', question: 'How do I unblock or unmute someone?', answer: 'Go to Settings & Privacy → Blocked & Muted. You\'ll see lists of blocked and muted users with options to unblock/unmute.' },
  { category: 'privacy', question: 'How do I mute specific words?', answer: 'Go to Settings & Privacy → Content Preferences → Muted Words. Add any words you want to filter. Posts containing those words won\'t appear in your feed.' },
  { category: 'privacy', question: 'Is my data safe?', answer: 'Your data is stored locally on your device (localStorage). We do not send your data to external servers in the current version. When backend is connected, all data will be encrypted and stored securely.' },
  
  // Finance & Billing
  { category: 'billing', question: 'What is the Executive Room?', answer: 'The Executive Room is your financial hub on Lokips. It shows your earnings from tool sales, subscription revenue, and payment history. This feature is being expanded.' },
  { category: 'billing', question: 'How do I get paid for my tools?', answer: 'When users purchase your tools, payments go through your subscription URL. In the future, Lokips will offer integrated payment processing.' },
  { category: 'billing', question: 'Are there any platform fees?', answer: 'Currently there are no platform fees. When integrated payments launch, Lokips will take a small percentage to maintain the platform.' },
];

// Contact Form Modal Component
function ContactFormModal({ onClose, type }: { onClose: () => void; type: 'support' | 'bug' }) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit() {
    if (!subject.trim() || !message.trim()) return;
    
    // Save to localStorage for now
    const tickets = JSON.parse(localStorage.getItem('lokips_support_tickets') || '[]');
    tickets.push({
      id: 'ticket-' + Date.now(),
      type,
      subject: subject.trim(),
      message: message.trim(),
      userId: JSON.parse(localStorage.getItem('lokips_current_user') || '{}').id,
      status: 'open',
      createdAt: Date.now(),
    });
    localStorage.setItem('lokips_support_tickets', JSON.stringify(tickets));
    setSubmitted(true);
  }

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.5)', display: 'flex',
      alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16,
    }} onClick={onClose}>
      <div style={{
        background: '#FFFFFF', borderRadius: 16, padding: 24,
        width: '100%', maxWidth: 440,
      }} onClick={(e) => e.stopPropagation()}>
        {submitted ? (
          <div style={{ textAlign: 'center', padding: 20 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#0F1419' }}>
              {type === 'bug' ? 'Bug Report Submitted!' : 'Message Sent!'}
            </h3>
            <p style={{ fontSize: 14, color: '#536471', marginBottom: 16 }}>
              We'll review your {type === 'bug' ? 'report' : 'message'} and get back to you.
            </p>
            <button onClick={onClose} style={{
              padding: '10px 24px', borderRadius: 9999, background: '#1D9BF0',
              color: '#FFFFFF', fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer',
            }}>Done</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
                {type === 'bug' ? '🐛 Report a Bug' : '📧 Contact Support'}
              </h3>
              <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#536471' }}>✕</button>
            </div>
            
            <input
              type="text" placeholder="Subject" value={subject}
              onChange={(e) => setSubject(e.target.value)}
              style={{
                width: '100%', padding: '10px 14px', borderRadius: 8,
                border: '1px solid #CFD9DE', fontSize: 14, marginBottom: 12, outline: 'none',
              }}
            />
            
            <textarea
              placeholder={type === 'bug' ? 'Describe the bug — what happened, what you expected, steps to reproduce...' : 'How can we help you?'}
              value={message} onChange={(e) => setMessage(e.target.value)}
              rows={5}
              style={{
                width: '100%', padding: '10px 14px', borderRadius: 8,
                border: '1px solid #CFD9DE', fontSize: 14, resize: 'vertical',
                outline: 'none', lineHeight: 1.4,
              }}
            />
            
            <button onClick={handleSubmit} disabled={!subject.trim() || !message.trim()} style={{
              width: '100%', padding: 12, marginTop: 12, borderRadius: 9999,
              background: (subject.trim() && message.trim()) ? '#1D9BF0' : '#CFD9DE',
              color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none',
              cursor: (subject.trim() && message.trim()) ? 'pointer' : 'default',
            }}>
              Submit
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// Main Help Centre Component
export default function HelpCentre() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [showContactForm, setShowContactForm] = useState(false);
  const [showBugReport, setShowBugReport] = useState(false);

  // Search filter
  const filteredFaqs = searchQuery.trim()
    ? ALL_FAQS.filter(f => 
        f.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
        f.answer.toLowerCase().includes(searchQuery.toLowerCase()) ||
        f.category.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : activeCategory
      ? ALL_FAQS.filter(f => f.category === activeCategory)
      : ALL_FAQS;

  return (
    <div style={{ maxWidth: 700, margin: '0 auto', padding: '20px 16px' }}>
      
      {/* Header */}
      <h1 style={{ fontSize: 28, fontWeight: 800, color: '#0F1419', marginBottom: 4 }}>
        Help Centre
      </h1>
      <p style={{ fontSize: 15, color: '#536471', marginBottom: 20 }}>
        Find answers, get support, and learn how to use Lokips.
      </p>

      {/* Search */}
      <div style={{ position: 'relative', marginBottom: 24 }}>
        <span style={{
          position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)',
          color: '#536471', fontSize: 16, pointerEvents: 'none',
        }}>🔍</span>
        <input
          type="text"
          placeholder="Search for help..."
          value={searchQuery}
          onChange={(e) => { setSearchQuery(e.target.value); setActiveCategory(null); }}
          style={{
            width: '100%', padding: '12px 16px 12px 40px', borderRadius: 12,
            border: '1px solid #CFD9DE', fontSize: 15, outline: 'none',
            background: '#EFF3F4',
          }}
        />
      </div>

      {/* Category pills */}
      {!searchQuery && (
        <div style={{ marginBottom: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', marginBottom: 10 }}>
            Browse by Topic
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {HELP_CATEGORIES.map(cat => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(activeCategory === cat.id ? null : cat.id)}
                style={{
                  padding: '8px 16px', borderRadius: 9999, fontSize: 14, fontWeight: 500,
                  cursor: 'pointer', transition: 'all 0.15s',
                  background: activeCategory === cat.id ? '#1D9BF0' : '#FFFFFF',
                  color: activeCategory === cat.id ? '#FFFFFF' : '#0F1419',
                  border: `1px solid ${activeCategory === cat.id ? '#1D9BF0' : '#CFD9DE'}`,
                }}
              >
                {cat.icon} {cat.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search results count */}
      {searchQuery && (
        <p style={{ fontSize: 14, color: '#536471', marginBottom: 12 }}>
          {filteredFaqs.length} result{filteredFaqs.length !== 1 ? 's' : ''} for "{searchQuery}"
        </p>
      )}

      {/* FAQ list */}
      <div style={{ marginBottom: 32 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', marginBottom: 12 }}>
          {searchQuery ? 'Search Results' : activeCategory ? HELP_CATEGORIES.find(c => c.id === activeCategory)?.label : 'Frequently Asked Questions'}
        </h3>
        
        {filteredFaqs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 32 }}>
            <p style={{ fontSize: 15, color: '#536471' }}>No results found. Try different keywords.</p>
          </div>
        ) : (
          filteredFaqs.map((faq, i) => (
            <div key={i} style={{
              borderBottom: '1px solid #EFF3F4',
              overflow: 'hidden',
            }}>
              <button
                onClick={() => setExpandedFaq(expandedFaq === i ? null : i)}
                style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  width: '100%', padding: '14px 0', border: 'none',
                  background: 'transparent', cursor: 'pointer', textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 15, fontWeight: 600, color: '#0F1419', flex: 1, paddingRight: 12 }}>
                  {faq.question}
                </span>
                <span style={{
                  fontSize: 18, color: '#536471', flexShrink: 0,
                  transform: expandedFaq === i ? 'rotate(180deg)' : 'rotate(0)',
                  transition: 'transform 0.2s',
                }}>▾</span>
              </button>
              
              {expandedFaq === i && (
                <div style={{
                  padding: '0 0 14px', fontSize: 14, color: '#536471',
                  lineHeight: 1.6, animation: 'fadeIn 0.2s ease',
                }}>
                  {faq.answer}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Quick Links */}
      <div style={{ marginBottom: 32 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F1419', marginBottom: 12 }}>
          Quick Links
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          {[
            { icon: '📝', label: 'Community Guidelines', desc: 'Rules for posting and interacting', href: 'https://info.lokips.com' },
            { icon: '🔒', label: 'Privacy Policy', desc: 'How we handle your data', href: 'https://info.lokips.com' },
            { icon: '📋', label: 'Terms of Service', desc: 'Platform usage terms', href: 'https://info.lokips.com' },
            { icon: '🛡️', label: 'Safety Centre', desc: 'Reporting and blocking users', href: 'https://info.lokips.com' },
          ].map((link, i) => (
            <div key={i} style={{
              padding: 16, borderRadius: 12, border: '1px solid #EFF3F4',
              cursor: 'pointer', transition: 'border-color 0.15s',
            }}
            onClick={() => window.open(link.href, '_blank')}
            onMouseEnter={(e) => (e.currentTarget as HTMLDivElement).style.borderColor = '#1D9BF0'}
            onMouseLeave={(e) => (e.currentTarget as HTMLDivElement).style.borderColor = '#EFF3F4'}
            >
              <span style={{ fontSize: 24 }}>{link.icon}</span>
              <p style={{ fontSize: 15, fontWeight: 600, color: '#0F1419', margin: '8px 0 2px' }}>{link.label}</p>
              <p style={{ fontSize: 13, color: '#536471', margin: 0 }}>{link.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Contact Support */}
      <div style={{
        padding: 24, borderRadius: 12, background: '#F8FBFE',
        border: '1px solid #E1ECF4', textAlign: 'center',
      }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: '#0F1419', marginBottom: 4 }}>
          Still need help?
        </h3>
        <p style={{ fontSize: 14, color: '#536471', marginBottom: 16 }}>
          Our support team is here to assist you.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button onClick={() => navigate('/contact-support')} style={{
            padding: '10px 24px', borderRadius: 9999, background: '#1D9BF0',
            color: '#FFFFFF', fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer',
          }}>
            📧 Contact Support
          </button>
          <button onClick={() => setShowBugReport(true)} style={{
            padding: '10px 24px', borderRadius: 9999, background: '#FFFFFF',
            color: '#0F1419', fontSize: 14, fontWeight: 600, border: '1px solid #CFD9DE', cursor: 'pointer',
          }}>
            🐛 Report a Bug
          </button>
        </div>
      </div>

      {/* Contact Form Modal */}
      {showContactForm && (
        <ContactFormModal onClose={() => setShowContactForm(false)} type="support" />
      )}
      {showBugReport && (
        <ContactFormModal onClose={() => setShowBugReport(false)} type="bug" />
      )}
    </div>
  );
}
