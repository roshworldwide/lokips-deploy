const DRAFT_KEY = 'lokips_company_wizard_draft';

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
  userId: string | null;
  step: number;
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
  }
}

export function clearCompanyWizardDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
  }
}

export function resumableCompanyWizardDraft(userId: string | undefined | null): CompanyWizardDraft | null {
  const draft = readCompanyWizardDraft();
  if (!draft || !draft.emailVerified) return null;
  if (draft.userId && userId && draft.userId !== userId) return null;
  return draft;
}
