# Refer & User Fest on iOS

The iOS side of `Lokips_Refer_iOS_Pack`: the hub, Joining gift, Diwali Gift, User Fest, the invite code at sign-up and the "invited you" pop-up. The server is built separately (`backend/src/routes/refer.routes.ts`, migration 070, in `lokipsmail-bot/lokips-official`); what it still lacks is in [refer-backend-todo.md](refer-backend-todo.md).

## How the app does what the pack asked about (task 1)

| Question | Answer |
|---|---|
| Side menu | `Features/More/NavDrawer.swift`. Rows are the `items` array, drawn by `row(...)`; an `asset:` icon is a template image in a 24 x 24 box. `moreRow` is drawn right after `items`. |
| How it opens screens | `onNavigate(DrawerAction)` to `MainTabView.handleDrawer`, which pushes onto `homePath`, the Social tab's stack. |
| Stack and path | `FeedTabView`'s `NavigationStack(path:)`, a `NavigationPath`, so `ReferRoute` values are pushed as they are. `referDestinations` is applied once, at that stack's root. |
| API client | `HTTPClient` (actor): a bearer token from the keychain, base URL `BuildConfig.apiBaseURL` (`https://api.lokips.com/api/v1`). So the pack's `v1/refer` is `/refer` here. |
| Image loader | `CachedImage` (Nuke). |
| Analytics | `Analytics.shared.track(AnalyticsEvent, [String: AnalyticsValue])`. |
| Toast | `ToastCenter.shared.show(_:)`. |
| Sign-up | `Features/Auth/SignupView.swift` (steps: details, username, password, emailed code), `AuthStore.signUp`, `SignUpPayload`. |
| Links | `RootView`'s `.onOpenURL`, then `MainTabView.open(_:)` and `DeepLink.parse`. `applinks:lokips.com` was already in the entitlements. |
| Follow | `FollowService.follow(userId)`, then `AuthStore.setFollowing`. |
| Profile, tool, upload | Push `FeedTabView.Route.profile(handle)`, `MoreRoute.tool(id)`, `MoreRoute.publishTool`. |
| One store per session | `@State` on `MainTabView` (`ReferSession`), which `RootView` rebuilds per account with `.id(user.id)`. |
| Flags | No remote flag service: a `UserDefaults` key with a default, as `SettingsFeatureFlags`. |

## The side-menu row

Per the owner's instruction: **Refer & User Fest**, icon `IMG_5099.png`, directly above **More**. That's also directly below Developer Consult, so it's the spot the pack's A13 names too. The name is the pack's spelling, the same as the hub's title.

**The icon** isn't used as it arrived. `IMG_5099.png` is a 1290 x 973 JPEG with a white background, and the menu draws icons as 24 x 24 template images. As delivered it would be a solid, stretched block. `ReferUserFest.imageset` is the same drawing, cropped to its ink, centred on a square, with white made transparent so it tints with the other icons and works in dark mode. Its strokes are thickened by 10 source pixels a side (0.27 pt to about 0.8 pt at 24 pt), because the original is a hairline at that size, and any thicker fills in the small gift in the middle.

## Where this differs from the pack, and why

Part B is in `Features/Refer/` as written, apart from these.

**The server differs from Part C:**
- `registerDevice` sends `iosDeviceHash`, a hash of an id kept in the keychain, which outlives deleting the app. The pack's DeviceCheck token can't be verified: the server has no Apple key for it. It stops ordinary repeat sign-ups on one phone, not someone who alters the app.
- An unknown invite answers `404 { code: "NotFound" }`, not `invite_not_found`. `HTTPReferAPI.invite` maps it, or a wrong code would never show "This invite code isn't valid."
- A gift's `detail`, a claim's `gift` and a Diwali page's `endsAt` can be null on the server. They have defaults, so one null can't blank a screen. A page with no end date leaves out its "Ends" line.
- A gift with no image draws its first letter, not always "D", and not a blank. The live gifts are `mark: "image"` with no address until there's permission for the logos.
- `refer_v1` defaults **on**, not off (D2). The app has no remote flags, the server is live, and the owner asked for it. There's no way to turn it off for people without a release, though the server's `REFER_ENABLED=false` makes the pages read "Couldn't load this."

**Bugs in the pack:**
- The ceremony's box button used `.buttonStyle(.plain)`, which dims a disabled button. The opened box is disabled, so the prize looked faded at the reveal, unlike `design/07-opened.png`.
- The "invited you" pop-up used `try? await follow(...)`, then closed as if it had worked. That follow counts toward the inviter's gift and nothing asks for it again, so it now stays open and offers another try.
- The sign-up field only took a bare code, but the Joining page only shows inviters their link, so a pasted link read "This invite code isn't valid." `ReferInviteLink.code(fromTyped:)` takes a code, a link with or without `https://`, or the whole shared message.

**Fitting the app:**
- `HTTPReferAPI` goes through `HTTPClient`, with B3's rule kept: only a 4xx is a refusal; 5xx, 408, 429, no connection or an unreadable answer is "try again".
- `CachedImage` and `UserAvatar` replace `AsyncImage`, as the pack invites.
- The code field is on the password step, the last one before the request. The "invited you" pop-up is due when the email code is verified, because that's when the account exists.
- `.onOpenURL` moved from `MainTabView` to `RootView`, which is always on screen, and links now wait in `DeepLink.pending` until the landing page or `MainTabView` takes them. A link that launches the app can arrive before `MainTabView` exists, even with the session already signed in, and was lost. This helps the app's post, profile and tool links too, which had the same gap.
- A pending code is dropped on reaching the signed-in app, so a link followed before signing in can't credit a later account. The pop-up is tied to the account that signed up (`invitedByOwner`).
- `FeedTabView` takes the store, only to register the destinations.

## Not covered by iOS

See [refer-backend-todo.md](refer-backend-todo.md).

## Status

Done: the row, all of Part B, the phone call, invite links, the sign-up field, the pop-up, previews and tracking. Submitted as 1.0.23 (build 69) on 7 Nov 2026.

Tested on simulators (iOS 27 and iOS 26.4, light, dark, the largest text and a smaller phone) with `LokipsiOSUITests/ReferTour` and `LokipsiOSTests/ReferTests`. `LokipsiOSUITests/ReferLiveTour` drives the real app against the real server code on a local database: a real code, sign-up with it, onboarding, the pop-up, follow, and a real draw. Seed with `ios/tools/seed_refer_tour.sh`. After touching links, run `ReferTour`'s `test_18`, `test_19` and `test_31` with `-test-iterations 10`: on iOS 27 `app.open` relaunches the app, so they exercise a cold launch.

Not tested yet (Part E, 23):
- production with a signed-in account: the server is deployed, but no real claim has been made;
- on a real iPhone, including the phone call, which does nothing on a simulator, and Universal Links, which also need the website deployed;
- below iOS 26.4, because no older simulator can be installed.
