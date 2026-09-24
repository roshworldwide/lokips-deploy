import React, { useState, useEffect } from 'react';
import { Check, Users, Building2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEO } from '@/components/SEO';
import { useNavigate } from 'react-router-dom';
import { SubscriptionBadge } from '@/components/VerifiedBadge';
import { useAuth, refreshAuthUser } from '@/hooks/useAuth';
import { fetchPremiumStatus, subscribeTier, cancelSubscription } from '@/lib/api/premium';
import { completePayment, paymentErrorMessage } from '@/lib/payments';
import {
  TIER_BENEFITS,
  COMPARE_ROWS,
  getTierSpec,
  type AccountKind,
} from '@/lib/subscriptionTiers';

type BillingCycle = 'monthly' | 'yearly';
type SubscriptionType = 'individual' | 'group';
type Tier = 'free' | 'portfolio' | 'bureaucrat';

// Tier hierarchy: free < portfolio < bureaucrat
const TIER_RANK: Record<Tier, number> = { free: 0, portfolio: 1, bureaucrat: 2 };

function SubscriptionSuccessPopup({ tier, onClose }: { tier: 'portfolio' | 'bureaucrat'; onClose: () => void }) {
  const isPortfolio = tier === 'portfolio';
  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 10000, animation: 'subFadeIn 0.3s ease',
    }}>
      <div style={{
        background: '#FFFFFF', borderRadius: 20, padding: '40px 48px',
        textAlign: 'center', maxWidth: 340, width: '88%',
        animation: 'subScaleIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
      }}>
        <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'center' }}>
          <SubscriptionBadge tier={tier} size={64} />
        </div>
        <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', margin: '0 0 8px' }}>
          {isPortfolio ? 'Portfolio' : 'Bureaucrat'} Activated!
        </h3>
        <p style={{ fontSize: 14, color: '#536471', margin: '0 0 20px', lineHeight: 1.5 }}>
          Your <strong>{isPortfolio ? 'Portfolio' : 'Bureaucrat'}</strong> subscription is now active.
          {isPortfolio
            ? ' Your gold crown is now visible across the platform.'
            : ' Your red crown is now visible across the platform.'}
        </p>
        <button
          onClick={onClose}
          style={{
            width: '100%', padding: '12px 0', borderRadius: 9999,
            background: isPortfolio ? '#F5A623' : '#E53935',
            color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
          }}
        >Continue</button>
      </div>
      <style>{`
        @keyframes subFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes subScaleIn { from { transform: scale(0.8); opacity: 0; } to { transform: scale(1); opacity: 1; } }
      `}</style>
    </div>
  );
}

// Returns days remaining in current subscription period (0 if expired / no plan)
function getDaysRemaining(startDate: number | null): number {
  if (!startDate) return 0;
  const elapsed = Date.now() - startDate;
  const remaining = 30 * 24 * 60 * 60 * 1000 - elapsed;
  return remaining > 0 ? Math.ceil(remaining / (24 * 60 * 60 * 1000)) : 0;
}

