/**
 * Draft storage for the company-account wizard (`pages/CreateCompany.tsx`).
 *
 * The wizard straddles a hard boundary: until the emailed code is confirmed
 * NOTHING is registered (POST /auth/signup only reserves the name for 24 h), but
 * the moment it IS confirmed the account exists — and the company page still
 * doesn't. Someone who closes the tab in that window owns a real account with
 * nothing attached to it, so on their next visit we have to put them back into
 * the steps they still owe us, with what they already typed.
 *
 * Hence the two rules encoded here:
 *   - fields are saved as the user advances, so they survive that close;
 *   - a draft is only ever RESTORED once `emailVerified` is true. Before that
 *     the account doesn't exist, and the client's rule is that everything is
 *     discarded — so an unverified draft is dead on arrival (and cleared when
 *     the wizard unmounts).
 */

const DRAFT_KEY = 'lokips_company_wizard_draft';

/** Every field the wizard collects, in wizard order. */
export interface CompanyWizardForm {
  companyName: string;
  username: string;
  industry: string;
  companySize: string;
  logo: string;
  banner: string;
  website: string;
  email: string;
  phoneCode: string;
  phone: string;
  country: string;
  city: string;
  address: string;
  description: string;
  tagline: string;
  adminEmail: string;
}

export interface CompanyWizardDraft {
  /** Owner of the draft once the account exists; null while still anonymous. */
  userId: string | null;
  /** The step the user had reached (1-based), so we can resume in place. */
  step: number;
  /** True once the OTP was confirmed — i.e. the account is registered. */
  emailVerified: boolean;
  form: Partial<CompanyWizardForm>;
  savedAt: number;
}

export function readCompanyWizardDraft(): CompanyWizardDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CompanyWizardDraft;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.form !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCompanyWizardDraft(draft: Omit<CompanyWizardDraft, 'savedAt'>): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    /* private mode / quota — the wizard still works, it just can't resume */
  }
}

export function clearCompanyWizardDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * The draft to resume FROM, or null. Only a verified draft is resumable, and
 * only for the account that created it (a draft left behind by another user on
 * a shared device must never leak into someone else's wizard).
 */
export function resumableCompanyWizardDraft(userId: string | undefined | null): CompanyWizardDraft | null {
  const draft = readCompanyWizardDraft();
  if (!draft || !draft.emailVerified) return null;
  if (draft.userId && userId && draft.userId !== userId) return null;
  return draft;
}
