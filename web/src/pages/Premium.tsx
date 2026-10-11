import { useState, useEffect, type ReactNode } from 'react';
import { Check, Users, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SEO } from '@/components/SEO';
import { useNavigate } from 'react-router-dom';
import { SubscriptionBadge } from '@/components/VerifiedBadge';
import { useAuth, refreshAuthUser } from '@/hooks/useAuth';
import { useAuthGate } from '@/contexts/AuthGateContext';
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

/*
 * Tier colours follow the crown badges (VerifiedBadge.tsx): Portfolio is the
 * cobalt one → the app's `primary`; Bureaucrat the crimson one → `destructive`.
 * Theme tokens rather than hex, so the page follows dark mode like the rest of
 * the app (it used to hard-code a gold Portfolio from before the badge went blue).
 */

function SubscriptionSuccessPopup({ tier, onClose }: { tier: 'portfolio' | 'bureaucrat'; onClose: () => void }) {
  const isPortfolio = tier === 'portfolio';
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 animate-in fade-in-0">
      <div className="w-[88%] max-w-sm rounded-2xl border border-border bg-card p-8 text-center text-card-foreground shadow-2xl animate-in zoom-in-95">
        <div className="mb-4 flex justify-center">
          <SubscriptionBadge tier={tier} size={64} />
        </div>
        <h3 className="mb-2 text-xl font-bold">{isPortfolio ? 'Portfolio' : 'Bureaucrat'} activated</h3>
        <p className="mb-5 text-sm leading-relaxed text-muted-foreground">
          Your <strong className="text-foreground">{isPortfolio ? 'Portfolio' : 'Bureaucrat'}</strong> subscription
          is now active. Your {isPortfolio ? 'blue' : 'red'} crown is now visible across the platform.
        </p>
        <Button onClick={onClose} variant={isPortfolio ? 'default' : 'destructive'} className="h-11 w-full rounded-full font-semibold">
          Continue
        </Button>
      </div>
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
  const { requireAuth } = useAuthGate();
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
    // The plans are public so people can see what they'd get (2026-10-11), but
    // a subscription has to attach to an account — and the order is priced
    // server-side against the caller.
    if (!requireAuth('subscribe to a plan')) return;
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
  // `variant` is the shadcn Button variant; `current` marks "Current Plan",
  // which is disabled but shouldn't look faded like an unavailable action.
  type BtnState = {
    label: string;
    disabled: boolean;
    note: string | null;
    action: (() => void) | null;
    variant: 'default' | 'destructive' | 'secondary' | 'outline';
    current?: boolean;
  };
  const days = `${daysRemaining} day${daysRemaining !== 1 ? 's' : ''}`;
  const getPortfolioButtonState = (): BtnState => {
    const subscribe = () => handleSubscribe('portfolio');
    if (currentTier === 'portfolio') {
      return isWithinPeriod
        ? { label: 'Current Plan', disabled: true, note: `Renews in ${days}`, action: null, variant: 'secondary', current: true }
        : { label: 'Renew Portfolio', disabled: false, note: 'Your previous period has ended', action: subscribe, variant: 'default' };
    }
    if (currentTier === 'bureaucrat') {
      // Already on the higher tier — downgrade blocked while it's active
      return isWithinPeriod
        ? { label: 'Downgrade Unavailable', disabled: true, note: `Cannot downgrade for ${days}`, action: null, variant: 'outline' }
        : { label: 'Switch to Portfolio', disabled: false, note: 'Your previous period has ended', action: subscribe, variant: 'default' };
    }
    return { label: 'Upgrade to Portfolio', disabled: false, note: null, action: subscribe, variant: 'default' };
  };

  const getBureaucratButtonState = (): BtnState => {
    const subscribe = () => handleSubscribe('bureaucrat');
    if (currentTier === 'bureaucrat') {
      return isWithinPeriod
        ? { label: 'Current Plan', disabled: true, note: `Renews in ${days}`, action: null, variant: 'secondary', current: true }
        : { label: 'Renew Bureaucrat', disabled: false, note: 'Your previous period has ended', action: subscribe, variant: 'destructive' };
    }
    return { label: 'Upgrade to Bureaucrat', disabled: false, note: null, action: subscribe, variant: 'destructive' };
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

  // An individual looking at the Company plans sees them behind a blur.
  const companyPreview = !isCompany && subscriptionType === 'group';

  // The app's segmented toggle (muted track, raised active pill — ManageProjects' tabs).
  const segment = (active: boolean) =>
    cn(
      'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
      active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
    );

  const freeBtn: BtnState = currentTier === 'free'
    ? { label: 'Current Plan', disabled: true, note: null, action: null, variant: 'secondary', current: true }
    : { label: 'Free Plan', disabled: false, note: null, action: null, variant: 'outline' };

  const planButton = (btn: BtnState) => (
    <div className="mb-6">
      <Button
        variant={btn.variant}
        disabled={btn.disabled || isSubmitting}
        onClick={btn.action ?? undefined}
        className={cn('h-11 w-full rounded-full font-semibold', btn.current && 'disabled:opacity-100')}
      >
        {btn.label}
      </Button>
      {btn.note && <p className="mt-2 text-center text-xs text-muted-foreground">{btn.note}</p>}
    </div>
  );

  const priceBlock = (plan: 'portfolio' | 'bureaucrate') => (
    <div className="mb-6">
      <div className="text-4xl font-bold">₹{getPrice(plan)}</div>
      <div className="mt-1 text-sm text-muted-foreground">per {subscriptionType === 'group' ? 'user/' : ''}month</div>
      {billingCycle === 'yearly' && (
        <div className="mt-2 text-xs text-muted-foreground">
          Billed ₹{getYearlyTotal(plan)} annually
          {getSavings(plan) > 0 && <span className="ml-1 text-green-600 dark:text-green-400">• Save ₹{getSavings(plan)}</span>}
        </div>
      )}
    </div>
  );

  const featureList = (features: readonly string[], tone: string) => (
    <ul className="flex-1 space-y-3">
      {features.map((f) => (
        <li key={f} className="flex items-start gap-2.5 text-sm">
          <Check className={cn('mt-0.5 h-4 w-4 flex-shrink-0', tone)} />
          <span>{f}</span>
        </li>
      ))}
    </ul>
  );

  const ribbon = (tone: string, children: ReactNode) => (
    <div className={cn('absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold', tone)}>
      {children}
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Executive Room - Subscription Plans"
        description="Choose the perfect subscription plan for your needs"
      />

      {/* Header */}
      <div className="border-b border-border px-4 py-4">
        <div className="flex items-center gap-3">
          <SubscriptionBadge tier="portfolio" size={32} />
          <div>
            <h1 className="text-2xl font-bold">Executive Room</h1>
            <p className="text-sm text-muted-foreground">Unlock the full potential of Lokips</p>
          </div>
        </div>
        {currentTier !== 'free' && isWithinPeriod && (
          <div
            className={cn(
              'mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm',
              currentTier === 'bureaucrat' ? 'border-destructive/30 bg-destructive/10' : 'border-primary/30 bg-primary/10',
            )}
          >
            <SubscriptionBadge tier={currentTier} size={18} />
            <span className={cn('font-semibold', currentTier === 'bureaucrat' ? 'text-destructive' : 'text-primary')}>
              {currentTier === 'bureaucrat' ? 'Bureaucrat' : 'Portfolio'} — Active
            </span>
            <span className="text-xs text-muted-foreground">· {days} remaining</span>
          </div>
        )}
      </div>

      <div className="px-4 py-6">
        {/* Plan type + billing cycle */}
        <div className="mb-8 flex flex-wrap items-center justify-center gap-3">
          {!isCompany && (
            <div className="inline-flex rounded-full bg-muted p-1">
              <button onClick={() => setSubscriptionType('individual')} className={segment(subscriptionType === 'individual')}>
                <Users className="h-4 w-4" />
                Individual
              </button>
              <button onClick={() => setSubscriptionType('group')} className={segment(subscriptionType === 'group')}>
                <Building2 className="h-4 w-4" />
                Company
              </button>
            </div>
          )}
          <div className="inline-flex rounded-full bg-muted p-1">
            <button onClick={() => setBillingCycle('monthly')} className={segment(billingCycle === 'monthly')}>
              Monthly
            </button>
            <button onClick={() => setBillingCycle('yearly')} className={segment(billingCycle === 'yearly')}>
              Yearly
              {subscriptionType === 'individual' && (
                <span className="text-xs font-semibold text-green-600 dark:text-green-400">Save ₹500</span>
              )}
            </button>
          </div>
        </div>

        {/* Pricing cards */}
        <div className="relative mb-8">
          {companyPreview && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-background/30 backdrop-blur-md">
              <Button onClick={() => navigate('/create-company')} className="h-11 rounded-full px-8 font-semibold shadow-lg">
                Create Company Account
              </Button>
            </div>
          )}

          <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-3', companyPreview && 'blur-[4px]')}>
            {/* ── Basic (Free) ── */}
            <div className="flex h-full flex-col rounded-2xl border border-border bg-card p-6">
              <h3 className="mb-3 text-xl font-bold">{freeSpec.label}</h3>
              <div className="mb-6">
                <div className="text-4xl font-bold">₹0</div>
                <div className="mt-1 text-sm text-muted-foreground">per month</div>
              </div>
              {planButton(freeBtn)}
              {featureList(freeSpec.features, 'text-muted-foreground')}
            </div>

            {/* ── Portfolio ── */}
            <div className="relative flex h-full flex-col rounded-2xl border-2 border-primary bg-card p-6">
              {currentTier === 'portfolio' && isWithinPeriod
                ? ribbon('bg-primary text-primary-foreground', <><SubscriptionBadge tier="portfolio" size={14} /> ACTIVE</>)
                : currentTier !== 'portfolio' && ribbon('bg-primary text-primary-foreground', 'POPULAR')}
              <h3 className="mb-3 text-xl font-bold">Portfolio</h3>
              {priceBlock('portfolio')}
              {planButton(portfolioBtn)}
              {featureList(portfolioSpec.features, 'text-primary')}
            </div>

            {/* ── Bureaucrat ── */}
            <div
              className={cn(
                'relative flex h-full flex-col rounded-2xl bg-card p-6',
                currentTier === 'bureaucrat' ? 'border-2 border-destructive' : 'border border-border',
              )}
            >
              {currentTier === 'bureaucrat' && isWithinPeriod &&
                ribbon('bg-destructive text-destructive-foreground', <><SubscriptionBadge tier="bureaucrat" size={14} /> ACTIVE</>)}
              <h3 className="mb-3 text-xl font-bold">Bureaucrat</h3>
              {priceBlock('bureaucrate')}
              {planButton(bureaucratBtn)}
              {featureList(bureaucratSpec.features, 'text-destructive')}
            </div>
          </div>
        </div>

        <p className="mb-8 text-center text-sm text-muted-foreground">Cancel anytime. 30-day money-back guarantee.</p>

        {/* Feature comparison — the header and the rows share one 4-column grid
            so the plan names sit over their columns. */}
        <div className="overflow-hidden rounded-2xl border border-border">
          <div className="grid grid-cols-4 gap-2 bg-muted px-3 py-3 text-xs font-semibold sm:gap-4 sm:px-6 sm:text-sm">
            <div>Compare {accountKind === 'company' ? 'Company' : 'Individual'} Plans</div>
            <div className="text-center text-muted-foreground">Basic</div>
            <div className="text-center text-primary">Portfolio</div>
            <div className="text-center text-destructive">Bureaucrat</div>
          </div>
          <div className="divide-y divide-border">
            {compareRows.map((row, index) => (
              <div key={index} className="grid grid-cols-4 gap-2 px-3 py-3 text-xs sm:gap-4 sm:px-6 sm:text-sm">
                <div className="font-medium">{row.feature}</div>
                <div className={cn('text-center', currentTier === 'free' ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{row.free}</div>
                <div className={cn('text-center text-primary', currentTier === 'portfolio' ? 'font-bold' : 'font-medium')}>{row.portfolio}</div>
                <div className={cn('text-center text-destructive', currentTier === 'bureaucrat' ? 'font-bold' : 'font-medium')}>{row.bureaucrat}</div>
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
          className="fixed bottom-24 left-1/2 z-[9999] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl border border-destructive/30 bg-card px-4 py-3 text-sm text-destructive shadow-lg"
        >
          <div className="flex items-start gap-3">
            <span className="flex-1">{payError}</span>
            <button onClick={() => setPayError(null)} className="font-bold opacity-70 hover:opacity-100" aria-label="Dismiss">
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