export default function Premium() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCompany = (user as any)?.type === 'company';

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [subscriptionType, setSubscriptionType] = useState<SubscriptionType>(isCompany ? 'group' : 'individual');
  const [successTier, setSuccessTier] = useState<'portfolio' | 'bureaucrat' | null>(null);
  const [currentTier, setCurrentTier] = useState<Tier>('free');
  const [subStartDate, setSubStartDate] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Why the last checkout didn't go through. Failures used to be swallowed
  // by a bare console.error, so a declined card looked identical to nothing
  // happening at all.
  const [payError, setPayError] = useState<string | null>(null);

  // Load subscription status from API on mount
  useEffect(() => {
    if (!user) return;
    fetchPremiumStatus()
      .then((s) => {
        setCurrentTier(s.tier as Tier);
        setSubStartDate(s.startedAt);
      })
      .catch(() => {/* keep defaults */});
  }, [user]);

  const daysRemaining = getDaysRemaining(subStartDate);
  const isWithinPeriod = daysRemaining > 0;

  // ── Subscribe handler ──────────────────────────────────────────────────────
  const handleSubscribe = async (tier: 'portfolio' | 'bureaucrat') => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setPayError(null);
    try {
      // Creates a (server-priced) order; dev auto-settles, prod opens Razorpay.
      const order = await subscribeTier(tier, subscriptionType, billingCycle);
      const result = await completePayment(order, {
        name: user?.name,
        email: user?.email,
        contact: user?.phone ?? undefined,
        description: `Lokips ${tier} (${billingCycle})`,
      });
      if (!result.paid) {
        setPayError(result.reason ?? 'Payment did not complete.');
        return;
      }
      {
        const now = Date.now();
        setCurrentTier(tier);
        setSubStartDate(now);
        setSuccessTier(tier);
        // Refresh the global auth user so the new subscriptionTier lands in the
        // cache — otherwise the tier crown never appears next to the name until a
        // full reload/re-login. (Issue 9.)
        await refreshAuthUser();
      }
    } catch (e) {
      // A dismissed Checkout maps to null — nothing went wrong, the payer just
      // changed their mind, so say nothing.
      setPayError(paymentErrorMessage(e));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await cancelSubscription();
      setCurrentTier('free');
      setSubStartDate(null);
    } catch (e) {
      console.error('Failed to cancel subscription:', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Button state logic ─────────────────────────────────────────────────────
  type BtnState = { label: string; disabled: boolean; note: string | null; action: (() => void) | null; style: React.CSSProperties };
  const getPortfolioButtonState = (): BtnState => {
    if (currentTier === 'portfolio') {
      // Already on Portfolio
      if (isWithinPeriod) {
        return {
          label: 'Current Plan',
          disabled: true,
          note: `Renews in ${daysRemaining} day${daysRemaining !== 1 ? 's' : ''}`,
          action: null,
          style: { background: '#F5A623', color: '#FFF', opacity: 1 },
        };
      } else {
        // Period over — allow renewal
        return {
          label: 'Renew Portfolio',
          disabled: false,
          note: 'Your previous period has ended',
          action: () => handleSubscribe('portfolio'),
          style: { background: '#F5A623', color: '#FFF' },
        };
      }
    }
    if (currentTier === 'bureaucrat') {
      // Already on higher tier — downgrade blocked while active
      if (isWithinPeriod) {
        return {
          label: 'Downgrade Unavailable',
          disabled: true,
          note: `Cannot downgrade for ${daysRemaining} day${daysRemaining !== 1 ? 's' : ''}`,
          action: null,
          style: { background: '#E0E0E0', color: '#9E9E9E' },
        };
      } else {
        return {
          label: 'Switch to Portfolio',
          disabled: false,
          note: 'Your previous period has ended',
          action: () => handleSubscribe('portfolio'),
          style: { background: '#F5A623', color: '#FFF' },
        };
      }
    }
    // Free tier
    return {
      label: 'Upgrade to Portfolio',
      disabled: false,
      note: null,
      action: () => handleSubscribe('portfolio'),
      style: { background: '#2563EB', color: '#FFF' },
    };
  };

  const getBureaucratButtonState = (): BtnState => {
    if (currentTier === 'bureaucrat') {
      if (isWithinPeriod) {
        return {
          label: 'Current Plan',
          disabled: true,
          note: `Renews in ${daysRemaining} day${daysRemaining !== 1 ? 's' : ''}`,
          action: null,
          style: { background: '#E53935', color: '#FFF', opacity: 1 },
        };
      } else {
        return {
          label: 'Renew Bureaucrat',
          disabled: false,
          note: 'Your previous period has ended',
          action: () => handleSubscribe('bureaucrat'),
          style: { background: '#E53935', color: '#FFF' },
        };
      }
    }
    if (currentTier === 'portfolio') {
      // Can upgrade to bureaucrat
      return {
        label: 'Upgrade to Bureaucrat',
        disabled: false,
        note: null,
        action: () => handleSubscribe('bureaucrat'),
        style: { background: '#E53935', color: '#FFF' },
      };
    }
    // Free tier
    return {
      label: 'Upgrade to Bureaucrat',
      disabled: false,
      note: null,
      action: () => handleSubscribe('bureaucrat'),
      style: {},
    };
  };

  const portfolioBtn = getPortfolioButtonState();
  const bureaucratBtn = getBureaucratButtonState();

  // ── Feature lists per account kind ("Blank 60.pdf" plan sheet) ─────────────
  // `subscriptionType` is the *viewer choice*: an individual can still preview
  // the Company plans (behind a blur prompting them to create a Company
  // account). The benefits shown must match the chosen view, not the user.
  const accountKind: AccountKind = subscriptionType === 'group' ? 'company' : 'individual';
  const freeSpec = getTierSpec(accountKind, 'free');
  const portfolioSpec = getTierSpec(accountKind, 'portfolio');
  const bureaucratSpec = getTierSpec(accountKind, 'bureaucrat');
  const compareRows = COMPARE_ROWS[accountKind];

  // ── Pricing helpers ────────────────────────────────────────────────────────
  // Company (group) monthly prices per "Blank 60.pdf" (24 Sep 2026). The sheet
  // gives no yearly company price, so yearly stays 12 × monthly (no saving).
  const portfolioPricing = {
    individual: { monthly: 499, yearly: 5499, savings: 489 },
    group: { monthly: 1999, yearly: 23988 },
  };
  const bureaucratePricing = {
    individual: { monthly: 999, yearly: 10999, savings: 989 },
    group: { monthly: 2999, yearly: 35988 },
  };
  const getPrice = (plan: 'portfolio' | 'bureaucrate') => {
    const pricing = plan === 'portfolio' ? portfolioPricing : bureaucratePricing;
    const price = pricing[subscriptionType];
    return billingCycle === 'monthly' ? price.monthly : Math.round(price.yearly / 12);
  };
  const getYearlyTotal = (plan: 'portfolio' | 'bureaucrate') => {
    const pricing = plan === 'portfolio' ? portfolioPricing : bureaucratePricing;
    return pricing[subscriptionType].yearly;
  };
  const getSavings = (plan: 'portfolio' | 'bureaucrate') => {
    const pricing = plan === 'portfolio' ? portfolioPricing : bureaucratePricing;
    return subscriptionType === 'individual' ? pricing.individual.savings : 0;
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Executive Room - Subscription Plans"
        description="Choose the perfect subscription plan for your needs"
      />

      {/* Header */}
      <div className="border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex items-center gap-3 mb-2">
            <SubscriptionBadge tier="portfolio" size={40} />
            <h1 className="text-3xl font-bold">Lokips Subscription</h1>
          </div>
          <p className="text-lg text-muted-foreground">
            Unlock the full potential of Lokips
          </p>
          {/* Active subscription banner */}
          {currentTier !== 'free' && isWithinPeriod && (
            <div style={{
              marginTop: 12,
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '8px 16px', borderRadius: 9999,
              background: currentTier === 'bureaucrat' ? '#FFF0F0' : '#FFF8E7',
              border: `1px solid ${currentTier === 'bureaucrat' ? '#FFCDD2' : '#FFE082'}`,
            }}>
              <SubscriptionBadge tier={currentTier} size={18} />
              <span style={{ fontSize: 13, fontWeight: 600, color: currentTier === 'bureaucrat' ? '#E53935' : '#F5A623' }}>
                {currentTier === 'bureaucrat' ? 'Bureaucrat' : 'Portfolio'} — Active
              </span>
              <span style={{ fontSize: 12, color: '#536471' }}>
                · {daysRemaining} day{daysRemaining !== 1 ? 's' : ''} remaining
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">

        {/* Subscription Type Toggle */}
        {!isCompany && (
          <div className="flex justify-center gap-3 mb-8">
            <button
              onClick={() => setSubscriptionType('individual')}
              className={`px-6 py-2.5 rounded-lg font-medium transition-all ${
                subscriptionType === 'individual'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              <Users className="w-4 h-4 inline mr-2" />
              Individual
            </button>
            <button
              onClick={() => setSubscriptionType('group')}
              className={`px-6 py-2.5 rounded-lg font-medium transition-all ${
                subscriptionType === 'group'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              <Building2 className="w-4 h-4 inline mr-2" />
              Company
            </button>
          </div>
        )}

        {/* Billing Cycle Toggle */}
        <div className="flex justify-center mb-12">
          <div className="inline-flex bg-muted rounded-lg p-1">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-6 py-2 rounded-md font-medium transition-all ${
                billingCycle === 'monthly'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`px-6 py-2 rounded-md font-medium transition-all ${
                billingCycle === 'yearly'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground'
              }`}
            >
              Yearly
              {subscriptionType === 'individual' && (
                <span className="ml-2 text-xs text-green-600 font-semibold">Save ₹500</span>
              )}
            </button>
          </div>
        </div>

        {/* Pricing Cards */}
        <div style={{ position: 'relative' }}>
          {/* Blur overlay for individual users viewing company plans */}
          {!isCompany && subscriptionType === 'group' && (
            <div style={{
              position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
              backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
              background: 'rgba(255,255,255,0.3)', zIndex: 10,
              display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 16,
            }}>
              <button
                onClick={() => navigate('/create-company')}
                style={{
                  padding: '14px 32px', borderRadius: 9999,
                  background: '#1D9BF0', color: '#FFFFFF',
                  fontSize: 16, fontWeight: 700, border: 'none', cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(29,155,240,0.4)',
                }}
              >Create Company Account</button>
            </div>
          )}

          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-16"
            style={{ filter: !isCompany && subscriptionType === 'group' ? 'blur(4px)' : 'none' }}
          >

            {/* ── Basic (Free) Plan ── */}
            <div className="border border-border rounded-2xl p-8 bg-card hover:shadow-lg transition-shadow flex flex-col h-full">
              <div className="mb-6">
                <h3 className="text-2xl font-bold mb-4">{freeSpec.label}</h3>
                <div className="mb-2">
                  <div className="text-5xl font-bold">₹0</div>
                  <div className="text-sm text-muted-foreground mt-1">per month</div>
                </div>
              </div>
              <Button
                variant="outline"
                className="w-full mb-8 h-12 text-base font-semibold"
                disabled={currentTier === 'free'}
              >
                {currentTier === 'free' ? 'Current Plan' : 'Free Plan'}
              </Button>
              <div className="space-y-4 flex-1">
                {freeSpec.features.map((f) => (
                  <div key={f} className="flex items-start gap-3">
                    <Check className="w-5 h-5 text-muted-foreground flex-shrink-0 mt-0.5" />
                    <span className="text-base">{f}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Portfolio Plan ── */}
            <div className="border-2 border-blue-500 rounded-2xl p-8 bg-card hover:shadow-xl transition-shadow relative flex flex-col h-full">
              {currentTier !== 'portfolio' && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-blue-500 text-white px-4 py-1.5 rounded-full text-sm font-semibold">
                  POPULAR
                </div>
              )}
              {currentTier === 'portfolio' && isWithinPeriod && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-yellow-500 text-white px-4 py-1.5 rounded-full text-sm font-semibold flex items-center gap-1">
                  <SubscriptionBadge tier="portfolio" size={14} />
                  ACTIVE
                </div>
              )}
              <div className="mb-6">
                <h3 className="text-2xl font-bold mb-4">Portfolio</h3>
                <div className="mb-2">
                  <div className="text-5xl font-bold">₹{getPrice('portfolio')}</div>
                  <div className="text-sm text-muted-foreground mt-1">
                    per {subscriptionType === 'group' ? 'user/' : ''}month
                  </div>
                  {billingCycle === 'yearly' && (
                    <div className="text-xs text-muted-foreground mt-2">
                      Billed ₹{getYearlyTotal('portfolio')} annually
                      {getSavings('portfolio') > 0 && (
                        <span className="text-green-600 ml-1">• Save ₹{getSavings('portfolio')}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Portfolio button */}
              <button
                disabled={portfolioBtn.disabled || isSubmitting}
                onClick={portfolioBtn.action || undefined}
                style={{
                  width: '100%', marginBottom: 32, height: 48,
                  fontSize: 15, fontWeight: 700, borderRadius: 9999, border: 'none',
                  cursor: portfolioBtn.disabled ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  ...portfolioBtn.style,
                  opacity: portfolioBtn.disabled && portfolioBtn.label !== 'Current Plan' ? 0.55 : 1,
                }}
              >
                {portfolioBtn.disabled && portfolioBtn.label !== 'Downgrade Unavailable' && portfolioBtn.label !== 'Current Plan' && (
                  <Lock size={14} />
                )}
                {portfolioBtn.label}
              </button>
              {portfolioBtn.note && (
                <p style={{ fontSize: 11, color: '#536471', textAlign: 'center', marginTop: -24, marginBottom: 16 }}>
                  {portfolioBtn.note}
                </p>
              )}

              <div className="space-y-4 mb-6 flex-1">
                {portfolioSpec.features.map((f) => (
                  <div key={f} className="flex items-start gap-3">
                    <Check className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                    <span className="text-base">{f}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Bureaucrat Plan ── */}
            <div className={`border rounded-2xl p-8 bg-card hover:shadow-lg transition-shadow flex flex-col h-full relative ${
              currentTier === 'bureaucrat' ? 'border-2 border-red-500' : 'border-border'
            }`}>
              {currentTier === 'bureaucrat' && isWithinPeriod && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-red-500 text-white px-4 py-1.5 rounded-full text-sm font-semibold flex items-center gap-1">
                  <SubscriptionBadge tier="bureaucrat" size={14} />
                  ACTIVE
                </div>
              )}
              <div className="mb-6">
                <h3 className="text-2xl font-bold mb-4">Bureaucrat</h3>
                <div className="mb-2">
                  <div className="text-5xl font-bold">₹{getPrice('bureaucrate')}</div>
                  <div className="text-sm text-muted-foreground mt-1">
                    per {subscriptionType === 'group' ? 'user/' : ''}month
                  </div>
                  {billingCycle === 'yearly' && (
                    <div className="text-xs text-muted-foreground mt-2">
                      Billed ₹{getYearlyTotal('bureaucrate')} annually
                      {getSavings('bureaucrate') > 0 && (
                        <span className="text-green-600 ml-1">• Save ₹{getSavings('bureaucrate')}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Bureaucrat button */}
              <button
                disabled={bureaucratBtn.disabled || isSubmitting}
                onClick={bureaucratBtn.action || undefined}
                style={{
                  width: '100%', marginBottom: 32, height: 48,
                  fontSize: 15, fontWeight: 700, borderRadius: 9999, border: 'none',
                  cursor: bureaucratBtn.disabled ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  background: bureaucratBtn.disabled ? '#E0E0E0' : '#0F1419',
                  color: bureaucratBtn.disabled ? '#9E9E9E' : '#FFFFFF',
                  ...bureaucratBtn.style,
                  opacity: bureaucratBtn.disabled && bureaucratBtn.label !== 'Current Plan' ? 0.55 : 1,
                }}
              >
                {bureaucratBtn.label}
              </button>
              {bureaucratBtn.note && (
                <p style={{ fontSize: 11, color: '#536471', textAlign: 'center', marginTop: -24, marginBottom: 16 }}>
                  {bureaucratBtn.note}
                </p>
              )}

              <div className="space-y-4 mb-6 flex-1">
                {bureaucratSpec.features.map((f) => (
                  <div key={f} className="flex items-start gap-3">
                    <Check className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
                    <span className="text-base font-medium">{f}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>

        {/* Money-back Guarantee */}
        <div className="text-center text-sm text-muted-foreground mb-12">
          Cancel anytime. 30-day money-back guarantee.
        </div>

        {/* Feature Comparison */}
        <div className="border border-border rounded-xl overflow-hidden">
          <div className="bg-muted px-6 py-4 flex items-center justify-between">
            <h3 className="font-semibold">
              Compare {accountKind === 'company' ? 'Company' : 'Individual'} Plans
            </h3>
            <div className="grid grid-cols-3 gap-2 sm:gap-4 text-[10px] sm:text-xs font-semibold text-muted-foreground">
              <div className="text-center">Basic</div>
              <div className="text-center text-blue-600">Portfolio</div>
              <div className="text-center text-red-600">Bureaucrat</div>
            </div>
          </div>
          <div className="divide-y divide-border">
            {compareRows.map((row, index) => (
              <div key={index} className="grid grid-cols-4 gap-2 sm:gap-4 px-3 sm:px-6 py-3 text-xs sm:text-sm">
                <div className="font-medium">{row.feature}</div>
                <div className={`text-center ${currentTier === 'free' ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>{row.free}</div>
                <div className={`text-center text-blue-600 ${currentTier === 'portfolio' ? 'font-bold' : 'font-medium'}`}>{row.portfolio}</div>
                <div className={`text-center text-red-600 ${currentTier === 'bureaucrat' ? 'font-bold' : 'font-semibold'}`}>{row.bureaucrat}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Why the last checkout didn't complete — a declined card, a gateway
          that wouldn't load, or a payment we couldn't confirm in time. */}
      {payError && (
        <div
          role="alert"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9999] max-w-md w-[calc(100%-2rem)] rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg"
        >
          <div className="flex items-start gap-3">
            <span className="flex-1">{payError}</span>
            <button onClick={() => setPayError(null)} className="font-bold text-red-500 hover:text-red-700" aria-label="Dismiss">
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Subscription Success Popup */}
      {successTier && (
        <SubscriptionSuccessPopup tier={successTier} onClose={() => setSuccessTier(null)} />
      )}
    </div>
  );
}
