/**
 * Lokips subscription tier benefits
 * ----------------------------------
 * One source of truth for what each tier *gives you*, per account kind.
 * Individual and company plans list the same benefits; company Portfolio and
 * Bureaucrat add one extra bullet (the Corporate View Advance Terminal
 * discount), so the company lists are built from the individual ones.
 *
 * Source: product owner's plan sheet "Blank 60.pdf" (24 Sep 2026). Wording is
 * normalised only for case, grammar and number formatting; every tier, figure
 * and benefit is as written. The lists are display copy only: editing them
 * does not change any gating, payout or earnings logic.
 *
 * The TIER_KEYS match `users.subscription_tier` on the backend; UI labels
 * (Basic / Portfolio / Bureaucrat) are decoupled from the storage key.
 */

export type TierKey = 'free' | 'portfolio' | 'bureaucrat';
export type AccountKind = 'individual' | 'company';

export interface TierSpec {
  /** Storage key — what the backend records on `users.subscription_tier`. */
  key: TierKey;
  /** Display label shown on the card. 'free' shows as "Basic". */
  label: 'Basic' | 'Portfolio' | 'Bureaucrat';
  /** Bullet points from the plan sheet ("Blank 60.pdf"). */
  features: string[];
}

// Individual bullets, in plan-sheet order. Company plans reuse these.
const BASIC_FEATURES: string[] = [
  'Standard visibility',
  'Basic RPM',
  'Standard payout speed',
  '1 Web Network tool upload',
];

const PORTFOLIO_FEATURES: string[] = [
  'Increased visibility',
  'No ads on social feed',
  'Access to advertising',
  'Low monetisation eligibility bar',
  '5% higher RPM',
  'Standard payout speed',
  '6 Web Network tool uploads',
  '5 club ownerships',
  '10% off developer help bookings',
  'Boosted reply visibility on social feed',
  'Up to ₹2,000 ad credits',
  'Access to dashboard analytics',
];

const BUREAUCRAT_FEATURES: string[] = [
  'Highest visibility',
  'No ads on Lokips',
  'Access to advertising',
  'Lowest monetisation eligibility bar',
  '10% higher RPM',
  'Faster payouts',
  'Unlimited Web Network tool uploads',
  'Unlimited club ownerships',
  '20% off developer help bookings',
  'Boosted reply visibility on social feed',
  'Up to ₹5,000 ad credits',
  'Access to dashboard analytics',
];

/**
 * Per-account-kind tier benefits.
 *
 * Order matters: cards render left-to-right in this order (Basic → Portfolio
 * → Bureaucrat).
 */
export const TIER_BENEFITS: Record<AccountKind, TierSpec[]> = {
  individual: [
    { key: 'free', label: 'Basic', features: [...BASIC_FEATURES] },
    { key: 'portfolio', label: 'Portfolio', features: [...PORTFOLIO_FEATURES] },
    { key: 'bureaucrat', label: 'Bureaucrat', features: [...BUREAUCRAT_FEATURES] },
  ],
  // Company = individual, plus the Corporate View discount on the paid tiers.
  company: [
    { key: 'free', label: 'Basic', features: [...BASIC_FEATURES] },
    {
      key: 'portfolio',
      label: 'Portfolio',
      features: [
        ...PORTFOLIO_FEATURES,
        "25% discount on Stan Hartley's Corporate View Advance Terminal",
      ],
    },
    {
      key: 'bureaucrat',
      label: 'Bureaucrat',
      features: [
        ...BUREAUCRAT_FEATURES,
        "40% discount on Stan Hartley's Corporate View Advance Terminal",
      ],
    },
  ],
};

/** Lookup helper — returns a specific tier spec for a given account kind. */
export function getTierSpec(kind: AccountKind, key: TierKey): TierSpec {
  const spec = TIER_BENEFITS[kind].find((t) => t.key === key);
  if (!spec) {
    throw new Error(`No tier spec for ${kind}/${key}`);
  }
  return spec;
}

/**
 * Side-by-side comparison rows used by the "Compare Plans" table. Each row
 * maps a feature label to the value shown under each tier column for the
 * given account kind. '—' means "not included".
 */
export interface CompareRow {
  feature: string;
  free: string;
  portfolio: string;
  bureaucrat: string;
}

// Rows shared by both account kinds, in plan-sheet order.
const SHARED_COMPARE_ROWS: CompareRow[] = [
  { feature: 'Visibility',               free: 'Standard', portfolio: 'Increased',           bureaucrat: 'Highest' },
  { feature: 'Ads',                      free: 'Shown',    portfolio: 'None on social feed', bureaucrat: 'None on Lokips' },
  { feature: 'Advertising access',       free: '—',        portfolio: '✓',                   bureaucrat: '✓' },
  { feature: 'Monetisation eligibility', free: 'Standard', portfolio: 'Low bar',             bureaucrat: 'Lowest bar' },
  { feature: 'RPM',                      free: 'Basic',    portfolio: '+5%',                 bureaucrat: '+10%' },
  { feature: 'Payout speed',             free: 'Standard', portfolio: 'Standard',            bureaucrat: 'Faster' },
  { feature: 'Web Network tool uploads', free: '1',        portfolio: '6',                   bureaucrat: 'Unlimited' },
  { feature: 'Club ownerships',          free: '—',        portfolio: '5',                   bureaucrat: 'Unlimited' },
  { feature: 'Developer help bookings',  free: '—',        portfolio: '10% off',             bureaucrat: '20% off' },
  { feature: 'Reply visibility',         free: 'Standard', portfolio: 'Boosted',             bureaucrat: 'Boosted' },
  { feature: 'Ad credits',               free: '—',        portfolio: 'Up to ₹2,000',        bureaucrat: 'Up to ₹5,000' },
  { feature: 'Dashboard analytics',      free: '—',        portfolio: '✓',                   bureaucrat: '✓' },
];

export const COMPARE_ROWS: Record<AccountKind, CompareRow[]> = {
  individual: [...SHARED_COMPARE_ROWS],
  company: [
    ...SHARED_COMPARE_ROWS,
    { feature: 'Corporate View Advance Terminal', free: '—', portfolio: '25% off', bureaucrat: '40% off' },
  ],
};
