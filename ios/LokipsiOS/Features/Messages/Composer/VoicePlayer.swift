import AVFoundation
import Foundation
import SwiftUI

/// Plays voice messages — one at a time, anywhere in the app (B4).
///
/// It plays with the silent switch on (the `.playback` category), through the
/// speaker or the headphones when they are connected, keeps playing while the
/// chat scrolls, and stops when the chat closes. When one ends, the next
/// unplayed voice message in the same chat follows it.
@MainActor
@Observable
final class VoicePlayer: NSObject {

    static let shared = VoicePlayer()

    /// The message being played, by message id.
    private(set) var playingMessageId: String?
    private(set) var currentTime: TimeInterval = 0
    private(set) var duration: TimeInterval = 0
    /// The message whose audio is still downloading, so its play button can
    /// show a ring.
    private(set) var loadingMessageId: String?
    /// 1x → 1.5x → 2x → 1x, remembered for the whole app.
    private(set) var rate: Float = VoicePlayer.storedRate

    private var player: AVAudioPlayer?
    private var ticker: Timer?
    private var playedIds: Set<String> = []
    private var playedStoreKey = "voice_played_ids"
    /// The ordered voice messages of the chat that started playback, so the
    /// next unplayed one can follow.
    private var followUps: [Message] = []
    private var previousCategory: AVAudioSession.Category?

    private static let rateKey = "voice_playback_rate"
    private static var storedRate: Float {
        let saved = UserDefaults.standard.float(forKey: rateKey)
        return saved > 0 ? saved : 1
    }

    private override init() {
        super.init()
        playedIds = Set(UserDefaults.standard.stringArray(forKey: playedStoreKey) ?? [])
    }

    // MARK: Played state

    /// Kept on the device, per account (A7). An unplayed received voice
    /// message shows a dot beside its duration until it has been listened to.
    func isPlayed(_ messageId: String) -> Bool { playedIds.contains(messageId) }

    func useAccount(_ userId: String) {
        let key = userId.isEmpty ? "voice_played_ids" : "voice_played_ids_\(userId)"
        guard key != playedStoreKey else { return }
        playedStoreKey = key
        playedIds = Set(UserDefaults.standard.stringArray(forKey: key) ?? [])
    }

    private func markPlayed(_ messageId: String) {
        guard !playedIds.contains(messageId) else { return }
        playedIds.insert(messageId)
        UserDefaults.standard.set(Array(playedIds), forKey: playedStoreKey)
    }

    // MARK: Playing

    func isPlaying(_ messageId: String) -> Bool { playingMessageId == messageId }

    /// Tapping the play circle. `inThread` is the chat's voice messages in
    /// order, so the next unplayed one can follow this one.
    func toggle(_ message: Message, inThread: [Message]) {
        if playingMessageId == message.id {
            stop()
            return
        }
        followUps = inThread
        Task { await start(message) }
    }

