# Element-by-Element Web→iOS Parity Matrix

Web (`src/`) is the design + behavior truth; iOS must match the web mobile
version (390×844). Status legend:

- **Match** — already identical, no change needed.
- **Fixed** — brought to parity in this mission.
- **Pending** — gap identified, scheduled in a later batch of the same group.
- **N/A-platform** — genuinely inappropriate on iOS (one-line reason given).

Method per screen: web source file is the spec → screenshot web 390×844 →
screenshot simulator → diff every element → implement → re-screenshot.

---

## GROUP 1 — Auth & Onboarding

Web sources: `pages/Auth.tsx` (the live flow), `components/EmailVerification.tsx`,
`components/PhoneVerification.tsx`, `components/ForgotPassword.tsx`,
`pages/CreateCompany.tsx`, `components/CountryCodePicker.tsx`,
`lib/phoneCountries.ts`.
iOS: `Features/Auth/*`, `Features/Companies/CreateCompanyView.swift`,
`Components/CountryCodePicker.swift`, `Components/OTPBoxesField.swift`.

> **Note on the live web auth flow:** the real auth lives in `Auth.tsx`
> (landing → Login/Signup/Forgot modals → embedded onboarding). `Login.tsx` /
> `Signup.tsx` are **legacy** standalone pages (Signup is even simulated) and
> `Onboarding.tsx` immediately redirects to `/auth` — iOS correctly mirrors
> `Auth.tsx`, not the legacy pages.

### Batch 1 (this commit) — shared component + verification & picker screens

#### Shared: OTP entry (`OTPBoxesField`) + emoji header (`EmojiCircle`) — NEW
| Element | Web | iOS before | Status |
|---|---|---|---|
| Code input | 6 single-digit boxes, 48×56, radius 10 | single text field | **Fixed** |
| Border states | red on error / blue when filled / gray otherwise | n/a | **Fixed** |
| Auto-advance + backspace | yes | n/a | **Fixed** |
| Paste fills all 6 | yes | n/a | **Fixed** (hidden field) |
| OS one-time-code autofill | `autoComplete=one-time-code` | n/a | **Fixed** (`.oneTimeCode`) |
| Auto-submit on 6th digit | yes (Email/Phone confirm) | n/a | **Fixed** (`onComplete`) |
| Emoji header | 64px gray circle + emoji | logo / none | **Fixed** (`EmojiCircle`) |

#### EmailVerification (`EmailVerification.tsx`)
| Element | Web | iOS before | Status |
|---|---|---|---|
| Layout | centered | left-aligned | **Fixed** |
| Icon | 📧 in 64px gray circle | LokipsLogo 56px | **Fixed** |
| Heading | "Verify your email" (22/800) | matched text, wrong align | **Fixed** |
| Subtitle | "We sent a 6-digit code to **{masked}**" | full email shown | **Fixed** (masking) |
| Email mask | `(.{2})(.*)(@.*)` → first 2 + min(rest,5)`*` + domain | none | **Fixed** (`ab*@abc.com`) |
| Code input | 6 boxes, auto-submit, no Verify button | single field + Verify button | **Fixed** |
| Error text | "Invalid code. Please try again." (red) | "That code didn't work…" | **Fixed** |
| Verifying state | "Verifying..." (blue) | none | **Fixed** |
| Resend row | "Didn't receive the code? " + "Resend code"/"Resend in {n}s" (30s) | "Resend code (Ns)" | **Fixed** |
| Send-fail msg | "Could not send a code. Tap "Resend code" to try again." | — | **Fixed** |
| Back action | "← Go back" (gray) | "Sign out" | **Fixed** (label) |
| Dev hint | (none) | "Dev: the code is 000000." | **Fixed** (removed) |
| States: loading/empty/populated/error | all present | partial | **Fixed** |

#### PhoneVerification — block / hard gate (`PhoneVerification.tsx`)
| Element | Web | iOS before | Status |
|---|---|---|---|
| Layout | centered (maxWidth 420) | left-aligned | **Fixed** |
| Phone step icon | 📱 in 64px circle | none | **Fixed** |
| Heading | "Verify your phone number" (22/800) | `.title2` | **Fixed** (font) |
| Subtitle | "Your 24-hour grace period has ended. Please verify your phone number to continue using Lokips." | matched | **Match** |
| Country picker | flag + dial + chevron | matched | **Match** |
| Phone input placeholder | "{lengthHint} (digits only)" → "10 digits (digits only)" | "0000000000" | **Fixed** (`digitsHint`) |
| Phone error | "Enter a valid {name} number ({hint})." | matched | **Match** |
| Primary button | **blue** "Send Verification Code"/"Sending…" | **black** "Send verification code" | **Fixed** (color + label) |
| OTP step icon | 🔐 | none | **Fixed** |
| OTP heading | "Enter OTP" | "Enter the 6-digit code sent to…" | **Fixed** |
| OTP subtitle | "Code sent to {e164}" | (in heading) | **Fixed** |
| OTP input | 6 boxes | single "123456" field | **Fixed** |
| OTP button | blue "Verify"/"Verifying…" | black "Verify" | **Fixed** (color) |
| Change number | "← Change number" | "Change number" | **Fixed** (arrow) |
| Empty OTP error | "Enter the 6-digit code." | length-hint | **Fixed** |
| Done step | ✅ "Phone Verified!" / "Redirecting you to Lokips…" | none | **Fixed** |

