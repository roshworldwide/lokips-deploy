import SwiftUI

/// Sign-up: name, email and date of birth → username → password → the emailed
/// code, all on this one screen.
///
/// The code step used to be the root's `EmailVerificationView`: creating the
/// account swapped this form out, so "Go back" from the code threw away
/// everything typed. Now the screen holds the auth flow (as
/// `CreateCompanyView` does) — the pending phase stays parked in `AuthStore`
/// and this form stays up — and Back on the code goes one step back with every
/// field kept (`AuthStore.abandonPendingSignup`). Only a verified code lets the
/// new session out.
struct SignupView: View {
    @Environment(\.authStore) private var authStore
    @Environment(\.dismiss) private var dismiss

    private let userService = UserService()

    @State private var step = 1
    @State private var name = ""
    @State private var email = ""
    @State private var dobMonth = ""
    @State private var dobDay = ""
    @State private var dobYear = ""
    @State private var username = ""
    @State private var password = ""
    @State private var showPassword = false
    @State private var isLoading = false
    @State private var stepError: String?
    @State private var dobError = false
    @State private var usernameStatus: UsernameStatus = .idle
    /// The server's word on the username — a 409 when creating the account or
    /// verifying it — shown under the field until the username is edited.
    @State private var usernameError: String?

    // Step 4: the emailed code.
    @State private var code = ""
    @State private var codeError: String?
    @State private var isVerifying = false
    @State private var resendCooldown = 0
    @State private var cooldownTask: Task<Void, Never>?
    @State private var verified = false
    @State private var didTrackStart = false

    // Refer & User Fest (B10): the optional invite code on the password step.
    @State private var inviteCode = ReferInviteLink.pendingCode ?? ""
    @State private var codeFromLink = ReferInviteLink.pendingCode
    @State private var inviteError: String?
    /// The code the pending account went in with, for when its email is verified.
    @State private var submittedInviteCode = ""

    enum UsernameStatus { case idle, checking, available, taken, invalid, unknown }

