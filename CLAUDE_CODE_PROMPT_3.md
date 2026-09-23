# MISSION 3: iOS Finalization — Clean Build, Launch, and Live Review Loop

You are working in the Lokips monorepo on branch **`production-hardening`**. All feature work is DONE (Missions 1–2; see `HARDENING_PROGRESS.md`): the native SwiftUI app (120 Swift files under `ios/`) is feature-complete, including Razorpay checkout (`PaymentsService.swift`) and native-feel polish. This mission has two parts:

- **Part 1 (autonomous):** get the app to a clean build, launch it in the Simulator against the local backend with seeded data, and run a self-QA pass with screenshots.
- **Part 2 (interactive loop):** the owner reviews the running app manually and reports issues to you one batch at a time; you fix, rebuild, relaunch, repeat — until the owner says done.

## Rules (carried over, non-negotiable)

- **DESIGN FREEZE**: fix bugs, never redesign. No layout/color/typography/navigation changes unless the owner explicitly asks for one as a reported issue. When a fix could be done "ugly but unchanged" vs "nicer but different", choose unchanged.
- Backend and web are hardened and tested — **don't touch them** except: (a) a backend bug is the true root cause of an iOS issue (fix minimally + add a test), or (b) seeding/dev-data needs. Run `cd backend && npm test` after any backend change.
- Commit after Part 1, and after each fix-batch in Part 2, on `production-hardening`. Never push without asking.
- Keep `IOS_REVIEW_LOG.md` (create at repo root): one row per reported issue → root cause → fix → commit → status. This is the artifact of the review loop.

---

## PART 1 — Clean build + launch (autonomous)

### 1. Toolchain + project generation
```bash
xcode-select -p                          # confirm Xcode CLT points at full Xcode
cd ios
brew bundle || brew install xcodegen     # Brewfile pins xcodegen/fastlane
xcodegen                                 # regenerate LokipsiOS.xcodeproj from project.yml
```
If SPM resolution stalls: `xcodebuild -resolvePackageDependencies -project LokipsiOS.xcodeproj`.

### 2. Backend up + seeded (the review needs real content)
```bash
cd backend && npm install && npm run dev &        # port 4000, NODE_ENV=development
npm run seed                                       # 50 users / 200 posts / clubs / jobs — DEV ONLY
curl -s http://localhost:4000/health               # {"ok":true}
```
Login credentials for review: any seeded user, password **`Lokips@2026`**. Print 3 seeded usernames for the owner (query: `sqlite3 backend/data/lokips.db "SELECT username FROM users LIMIT 3"`). Dev-mode notes for the reviewer: phone/email OTP accepts **`000000`** (dev only), payments auto-settle (`PAYMENTS_ENABLED=false`), so every flow is walkable without real services.

### 3. Clean build — zero errors, triage warnings
```bash
SIM=$(xcrun simctl list devices available | grep -m1 -oE "iPhone 1[5-7][^(]*" | xargs)  # newest available iPhone
xcodebuild -project LokipsiOS.xcodeproj -scheme LokipsiOS \
  -destination "platform=iOS Simulator,name=$SIM" \
  CODE_SIGNING_ALLOWED=NO clean build 2>&1 | tail -40
```
- Build errors: fix all.
- Warnings: fix real ones (deprecations on iOS-17 APIs, unused results, Sendable warnings); leave purely cosmetic ones but list them in `IOS_REVIEW_LOG.md` under "Known warnings".
- Run the unit tests: `xcodebuild test` with the same destination (3 test files exist: APIError, FeedStore, ModelDecoding). Must pass.

### 4. Launch in Simulator
```bash
xcrun simctl boot "$SIM" 2>/dev/null; open -a Simulator
APP=$(find ~/Library/Developer/Xcode/DerivedData -name "Lokips.app" -path "*iphonesimulator*" | head -1)
xcrun simctl install booted "$APP"
xcrun simctl launch booted com.lokips.ios
```
Note: the Simulator reaches the host's backend at `localhost:4000` directly — Debug config already points there (`BuildConfig.swift` / Info.plist `LokipsAPIBaseURL`).

### 5. Self-QA pass BEFORE handing over (screenshot each step)
Walk these flows yourself, screenshotting with `xcrun simctl io booted screenshot qa/NN-name.png` (create `qa/`, gitignore it). Fix anything broken you find — don't hand the owner a broken build:
1. Cold launch → login (seeded user) → feed loads with posts and images.
2. Compose a text post → appears at top of feed. Like + repost a post (haptic fires, counts update).
3. Open a post → reply → nested reply renders.
4. Profile (own) → posts/followers render; edit bio → persists after relaunch.
5. Search → find a seeded user → follow.
6. Messages → open/start a conversation with a seeded user → send a message.
7. Notifications tab renders (likes/replies from seeding or your actions).
8. Clubs → open a club → posts list. Jobs → open a job → apply.
9. Tools/Marketplace tab → open a tool detail.
10. Premium → start subscribe → dev-mode order auto-settles → tier badge updates. Job credits purchase ditto.
11. Logout → token revoked (relaunch lands on login).

Compile the screenshots + any fixes into the Part 1 summary. Then tell the owner exactly: app is running in Simulator `$SIM`, login `<username>` / `Lokips@2026`, OTPs are `000000`, payments auto-settle — **begin your manual review**.

### Part 1 exit criteria
- 0 build errors; tests green; app installed + launched; all 11 self-QA flows pass with screenshots; `IOS_REVIEW_LOG.md` created with the self-QA result table; one commit.

---

## PART 2 — Owner review loop (interactive)

The owner will use the app and report issues in plain language ("the feed jumps when I scroll back", "avatar wrong on replies", "crash when opening club X"). For each batch:

1. **Reproduce first.** Re-run the scenario in the Simulator (use `xcrun simctl` + screenshots; read device logs via `xcrun simctl spawn booted log stream --predicate 'processImagePath contains "Lokips"' --level debug` for crashes). If you cannot reproduce, say so and ask for the exact steps — don't fix blind.
2. **Diagnose root cause** — say whether it's iOS code, backend data/contract, or seeded-data weirdness, and prove it (log line, response payload, stack trace).
3. **Fix minimally** under the design freeze. If the correct fix requires a visible design change, present the option and WAIT for owner approval.
4. **Rebuild + relaunch** (steps 3–4 above), re-run the specific repro + the nearest self-QA flow to catch regressions.
5. **Log it** in `IOS_REVIEW_LOG.md` (issue → cause → fix → commit hash → VERIFIED) and commit the batch: `iOS review fix: <short list>`.
6. Report back concisely: what was wrong, what changed, what to re-test. Then wait for the next batch.

Crash protocol: grab the `.ips` from `~/Library/Logs/DiagnosticReports/` (or simctl log stream), symbolicate if needed, include the responsible frame in the log entry.

Do not declare the mission complete — the OWNER declares it complete. When they do: final commit, summarize `IOS_REVIEW_LOG.md`, and remind them the next step is `deploy/DEPLOY_DAY.md` then TestFlight (Fastlane `beta` lane; needs App Store Connect API key — see `ios/fastlane/Fastfile`).

Begin Part 1 now.
