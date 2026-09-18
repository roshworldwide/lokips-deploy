export type TierKey = 'free' | 'portfolio' | 'bureaucrat';
export type AccountKind = 'individual' | 'company';

export interface TierSpec {
  key: TierKey;
  label: 'Basic' | 'Portfolio' | 'Bureaucrat';
  features: string[];
}

export const TIER_BENEFITS: Record<AccountKind, TierSpec[]> = {
  individual: [
    {
      key: 'free',
      label: 'Basic',
      features: [
        '3 Web Network project uploads',
        '6 Private project uploads',
        '200 MB per project limit',
        'Can accept up to 10 collaboration requests',
      ],
    },
    {
      key: 'portfolio',
      label: 'Portfolio',
      features: [
        '6 Web Network project uploads',
        '15 Private project uploads',
        '4 GB per project limit',
        'Can accept up to 20 collaboration requests',
        '1 Free Developer Consultation call',
        '30% higher RPM (Get paid more per million impressions)',
        'Increased visibility in search & social feed',
        'No ads on social page',
        'Access to Advertisement',
        '2 Club Ownerships',
        'Portfolio Crown icon at profile',
        'Access to dashboard analytics',
        'Quick support',
      ],
    },
    {
      key: 'bureaucrat',
      label: 'Bureaucrat',
      features: [
        '10 Web Network project uploads',
        'Unlimited Private project uploads',
        '5 GB per project limit',
        'Unlimited collaboration requests',
        '3 Free Developer Consultation calls',
        '50% higher RPM (Get paid more per million impressions)',
        'Highest visibility on Lokips',
        'No ads on social page',
        'Access to Advertisement',
        'Unlimited Club Ownership',
        '₹1,000 Ad Credits',
        'Bureaucrat Crown icon at profile',
        'Access to dashboard analytics',
        'Quick support & Call back requests',
      ],
    },
  ],
  company: [
    {
      key: 'free',
      label: 'Basic',
      features: [
        'Standard visibility',
        'Standard RPM',
        '2 Club Ownerships',
        'Standard Support',
        'Basic Analytics',
      ],
    },
    {
      key: 'portfolio',
      label: 'Portfolio',
      features: [
        'Increased visibility',
        '15% higher RPM (Earn more per million impressions)',
        'Up to ₹10,000 Ad Credits',
        '20 Club Ownerships',
        'No ads on social feed and videos',
        'Access to Ask AI',
        'Quick Support & Call back requests',
        'Advanced Dashboard Analytics',
        'Portfolio Crown icon at profile',
      ],
    },
    {
      key: 'bureaucrat',
      label: 'Bureaucrat',
      features: [
        'Highest visibility',
        '30% higher RPM (Earn more per million impressions)',
        'Up to ₹25,000 Ad Credits',
        'Unlimited Club Ownerships',
        'Ad-free experience',
        'Access to Ask AI',
        'Quick Support & Call back requests',
        'Free Startup Consultation',
        'Advanced Dashboard Analytics',
        'Bureaucrat Crown icon at profile',
      ],
    },
  ],
};

export function getTierSpec(kind: AccountKind, key: TierKey): TierSpec {
  const spec = TIER_BENEFITS[kind].find((t) => t.key === key);
  if (!spec) {
    throw new Error(`No tier spec for ${kind}/${key}`);
  }
  return spec;
}

export interface CompareRow {
  feature: string;
  free: string;
  portfolio: string;
  bureaucrat: string;
}

export const COMPARE_ROWS: Record<AccountKind, CompareRow[]> = {
  individual: [
    { feature: 'Web Network uploads',  free: '3',     portfolio: '6',          bureaucrat: '10' },
    { feature: 'Private uploads',      free: '6',     portfolio: '15',         bureaucrat: 'Unlimited' },
    { feature: 'Per-project size',     free: '200 MB', portfolio: '4 GB',      bureaucrat: '5 GB' },
    { feature: 'Collaboration limit',  free: '10',    portfolio: '20',         bureaucrat: 'Unlimited' },
    { feature: 'Dev consultation',     free: '—',     portfolio: '1 call',     bureaucrat: '3 calls' },
    { feature: 'RPM boost',            free: '—',     portfolio: '+30%',       bureaucrat: '+50%' },
    { feature: 'Visibility',           free: 'Standard', portfolio: 'Increased', bureaucrat: 'Highest' },
    { feature: 'Ads on social page',   free: 'Shown', portfolio: 'Hidden',     bureaucrat: 'Hidden' },
    { feature: 'Advertisement access', free: '—',     portfolio: '✓',          bureaucrat: '✓' },
    { feature: 'Club ownerships',      free: '0',     portfolio: '2',          bureaucrat: 'Unlimited' },
    { feature: 'Ad credits',           free: '—',     portfolio: '—',          bureaucrat: '₹1,000' },
    { feature: 'Dashboard analytics',  free: '—',     portfolio: '✓',          bureaucrat: '✓' },
    { feature: 'Crown icon',           free: '—',     portfolio: 'Portfolio',  bureaucrat: 'Bureaucrat' },
    { feature: 'Support',              free: 'Standard', portfolio: 'Quick',   bureaucrat: 'Quick + Call back' },
  ],
  company: [
    { feature: 'Visibility',           free: 'Standard', portfolio: 'Increased',  bureaucrat: 'Highest' },
    { feature: 'RPM',                  free: 'Standard', portfolio: '+15%',       bureaucrat: '+30%' },
    { feature: 'Ad credits',           free: '—',     portfolio: 'Up to ₹10,000', bureaucrat: 'Up to ₹25,000' },
    { feature: 'Club ownerships',      free: '2',     portfolio: '20',            bureaucrat: 'Unlimited' },
    { feature: 'Ads on feed & videos', free: 'Shown', portfolio: 'Hidden',        bureaucrat: 'Ad-free' },
    { feature: 'Ask AI',               free: '—',     portfolio: '✓',             bureaucrat: '✓' },
    { feature: 'Startup consultation', free: '—',     portfolio: '—',             bureaucrat: 'Free' },
    { feature: 'Analytics',            free: 'Basic', portfolio: 'Advanced',      bureaucrat: 'Advanced' },
    { feature: 'Crown icon',           free: '—',     portfolio: 'Portfolio',     bureaucrat: 'Bureaucrat' },
    { feature: 'Support',              free: 'Standard', portfolio: 'Quick + Call back', bureaucrat: 'Quick + Call back' },
  ],
};
