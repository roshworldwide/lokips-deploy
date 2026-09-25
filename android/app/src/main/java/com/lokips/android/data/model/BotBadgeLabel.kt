package com.lokips.android.data.model

/** Badge text when the backend flags a bot but sends no label. */
const val DEFAULT_BOT_LABEL = "Automated"

/**
 * Resolves the bot badge text for an `isBot` / `botLabel` pair (or the
 * `authorIsBot` / `actorIsBot` variants). The backend only sends the pair for a
 * bot whose badge is switched on, so the badge shows iff [isBot] is true; null
 * means "no badge".
 */
fun botBadgeLabel(isBot: Boolean, label: String?): String? =
    if (isBot) label?.trim()?.takeIf { it.isNotEmpty() } ?: DEFAULT_BOT_LABEL else null
