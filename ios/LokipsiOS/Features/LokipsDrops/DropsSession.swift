import Foundation
import SwiftUI

/// The one `DropsStore` for whoever is signed in (B2).
///
/// The store used to be made inside the Drops tab, which meant nobody else
/// could reach it: Messages needs it to open a drop from a mention card, and
/// Profile needs it for the ring. It lives here instead, and is **thrown away
/// and remade on a sign-out or an account switch**, so one account can never
/// see another's drops or seen state.
@MainActor
@Observable
final class DropsSession {
    private(set) var store: DropsStore?
    private var userId: String?

    /// Called with the signed-in user on every change. Same account: the
    /// same store, untouched. Different account, or none: a new one.
    func use(userId newUserId: String?) {
        guard newUserId != userId else { return }
        userId = newUserId
        guard let newUserId, !newUserId.isEmpty else {
            store = nil
            return
        }
        store = DropsStore(
            meId: newUserId,
            api: LokipsDropsAPI(baseURL: BuildConfig.apiBaseURL, token: { await TokenStore.shared.read() })
        )
    }

    /// The store, making it if the session has an account and nothing yet.
    func store(for userId: String) -> DropsStore {
        use(userId: userId)
        return store ?? DropsStore(
            meId: userId,
            api: LokipsDropsAPI(baseURL: BuildConfig.apiBaseURL, token: { await TokenStore.shared.read() })
        )
    }
}

private struct DropsSessionKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = DropsSession()
}

extension EnvironmentValues {
    var dropsSession: DropsSession {
        get { self[DropsSessionKey.self] }
        set { self[DropsSessionKey.self] = newValue }
    }
}
