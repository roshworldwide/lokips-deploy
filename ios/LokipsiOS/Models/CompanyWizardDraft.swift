import Foundation

struct CompanyWizardDraft: Codable, Equatable, Sendable {
    var companyName = ""
    var companyUserId = ""
    var industry = ""
    var size = ""
    var website = ""
    var companyEmail = ""
    var phoneCountryCode = PhoneCountry.default.code
    var phoneLocal = ""
    var country = "India"
    var city = ""
    var address = ""
    var avatarUrl: String?
    var bannerUrl: String?
    var tagline = ""
    var companyDescription = ""
    var adminEmail = ""

    var step = 1
    var emailVerified = false
    var userId: String?
    var updatedAt = Date().timeIntervalSince1970

    var phoneCountry: PhoneCountry {
        PhoneCountry.all.first { $0.code == phoneCountryCode } ?? .default
    }

    func belongs(to userId: String?) -> Bool {
        guard let owner = self.userId else { return true }
        return owner == userId
    }
}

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

    static func clear() {
        UserDefaults.standard.removeObject(forKey: key)
    }

    static func resumable(for userId: String?) -> CompanyWizardDraft? {
        guard let draft = load(), draft.emailVerified, draft.belongs(to: userId) else { return nil }
        return draft
    }
}
