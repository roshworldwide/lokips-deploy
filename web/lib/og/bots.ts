/**
 * Link-preview crawler detection.
 *
 * Lokips is a client-rendered SPA (HashRouter + Vite). Real browsers get the
 * full app and route entirely on the client. Social/chat crawlers — the
 * things that build the preview card when someone pastes a Lokips link into
 * WhatsApp, iMessage, Slack, Twitter/X, LinkedIn, Discord, etc. — do NOT run
 * JavaScript. They fetch the URL once and read whatever <meta> tags come back
 * in the raw HTML. Since our SPA shell only ever ships generic site-wide meta
 * (see src/components/SEO.tsx, which edits tags via useEffect — too late for
 * a crawler to see), every shared link previewed as the same generic
 * "Lokips - Web Network Social Platform" card, never the actual profile/post/
 * tool.
 *
 * middleware.ts uses isBot() to detect these crawlers by User-Agent and,
 * ONLY for them, serve a small pre-rendered HTML document with the real
 * title/description/og:image for that specific page (see meta-html.ts).
 * Everyone else — actual humans — gets the normal SPA untouched.
 *
 * This is inherently a best-effort UA allowlist; new crawlers occasionally
 * ship without a recognizable UA (Apple's iMessage previewer being the
 * notable example — it uses a generic WebKit UA with no distinguishing
 * token, so it can't be reliably targeted this way and will keep seeing the
 * generic fallback card until Apple adds one).
 */
// Search engines and AI search crawlers are listed too: besides the per-page
// cards, a match is what keeps a crawler's *phone* User-Agent (Googlebot
// Smartphone, YandexMobileBot, …) from being 302'd to an app store by the
// phone redirect in middleware.ts — mobile-first indexing would then see no site.
const BOT_UA_PATTERN =
  /facebookexternalhit|Facebot|WhatsApp|Twitterbot|LinkedInBot|TelegramBot|Discordbot|Slackbot|SkypeUriPreview|Pinterest(?:bot)?|redditbot|Googlebot|Google-InspectionTool|bingbot|Applebot|vkShare|W3C_Validator|Yandex|DuckDuckBot|Baiduspider|PetalBot|SeznamBot|Sogou|Yeti|OAI-SearchBot|GPTBot|PerplexityBot|ClaudeBot|Claude-SearchBot|Amazonbot|embedly|iframely|Nuzzel|Outbrain|quora link preview|Bitrix link preview|ViberBot|line-poker|Snapchat|SemrushBot|AhrefsBot|Mail\.RU_Bot/i;

export function isBot(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return BOT_UA_PATTERN.test(userAgent);
}
