/*
 * Lokips Downloads — single source of truth.
 *
 * This is the ONLY file you edit for a routine release. The page reads
 * everything from here: version strings, the APK link and the store URLs.
 * Nothing else needs touching.
 *
 * Store buttons:
 *   null  -> rendered as a locked "In review" tile
 *   "url" -> rendered as a live link, and the short routes /android and /ios
 *            (see netlify.toml) start forwarding to it automatically.
 */
window.LOKIPS_RELEASE = {
  version: '1.0.19',
  channel: 'Stable',
  releasedOn: '2026-08-28',

  apk: {
    url: '/lokips-latest.apk',
    filename: 'lokips-v1.0.19.apk',
    bytes: 5727581,
    minAndroid: 'Android 8.0+',
    abis: 'arm64-v8a, armeabi-v7a, x86_64',
  },

  stores: {
    play: 'https://play.google.com/store/apps/details?id=com.lokips.app&hl=en_IN',
    appStore: 'https://apps.apple.com/in/app/lokips/id6795841896',
    web: 'https://lokips.com',
  },

  links: {
    site: 'https://lokips.com',
    help: 'https://lokips.com/help',
    support: 'https://lokips.com/contact-support',
  },
};
