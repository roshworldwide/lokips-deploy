/**
 * The single source of truth for Lokips' public legal documents.
 *
 * They live on the about.lokips.com site (client 2026-08-10), NOT in the app.
 * Before this the same three documents were linked from five different places
 * with three different (all wrong) targets: the about.lokips.com ROOT, a dead
 * `info.lokips.com`, and relative `/terms` + `/privacy` paths that have no
 * route and so 404'd inside the SPA. Everything imports from here so they can
 * never drift apart again.
 */
export const LEGAL_LINKS = {
  terms: 'https://about.lokips.com/terms',
  guidelines: 'https://about.lokips.com/guidelines',
  privacy: 'https://about.lokips.com/privacy',
} as const;

export type LegalDoc = keyof typeof LEGAL_LINKS;

/**
 * Open a legal document in a new tab. `noopener,noreferrer` matters here: these
 * are cross-origin targets, and without it the opened page can reach back
 * through `window.opener`.
 */
export function openLegal(doc: LegalDoc): void {
  window.open(LEGAL_LINKS[doc], '_blank', 'noopener,noreferrer');
}
