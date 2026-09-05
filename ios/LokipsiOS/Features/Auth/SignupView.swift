import SwiftUI

/// Create-account wizard — native rendering of the web "Create your account"
/// modal (`src/pages/Auth.tsx`). Three steps: name + email + date of birth →
/// username (with live availability check) → password. On submit the account
/// is created; the post-signup EmailVerification gate handles step 4 (the
/// backend has no pre-account email OTP, so verification happens there — same
/// visual flow as the web).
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

    enum UsernameStatus { case idle, checking, available, taken, invalid }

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
                default: step3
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
            }
            ToolbarItem(placement: .principal) {
                Image("LokipsLogo").resizable().scaledToFill().frame(width: 32, height: 32).clipShape(Circle())
            }
        }
        // Fires when the create-account flow is opened, once per appearance.
        .task { await Analytics.shared.track(.signupStarted, ["method": .string("email")]) }
    }

    private var heading: String {
        switch step {
        case 1: return "Create your account"
        case 2: return "Choose your username"
        default: return "You'll need a password"
        }
    }

    // MARK: - Step 1: name + email + DOB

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
                // Month is deliberately wider than Day/Year so the long month
                // names fit (web `flex-[2]`/`flex-1`; Android weights 1.4/1/1.1).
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

    // MARK: - Step 2: username

    private var step2: some View {
        VStack(alignment: .leading, spacing: 16) {
            LokipsFloatingField(label: "@ username", text: $username)
                .onChange(of: username) { _, v in
                    let s = v.lowercased().filter { $0.isLowercase || $0.isNumber || $0 == "_" }
                    if s != username { username = s }
                    Task { await checkUsername(s) }
                }

            usernameStatusView

            Button { if usernameStatus == .available { step = 3 } } label: { Text("Next") }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: usernameStatus == .available))
                .disabled(usernameStatus != .available)
                .padding(.top, 8)
        }
    }

    @ViewBuilder private var usernameStatusView: some View {
        switch usernameStatus {
        case .checking:
            Text("Checking availability...").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        case .available:
            Text("✓ @\(username) is available").font(LokipsFont.sans(13)).foregroundStyle(.lokipsSuccess)
        case .taken:
            Text("✗ @\(username) is already taken. Try another.").font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
        case .invalid:
            Text("Username must be 3-20 characters. Lowercase letters, numbers, underscores only. Must start with a letter.")
                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
        case .idle:
            EmptyView()
        }
    }

    // MARK: - Step 3: password

    private var step3: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(PasswordPolicy.hint).font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)

            LokipsFloatingField(label: "Password", text: $password, isSecure: !showPassword,
                trailing: AnyView(
                    Button { showPassword.toggle() } label: {
                        Image(systemName: showPassword ? "eye.slash" : "eye").foregroundStyle(.lokipsMuted)
                    }.accessibilityIdentifier("revealPassword")))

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

    // MARK: - Logic

    private func back() {
        stepError = nil
        if step > 1 { step -= 1 } else { dismiss() }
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
        try? await Task.sleep(nanoseconds: 300_000_000)   // debounce
        guard username == u else { return }
        do {
            let results = try await userService.search(u, limit: 10)
            guard username == u else { return }
            usernameStatus = results.contains { $0.username.lowercased() == u } ? .taken : .available
        } catch {
            usernameStatus = .available   // fail open, like the web
        }
    }

    private func createAccount() async {
        stepError = nil
        if let policyError = PasswordPolicy.validate(password) { stepError = policyError; return }
        isLoading = true
        let submitted = email.lowercased()
        await authStore.signUp(name: name, username: username.lowercased(), email: submitted,
                               password: password, type: .individual)
        isLoading = false
        // Signup returns no token/user any more — success is exactly: the call
        // went through and we are parked on THIS email awaiting its code (the
        // root gate then shows the email-verification screen). Judging by
        // "is anyone signed in" misreads a failed add-account signup while
        // signed in as A as success.
        let success = authStore.lastError == nil &&
            authStore.pendingEmail?.caseInsensitiveCompare(submitted) == .orderedSame
        if success {
            dismiss()
        } else {
            stepError = authStore.lastError?.errorDescription ?? "Couldn't create account. Please try again."
        }
    }

    private func isValidEmail(_ s: String) -> Bool {
        s.range(of: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", options: .regularExpression) != nil
    }
}

#Preview {
    NavigationStack { SignupView() }.environment(\.authStore, AuthStore())
}
