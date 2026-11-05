import SwiftUI
import UIKit

/// Every update is mandatory (2026-10-29). When the App Store has a newer
/// version than this one, or the server answers `426 UpdateRequired`, the
/// whole app gives way to `UpdateRequiredView` until it's updated.
///
/// - **The App Store decides what "latest" is.** Its public lookup is asked
///   at launch and whenever the app comes back (at most every 10 minutes), so
///   a release needs no other step: once Apple has it live, older copies stop.
/// - **Nobody is told to install what they can't:** if the new version needs
///   a newer iOS than the device has, the app carries on.
/// - **Unknown is open.** No answer (offline, Apple unreachable) never locks
///   anyone out. The last version seen is remembered, so going offline
///   doesn't get round it either.
/// - The server refuses outdated apps too (`backend/src/lib/appUpdate.ts`),
///   which is what reaches builds from before this gate existed.
@MainActor
@Observable
final class AppUpdateGate {
    static let shared = AppUpdateGate()

    /// The version this copy is, as the App Store numbers them.
    nonisolated static let installedVersion: String =
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"

    nonisolated static let osVersion: String = {
        let v = ProcessInfo.processInfo.operatingSystemVersion
        return "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)"
    }()

    /// What the App Store last said, kept across launches.
    struct StoreVersion: Codable, Equatable {
        let version: String
        let minimumOsVersion: String?
        let storeURL: String?
    }

    private(set) var store: StoreVersion?
    /// The server refused this version (426).
    private(set) var refusedByServer = false

    var isRequired: Bool {
        refusedByServer || Self.mustUpdate(installed: Self.installedVersion, os: Self.osVersion, store: store)
    }

    var storeURL: URL {
        store?.storeURL.flatMap(URL.init(string:)) ?? URL(string: "https://apps.apple.com/app/id6795841896")!
    }

    private var lastCheck: Date?
    private var checking = false
    private static let recheckAfter: TimeInterval = 10 * 60
    private static let storedKey = "lokips.appStore.liveVersion"

    /// A UI test's made-up App Store answer must not outlive the test.
    private static var remembers: Bool {
        #if DEBUG
        return !UITestStubs.isRunning
        #else
        return true
        #endif
    }

    private init() {
        if Self.remembers, let data = UserDefaults.standard.data(forKey: Self.storedKey) {
            store = try? JSONDecoder().decode(StoreVersion.self, from: data)
        }
        NotificationCenter.default.addObserver(forName: .lokipsUpdateRequired, object: nil, queue: .main) { _ in
            Task { @MainActor in AppUpdateGate.shared.refusedByServer = true }
        }
    }

    /// The rule: older than the App Store's version, and able to install it.
    nonisolated static func mustUpdate(installed: String, os: String, store: StoreVersion?) -> Bool {
        guard let store, AppVersion.isOlder(installed, than: store.version) else { return false }
        if let needs = store.minimumOsVersion, AppVersion.isOlder(os, than: needs) { return false }
        return true
    }

    /// At launch and whenever the app comes back.
    func check() async {
        if let lastCheck, Date().timeIntervalSince(lastCheck) < Self.recheckAfter { return }
        guard !checking else { return }
        checking = true
        defer { checking = false }
        guard let found = await Self.lookUp() else { return }
        lastCheck = Date()
        store = found
        if Self.remembers, let data = try? JSONEncoder().encode(found) {
            UserDefaults.standard.set(data, forKey: Self.storedKey)
        }
    }

    /// Apple's public lookup, in this device's storefront first. Nil when it
    /// can't say.
    private static func lookUp() async -> StoreVersion? {
        let bundleId = Bundle.main.bundleIdentifier ?? "com.lokips.ios"
        let region = Locale.current.region?.identifier.lowercased()
        for country in [region, "in", nil] {
            var components = URLComponents(string: "https://itunes.apple.com/lookup")!
            components.queryItems = [URLQueryItem(name: "bundleId", value: bundleId)]
                + (country.map { [URLQueryItem(name: "country", value: $0)] } ?? [])
            var request = URLRequest(url: components.url!, cachePolicy: .reloadIgnoringLocalCacheData,
                                     timeoutInterval: 10)
            request.httpMethod = "GET"
            guard let (data, response) = try? await URLSession.shared.data(for: request),
                  (response as? HTTPURLResponse)?.statusCode == 200,
                  let found = try? JSONDecoder().decode(Lookup.self, from: data).results.first,
                  AppVersion.isValid(found.version)
            else { continue }
            return StoreVersion(version: found.version, minimumOsVersion: found.minimumOsVersion,
                                storeURL: found.trackViewUrl)
        }
        return nil
    }

