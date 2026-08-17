import PhotosUI
import SwiftUI

/// Create-company wizard — native rendering of the web `CreateCompany` flow
/// (`src/pages/CreateCompany.tsx`), matching the Android `CreateCompanyScreen`.
/// Five steps: Basic Information → Contact & Location → About Your Company →
/// Account Credentials → Email Verification.
///
/// When presented unauthenticated (the landing "Company" button) the
/// credentials step signs up a `company`-type account: `POST /auth/signup`
/// reserves the account AND emails THE one verification code, and the step-5
/// confirm is what actually creates the account. The wizard asks the AuthStore
/// to HOLD phase publication while it's on screen — signup → confirm flips
/// signedOut → pendingEmailVerification → signedIn mid-wizard, and publishing
/// those would unmount AuthLandingView (this cover's host) and tear the wizard
/// down.
///
/// A SIGNED-IN owner adding another company walks the same five steps: step 4
/// collects the admin address (no password — the session already authenticates
/// them) and step 5 confirms a plain address verification, mirroring Android's
/// `sessionManager.isSignedIn` branch in `sendVerification`. Only the
/// completing-registration mode (`isCompletingRegistration`, set by the root
/// gate) collapses to the three profile steps.
///
/// The wizard also persists what's been typed (`CompanyWizardDraft`) as the user
/// advances. Before email verification that draft is thrown away on exit —
/// nothing exists server-side yet. After verification the ACCOUNT exists, so the
/// draft is what lets `RootView` reopen this wizard at the remaining step
/// instead of stranding a company account with no company (client 2026-08-11).
struct CreateCompanyView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    /// Draft to resume from — passed by the signed-in root gate when a verified
    /// registration was left unfinished. nil for a fresh wizard.
    var resumeDraft: CompanyWizardDraft? = nil
    /// Android's `CompanyWizardMode.COMPLETE_REGISTRATION`: the account is
    /// already registered and email-verified, so only the profile half of the
    /// wizard remains. Set ONLY by `RootView`'s company gate — deliberately not
    /// inferred from `resumeDraft`, which is nil when verification finished on
    /// another device.
    var isCompletingRegistration: Bool = false
    /// Called instead of `dismiss()` when the wizard is the root gate's content
    /// (there is no presentation to dismiss there, so the ✕ would do nothing).
    var onExit: (() -> Void)? = nil
    var onCreated: ((Company) -> Void)? = nil

    private let service = CompanyService()
    private let authService = AuthService()
    private let uploadService = UploadService()

    @State private var step = 1
    // Step 1
    @State private var companyName = ""
    @State private var companyUserId = ""
    @State private var industry = ""
    @State private var size = ""
    // Step 1 — Company Branding (logo + banner)
    @State private var avatarPicker: PhotosPickerItem?
    @State private var bannerPicker: PhotosPickerItem?
    @State private var avatarURL: String?
    @State private var bannerURL: String?
    @State private var isUploading = false
    // Step 2
    @State private var website = ""
    @State private var companyEmail = ""
    @State private var phoneCountry: PhoneCountry = .india
    @State private var phoneLocal = ""
    @State private var country = "India"
    @State private var city = ""
    @State private var address = ""
    // Step 3
    @State private var tagline = ""
    @State private var companyDescription = ""
    // Step 4 — credentials
    @State private var adminEmail = ""
    @State private var password = ""
    @State private var confirmPassword = ""
    @State private var showPassword = false
    @State private var showConfirmPassword = false
    // Step 5 — email verification
    @State private var verificationCode = ""
    @State private var verificationError: String?
    @State private var isVerifying = false
    /// True once the OTP confirm has SUCCEEDED (account + session exist).
    /// From then on the code is never re-run: a company-create failure is its
    /// own error state and the button retries ONLY the create + profile mirror
    /// (port of the web `sessionReady` flag). Without this, a 400 from
    /// `POST /companies` surfaced at the OTP step and looked like a wrong code
    /// even though verification had succeeded.
    @State private var sessionReady = false
    /// Whether the successful OTP confirm created the session (fresh signup) —
    /// gates the user-profile mirror on create/retry.
    @State private var mirrorProfileOnCreate = false

    @State private var error: String?
    @State private var isSubmitting = false

    /// Live availability of an identifier against `GET /auth/exists` — same
    /// states and copy as `SignupView`'s username check, because a taken company
    /// user ID used to surface only at the very end of the wizard (client
    /// 2026-08-11).
    enum Availability: Equatable { case idle, checking, available, taken, invalid }

    @State private var userIdStatus: Availability = .idle
    @State private var companyEmailStatus: Availability = .idle

    /// Whether the SESSION already existed when the wizard opened. Frozen at
    /// first appearance: the phase flips to `.signedIn` mid-wizard when the OTP
    /// confirm creates the account, and that must not re-shape the flow under
    /// the user.
    @State private var startedSignedIn = false
    @State private var didCaptureAuthState = false

    /// Only the completing-registration mode collapses the wizard — every other
    /// entry point (landing, drawer, Premium) walks all five steps, exactly as
    /// Android's default `CompanyWizardMode.SIGNUP` does.
    private var needsCredentials: Bool { !isCompletingRegistration }

    private var totalSteps: Int { needsCredentials ? 5 : 3 }

    /// The company user ID is the account's username, so it must satisfy the
    /// backend's `usernameRegex` (3–20, starts with a letter) — validating
    /// anything looser just moves the rejection to the signup call.
    private static let userIdPattern = "^[a-z][a-z0-9_]{2,19}$"

    /// True when this run is finishing a registration whose email was already
    /// verified (the account exists; only the company profile is missing).
    private var isResumedRegistration: Bool { isCompletingRegistration }

    /// Whether the account behind this wizard exists yet.
    private var accountVerified: Bool { sessionReady || isResumedRegistration }

    private let industries = ["Technology", "Finance", "Healthcare", "Education", "Manufacturing",
        "Retail", "Real Estate", "Consulting", "Marketing & Advertising", "Media & Entertainment",
        "Transportation", "Energy", "Agriculture", "Construction", "Hospitality", "Other"]
    private let sizes = ["1-10 employees", "11-50 employees", "51-200 employees", "201-500 employees",
        "501-1000 employees", "1001-5000 employees", "5001-10000 employees", "10000+ employees"]
    /// Full country catalog — mirrors `src/data/countries.ts` (source of truth).
    private let countries = [
        "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda",
        "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain",
        "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan",
        "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria",
        "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon", "Canada",
        "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros",
        "Congo", "Costa Rica", "Croatia", "Cuba", "Cyprus", "Czech Republic", "Denmark",
        "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador",
        "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji",
        "Finland", "France", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece",
        "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras",
        "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel",
        "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kosovo",
        "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya",
        "Liechtenstein", "Lithuania", "Luxembourg", "Madagascar", "Malawi", "Malaysia",
        "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico",
        "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique",
        "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua",
        "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan",
        "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines",
        "Poland", "Portugal", "Qatar", "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis",
        "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino",
        "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles",
        "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia",
        "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan",
        "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania",
        "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia",
        "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates",
        "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City",
        "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"]

    private var stepLabel: String {
        switch step {
        case 1: return "Basic Information"
        case 2: return "Contact & Location"
        case 3: return "About Your Company"
        case 4: return "Account Credentials"
        default: return "Email Verification"
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                header
                if step == 1 { brandingBlock }
                switch step {
                case 1: step1
                case 2: step2
                case 3: step3
                case 4: step4
                default: step5
                }
                if let error { Text(error).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError) }
                footerButtons
            }
            .padding(20)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { back() } label: {
                    Image(systemName: step > 1 ? "arrow.left" : "xmark").foregroundStyle(.lokipsInk)
                }
            }
        }
        .onChange(of: avatarPicker) { _, item in
            Task { if let url = await upload(item) { avatarURL = url } }
        }
        .onChange(of: bannerPicker) { _, item in
            Task { if let url = await upload(item) { bannerURL = url } }
        }
        .onAppear {
            guard !didCaptureAuthState else { return }
            didCaptureAuthState = true
            startedSignedIn = authStore.isSignedIn
            hydrate(from: resumeDraft)
            // Defer phase publication while the wizard is on screen so the
            // mid-wizard flips (pendingEmailVerification → signedIn) don't
            // unmount the cover's host view. Released on disappear.
            authStore.holdAuthFlow()
        }
        .onDisappear {
            // Pre-verification the account does not exist, so leaving discards
            // the whole registration — including the local draft. Past
            // verification the draft SURVIVES on purpose: it's what lets the
            // root gate reopen the wizard at the remaining step.
            if !accountVerified { CompanyWizardDraftStore.clear() }
            Task {
                // Abandoning a signup that's still awaiting its code drops the
                // reservation locally (nothing exists server-side yet) and
                // restores the previous account, before the held phase is
                // published.
                if authStore.pendingEmail != nil, !sessionReady {
                    await authStore.cancelPendingSignup()
                }
                authStore.releaseAuthFlow()
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "building.2").font(.system(size: 22)).foregroundStyle(.lokipsBlue)
                Text(isCompletingRegistration ? "Complete Company Registration" : "Create Company Account")
                    .font(LokipsFont.sans(22, .bold)).foregroundStyle(.lokipsInk)
            }
            // Resumed registration says why the user is back here — the account
            // is already real, only the company profile is outstanding.
            if isCompletingRegistration {
                Text("Your account is verified — finish your company profile to get started.")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            Text("Step \(step) of \(totalSteps) - \(stepLabel)")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.lokipsHover).frame(height: 6)
                    Capsule().fill(Color.lokipsBlue)
                        .frame(width: geo.size.width * CGFloat(step) / CGFloat(totalSteps), height: 6)
                }
            }
            .frame(height: 6)
        }
    }

    // MARK: - Branding (step 1)

    /// Banner + overlapping logo, both tappable to upload — the "Company
    /// Branding" half of step 1 (Android `CreateCompanyScreen` renders it
    /// between the header and the step switch; web has it as a two-dropzone
    /// section). Without this every company created on iOS had a null
    /// avatar/banner.
    private var brandingBlock: some View {
        VStack(alignment: .leading, spacing: 8) {
            // The two pickers are SIBLINGS in a ZStack — nesting the logo
            // inside the banner picker's label would hand every tap to the
            // banner.
            ZStack(alignment: .bottomLeading) {
                PhotosPicker(selection: $bannerPicker, matching: .images) {
                    ZStack {
                        if let bannerURL, !bannerURL.isEmpty, let url = URL(string: bannerURL) {
                            CachedImage(url: url) { phase in
                                if case .success(let img) = phase { img.resizable().scaledToFill() }
                                else { bannerPlaceholder }
                            }
                        } else {
                            bannerPlaceholder
                        }
                        Color.black.opacity(0.18)
                        Image(systemName: "camera.fill")
                            .font(.system(size: 22)).foregroundStyle(.white)
                    }
                    .frame(height: 120)
                    .frame(maxWidth: .infinity)
                    .clipped()
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Upload company banner")

                // Overlapping logo — hangs half out of the banner, so the
                // block reserves the extra 32pt below.
                PhotosPicker(selection: $avatarPicker, matching: .images) {
                    ZStack {
                        UserAvatar(name: companyName.isEmpty ? "Company" : companyName,
                                   imageURL: avatarURL, size: 64)
                        Circle().fill(Color.black.opacity(0.3))
                        Image(systemName: "camera.fill")
                            .font(.system(size: 16)).foregroundStyle(.white)
                    }
                    .frame(width: 64, height: 64)
                    .clipShape(Circle())
                    .overlay(Circle().stroke(Color.lokipsBackground, lineWidth: 4))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Upload company logo")
                .offset(x: 16, y: 32)
            }
            .padding(.bottom, 32)

            if isUploading {
                HStack(spacing: 8) {
                    ProgressView().controlSize(.small)
                    Text("Uploading...").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
            }
        }
    }

    private var bannerPlaceholder: some View {
        LinearGradient(
            colors: [Color(hex: 0x7856FF).opacity(0.2), Color(hex: 0x1D9BF0).opacity(0.2)],
            startPoint: .topLeading, endPoint: .bottomTrailing
        )
    }

    // MARK: - Steps

    private var step1: some View {
        VStack(alignment: .leading, spacing: 16) {
            field("Company Name *", text: $companyName, placeholder: "Enter your company name")
            field("Company User ID *", text: $companyUserId, placeholder: "companyuserid") {
                // Availability + rule hint belong to the FIELD (6pt), not to
                // the step stack (16pt) — Android nests both inside the
                // field's LabeledField column.
                availabilityView(userIdStatus,
                                 subject: "@\(companyUserId)",
                                 takenCopy: "is already taken. Try another.",
                                 invalidCopy: "Company User ID must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter.")
                Text("Unique user ID for your company. 3-20 characters: lowercase letters, numbers and underscores, starting with a letter. Cannot be changed later.")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
            .onChange(of: companyUserId) { _, v in
                let cleaned = String(v.lowercased().filter { $0.isLowercase || $0.isNumber || $0 == "_" }.prefix(20))
                if cleaned != companyUserId { companyUserId = cleaned }
                error = nil
                Task { await checkCompanyUserId(cleaned) }
            }
            menuField("Industry *", selection: $industry, options: industries, placeholder: "Select industry")
            menuField("Company Size *", selection: $size, options: sizes, placeholder: "Select company size")
        }
    }

    /// Shared availability line for step 1's user ID and step 2's email —
    /// identical visual language to `SignupView.usernameStatusView`.
    @ViewBuilder
    private func availabilityView(_ status: Availability, subject: String,
                                  takenCopy: String, invalidCopy: String) -> some View {
        switch status {
        case .checking:
            Text("Checking availability...").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        case .available:
            Text("✓ \(subject) is available").font(LokipsFont.sans(13)).foregroundStyle(.lokipsSuccess)
        case .taken:
            Text("✗ \(subject) \(takenCopy)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
        case .invalid:
            Text(invalidCopy).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
        case .idle:
            EmptyView()
        }
    }

    private var step2: some View {
        VStack(alignment: .leading, spacing: 16) {
            field("Website", text: $website, placeholder: "https://www.example.com", keyboard: .URL)
            field("Company Email *", text: $companyEmail, placeholder: "contact@company.com", keyboard: .emailAddress) {
                availabilityView(companyEmailStatus,
                                 subject: companyEmail.trimmingCharacters(in: .whitespaces).lowercased(),
                                 takenCopy: "already has a Lokips account. Sign in instead, or use another address.",
                                 invalidCopy: "Enter a valid email address.")
            }
            .onChange(of: companyEmail) { _, v in
                error = nil
                Task { await checkCompanyEmail(v) }
            }
            VStack(alignment: .leading, spacing: 6) {
                fieldLabel("Phone Number")
                HStack(spacing: 8) {
                    CountryCodePickerButton(country: $phoneCountry)
                    TextField("1234567890", text: $phoneLocal)
                        .keyboardType(.numberPad).textFieldStyle(LokipsTextFieldStyle())
                        .onChange(of: phoneLocal) { _, v in phoneLocal = String(v.filter(\.isNumber).prefix(15)) }
                }
            }
            menuField("Country *", selection: $country, options: countries, placeholder: "India")
            field("City *", text: $city, placeholder: "Mumbai")
            field("Address", text: $address, placeholder: "123 Street, Wadala, 400031")
        }
    }

    private var step3: some View {
        VStack(alignment: .leading, spacing: 16) {
            counterField("Tagline", text: $tagline, max: 100,
                         placeholder: "A short, catchy tagline (e.g., 'Innovating the future')")
            VStack(alignment: .leading, spacing: 6) {
                fieldLabel("Company Description *")
                TextField("Tell us about your company, what you do, your mission, and values...",
                          text: $companyDescription, axis: .vertical)
                    .lineLimit(6...12).textFieldStyle(LokipsTextFieldStyle())
                    .onChange(of: companyDescription) { _, v in if v.count > 2000 { companyDescription = String(v.prefix(2000)) } }
                Text("\(companyDescription.count)/2000 characters")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
    }

    private var step4: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Account Credentials").font(LokipsFont.sans(20, .semibold)).foregroundStyle(.lokipsInk)
                // A signed-in owner has no credentials to create — the session
                // already authenticates them, so this step only confirms the
                // admin address the code is sent to. (Both references collect
                // a password here and never use it; that half is reference
                // drift and is deliberately not ported.)
                Text(startedSignedIn
                     ? "Confirm the admin email for your company account"
                     : "Create login credentials for your company account")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            field("Admin Email (Business Email) *", text: $adminEmail,
                  placeholder: "admin@yourcompany.com", keyboard: .emailAddress) {
                Text("Use your business email. Personal emails (Gmail, Yahoo, etc.) are not allowed.")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
            if !startedSignedIn {
                secureField("Password *", text: $password, placeholder: "Enter password", visible: $showPassword) {
                    Text("Minimum 8 characters").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
                secureField("Confirm Password *", text: $confirmPassword,
                            placeholder: "Confirm password", visible: $showConfirmPassword) {
                    if !confirmPassword.isEmpty {
                        Text(password == confirmPassword ? "✓ Passwords match" : "✕ Passwords do not match")
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(password == confirmPassword ? .lokipsSuccess : .lokipsError)
                    }
                }
            }
            // Both links open the document directly (LegalLinks SSOT). They
            // used to be styled-but-dead text, so they silently did nothing
            // (client 2026-08-10).
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 20)).foregroundStyle(.lokipsBlue)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Review your information")
                        .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                    Text(companyAgreement)
                        .font(LokipsFont.sans(13))
                        .tint(.lokipsBlue)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.lokipsHover)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    /// "By creating a company account, you agree to our Terms of Service and
    /// Privacy Policy." with both documents tappable (they open in the browser).
    private var companyAgreement: AttributedString {
        var out = AttributedString("By creating a company account, you agree to our ")
        out.foregroundColor = Color.lokipsMuted

        var terms = AttributedString("Terms of Service")
        terms.link = URL(string: LegalLinks.terms)
        terms.foregroundColor = Color.lokipsBlue
        out += terms

        var and = AttributedString(" and ")
        and.foregroundColor = Color.lokipsMuted
        out += and

        var privacy = AttributedString("Privacy Policy")
        privacy.link = URL(string: LegalLinks.privacy)
        privacy.foregroundColor = Color.lokipsBlue
        out += privacy

        var dot = AttributedString(".")
        dot.foregroundColor = Color.lokipsMuted
        out += dot
        return out
    }

    private var step5: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(spacing: 10) {
                ZStack {
                    Circle().fill(Color.lokipsBlue.opacity(0.1)).frame(width: 64, height: 64)
                    Image(systemName: "checkmark.shield").font(.system(size: 30)).foregroundStyle(.lokipsBlue)
                }
                Text("Verify Your Email").font(LokipsFont.sans(20, .semibold)).foregroundStyle(.lokipsInk)
                Text("A 6-digit verification code has been sent to \(adminEmail). Enter it below to complete your company account setup.")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)

            if sessionReady {
                // Code already confirmed (account + session exist) — no
                // re-entry, no resend. Any error below is about the company
                // create, not the OTP.
                HStack(spacing: 6) {
                    Image(systemName: "checkmark.circle.fill").font(.system(size: 16)).foregroundStyle(.lokipsSuccess)
                    Text("Email verified — your account is ready.")
                        .font(LokipsFont.sans(13, .medium)).foregroundStyle(.lokipsSuccess)
                }
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    fieldLabel("Verification Code *")
                    TextField("Enter 6-digit code", text: $verificationCode)
                        .keyboardType(.numberPad)
                        .textFieldStyle(LokipsTextFieldStyle())
                        .onChange(of: verificationCode) { _, v in
                            let filtered = String(v.filter(\.isNumber).prefix(6))
                            if filtered != verificationCode { verificationCode = filtered }
                            verificationError = nil
                        }
                    if let verificationError {
                        Text(verificationError).font(LokipsFont.sans(12)).foregroundStyle(.lokipsError)
                    }
                    HStack(spacing: 4) {
                        Text("Didn't receive the code?").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        Button { Task { await resendCode() } } label: {
                            Text("Resend").font(LokipsFont.sans(12, .medium)).foregroundStyle(.lokipsBlue)
                        }
                    }
                }
            }
        }
    }

    private var footerButtons: some View {
        VStack(spacing: 8) {
            Button { advance() } label: {
                HStack(spacing: 8) {
                    if isSubmitting || isVerifying { ProgressView().tint(.white) }
                    Text(buttonText)
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: buttonEnabled))
            .disabled(!buttonEnabled)
        }
        .padding(.top, 8)
    }

    private var buttonText: String {
        // Resumed registration: the last profile step creates the company
        // outright — the account and its email are already verified.
        if !needsCredentials && step == totalSteps {
            return isSubmitting ? "Creating Company..." : "Create Company"
        }
        if step == 5 {
            // OTP already succeeded — the button now retries ONLY the company
            // create (+ profile mirror); the code is never re-submitted.
            if sessionReady { return isVerifying ? "Creating Company..." : "Retry" }
            return isVerifying ? "Creating Account..." : "Verify & Create Account"
        }
        if step == 4 { return "Continue to Verification" }
        return "Next"
    }

    private var buttonEnabled: Bool {
        if step == 5 { return !isVerifying && (sessionReady || verificationCode.count == 6) }
        return !isSubmitting && !isUploading && !stepBlocked
    }

    /// True when the current step holds an identifier this registration would
    /// fail on, so the control looks unactionable instead of only reporting
    /// after the tap. Only meaningful while SIGNING UP: completing a
    /// registration means the account already owns these values, so `exists`
    /// reporting them "taken" is the truth and must not block anything.
    /// `.checking` is deliberately excluded (Android does the same) — the
    /// "Checking whether…" message in `advance()` covers it.
    private var stepBlocked: Bool {
        if isCompletingRegistration { return false }
        switch step {
        case 1: return userIdStatus == .taken || userIdStatus == .invalid
        case 2: return companyEmailStatus == .taken || companyEmailStatus == .invalid
        default: return false
        }
    }

    // MARK: - Field helpers

    private func fieldLabel(_ t: String) -> some View {
        Text(t).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
    }
    private func field(_ label: String, text: Binding<String>, placeholder: String,
                       keyboard: UIKeyboardType = .default) -> some View {
        field(label, text: text, placeholder: placeholder, keyboard: keyboard) { EmptyView() }
    }
    /// Same field with its availability / rule line INSIDE the 6pt column, so
    /// the hint reads as part of the field instead of floating 16pt below it
    /// (Android nests every hint in the field's own `LabeledField`).
    private func field<Hint: View>(_ label: String, text: Binding<String>, placeholder: String,
                                   keyboard: UIKeyboardType = .default,
                                   @ViewBuilder hint: () -> Hint) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            fieldLabel(label)
            TextField(placeholder, text: text)
                .keyboardType(keyboard)
                .textInputAutocapitalization(keyboard == .emailAddress || keyboard == .URL ? .never : .sentences)
                .autocorrectionDisabled(keyboard == .emailAddress || keyboard == .URL)
                .textFieldStyle(LokipsTextFieldStyle())
            hint()
        }
    }
    private func secureField<Hint: View>(_ label: String, text: Binding<String>, placeholder: String,
                                         visible: Binding<Bool>,
                                         @ViewBuilder hint: () -> Hint) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            fieldLabel(label)
            HStack {
                Group {
                    if visible.wrappedValue { TextField(placeholder, text: text) }
                    else { SecureField(placeholder, text: text) }
                }
                Button { visible.wrappedValue.toggle() } label: {
                    Image(systemName: visible.wrappedValue ? "eye.slash" : "eye").foregroundStyle(.lokipsMuted)
                }
            }
            .textFieldStyle(LokipsTextFieldStyle())
            hint()
        }
    }
    private func counterField(_ label: String, text: Binding<String>, max: Int, placeholder: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            fieldLabel(label)
            TextField(placeholder, text: text)
                .textFieldStyle(LokipsTextFieldStyle())
                .onChange(of: text.wrappedValue) { _, v in if v.count > max { text.wrappedValue = String(v.prefix(max)) } }
            Text("\(text.wrappedValue.count)/\(max) characters")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }
    private func menuField(_ label: String, selection: Binding<String>, options: [String], placeholder: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            fieldLabel(label)
            Menu {
                ForEach(options, id: \.self) { opt in Button(opt) { selection.wrappedValue = opt } }
            } label: {
                HStack {
                    Text(selection.wrappedValue.isEmpty ? placeholder : selection.wrappedValue)
                        .foregroundStyle(selection.wrappedValue.isEmpty ? .lokipsMuted : .lokipsInk)
                    Spacer()
                    Image(systemName: "chevron.down").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                }
                .font(LokipsFont.sans(15))
                .padding(.horizontal, 12).frame(height: 48)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.lokipsBorder, lineWidth: 1))
            }
        }
    }

    // MARK: - Logic

    private func back() {
        error = nil
        if step > 1 {
            step -= 1
        } else if let onExit {
            onExit()
        } else {
            dismiss()
        }
    }

    private func advance() {
        error = nil
        switch step {
        case 1:
            guard !companyName.isEmpty, !companyUserId.isEmpty, !industry.isEmpty, !size.isEmpty else {
                error = "Please fill in all required fields"; return }
            guard companyUserId.count >= 3 else { error = "Company User ID must be at least 3 characters long"; return }
            // A taken/invalid company user ID has to stop the wizard HERE — it
            // used to sail through to the signup call five steps later.
            switch userIdStatus {
            case .taken:
                error = "✗ @\(companyUserId) is already taken. Try another."; return
            case .invalid:
                error = "Company User ID must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter."; return
            case .checking:
                error = "Checking whether @\(companyUserId) is available…"; return
            case .idle, .available:
                break
            }
            advance(to: 2)
        case 2:
            guard !companyEmail.isEmpty, !country.isEmpty, !city.isEmpty else {
                error = "Please fill in all required fields"; return }
            guard isValidEmail(companyEmail) else { error = "Please enter a valid company email address"; return }
            switch companyEmailStatus {
            case .taken:
                error = "That company email already has a Lokips account. Please use another address."; return
            case .invalid:
                error = "Please enter a valid company email address"; return
            case .checking:
                error = "Checking whether that email is available…"; return
            case .idle, .available:
                break
            }
            advance(to: 3)
        case 3:
            guard !companyDescription.trimmingCharacters(in: .whitespaces).isEmpty else {
                error = "Please provide a company description"; return }
            if needsCredentials {
                advance(to: 4)
            } else {
                saveDraft(step: 3)
                Task { await createCompanyForSignedIn() }
            }
        case 4:
            guard !adminEmail.isEmpty else { error = "Please fill in all required fields"; return }
            guard isValidEmail(adminEmail) else { error = "Please enter a valid email address"; return }
            guard !isFreeProvider(adminEmail) else {
                error = "Please use a business email address. Personal email providers (Gmail, Yahoo, Outlook, etc.) are not allowed for company accounts."; return }
            // Passwords are only collected (and required) for a fresh signup —
            // a signed-in owner is already authenticated.
            if !startedSignedIn {
                guard !password.isEmpty, !confirmPassword.isEmpty else {
                    error = "Please fill in all required fields"; return }
                guard password == confirmPassword else {
                    error = "Passwords do not match. Please make sure both passwords are identical."; return }
                guard password.count >= 8 else { error = "Password must be at least 8 characters long"; return }
            }
            Task { await sendVerification() }
        default:
            Task { await submitStep5() }
        }
    }

    /// Move to `next` and snapshot the draft — every advance is a save point.
    private func advance(to next: Int) {
        step = next
        saveDraft(step: next)
    }

    // MARK: - Draft (resume an interrupted registration)

    /// Everything typed so far, minus the password. `emailVerified` flips the
    /// draft from "throwaway" to "resumable" (see `CompanyWizardDraft`).
    private func saveDraft(step: Int) {
        var draft = CompanyWizardDraft()
        draft.companyName = companyName
        draft.companyUserId = companyUserId
        draft.industry = industry
        draft.size = size
        draft.website = website
        draft.companyEmail = companyEmail
        draft.phoneCountryCode = phoneCountry.code
        draft.phoneLocal = phoneLocal
        draft.country = country
        draft.city = city
        draft.address = address
        draft.avatarUrl = avatarURL
        draft.bannerUrl = bannerURL
        draft.tagline = tagline
        draft.companyDescription = companyDescription
        draft.adminEmail = adminEmail
        draft.step = step
        draft.emailVerified = accountVerified
        draft.userId = accountVerified ? authStore.user?.id : nil
        CompanyWizardDraftStore.save(draft)
    }

    /// Prefill from a resumed draft and land on the step that's left. A verified
    /// draft always holds steps 1–3 (verification comes after them), so in the
    /// completing-registration shape that's the final "Create Company" step.
    private func hydrate(from draft: CompanyWizardDraft?) {
        guard let draft else { return }
        companyName = draft.companyName
        companyUserId = draft.companyUserId
        industry = draft.industry
        size = draft.size
        website = draft.website
        companyEmail = draft.companyEmail
        phoneCountry = draft.phoneCountry
        phoneLocal = draft.phoneLocal
        country = draft.country
        city = draft.city
        address = draft.address
        avatarURL = draft.avatarUrl ?? avatarURL
        bannerURL = draft.bannerUrl ?? bannerURL
        tagline = draft.tagline
        companyDescription = draft.companyDescription
        adminEmail = draft.adminEmail
        step = min(max(draft.step, 1), totalSteps)
    }

    // MARK: - Live availability (GET /auth/exists)

    /// Debounced availability check for the company user ID. Fails OPEN on a
    /// transport/rate-limit error (same as `SignupView`) — the signup call is
    /// still the authority.
    private func checkCompanyUserId(_ id: String) async {
        guard !id.isEmpty else { userIdStatus = .idle; return }
        guard id.range(of: Self.userIdPattern, options: .regularExpression) != nil else {
            userIdStatus = .invalid; return
        }
        userIdStatus = .checking
        try? await Task.sleep(nanoseconds: 400_000_000)   // debounce
        guard companyUserId == id else { return }          // superseded by newer input
        do {
            let result = try await authService.exists(identifier: id)
            guard companyUserId == id else { return }
            userIdStatus = isConflict(result) ? .taken : .available
        } catch {
            userIdStatus = .available
        }
    }

    /// Same check for the company email — `/auth/exists` resolves an email or a
    /// username on the one `identifier` param.
    private func checkCompanyEmail(_ raw: String) async {
        let email = raw.trimmingCharacters(in: .whitespaces).lowercased()
        guard !email.isEmpty else { companyEmailStatus = .idle; return }
        guard isValidEmail(email) else { companyEmailStatus = .invalid; return }
        companyEmailStatus = .checking
        try? await Task.sleep(nanoseconds: 400_000_000)   // debounce
        guard normalizedCompanyEmail == email else { return }
        do {
            let result = try await authService.exists(identifier: email)
            guard normalizedCompanyEmail == email else { return }
            companyEmailStatus = isConflict(result) ? .taken : .available
        } catch {
            companyEmailStatus = .available
        }
    }

    private var normalizedCompanyEmail: String {
        companyEmail.trimmingCharacters(in: .whitespaces).lowercased()
    }

    /// A hit is only a conflict when it's SOMEONE ELSE's account — a signed-in
    /// owner may reuse their own address as the company contact.
    private func isConflict(_ result: ExistsResponse) -> Bool {
        guard result.exists else { return false }
        if let owner = result.userId, owner == authStore.user?.id { return false }
        return true
    }

    /// The address the emailed code goes to.
    private var verificationTarget: String {
        (adminEmail.isEmpty ? companyEmail : adminEmail).lowercased()
    }

    /// Step 4 → 5: start the signup (or a plain address verification), advance.
    ///
    /// Signed OUT: `POST /auth/signup` itself reserves the company account AND
    /// emails THE one verification code — requesting a second code here would
    /// generate a second email that invalidates the first, so the code the user
    /// types at step 5 would never match. Nothing exists server-side until the
    /// step-5 confirm.
    ///
    /// Signed IN: the account already exists, so this is just a re-verification
    /// of the admin address (Android's `sessionManager.isSignedIn` branch).
    private func sendVerification() async {
        guard !isSubmitting else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        let target = verificationTarget
        if startedSignedIn {
            do {
                try await authService.requestEmailVerification(email: target)
            } catch {
                self.error = (error as? APIError)?.errorDescription ?? "Could not send verification code"
                return
            }
        } else {
            await authStore.signUp(name: companyName, username: companyUserId.lowercased(),
                                   email: target, password: password, type: .company)
            if let err = authStore.lastError {
                error = err.errorDescription ?? "Couldn't start signup"
                return
            }
        }
        advance(to: 5)
        verificationCode = ""
        verificationError = nil
        ToastCenter.shared.show("Verification code sent to \(target)")
    }

    private func resendCode() async {
        if startedSignedIn {
            // `authStore.requestEmailOTP()` targets the SESSION's address; the
            // company admin address may be a different one.
            try? await authService.requestEmailVerification(email: verificationTarget)
        } else {
            try? await authStore.requestEmailOTP()
        }
        ToastCenter.shared.show("Code resent to \(adminEmail)")
    }

    /// Step 5: confirm the emailed code (this is what CREATES the reserved
    /// account and returns its first session), then create the company
    /// profile. The signup already happened at step 4 → 5 — running it again
    /// here would trigger a SECOND verification email that invalidates the
    /// code the user just typed.
    ///
    /// Error attribution is strict: once the OTP confirm succeeds
    /// (`sessionReady`) it is NEVER re-run — a failing company create shows
    /// its own error with the button turning into "Retry", which retries only
    /// the create + profile mirror.
    private func submitStep5() async {
        let code = verificationCode.trimmingCharacters(in: .whitespaces)
        if !sessionReady && code.isEmpty {
            verificationError = "Please enter the verification code."
            return
        }
        guard !isVerifying else { return }
        isVerifying = true
        defer { isVerifying = false }

        if !sessionReady {
            let wasSignedIn = authStore.isSignedIn
            do {
                if startedSignedIn {
                    // Signed-in owner: a plain address verification, targeted
                    // at the ADMIN address rather than the session's own
                    // (`authStore.confirmEmailOTP` uses the latter). Returns
                    // `{ ok }` — no session change, so the existing profile is
                    // untouched.
                    try await authService.confirmEmailVerification(email: verificationTarget, code: code)
                } else {
                    // For the pending signup this confirm creates the account
                    // and hands back the token — the company create below is
                    // authenticated with the session it persists.
                    try await authStore.confirmEmailOTP(code: code)
                }
            } catch let e as APIError {
                verificationError = e.errorDescription ?? "Incorrect verification code. Please try again."
                return
            } catch {
                verificationError = "Incorrect verification code. Please try again."
                return
            }
            // Session established. Remember whether the wizard created it
            // (fresh signup → mirror onto the user profile below).
            mirrorProfileOnCreate = !wasSignedIn
            sessionReady = true
            // The account now EXISTS: from here the draft is resumable, so a
            // kill before the company create lands back on this wizard rather
            // than in the app with no company.
            saveDraft(step: 5)
        }

        await createCompany(mirrorProfile: mirrorProfileOnCreate)
    }

    /// Signed-in owner adding a company from step 3 — no signup, no OTP.
    /// The profile mirror runs only when this is a RESUMED registration (a
    /// brand-new company account finishing what it started); an existing user's
    /// own profile must never be overwritten by a second company.
    private func createCompanyForSignedIn() async {
        guard !isSubmitting else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        await createCompany(mirrorProfile: isResumedRegistration)
    }

    private func createCompany(mirrorProfile: Bool) async {
        // The website is normalized (trimmed + https:// prepended when
        // scheme-less) because the backend validates `z.string().url()` — raw
        // "mycompany.com" input 400'd here.
        let website = normalizedWebsite
        let payload = CreateCompanyPayload(
            name: companyName, industry: industry.isEmpty ? nil : industry,
            size: size.isEmpty ? nil : size, country: country.isEmpty ? nil : country,
            city: city.isEmpty ? nil : city, address: address.isEmpty ? nil : address,
            contactEmail: companyEmail.isEmpty ? nil : companyEmail,
            tagline: tagline.isEmpty ? nil : tagline, description: companyDescription,
            website: website, avatar: avatarURL, banner: bannerURL)
        do {
            let company = try await service.create(payload)
            if mirrorProfile { await mirrorCompanyOntoProfile(website: website) }
            // Registration is complete — nothing left to resume.
            CompanyWizardDraftStore.clear()
            // `onCreated` is what closes the root-gate presentation; `dismiss()`
            // is a no-op there and the modal/pushed presentations need it.
            onCreated?(company)
            ToastCenter.shared.show("Company created", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch {
            let reason = (error as? APIError)?.errorDescription ?? error.localizedDescription
            if sessionReady {
                self.error = "Your account was created and the email verified, but the company "
                    + "profile couldn't be saved: \(reason). Tap Retry to try again."
            } else {
                self.error = reason
            }
        }
    }

    /// Mirror the company details onto the brand-new account's USER profile
    /// too: Edit Profile reads description/industry/companySize/phone/country/
    /// city/website/tagline from `/users/me`, not from the companies entity —
    /// without this the profile shows up empty even though the company row was
    /// created. Best-effort with one retry; the company entity already holds
    /// the data either way.
    private func mirrorCompanyOntoProfile(website: String?) async {
        var profile = UpdateProfilePayload()
        profile.description = companyDescription.isEmpty ? nil : companyDescription
        profile.industry = industry.isEmpty ? nil : industry
        profile.companySize = size.isEmpty ? nil : size
        profile.tagline = tagline.isEmpty ? nil : tagline
        profile.country = country.isEmpty ? nil : country
        profile.city = city.isEmpty ? nil : city
        profile.address = address.isEmpty ? nil : address
        profile.website = website
        profile.phone = phoneLocal.isEmpty ? nil : "\(phoneCountry.dialCode)\(phoneLocal)"
        profile.avatar = avatarURL
        profile.banner = bannerURL
        if await authStore.updateProfile(profile) == false {
            await authStore.updateProfile(profile)
        }
    }

    /// Trim, and prepend `https://` when the user typed a scheme-less address
    /// ("mycompany.com") — the backend rejects non-URLs with a 400 that used
    /// to masquerade as an OTP failure. Empty input → nil (field omitted).
    private var normalizedWebsite: String? {
        let trimmed = website.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let hasScheme = trimmed.range(of: "^[A-Za-z][A-Za-z0-9+.-]*://", options: .regularExpression) != nil
        return hasScheme ? trimmed : "https://\(trimmed)"
    }

    // MARK: - Upload (company branding)

    /// Resize + upload a picked image, returning its public URL. Failures land
    /// on the shared `error` line rather than silently doing nothing.
    private func upload(_ item: PhotosPickerItem?) async -> String? {
        guard let item else { return nil }
        guard let data = try? await item.loadTransferable(type: Data.self),
              let img = UIImage(data: data) else { return nil }
        isUploading = true
        defer { isUploading = false }
        do {
            let resp = try await uploadService.uploadImage(img)
            error = nil
            return resp.url
        } catch {
            self.error = "Image upload failed."
            return nil
        }
    }

    private func isValidEmail(_ s: String) -> Bool {
        s.range(of: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", options: .regularExpression) != nil
    }
    private func isFreeProvider(_ email: String) -> Bool {
        let free = ["gmail", "yahoo", "hotmail", "outlook", "live", "aol", "icloud",
                    "mail", "protonmail", "zoho", "yandex", "gmx"]
        guard let domain = email.split(separator: "@").last?.lowercased() else { return false }
        return free.contains { domain == "\($0).com" }
    }
}

#Preview {
    NavigationStack { CreateCompanyView() }.environment(\.authStore, AuthStore())
}