    private let months = ["January", "February", "March", "April", "May", "June",
                          "July", "August", "September", "October", "November", "December"]
    private var days: [String] { (1...31).map(String.init) }
    private var years: [String] {
        let current = Calendar.current.component(.year, from: Date())
        return ((current - 100)...current).reversed().map(String.init)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Image("LokipsLogo").resizable().scaledToFill()
                    .frame(width: 56, height: 56).clipShape(Circle())

                Text(heading).font(LokipsFont.sans(30, .bold)).foregroundStyle(.lokipsInk).padding(.bottom, 8)
                switch step {
                case 1: step1
                case 2: step2
                case 3: step3
                default: codeStep
                }
            }
            .padding(24)
        }
        .background(Color.lokipsBackground.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { back() } label: {
                    Image(systemName: step > 1 ? "arrow.left" : "xmark").foregroundStyle(.lokipsInk)
                }
                .accessibilityLabel(step > 1 ? "Back" : "Close")
            }
            ToolbarItem(placement: .principal) {
                Image("LokipsLogo").resizable().scaledToFill().frame(width: 32, height: 32).clipShape(Circle())
            }
        }
        // A swipe down on the code step would close the whole sign-up and lose
        // it. The sheet stays, and the swipe goes one step back like the arrow.
        .interactiveDismissDisabled(step == 4)
        .onSheetDismissAttempt { if step == 4 { back() } }
        // The steps aren't pushed screens, so iOS gives them no swipe from the
        // left edge; this gesture goes one step back, as a pushed screen's would.
        .simultaneousGesture(edgeSwipeBack)
        // A link arrived while this screen was open, on whichever step. Here and not on the
        // field, which only exists on the password step.
        .onReceive(NotificationCenter.default.publisher(for: ReferInviteLink.pendingCodeChanged)) { _ in
            if let code = ReferInviteLink.pendingCode { inviteCode = code; codeFromLink = code; inviteError = nil }
        }
        .onAppear { authStore.holdAuthFlow() }
        .onDisappear {
            cooldownTask?.cancel()
            // Closed before the code was verified: drop the pending signup, so
            // nothing behind the sheet ever lands on an orphaned code screen.
            if !verified { authStore.abandonPendingSignup() }
            authStore.releaseAuthFlow()
        }
        .task {
            guard !didTrackStart else { return }
            didTrackStart = true
            await Analytics.shared.track(.signupStarted, ["method": .string("email")])
        }
    }

    private var heading: String {
        switch step {
        case 1: return "Create your account"
        case 2: return "Choose your username"
        case 3: return "You'll need a password"
        default: return "Verify your email"
        }
    }

    private var step1: some View {
        VStack(alignment: .leading, spacing: 16) {
            LokipsFloatingField(label: "Name", text: $name,
                trailing: AnyView(Text("\(name.count)/50").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)))
                .onChange(of: name) { _, v in if v.count > 50 { name = String(v.prefix(50)) } }

            LokipsFloatingField(label: "Email", text: $email, keyboard: .emailAddress)

            VStack(alignment: .leading, spacing: 6) {
                Text("Date of birth").font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                Text("This will not be shown publicly. Confirm your own age, even if this account is for a business, a pet, or something else.")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                GeometryReader { row in
                    let unit = max(row.size.width - 16, 0) / 3.5
                    HStack(spacing: 8) {
                        dobMenu("Month", selection: $dobMonth, options: months).frame(width: unit * 1.4)
                        dobMenu("Day", selection: $dobDay, options: days).frame(width: unit)
                        dobMenu("Year", selection: $dobYear, options: years).frame(width: unit * 1.1)
                    }
                }
                .frame(height: 52)
            }

            if let stepError { Text(stepError).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError) }

            Button { next1() } label: { Text("Next") }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled))
                .padding(.top, 8)
        }
    }

    private func dobMenu(_ label: String, selection: Binding<String>, options: [String]) -> some View {
        Menu {
            ForEach(options, id: \.self) { opt in Button(opt) { selection.wrappedValue = opt } }
        } label: {
            HStack(spacing: 4) {
                Text(selection.wrappedValue.isEmpty ? label : selection.wrappedValue)
                    .font(LokipsFont.sans(14))
                    .foregroundStyle(selection.wrappedValue.isEmpty ? .lokipsMuted : .lokipsInk)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: "chevron.down").font(.system(size: 11)).foregroundStyle(.lokipsMuted)
            }
            .padding(.horizontal, 10).frame(height: 52).frame(maxWidth: .infinity)
            .overlay(RoundedRectangle(cornerRadius: 8)
                .stroke(dobError ? Color.lokipsError : Color.lokipsBorder, lineWidth: 1))
        }
    }

    private var step2: some View {
        VStack(alignment: .leading, spacing: 16) {
            LokipsFloatingField(label: "@ username", text: $username, error: usernameError)
                .onChange(of: username) { _, v in
                    let s = v.lowercased().filter { $0.isLowercase || $0.isNumber || $0 == "_" }
                    if s != username { username = s }
                    usernameError = nil
                    Task { await checkUsername(s) }
                }

            usernameStatusView

            Button { if canLeaveUsernameStep { step = 3 } } label: { Text("Next") }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canLeaveUsernameStep))
                .disabled(!canLeaveUsernameStep)
                .padding(.top, 8)
        }
    }

    /// "Couldn't check" doesn't hold anyone up: creating the account checks
    /// again, and a 409 there lands back here.
    private var canLeaveUsernameStep: Bool {
        usernameError == nil && (usernameStatus == .available || usernameStatus == .unknown)
    }

    @ViewBuilder private var usernameStatusView: some View {
        switch usernameStatus {
        case .checking:
            Text("Checking availability...").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        case .available:
            Text("✓ @\(username) is available").font(LokipsFont.sans(13)).foregroundStyle(.lokipsSuccess)
        case .taken:
            // The server's own words, when it said so, are already under the field.
            if usernameError == nil {
                Text("✗ @\(username) is already taken. Try another.").font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
            }
        case .invalid:
            Text("Username must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter.")
                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
        case .unknown:
            Text("Couldn't check right now").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        case .idle:
            EmptyView()
        }
    }

    private var step3: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(PasswordPolicy.hint).font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)

            LokipsFloatingField(label: "Password", text: $password, isSecure: !showPassword,
                trailing: AnyView(
                    Button { showPassword.toggle() } label: {
                        Image(systemName: showPassword ? "eye.slash" : "eye").foregroundStyle(.lokipsMuted)
                    }.accessibilityIdentifier("revealPassword")))

            if ReferFeatureFlags.isOn {
                LokipsFloatingField(label: "Invite code (optional)", text: $inviteCode, error: inviteError)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("signup-invite-code")
                    .onChange(of: inviteCode) { _, _ in inviteError = nil }
            }

            if let stepError { Text(stepError).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError) }

            Button { Task { await createAccount() } } label: {
                HStack(spacing: 8) {
                    if isLoading { ProgressView().tint(.white) }
                    Text("Create account")
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled))
            .disabled(isLoading)
            .padding(.top, 8)
        }
    }

    private var codeStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("We sent a 6-digit code to \(Text(maskedEmail).foregroundStyle(Color.lokipsInk).bold())")
                .font(LokipsFont.sans(15))
                .foregroundStyle(Color.lokipsMuted)

            OTPBoxesField(code: $code, hasError: codeError != nil) {
                Task { await verify() }
            }
            .onChange(of: code) { _, v in if !v.isEmpty { codeError = nil } }

            if let codeError {
                Text(codeError).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
            }
            if isVerifying {
                Text("Verifying...").font(LokipsFont.sans(14)).foregroundStyle(.lokipsBlue)
            }

            HStack(spacing: 4) {
                Text("Didn't receive the code?").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                if resendCooldown > 0 {
                    Text("Resend in \(resendCooldown)s").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                } else {
                    Button { Task { await resend() } } label: {
                        Text("Resend code").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                    }
                }
            }

            Button { back() } label: {
                Text("← Go back").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            }
            .padding(.top, 8)
        }
    }

    /// Where the code went: the address the server accepted, masked.
    private var maskedEmail: String {
        let address = authStore.pendingEmail ?? email.lowercased()
        guard let at = address.firstIndex(of: "@") else { return address }
        let local = String(address[address.startIndex..<at])
        guard local.count > 2 else { return address }
        let domain = String(address[at...])
        let stars = String(repeating: "*", count: min(local.count - 2, 5))
        return String(local.prefix(2)) + stars + domain
    }

    /// A drag in from the left edge, mostly sideways: `back()` from step 2 on.
    /// (On step 1 Back closes the form — a swipe there does nothing.)
    private var edgeSwipeBack: some Gesture {
        DragGesture(minimumDistance: 24)
            .onEnded { drag in
                guard step > 1, drag.startLocation.x < 32, drag.translation.width > 80,
                      abs(drag.translation.height) < drag.translation.width else { return }
                back()
            }
    }

    /// One step back. From the code that means the password step with every
    /// field as it was — the pending signup is dropped, never the form.
    private func back() {
        stepError = nil
        switch step {
        case 4:
            authStore.abandonPendingSignup()
            cooldownTask?.cancel()
            code = ""
            codeError = nil
            step = 3
        case 2, 3:
            step -= 1
        default:
            dismiss()
        }
    }

    private func next1() {
        stepError = nil; dobError = false
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else { stepError = "Name is required"; return }
        guard isValidEmail(email) else { stepError = "Enter a valid email address."; return }
        guard !dobMonth.isEmpty, !dobDay.isEmpty, !dobYear.isEmpty else {
            stepError = "Date of birth is required"; dobError = true; return
        }
        step = 2
    }

    private func checkUsername(_ u: String) async {
        guard u.count >= 3 else { usernameStatus = .idle; return }
        guard u.range(of: "^[a-z][a-z0-9_]{2,19}$", options: .regularExpression) != nil else {
            usernameStatus = .invalid; return
        }
        usernameStatus = .checking
        try? await Task.sleep(nanoseconds: 300_000_000)
        guard username == u else { return }
        let users = userService
        let answer = await UsernameAvailability.check(u) { name in
            // A server without the exact check: the old search, matched exactly.
            try await users.search(name, limit: 10).contains { $0.username.lowercased() == name }
        }
        guard username == u else { return }
        switch answer {
        case .available: usernameStatus = .available
        case .taken: usernameStatus = .taken
        case .invalid: usernameStatus = .invalid
        case .unknown: usernameStatus = .unknown
        }
    }

    private func createAccount() async {
        stepError = nil
        if let policyError = PasswordPolicy.validate(password) { stepError = policyError; return }
        isLoading = true
        let referCode = ReferFeatureFlags.isOn ? ReferInviteLink.code(fromTyped: inviteCode) : ""
        if !referCode.isEmpty {
            do {
                _ = try await HTTPReferAPI().invite(code: referCode)
                inviteError = nil
            } catch let error as ReferAPIError where error.code == "invite_not_found" {
                inviteError = "This invite code isn't valid."
                isLoading = false
                return                                       // wait for them to fix or clear it
            } catch {
                // Can't check right now: send it anyway; the server ignores unknown codes.
            }
        }
        submittedInviteCode = referCode
        let submitted = email.lowercased()
        await authStore.signUp(name: name, username: username.lowercased(), email: submitted,
                               password: password, type: .individual,
                               inviteCode: referCode.isEmpty ? nil : referCode)
        isLoading = false
        if authStore.lastError == nil,
           authStore.pendingEmail?.caseInsensitiveCompare(submitted) == .orderedSame {
            code = ""
            codeError = nil
            step = 4
            startCooldown()
            return
        }
        // A 409 lands on the step of the field it's about.
        switch SignupConflict(authStore.lastError) {
        case .username(let message)?:
            showUsernameTaken(message)
        case .email(let message)?:
            step = 1
            stepError = message
        case nil:
            stepError = authStore.lastError?.errorDescription ?? "Couldn't create account. Please try again."
        }
    }

    private func verify() async {
        guard !isVerifying, code.count == 6 else { return }
        isVerifying = true
        defer { isVerifying = false }
        codeError = nil
        do {
            try await authStore.confirmEmailOTP(code: code)
        } catch {
            // The username isn't held while the code is out: someone else
            // verified with it first. Back to choosing one, everything else kept.
            if case .username(let message)? = SignupConflict(error) {
                authStore.abandonPendingSignup()
                cooldownTask?.cancel()
                code = ""
                showUsernameTaken(message)
                return
            }
            codeError = (error as? APIError)?.errorDescription ?? error.localizedDescription
            code = ""
            return
        }
        // A pending signup comes back with its new session. Anything else means
        // there was no pending signup left for this address (24 hours passed).
        guard let me = authStore.user, me.email.caseInsensitiveCompare(email) == .orderedSame else {
            codeError = "This sign-up has expired. Go back and create your account again."
            code = ""
            return
        }
        verified = true
        // The account exists now, so the "invited you" pop-up is due (B10).
        if !submittedInviteCode.isEmpty {
            ReferInviteLink.invitedByToShow = submittedInviteCode
            ReferInviteLink.invitedByOwner = me.id
            let source = codeFromLink == submittedInviteCode ? "link" : "typed"
            Task { await Analytics.shared.track(.referInviteSignup, ["source": .string(source)]) }
        }
        ReferInviteLink.pendingCode = nil
        cooldownTask?.cancel()
        dismiss()
        authStore.releaseAuthFlow()
    }

    private func showUsernameTaken(_ message: String) {
        step = 2
        stepError = nil
        usernameStatus = .taken
        usernameError = message
    }

    private func resend() async {
        do {
            try await authStore.requestEmailOTP()
            startCooldown()
        } catch {
            codeError = (error as? APIError)?.errorDescription ?? "Could not resend the code."
        }
    }

    private func startCooldown() {
        cooldownTask?.cancel()
        resendCooldown = 30
        cooldownTask = Task {
            while resendCooldown > 0 {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if Task.isCancelled { return }
                resendCooldown -= 1
            }
        }
    }

    private func isValidEmail(_ s: String) -> Bool {
        s.range(of: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", options: .regularExpression) != nil
    }
}

#Preview {
    NavigationStack { SignupView() }.environment(\.authStore, AuthStore())
}