    private struct Lookup: Decodable {
        struct App: Decodable {
            let version: String
            let minimumOsVersion: String?
            let trackViewUrl: String?
        }
        let results: [App]
    }

    /// Every API call says which version is asking, so the server can refuse
    /// an outdated one.
    nonisolated static func stampVersion(_ request: inout URLRequest) {
        request.setValue(installedVersion, forHTTPHeaderField: "X-App-Version")
        request.setValue("ios", forHTTPHeaderField: "X-App-Platform")
        request.setValue(osVersion, forHTTPHeaderField: "X-OS-Version")
    }

    /// The server's `426 UpdateRequired`. The status and the body marker must
    /// both match, as for maintenance, so a stray proxy answer can't lock the app.
    nonisolated static func noteIfRefused(data: Data, response: URLResponse) {
        guard let http = response as? HTTPURLResponse, http.statusCode == 426,
              let body = String(data: data, encoding: .utf8),
              body.contains("\"UpdateRequired\"") else { return }
        Task { @MainActor in
            NotificationCenter.default.post(name: .lokipsUpdateRequired, object: nil)
        }
    }
}

extension Notification.Name {
    static let lokipsUpdateRequired = Notification.Name("LokipsUpdateRequired")
}

/// App Store version numbers.
enum AppVersion {
    /// "1.0.9" is older than "1.0.20": number by number, a missing part is 0.
    static func isOlder(_ a: String, than b: String) -> Bool {
        let x = parts(a), y = parts(b)
        for i in 0..<max(x.count, y.count) {
            let l = i < x.count ? x[i] : 0
            let r = i < y.count ? y[i] : 0
            if l != r { return l < r }
        }
        return false
    }

    static func isValid(_ s: String) -> Bool {
        !s.isEmpty && s.split(separator: ".", omittingEmptySubsequences: false)
            .allSatisfy { !$0.isEmpty && $0.allSatisfy(\.isNumber) }
    }

    private static func parts(_ s: String) -> [Int] {
        s.split(separator: ".").map { Int($0.prefix(while: \.isNumber)) ?? 0 }
    }
}

/// Shown instead of the whole app while this version is out of date: Apple's
/// standard alert over the splash page, and nothing else. Its one button opens
/// the App Store, and there is no way past it but updating. (iOS has no system
/// prompt that forces an update, so this is the app asking with Apple's alert.)
struct UpdateRequiredView: View {
    let storeURL: URL

    var body: some View {
        SplashView(showsProgress: false)
            .background(UpdateAlertKeeper(storeURL: storeURL))
    }
}

/// Puts the alert up and keeps it up.
///
/// UIKit rather than SwiftUI's `.alert`, which can't say whether its alert
/// really came up, and one that doesn't leaves a page with no way forward:
/// UIKit refuses to present while something else is on screen or sliding away
/// (the sheet this page just replaced), and tapping the button closes the alert
/// too. So this looks twice a second and shows it again whenever it's gone,
/// which also has it waiting when someone comes back from the App Store without
/// having updated.
private struct UpdateAlertKeeper: UIViewControllerRepresentable {
    let storeURL: URL

    func makeUIViewController(context: Context) -> Keeper { Keeper() }

    func updateUIViewController(_ keeper: Keeper, context: Context) {
        keeper.storeURL = storeURL
    }

    final class Keeper: UIViewController {
        var storeURL: URL?
        private weak var alert: UIAlertController?
        private var watching: Task<Void, Never>?

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            watching?.cancel()
            watching = Task { [weak self] in
                while !Task.isCancelled {
                    self?.showAlertIfGone()
                    try? await Task.sleep(for: .milliseconds(500))
                }
            }
        }

        /// The gate lifted (Apple's lookup can briefly answer with the older
        /// version again). The alert belongs to the root controller by now, so
        /// it would outlive this page and block an app that's allowed to open.
        override func viewDidDisappear(_ animated: Bool) {
            super.viewDidDisappear(animated)
            watching?.cancel()
            watching = nil
            alert?.dismiss(animated: true)
        }

        private func showAlertIfGone() {
            guard presentedViewController == nil else { return }
            let alert = UIAlertController(
                title: "Update Required",
                message: "A new version of Lokips is available. Update to keep using the app.",
                preferredStyle: .alert
            )
            alert.addAction(UIAlertAction(title: "Update", style: .default) { [weak self] _ in
                if let storeURL = self?.storeURL { UIApplication.shared.open(storeURL) }
            })
            present(alert, animated: true)
            self.alert = alert
        }
    }
}

#Preview {
    UpdateRequiredView(storeURL: URL(string: "https://apps.apple.com/app/id6795841896")!)
}