#### ForgotPassword (`ForgotPassword.tsx`)
| Element | Web | iOS before | Status |
|---|---|---|---|
| Steps | 4: find → code → newpass → done | 3: request → confirm(code+pw) → done | **Fixed** |
| Layout | centered, emoji headers | left-aligned, no emoji | **Fixed** |
| find: icon/heading/subtitle | 🔑 "Find your account" / "Enter your email or phone number" | "Find your account" / different subtitle | **Fixed** |
| find: input | "Email or phone number" | "Email or username" | **Fixed** |
| find: button | "Find Account" (black; disabled when empty) | "Send reset code" (blue) | **Fixed** (label + black) |
| find: back link | "← Back to login" | (toolbar Cancel only) | **Fixed** |
| code: icon/heading/subtitle | 📬 "Enter reset code" / "We sent a code to your email and phone number" | (merged into confirm) | **Fixed** |
| code: input | 6 boxes | single field | **Fixed** |
| code: button + error | "Verify Code" / "Enter the 6-digit code." | — | **Fixed** |
| newpass: icon/heading/subtitle | 🔒 "Create new password" / "Must be at least 6 characters" | "Set a new password" / other | **Fixed** (verbatim, incl. web's 6-vs-8 copy) |
| newpass: fields | "New password" + "Confirm new password" | only "New password" | **Fixed** (added confirm) |
| newpass: validation | <8 "Password must be at least 8 characters"; mismatch "Passwords do not match"; fail "Invalid or expired code." | partial | **Fixed** |
| newpass: button | "Reset Password" (black) | "Reset password" (blue) | **Fixed** |
| done: icon/heading/subtitle | ✅ "Password Reset!" / "Redirecting to login..." + auto-redirect 2s | checkmark + other text + button | **Fixed** |
| Dev hint | (none) | "Dev: the code is 000000." | **Fixed** (removed) |

#### CountryCodePicker (`CountryCodePicker.tsx` / `phoneCountries.ts`)
| Element | Web | iOS | Status |
|---|---|---|---|
| Country list | 25, India default | 25, India default | **Match** |
| Trigger | flag + dial + chevron | matched | **Match** |
| Row layout | flag + name + dial | flag + name + dial + checkmark(selected) | **Match** |
| Search fields | name + dialCode + **ISO code** | name + dialCode only | **Fixed** (added ISO code) |
| `digitsHint` | "10 digits" / "9–10 digits" | (only full error) | **Fixed** (added) |

#### AuthLanding (`Auth.tsx` landing) — partial
| Element | Web | iOS | Status |
|---|---|---|---|
| Logo / "Lokips" / "It Starts Here" / "Join Now." | ✓ | ✓ | **Match** |
| Google / Apple buttons | ✓ | ✓ | **Match** |
| "or" divider, "Create account" (blue), legal text | ✓ | ✓ | **Match** |
| "Already have an account?" + "Sign in" (outline, blue text) | ✓ | ✓ | **Match** |
| Footer links About / Terms / Privacy | tappable → about.lokips.com | plain Text | **Fixed** (now `Link`) |
| Footer "© 2026 Lokips" | ✓ | ✓ | **Match** |
| Top-right "Company" button | → `/create-company` | opens Signup sheet | **Pending** (needs CreateCompany rebuild, Batch 2) |

### Batch 2 — entry & wizard screens (this commit)

#### Login (`Auth.tsx` Sign-in modal)
| Element | Web | iOS before | Status |
|---|---|---|---|
| Flow | **2 steps**: identifier → "Next", then password → "Log in" | single form, "Sign in" | **Fixed** |
| Heading | "Sign in to Lokips" both steps | matched | **Match** |
| Step 1 | Google/Apple, "or", "Email, or username", "Next", "Forgot password?", "Don't have an account? Sign up" | all on one screen | **Fixed** |
| Step 1 empty-id error | "Enter email or username" | — | **Fixed** |
| Step 2 | "Password" (eye toggle), "Log in", "Sign up" footer | — | **Fixed** |
| Step 2 empty-pw error | "Please enter your password" | — | **Fixed** |
| Back arrow on step 2 | yes (→ step 1) | n/a | **Fixed** |
| QA test harness | n/a | single-form login | **Fixed** (updated to 2-step; `test_loginReachesFeed` passes) |

#### Signup (`Auth.tsx` Create-account modal)
| Element | Web | iOS before | Status |
|---|---|---|---|
| Flow | **3 input steps** + email-verify | single form | **Fixed** |
| Step 1 heading | "Create your account" | "Create your account" | **Match** |
| Step 1: Name + char counter | "Name", `{n}/50` | name field, no counter | **Fixed** |
| Step 1: Email | "Email" | ✓ | **Match** |
| Step 1: Date of birth | bold label + helper + Month/Day/Year selects | absent | **Fixed** |
| Step 1 validation | "Name is required" / "Enter a valid email address." / "Date of birth is required" | — | **Fixed** |
| Step 2 heading | "Choose your username" | — | **Fixed** |
| Step 2: live availability | Checking… / ✓ available / ✗ taken / invalid (verbatim) + Next gated | none | **Fixed** (300ms debounce, regex `^[a-z][a-z0-9_]{2,19}$`, fail-open) |
| Step 3 heading + subtitle | "You'll need a password" / "Make sure it's 8 characters or more." | — | **Fixed** |
| Step 3: password + "Create account" | <8 → "Password must be at least 8 characters" | confirm-pw + account-type picker (non-web) | **Fixed** (removed confirm-pw + picker) |
| Email verification (web step 4) | 6-box verify before signUp | — | **N/A-platform** (no pre-account email OTP; handled by the post-signup EmailVerification gate — same visual flow) |
| DOB persistence | collected, **not sent** to signUp | — | **Match** (UI-only on both) |
| Email TLD whitelist | 50+ allowed TLDs | basic format check | **Pending** (minor; basic regex covers common case) |

#### CreateCompany (`CreateCompany.tsx`)
| Element | Web | iOS before | Status |
|---|---|---|---|
| Header | 🏢 "Create Company Account" + "Step {n} of {N} - {label}" + progress bar | "New company" + bare bar | **Fixed** |
| Steps | 5 (basic+branding, contact+location, about, credentials, email-verify) | 3 (identity, location, details) | **Fixed** (4-step unauth / 3-step authed; verify via gate) |
| Step 1 | Company Name*, Company User ID* (+helper, sanitized, ≤30), Industry* (16), Company Size* (8) | name/tagline/industry/size text | **Fixed** |
| Step 1 validation | "Please fill in all required fields" / "Company User ID must be at least 3 characters long" | — | **Fixed** |
| Step 2 | Website, Company Email*, Phone (dial+tel), Country* (default India), City*, Address | country/city/address/website text | **Fixed** |
| Country select | 195 countries | text field | **Fixed** (Locale-generated, default India) |
| Step 3 | Tagline (≤100 + counter), Company Description* (≤2000 + counter) | description text | **Fixed** |
| Step 4 | Admin Email (business)*, Password*, Confirm Password* (match indicator), Terms box | absent | **Fixed** |
| Step 4 validation | business-email-only / mismatch / <8 (verbatim) | — | **Fixed** |
| Landing "Company" button | → CreateCompany | opened Signup | **Fixed** (full-screen cover) |
| Email verify (web step 5) | 6-digit before account | — | **N/A-platform** (post-signup gate; no pre-account OTP) |
| Logo / Banner upload | dashed dropzones (optional) | absent | **Pending** (image upload is a follow-up; backend takes URLs) |
| Industries / Sizes lists | 16 / 8 (verbatim) | free text | **Fixed** (exact lists) |

#### Onboarding (`Auth.tsx` embedded) — verified match
| Element | Web | iOS | Status |
|---|---|---|---|
| Step 1 heading/subtitle | "What are you interested in?" / "Select topics to personalize your feed" | identical | **Match** |
| Topic chips | 20-item TOPICS array | identical 20 items, verbatim | **Match** |
| Counter | "Select {3-n} more" / "{n} selected ✓" | identical | **Match** |
| "Next →" gated <3 | ✓ | ✓ | **Match** |
| Step 2 heading/subtitle | "Suggested accounts to follow" / "Follow at least 3 accounts" | identical | **Match** |
| Suggestions | `searchUsers('a',10)` excl. self | `userService.search("a",10)` excl. self | **Match** |
| Row + Follow/Following | ✓ | ✓ | **Match** |
| "Finish →" gated <3 | ✓ | ✓ | **Match** |

---

### Group 1 verification log
- iOS build: **green** (Debug, iPhone 17 Pro).
- Captured (DB-toggled gates): EmailVerification ✅ (📧, masked `ab*@abc.com`, 6 boxes, "Resend in {n}s", "← Go back"); PhoneVerification ✅ (📱, "10 digits (digits only)", blue "Send Verification Code").
- Remaining Group-1 captures (Login 2-step, Signup wizard, CreateCompany wizard) land with Batch 2.
