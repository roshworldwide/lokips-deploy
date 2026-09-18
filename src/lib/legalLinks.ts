export const LEGAL_LINKS = {
  terms: 'https://about.lokips.com/terms',
  guidelines: 'https://about.lokips.com/guidelines',
  privacy: 'https://about.lokips.com/privacy',
} as const;

export type LegalDoc = keyof typeof LEGAL_LINKS;

export function openLegal(doc: LegalDoc): void {
  window.open(LEGAL_LINKS[doc], '_blank', 'noopener,noreferrer');
}
