package com.lokips.android.core.common

/**
 * The single source of truth for Lokips' public legal documents.
 *
 * They live on the about.lokips.com site (client 2026-08-10), NOT in the app.
 * Before this the same three documents were linked from three different screens
 * with two different (both wrong) targets: the about.lokips.com ROOT, and a
 * dead `info.lokips.com`. Everything reads from here so they can never drift
 * apart again. Mirrors web's `src/lib/legalLinks.ts`.
 */
object LegalLinks {
    const val ABOUT = "https://about.lokips.com"
    const val TERMS = "https://about.lokips.com/terms"
    const val GUIDELINES = "https://about.lokips.com/guidelines"
    const val PRIVACY = "https://about.lokips.com/privacy"
}
