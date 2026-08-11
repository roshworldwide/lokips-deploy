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
/// When presented from a signed-in session (MoreRouteView) the credentials +
/// verification steps are skipped and step 3 creates a company owned by the
/// current user.
struct CreateCompanyView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    var onCreated: ((Company) -> Void)? = nil

    private let service = CompanyService()

    @State private var step = 1
    // Step 1
    @State private var companyName = ""
    @State private var companyUserId = ""
    @State private var industry = ""
    @State private var size = ""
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

    /// Frozen at first appearance: the phase flips to `.signedIn` mid-wizard
    /// when the OTP confirm creates the account, and that must not re-shape
    /// the steps under the user.
    @State private var needsCredentials = true
    @State private var didCaptureAuthState = false

    private var totalSteps: Int { needsCredentials ? 5 : 3 }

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
        .onAppear {
            guard !didCaptureAuthState else { return }
            didCaptureAuthState = true
            needsCredentials = !authStore.isSignedIn
            // Defer phase publication while the wizard is on screen so the
            // mid-wizard flips (pendingEmailVerification → signedIn) don't
            // unmount the cover's host view. Released on disappear.
            authStore.holdAuthFlow()
        }
        .onDisappear {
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
                Text("Create Company Account").font(LokipsFont.sans(22, .bold)).foregroundStyle(.lokipsInk)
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

    // MARK: - Steps

    private var step1: some View {
        VStack(alignment: .leading, spacing: 16) {
            field("Company Name *", text: $companyName, placeholder: "Enter your company name")
            field("Company User ID *", text: $companyUserId, placeholder: "companyuserid")
                .onChange(of: companyUserId) { _, v in
                    companyUserId = String(v.lowercased().filter { $0.isLowercase || $0.isNumber || $0 == "_" }.prefix(30))
                }
            Text("Unique user ID for your company. Only lowercase letters, numbers, and underscores. Cannot be changed later.")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            menuField("Industry *", selection: $industry, options: industries, placeholder: "Select industry")
            menuField("Company Size *", selection: $size, options: sizes, placeholder: "Select company size")
        }
    }

    private var step2: some View {
        VStack(alignment: .leading, spacing: 16) {
            field("Website", text: $website, placeholder: "https://www.example.com", keyboard: .URL)
            field("Company Email *", text: $companyEmail, placeholder: "contact@company.com", keyboard: .emailAddress)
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
                Text("Create login credentials for your company account")
                    .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            field("Admin Email (Business Email) *", text: $adminEmail, placeholder: "admin@yourcompany.com", keyboard: .emailAddress)
            Text("Use your business email. Personal emails (Gmail, Yahoo, etc.) are not allowed.")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            secureField("Password *", text: $password, placeholder: "Enter password", visible: $showPassword)
            Text("Minimum 8 characters").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            secureField("Confirm Password *", text: $confirmPassword, placeholder: "Confirm password", visible: $showConfirmPassword)
            if !confirmPassword.isEmpty {
                Text(password == confirmPassword ? "✓ Passwords match" : "✕ Passwords do not match")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(password == confirmPassword ? .lokipsSuccess : .lokipsError)
            }
            // Both links open the document directly (LegalLinks SSOT). They
            // used to be styled-but-dead text, so they silently did nothing
            // (client 2026-08-10).
            Text(companyAgreement)
                .font(LokipsFont.sans(13))
                .tint(.lokipsBlue)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.lokipsHover).clipShape(RoundedRectangle(cornerRadius: 10))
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
        if step == 5 {
            // OTP already succeeded — the button now retries ONLY the company
            // create (+ profile mirror); the code is never re-submitted.
            if sessionReady { return isVerifying ? "Creating Company..." : "Retry" }
            return isVerifying ? "Creating Account..." : "Verify & Create Account"
        }
        if step == 4 { return "Continue to Verification" }
        if step == 3 && !needsCredentials { return "Create Company Account" }
        return "Next"
    }

    private var buttonEnabled: Bool {
        if step == 5 { return !isVerifying && (sessionReady || verificationCode.count == 6) }
        return !isSubmitting
    }

    // MARK: - Field helpers

    private func fieldLabel(_ t: String) -> some View {
        Text(t).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
    }
    private func field(_ label: String, text: Binding<String>, placeholder: String,
                       keyboard: UIKeyboardType = .default) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            fieldLabel(label)
            TextField(placeholder, text: text)
                .keyboardType(keyboard)
                .textInputAutocapitalization(keyboard == .emailAddress || keyboard == .URL ? .never : .sentences)
                .autocorrectionDisabled(keyboard == .emailAddress || keyboard == .URL)
                .textFieldStyle(LokipsTextFieldStyle())
        }
    }
    private func secureField(_ label: String, text: Binding<String>, placeholder: String,
                             visible: Binding<Bool>) -> some View {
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
        if step > 1 { step -= 1 } else { dismiss() }
    }

    private func advance() {
        error = nil
        switch step {
        case 1:
            guard !companyName.isEmpty, !companyUserId.isEmpty, !industry.isEmpty, !size.isEmpty else {
                error = "Please fill in all required fields"; return }
            guard companyUserId.count >= 3 else { error = "Company User ID must be at least 3 characters long"; return }
            step = 2
        case 2:
            guard !companyEmail.isEmpty, !country.isEmpty, !city.isEmpty else {
                error = "Please fill in all required fields"; return }
            step = 3
        case 3:
            guard !companyDescription.trimmingCharacters(in: .whitespaces).isEmpty else {
                error = "Please provide a company description"; return }
            if needsCredentials {
                step = 4
            } else {
                Task { await createCompanyForSignedIn() }
            }
        case 4:
            guard !adminEmail.isEmpty, !password.isEmpty, !confirmPassword.isEmpty else {
                error = "Please fill in all required fields"; return }
            guard isValidEmail(adminEmail) else { error = "Please enter a valid email address"; return }
            guard !isFreeProvider(adminEmail) else {
                error = "Please use a business email address. Personal email providers (Gmail, Yahoo, Outlook, etc.) are not allowed for company accounts."; return }
            guard password == confirmPassword else {
                error = "Passwords do not match. Please make sure both passwords are identical."; return }
            guard password.count >= 8 else { error = "Password must be at least 8 characters long"; return }
            Task { await sendVerification() }
        default:
            Task { await submitStep5() }
        }
    }

    /// Step 4 → 5: start the signup, advance.
    ///
    /// `POST /auth/signup` itself reserves the company account AND emails THE
    /// one verification code — requesting a second code here would generate a
    /// second email that invalidates the first, so the code the user types at
    /// step 5 would never match. Nothing exists server-side until the step-5
    /// confirm.
    private func sendVerification() async {
        guard !isSubmitting else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        let target = (adminEmail.isEmpty ? companyEmail : adminEmail).lowercased()
        await authStore.signUp(name: companyName, username: companyUserId.lowercased(),
                               email: target, password: password, type: .company)
        if let err = authStore.lastError {
            error = err.errorDescription ?? "Couldn't start signup"
            return
        }
        step = 5
        verificationCode = ""
        verificationError = nil
        ToastCenter.shared.show("Verification code sent to \(target)")
    }

    private func resendCode() async {
        try? await authStore.requestEmailOTP()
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
                // For the pending signup this confirm creates the account and
                // hands back the token — the company create below is
                // authenticated with the session it persists.
                try await authStore.confirmEmailOTP(code: code)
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
        }

        await createCompany(mirrorProfile: mirrorProfileOnCreate)
    }

    /// Signed-in owner adding a company from step 3 — no signup, no OTP, no
    /// profile mirror (an existing user's own profile must not be overwritten).
    private func createCompanyForSignedIn() async {
        guard !isSubmitting else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        await createCompany(mirrorProfile: false)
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
            website: website)
        do {
            let company = try await service.create(payload)
            if mirrorProfile { await mirrorCompanyOntoProfile(website: website) }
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