    private func start(_ message: Message) async {
        guard let voice = message.voice, voice.isReady, let remote = voice.fileURL else { return }
        stop()
        loadingMessageId = message.id
        defer { if loadingMessageId == message.id { loadingMessageId = nil } }

        guard let local = await VoiceCache.file(for: voice.mediaId, remote: remote) else {
            ToastCenter.shared.show("Couldn't play this voice message.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
            return
        }
        do {
            let session = AVAudioSession.sharedInstance()
            previousCategory = session.category
            // `.playback`, so it plays with the silent switch on.
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
            let player = try AVAudioPlayer(contentsOf: local)
            player.delegate = self
            player.enableRate = true
            player.rate = rate
            player.prepareToPlay()
            guard player.play() else { return }
            self.player = player
            playingMessageId = message.id
            duration = player.duration
            currentTime = 0
            markPlayed(message.id)
            startTicker()
        } catch {
            ToastCenter.shared.show("Couldn't play this voice message.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    func stop() {
        player?.stop()
        player = nil
        playingMessageId = nil
        currentTime = 0
        duration = 0
        ticker?.invalidate()
        ticker = nil
        if let previousCategory {
            try? AVAudioSession.sharedInstance().setCategory(previousCategory)
            self.previousCategory = nil
        }
    }

    /// Dragging along the waveform.
    func seek(_ messageId: String, toFraction fraction: Double) {
        guard playingMessageId == messageId, let player else { return }
        let target = max(0, min(player.duration, player.duration * fraction))
        player.currentTime = target
        currentTime = target
    }

    func cycleRate() {
        let next: Float
        switch rate {
        case 1: next = 1.5
        case 1.5: next = 2
        default: next = 1
        }
        rate = next
        player?.rate = next
        UserDefaults.standard.set(next, forKey: Self.rateKey)
    }

    var rateLabel: String { rate == 1 ? "1x" : (rate == 1.5 ? "1.5x" : "2x") }

    /// How far through the message being played, 0 to 1 — what fills the
    /// waveform. 0 for every other bubble.
    func progress(for messageId: String) -> Double {
        guard playingMessageId == messageId, duration > 0 else { return 0 }
        return min(1, currentTime / duration)
    }

    /// The bubble counts the duration down while it plays.
    func remaining(for messageId: String, fallback: Double) -> Double {
        guard playingMessageId == messageId, duration > 0 else { return fallback }
        return max(0, duration - currentTime)
    }

    private func startTicker() {
        ticker?.invalidate()
        let timer = Timer(timeInterval: 0.05, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, let player = self.player else { return }
                self.currentTime = player.currentTime
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        ticker = timer
    }

    private func finished() {
        let justPlayed = playingMessageId
        stop()
        // The next unplayed voice message in the same chat plays straight
        // after (A7).
        guard let justPlayed,
              let index = followUps.firstIndex(where: { $0.id == justPlayed })
        else { return }
        let next = followUps[(index + 1)...].first { !isPlayed($0.id) && $0.voice?.isReady == true }
        guard let next else { return }
        Task { await start(next) }
    }
}

extension VoicePlayer: AVAudioPlayerDelegate {
    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in VoicePlayer.shared.finished() }
    }
}

/// Voice files on the device: `Caches/Voice/{mediaId}.m4a`, oldest dropped
/// first once the folder passes 100 MB.
enum VoiceCache {

    static let directory: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Voice", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()

    static func localURL(for mediaId: String) -> URL {
        directory.appendingPathComponent("\(mediaId.isEmpty ? "unknown" : mediaId).m4a")
    }

    /// The file on disk, downloading it first when it isn't there. The app's
    /// own session is used, so the request carries whatever the media host
    /// needs (today a bearer token; signed cookies when the private media
    /// pipeline lands).
    static func file(for mediaId: String, remote: URL) async -> URL? {
        let local = localURL(for: mediaId)
        if FileManager.default.fileExists(atPath: local.path) {
            touch(local)
            return local
        }
        var request = URLRequest(url: remote)
        if let token = await TokenStore.shared.read() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        guard let (temp, response) = try? await URLSession.shared.download(for: request),
              (200..<300).contains((response as? HTTPURLResponse)?.statusCode ?? 0)
        else { return nil }
        try? FileManager.default.removeItem(at: local)
        guard (try? FileManager.default.moveItem(at: temp, to: local)) != nil else { return nil }
        trim()
        return local
    }

    private static func touch(_ url: URL) {
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
    }

    /// Least recently used out first, down to the cap.
    private static func trim() {
        let keys: [URLResourceKey] = [.fileSizeKey, .contentModificationDateKey]
        guard let files = try? FileManager.default.contentsOfDirectory(
            at: directory, includingPropertiesForKeys: keys
        ) else { return }
        var total: Int64 = 0
        var entries: [(url: URL, size: Int64, date: Date)] = []
        for url in files {
            let values = try? url.resourceValues(forKeys: Set(keys))
            let size = Int64(values?.fileSize ?? 0)
            total += size
            entries.append((url, size, values?.contentModificationDate ?? .distantPast))
        }
        guard total > MessagesConstants.voiceCacheMaxBytes else { return }
        for entry in entries.sorted(by: { $0.date < $1.date }) {
            try? FileManager.default.removeItem(at: entry.url)
            total -= entry.size
            if total <= MessagesConstants.voiceCacheMaxBytes { return }
        }
    }
}
