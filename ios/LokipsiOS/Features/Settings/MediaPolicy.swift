import AVFoundation
import Foundation
import Network
import SwiftUI

/// B8. The one place the rest of the app asks what a setting means.
///
/// **Every answer is today's behaviour while `settings_v2` is off.** The
/// flag is what makes these settings real; a reader that honoured them with
/// the flag off would change the app for people who can't see the screen
/// that explains it.
@MainActor
enum MediaPolicy {

    private static var store: SettingsStore? {
        SettingsFeatureFlags.isOn ? SettingsStore.shared : nil
    }

    // MARK: Connection

    /// Mobile data, a personal hotspot, or anything else the system calls
    /// expensive.
    static var isExpensive: Bool { NetworkPath.shared.isExpensive }

    /// Low Data Mode counts as Data saver (B8).
    static var isConstrained: Bool { NetworkPath.shared.isConstrained }

    static var dataSaver: Bool {
        guard let store else { return false }
        return store.bool("media.data_saver") || isConstrained
    }

    // MARK: Autoplay

    /// Never → false. Wi-Fi only → only off an expensive path. Always →
    /// true, except Data saver on an expensive path.
    ///
    /// Drops always play: they are full-screen stories somebody opened on
    /// purpose, and B8 says so.
    static var shouldAutoplay: Bool {
        guard let store else { return true }
        switch store.string("media.autoplay") ?? "always" {
        case "never": return false
        case "wifi": return !isExpensive
        default: return !(dataSaver && isExpensive)
        }
    }

    /// B8: with Data saver on an expensive path, load the smaller variant.
    static var prefersSmallMedia: Bool { dataSaver && isExpensive }

    // MARK: Chat media

    enum ChatMedia: String { case photos, voice, videos, files }

    /// `all` → yes; `wifi` → when the path isn't expensive; `never` → no.
    /// Anything not downloaded shows the bubble's download button.
    static func shouldAutoDownload(_ kind: ChatMedia) -> Bool {
        guard let store else { return kind != .files }
        switch store.string("media.download.\(kind.rawValue)") ?? defaultDownload(kind) {
        case "never": return false
        case "wifi": return !isExpensive
        default: return true
        }
    }

    private static func defaultDownload(_ kind: ChatMedia) -> String {
        switch kind {
        case .videos: return "wifi"
        case .files: return "never"
        default: return "all"
        }
    }

    // MARK: Uploads

    /// The ladder `MediaImageNormalizer` walks. On iOS today **Standard and
    /// High on Wi-Fi come to the same thing**: the normalizer already starts
    /// at 4096 and only shrinks to get under the byte cap, so there is no
    /// smaller "standard" processing to fall back to. Recorded in
    /// `docs/settings-ios.md`; making Standard deliberately smaller would
    /// make everyone's uploads worse, which is a product call.
    static var uploadMaxPixel: Int { 4096 }

    // MARK: Accessibility

    /// A6/B8: show captions when the video has them.
    static var captionsOn: Bool {
        guard let store else { return false }
        return store.bool("a11y.captions")
    }

    /// Selects or clears the legible track on an item, which is all
    /// "Captions on videos" means to a player.
    static func applyCaptions(to item: AVPlayerItem) {
        let on = captionsOn
        Task {
            guard let group = try? await item.asset.loadMediaSelectionGroup(for: .legible) else { return }
            guard on else {
                item.select(nil, in: group)
                return
            }
            let preferred = AVMediaSelectionGroup.mediaSelectionOptions(
                from: group.options, with: Locale.current
            ).first ?? group.options.first
            item.select(preferred, in: group)
        }
    }

    /// "On" behaves as if the system's Reduce Motion were on.
    static var reduceMotion: Bool {
        guard let store else { return false }
        return store.string("a11y.reduce_motion") == "on"
    }
}

/// One path monitor for the whole app, so every reader agrees about the
/// connection and nobody starts a second one.
final class NetworkPath: @unchecked Sendable {
    static let shared = NetworkPath()

    private let monitor = NWPathMonitor()
    private let lock = NSLock()
    private var expensive = false
    private var constrained = false

    private init() {
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self else { return }
            lock.lock()
            expensive = path.isExpensive
            constrained = path.isConstrained
            lock.unlock()
        }
        monitor.start(queue: DispatchQueue(label: "lokips.network.path"))
    }

    var isExpensive: Bool {
        lock.lock(); defer { lock.unlock() }
        return expensive
    }

    var isConstrained: Bool {
        lock.lock(); defer { lock.unlock() }
        return constrained
    }
}

/// B8: true when the system's Reduce Motion is on **or** the app's own
/// setting is. Views that animate read this instead of the system value.
extension EnvironmentValues {
    @MainActor
    var lokipsReduceMotion: Bool {
        if accessibilityReduceMotion { return true }
        return MediaPolicy.reduceMotion
    }
}
