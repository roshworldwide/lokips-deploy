import Foundation

/// The single source of truth for Lokips' public legal documents.
///
/// They live on the about.lokips.com site (client 2026-08-10), NOT in the app.
/// Before this the same three documents were linked from three different
/// screens with two different (both wrong) targets: the about.lokips.com ROOT,
/// and a dead `info.lokips.com`. Everything reads from here so they can never
/// drift apart again. Mirrors web's `src/lib/legalLinks.ts` and Android's
/// `core/common/LegalLinks.kt`.
enum LegalLinks {
    static let about = "https://about.lokips.com"
    static let terms = "https://about.lokips.com/terms"
    static let guidelines = "https://about.lokips.com/guidelines"
    static let privacy = "https://about.lokips.com/privacy"
}
