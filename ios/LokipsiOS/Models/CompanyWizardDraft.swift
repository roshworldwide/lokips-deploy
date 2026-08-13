import Foundation

/// Snapshot of the create-company wizard (`CreateCompanyView`) so an
/// interrupted company registration can be finished later.
///
/// The registration has a hard boundary at email verification (client
/// 2026-08-11):
///  • BEFORE it the account does not exist server-side — the backend only
///    reserved the username/email — so walking away discards everything and the
///    draft is deleted;
///  • AFTER it the account IS registered, so the company profile is the only
///    thing still missing. `emailVerified` marks that crossing, and the
///    signed-in root gate uses it to reopen the wizard at the remaining step
///    instead of dropping the user into the app with no company.
///
/// Deliberately holds NO password: past verification the session token in the
/// Keychain is what authenticates the remaining calls.
struct CompanyWizardDraft: Codable, Equatable, Sendable {
    // Step 1 — Basic Information
    var companyName = ""
    var companyUserId = ""
    var industry = ""
    var size = ""
    // Step 2 — Contact & Location
    var website = ""
    var companyEmail = ""
    /// ISO-3166 alpha-2 of the selected dial code (`PhoneCountry.code`).
    var phoneCountryCode = PhoneCountry.default.code
    var phoneLocal = ""
    var country = "India"
    var city = ""
    var address = ""
    // Step 1 — Company Branding (uploaded URLs, not the image bytes)
    var avatarUrl: String?
    var bannerUrl: String?
    // Step 3 — About Your Company
    var tagline = ""
    var companyDescription = ""
    // Step 4 — Account Credentials (email only; never the password)
    var adminEmail = ""

    /// Furthest step reached, so a resume lands where the user left off.
    var step = 1
    /// True once the emailed code was confirmed — from here the account exists.
    var emailVerified = false
    /// Account the verified draft belongs to; guards against prefilling one
    /// account's wizard with another's leftovers on a shared device.
    var userId: String?
    var updatedAt = Date().timeIntervalSince1970

    /// The saved dial-code selection, falling back to the default.
    var phoneCountry: PhoneCountry {
        PhoneCountry.all.first { $0.code == phoneCountryCode } ?? .default
    }

    /// Whether this draft may prefill the wizard for `user`: unverified drafts
    /// belong to nobody (the account doesn't exist yet), verified ones belong to
    /// exactly one account.
    func belongs(to userId: String?) -> Bool {
        guard let owner = self.userId else { return true }
        return owner == userId
    }
}

/// UserDefaults-backed single-slot store for the wizard draft (mirrors the
/// `lokips_company_wizard_draft` key the other clients use).
enum CompanyWizardDraftStore {
    private static let key = "lokips_company_wizard_draft"

    static func load() -> CompanyWizardDraft? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(CompanyWizardDraft.self, from: data)
    }

    static func save(_ draft: CompanyWizardDraft) {
        var copy = draft
        copy.updatedAt = Date().timeIntervalSince1970
        guard let data = try? JSONEncoder().encode(copy) else { return }
        UserDefaults.standard.set(data, forKey: key)
    }

    /// Called on successful company creation and when a PRE-verification wizard
    /// is abandoned — both mean "nothing left to resume".
    static func clear() {
        UserDefaults.standard.removeObject(forKey: key)
    }

    /// The draft to resume for a signed-in company account with no company:
    /// only a verified one (an unverified leftover describes an account that was
    /// never created).
    static func resumable(for userId: String?) -> CompanyWizardDraft? {
        guard let draft = load(), draft.emailVerified, draft.belongs(to: userId) else { return nil }
        return draft
    }
}
