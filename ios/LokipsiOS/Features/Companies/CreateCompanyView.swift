import SwiftUI

/// Create-company wizard — native rendering of the web `CreateCompany` flow
/// (`src/pages/CreateCompany.tsx`). Steps mirror the web: Basic Information →
/// Contact & Location → About Your Company → (Account Credentials).
///
/// When presented unauthenticated (the landing "Company" button) it creates a
/// company *account* (signUp type=company + createCompany) and the credentials
/// step is shown; the post-signup EmailVerification gate handles the web's
/// final email-verify step. When presented from a signed-in session
/// (MoreRouteView) the credentials step is skipped and it creates a company
/// owned by the current user.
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
    // Step 4
    @State private var adminEmail = ""
    @State private var password = ""
    @State private var confirmPassword = ""
    @State private var showPassword = false
    @State private var agreeTerms = false

    @State private var error: String?
    @State private var isSubmitting = false

    private var needsCredentials: Bool { !authStore.isSignedIn }
    private var totalSteps: Int { needsCredentials ? 4 : 3 }

    private let industries = ["Technology", "Finance", "Healthcare", "Education", "Manufacturing",
        "Retail", "Real Estate", "Consulting", "Marketing & Advertising", "Media & Entertainment",
        "Transportation", "Energy", "Agriculture", "Construction", "Hospitality", "Other"]
    private let sizes = ["1-10 employees", "11-50 employees", "51-200 employees", "201-500 employees",
        "501-1000 employees", "1001-5000 employees", "5001-10000 employees", "10000+ employees"]
    private let countries: [String] = Locale.Region.isoRegions
        .filter { $0.identifier.count == 2 && $0.identifier.allSatisfy(\.isLetter) }
        .compactMap { Locale.current.localizedString(forRegionCode: $0.identifier) }
        .sorted()

    private var stepLabel: String {
        switch step {
        case 1: return "Basic Information"
        case 2: return "Contact & Location"
        case 3: return "About Your Company"
        default: return "Account Credentials"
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
                default: step4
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
            Text("Create login credentials for your company account")
                .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            field("Admin Email (Business Email) *", text: $adminEmail, placeholder: "admin@yourcompany.com", keyboard: .emailAddress)
            Text("Use your business email. Personal emails (Gmail, Yahoo, etc.) are not allowed.")
                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            secureField("Password *", text: $password, placeholder: "Enter password")
            Text("Minimum 8 characters").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            secureField("Confirm Password *", text: $confirmPassword, placeholder: "Confirm password")
            if !confirmPassword.isEmpty {
                Text(password == confirmPassword ? "✓ Passwords match" : "❌ Passwords do not match")
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(password == confirmPassword ? .lokipsSuccess : .lokipsError)
            }
            (Text("By creating a company account, you agree to our ").foregroundStyle(Color.lokipsMuted)
             + Text("Terms of Service").foregroundStyle(Color.lokipsBlue)
             + Text(" and ").foregroundStyle(Color.lokipsMuted)
             + Text("Privacy Policy").foregroundStyle(Color.lokipsBlue))
                .font(LokipsFont.sans(13))
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.lokipsHover).clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private var footerButtons: some View {
        VStack(spacing: 8) {
            Button { advance() } label: {
                HStack(spacing: 8) {
                    if isSubmitting { ProgressView().tint(.white) }
                    Text(step < totalSteps ? "Next" : "Create Company Account")
                }
            }
            .buttonStyle(LokipsPillButtonStyle(kind: .filled))
            .disabled(isSubmitting)
        }
        .padding(.top, 8)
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
    private func secureField(_ label: String, text: Binding<String>, placeholder: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            fieldLabel(label)
            HStack {
                Group {
                    if showPassword { TextField(placeholder, text: text) }
                    else { SecureField(placeholder, text: text) }
                }
                Button { showPassword.toggle() } label: {
                    Image(systemName: showPassword ? "eye.slash" : "eye").foregroundStyle(.lokipsMuted)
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
            if needsCredentials { step = 4 } else { Task { await submit() } }
        default:
            guard !adminEmail.isEmpty, !password.isEmpty, !confirmPassword.isEmpty else {
                error = "Please fill in all required fields"; return }
            guard isValidEmail(adminEmail) else { error = "Please enter a valid email address"; return }
            guard !isFreeProvider(adminEmail) else {
                error = "Please use a business email address. Personal email providers (Gmail, Yahoo, Outlook, etc.) are not allowed for company accounts."; return }
            guard password == confirmPassword else {
                error = "Passwords do not match. Please make sure both passwords are identical."; return }
            guard password.count >= 8 else { error = "Password must be at least 8 characters long"; return }
            Task { await submit() }
        }
    }

    private func submit() async {
        isSubmitting = true
        defer { isSubmitting = false }
        // Unauthenticated: create the company account first.
        if needsCredentials {
            await authStore.signUp(name: companyName, username: companyUserId,
                                   email: adminEmail.lowercased(), password: password, type: .company)
            guard authStore.isSignedIn else { error = authStore.lastError?.errorDescription ?? "Could not create account"; return }
        }
        do {
            let payload = CreateCompanyPayload(
                name: companyName, industry: industry.isEmpty ? nil : industry,
                size: size.isEmpty ? nil : size, country: country.isEmpty ? nil : country,
                city: city.isEmpty ? nil : city, address: address.isEmpty ? nil : address,
                tagline: tagline.isEmpty ? nil : tagline, description: companyDescription,
                website: website.isEmpty ? nil : website)
            let company = try await service.create(payload)
            onCreated?(company)
            ToastCenter.shared.show("Company created", systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
        } catch let e as APIError {
            error = e.errorDescription
        } catch {
            self.error = error.localizedDescription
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
