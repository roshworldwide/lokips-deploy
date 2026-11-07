# Refer & User Fest: what iOS needs from the server and the website

For the backend and web teams. The API in `backend/src/routes/refer.routes.ts` (migration 070, `f72c62b`) is live and the iOS screens read it. These are the gaps between it and Part C of the pack, checked against the source on 7 Nov 2026.

## Stops the feature working for people

1. **Invite links go nowhere.** There's no `/invite/{code}` page in `web/` (C8), so a friend who taps a shared link doesn't land on anything that helps them sign up. The code is the only thing they have, and only the apps ask for it.
2. **iPhones never open invite links in the app.** `https://lokips.com/.well-known/apple-app-site-association` answers the website's HTML, and Apple's CDN has nothing for `lokips.com`. It needs a JSON file listing `/invite/*` (and the existing `/post`, `/profile` and `/tool` paths, which don't open the app today for the same reason). `android/deploy/assetlinks.json` is Android's equivalent; there's no iOS one in the repo.
3. **Nothing delivers the gifts.** `drawAndClaim` saves the claim as `sending`, and the app then tells the person "Applied to your account within 24 hours. We will email you when it is live." No code reads `refer_claims` to do that (C9), so today a person has to, or the promise is broken.

## Decisions needed

4. **Diwali is off.** `refer_campaigns` seeds `diwali` as `active = 0` with no dates, and there are no `diwali` gifts, so the card is hidden. The pack's window is 3 to 12 November 2026. Turning it on is an UPDATE plus gift rows; with no gifts, a claim answers "Every gift has been claimed."
5. **The gifts differ from the pack.** Live: Executive Room for 1, 3 or 12 months. Pack (A12): Netflix, Prime, Grok, Developer Help, Portfolio, Bureaucrat. The app shows whichever the server sends. Image gifts need `image_url` on the CDN, and permission for the logos.

## Fraud and fairness

6. **iOS has no device check.** `POST /refer/device` is `.strict()` and only knows Play Integrity's fields, so the app sends `{ "platform": "ios" }`, which records `unverified`, and that counts. Two accounts on one iPhone both count, and one phone can claim twice (C2, C4). To enforce it: accept `deviceCheckToken`, verify it with Apple using a DeviceCheck key from the Developer account, and tell iOS. **Don't route it through `integrityToken`:** that goes to Google, and a 400 from Google records `failed`.
7. **The draw uses `Math.random()`.** C6 asks for a cryptographically secure number, because prizes depend on it (`lib/refer.ts:423`). `crypto.randomInt` is a small change. Invite codes use it too (`lib/refer.ts:35`).
8. **No `refer_draws` log and no review flag** (C6 steps 5 and 6), so the odds can't be audited and suspicious claims aren't held back.

## Smaller

9. **The `refer_*` analytics events aren't in `lib/analytics/catalogue.ts`,** so the server throws away what iOS sends (D1).
10. **No Refer notifications are sent** (C10). When they are, iOS needs work too: the app opens `lokips://refer`, `lokips://refer/joining` and `lokips://refer/diwali`, but a push can't reach them yet, because `LokipsPushPayload` reads no URL.
