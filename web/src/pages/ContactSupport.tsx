import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

type TicketType = 'general' | 'bug' | 'account' | 'billing' | 'business';

export default function ContactSupport() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { user } = useAuth();

  const isCompany = user?.type === 'company';
  const isPremium = (user as any)?.isPremium === true;
  const plan = (user as any)?.plan || '';
  const isPhoneEligible = isCompany || isPremium || plan === 'portfolio' || plan === 'bureaucrate';

  const [ticketType, setTicketType] = useState<TicketType>('general');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [callbackName, setCallbackName] = useState(user?.name || '');
  const [callbackPhone, setCallbackPhone] = useState('');
  const [callbackNote, setCallbackNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [callbackSubmitted, setCallbackSubmitted] = useState(false);
  const [activeSection, setActiveSection] = useState<'ticket' | 'callback'>('ticket');

  const ticketOptions: { value: TicketType; label: string; email: string }[] = [
    { value: 'general', label: t('support.type_general', 'General Support'), email: 'support@lokips.com' },
    { value: 'bug', label: t('support.type_bug', 'Report a Bug'), email: 'support@lokips.com' },
    { value: 'account', label: t('support.type_account', 'Account Issue'), email: 'support@lokips.com' },
    { value: 'billing', label: t('support.type_billing', 'Billing / Subscription'), email: 'support@lokips.com' },
    { value: 'business', label: t('support.type_business', 'Business Enquiry'), email: 'business@lokips.com' },
  ];

  const selectedOption = ticketOptions.find(o => o.value === ticketType)!;

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim() || !email.trim()) return;
    // In production this would POST to a backend / send email
    setSubmitted(true);
  };

  const handleSubmitCallback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!callbackName.trim() || !callbackPhone.trim()) return;
    setCallbackSubmitted(true);
  };

  const row: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    marginBottom: 20,
  };
  const label: React.CSSProperties = {
    fontSize: 14,
    fontWeight: 600,
    color: '#0F1419',
  };
  const input: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    fontSize: 14,
    color: '#0F1419',
    border: '1px solid #CFD9DE',
    borderRadius: 8,
    outline: 'none',
    boxSizing: 'border-box',
    background: '#FFFFFF',
  };
  const textarea: React.CSSProperties = {
    ...input,
    minHeight: 120,
    resize: 'vertical' as const,
    fontFamily: 'inherit',
  };
  const selectStyle: React.CSSProperties = {
    ...input,
    cursor: 'pointer',
    appearance: 'auto' as const,
  };
  const btnPrimary: React.CSSProperties = {
    padding: '10px 28px',
    borderRadius: 9999,
    background: '#0F1419',
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 600,
    border: 'none',
    cursor: 'pointer',
  };
  const btnSecondary: React.CSSProperties = {
    padding: '10px 28px',
    borderRadius: 9999,
    background: '#FFFFFF',
    color: '#0F1419',
    fontSize: 14,
    fontWeight: 600,
    border: '1px solid #CFD9DE',
    cursor: 'pointer',
  };
  const tabActive: React.CSSProperties = {
    padding: '10px 24px',
    borderRadius: 9999,
    background: '#0F1419',
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 600,
    border: 'none',
    cursor: 'pointer',
  };
  const tabInactive: React.CSSProperties = {
    padding: '10px 24px',
    borderRadius: 9999,
    background: '#FFFFFF',
    color: '#536471',
    fontSize: 14,
    fontWeight: 500,
    border: '1px solid #CFD9DE',
    cursor: 'pointer',
  };

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px', minHeight: '100vh' }}>

      {/* Back */}
      <button
        onClick={() => navigate(-1)}
        style={{ background: 'none', border: 'none', fontSize: 14, color: '#536471', cursor: 'pointer', marginBottom: 24, padding: 0 }}
      >
        ← Back
      </button>

      <h1 style={{ fontSize: 24, fontWeight: 700, color: '#0F1419', marginBottom: 4 }}>{t('support.title', 'Contact Support')}</h1>
      <p style={{ fontSize: 14, color: '#536471', marginBottom: 32, lineHeight: 1.5 }}>
        Our team typically responds within 24–48 hours. For urgent issues, please describe your problem in detail.
      </p>

      {/* Section tabs */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 32, flexWrap: 'wrap' }}>
        <button
          style={activeSection === 'ticket' ? tabActive : tabInactive}
          onClick={() => setActiveSection('ticket')}
        >
          Submit a Ticket
        </button>
        <button
          style={activeSection === 'callback' ? tabActive : tabInactive}
          onClick={() => setActiveSection('callback')}
        >
          Request a Call Back
        </button>
      </div>

      {/* ── TICKET SECTION ── */}
      {activeSection === 'ticket' && (
        <>
          {submitted ? (
            <div style={{ padding: '32px 24px', borderRadius: 12, border: '1px solid #CFD9DE', textAlign: 'center' }}>
              <p style={{ fontSize: 20, fontWeight: 700, color: '#0F1419', marginBottom: 8 }}>{t('support.ticket_submitted', 'Ticket submitted')}</p>
              <p style={{ fontSize: 14, color: '#536471', marginBottom: 4 }}>
                Your request has been sent to <strong>{selectedOption.email}</strong>.
              </p>
              <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
                We'll get back to you at <strong>{email}</strong> within 24–48 hours.
              </p>
              <button style={btnSecondary} onClick={() => { setSubmitted(false); setSubject(''); setDescription(''); }}>
                Submit another ticket
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitTicket}>

              {/* Type */}
              <div style={row}>
                <label style={label}>{t('support.request_type', 'Type of request')}</label>
                <select
                  value={ticketType}
                  onChange={e => setTicketType(e.target.value as TicketType)}
                  style={selectStyle}
                >
                  {ticketOptions.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <span style={{ fontSize: 12, color: '#536471' }}>
                  {t('support.sent_to', 'This will be sent to')} <strong>{selectedOption.email}</strong>
                </span>
              </div>

              {/* Email */}
              <div style={row}>
                <label style={label}>{t('support.your_email', 'Your email address')}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  style={input}
                />
              </div>

              {/* Subject */}
              <div style={row}>
                <label style={label}>{t('support.subject', 'Subject')}</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder={t('support.subject_placeholder', 'Brief summary of your issue')}
                  style={input}
                  maxLength={120}
                />
              </div>

              {/* Description */}
              <div style={row}>
                <label style={label}>{t('support.description', 'Description')}</label>
                <textarea
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder={t('support.desc_placeholder', 'Please describe your issue in as much detail as possible.')}
                  style={textarea}
                />
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button type="submit" style={btnPrimary}>{t('support.submit_ticket', 'Submit Ticket')}</button>
                <button type="button" style={btnSecondary} onClick={() => navigate(-1)}>{t('common.cancel', 'Cancel')}</button>
              </div>

            </form>
          )}
        </>
      )}

      {/* ── CALLBACK SECTION ── */}
      {activeSection === 'callback' && (
        <>
          {!isPhoneEligible ? (
            <div style={{ padding: '28px 24px', borderRadius: 12, border: '1px solid #CFD9DE' }}>
              <p style={{ fontSize: 16, fontWeight: 600, color: '#0F1419', marginBottom: 8 }}>{t('support.request_callback', 'Request a Call Back')}</p>
              <button
                disabled
                style={{
                  ...btnPrimary,
                  background: '#CFD9DE',
                  color: '#536471',
                  cursor: 'not-allowed',
                  marginBottom: 12,
                }}
              >
                Request Call Back
              </button>
              <p style={{ fontSize: 13, color: '#536471', lineHeight: 1.5 }}>
                Phone support is available for Lokips Portfolio and Bureaucrat subscribers only.
              </p>
            </div>
          ) : callbackSubmitted ? (
            <div style={{ padding: '32px 24px', borderRadius: 12, border: '1px solid #CFD9DE', textAlign: 'center' }}>
              <p style={{ fontSize: 20, fontWeight: 700, color: '#0F1419', marginBottom: 8 }}>{t('support.callback_requested', 'Call back requested')}</p>
              <p style={{ fontSize: 14, color: '#536471', marginBottom: 24 }}>
                Our team will call you at <strong>{callbackPhone}</strong> within 1 business day.
              </p>
              <button style={btnSecondary} onClick={() => { setCallbackSubmitted(false); setCallbackPhone(''); setCallbackNote(''); }}>
                Submit another request
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitCallback}>

              <div style={row}>
                <label style={label}>{t('support.full_name', 'Full name')}</label>
                <input
                  type="text"
                  required
                  value={callbackName}
                  onChange={e => setCallbackName(e.target.value)}
                  placeholder={t('support.your_name', 'Your name')}
                  style={input}
                />
              </div>

              <div style={row}>
                <label style={label}>{t('support.phone', 'Phone number')}</label>
                <input
                  type="tel"
                  required
                  value={callbackPhone}
                  onChange={e => setCallbackPhone(e.target.value)}
                  placeholder="+91 00000 00000"
                  style={input}
                />
              </div>

              <div style={row}>
                <label style={label}>{t('support.note_optional', 'Brief note (optional)')}</label>
                <textarea
                  value={callbackNote}
                  onChange={e => setCallbackNote(e.target.value)}
                  placeholder={t('support.note_placeholder', "Let us know what you'd like to discuss.")}
                  style={{ ...textarea, minHeight: 80 }}
                />
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button type="submit" style={btnPrimary}>{t('support.callback_btn', 'Request Call Back')}</button>
                <button type="button" style={btnSecondary} onClick={() => navigate(-1)}>{t('common.cancel', 'Cancel')}</button>
              </div>

            </form>
          )}
        </>
      )}

      {/* Divider */}
      <div style={{ margin: '48px 0 24px', borderTop: '1px solid #EFF3F4' }} />

      {/* Direct contacts */}
      <p style={{ fontSize: 14, color: '#536471', marginBottom: 8 }}>
        You can also reach us directly:
      </p>
      <p style={{ fontSize: 14, color: '#0F1419', marginBottom: 4 }}>
        General support — <a href="mailto:support@lokips.com" style={{ color: '#0F1419' }}>support@lokips.com</a>
      </p>
      <p style={{ fontSize: 14, color: '#0F1419' }}>
        Business enquiries — <a href="mailto:business@lokips.com" style={{ color: '#0F1419' }}>business@lokips.com</a>
      </p>

    </div>
  );
}
