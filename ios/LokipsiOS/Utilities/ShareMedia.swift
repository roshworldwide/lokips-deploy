import CoreGraphics
import Foundation

/// Is this post a video? One rule for the share flow (Blank 67 P-f), the same
/// one the backend's `effectiveMediaType` applies and web/Android copy.
///
/// `mediaType == "video"` decides when it is set. Posts written before
/// `media_type` existed have none, and for those the first media URL's
/// extension does — that is how a legacy clip shared into a chat used to read
/// as "📷 Photo" and open nothing.
enum MediaTypeRule {
    static let videoExtensions: Set<String> = ["mp4", "mov", "m4v", "webm", "avi"]

    static func isVideo(mediaType: String?, firstMediaURL: String?) -> Bool {
        if let type = mediaType?.trimmingCharacters(in: .whitespaces), !type.isEmpty {
            return type.lowercased() == "video"
        }
        guard let url = firstMediaURL else { return false }
        return videoExtensions.contains(pathExtension(of: url))
    }

    /// The lowercased extension of a URL's last path segment, with any query or
    /// fragment ignored (`…/clip.MP4?sig=1` → `mp4`). Plain string work rather
    /// than `URL`: a media URL with a stray space doesn't parse as a `URL`, and
    /// this must still answer for it.
    static func pathExtension(of urlString: String) -> String {
        var path = Substring(urlString)
        if let cut = path.firstIndex(where: { $0 == "?" || $0 == "#" }) {
            path = path[..<cut]
        }
        let last = path.split(separator: "/", omittingEmptySubsequences: false).last ?? path
        guard let dot = last.lastIndex(of: "."), dot != last.startIndex else { return "" }
        return last[last.index(after: dot)...].lowercased()
    }
}

/// One `mediaMeta` entry (migration 050): the item's intrinsic size, and a
/// clip's duration in seconds.
struct MediaDimensions: Codable, Hashable, Sendable {
    var width: Double
    var height: Double
    var duration: Double?

    /// The share box's shape for this item, clamped like a feed card.
    var aspect: CGFloat? { ShareMediaSizing.aspect(width: width, height: height) }
}

/// Decodes one `mediaMeta` entry without ever throwing.
///
/// The array is best-effort by contract — entries are null where unknown, and
/// rows written before 050 have none — so one malformed entry must cost that
/// entry its size, never the whole message (and with it the whole thread).
struct LenientMediaDimensions: Decodable {
    let value: MediaDimensions?

    private enum CodingKeys: String, CodingKey { case width, height, duration }

    init(from decoder: Decoder) {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self),
              let w = try? c.decode(Double.self, forKey: .width),
              let h = try? c.decode(Double.self, forKey: .height),
              w > 0, h > 0, w.isFinite, h.isFinite else {
            value = nil
            return
        }
        value = MediaDimensions(width: w, height: h, duration: try? c.decode(Double.self, forKey: .duration))
    }

    /// The `mediaMeta` key of a container, as an array parallel to `media`:
    /// `[]` when the server didn't send it or sent something unusable.
    static func decodeArray<K: CodingKey>(
        from c: KeyedDecodingContainer<K>, forKey key: K
    ) -> [MediaDimensions?] {
        (try? c.decodeIfPresent([LenientMediaDimensions].self, forKey: key))?.map(\.value) ?? []
    }
}

/// How big the shared-post media is drawn: the chat's share card and the Send
/// screen's preview (Blank 67 P-g). Both take the media's own shape, so the
/// box's edges ARE the media's edges and the handle pill and type badge, which
/// sit inside the box, are always ON the media — the fixed 240×260 box they used
/// to sit on put them on black letterbox bars instead.
enum ShareMediaSizing {
    /// The chat card's width (pt) — the same 240 on web (px) and Android (dp).
    static let cardWidth: CGFloat = 240
    /// The Send preview's tallest box, so a 9:16 clip leaves the people list room.
    static let previewMaxHeight: CGFloat = 320
    /// The neutral shape held until the media's own is known.
    static let placeholderAspect: CGFloat = 1

    /// Width ÷ height, clamped between 9:16 and 16:9 like a feed card
    /// (`MediaAspect.feedCardMin/Max`), or nil when the size is unknown.
    static func aspect(width: Double?, height: Double?) -> CGFloat? {
        guard let width, let height, width.isFinite, height.isFinite,
              width > 0, height > 0 else { return nil }
        return clamp(CGFloat(width / height))
    }

    static func aspect(of size: CGSize) -> CGFloat? {
        aspect(width: Double(size.width), height: Double(size.height))
    }

    static func clamp(_ aspect: CGFloat) -> CGFloat {
        guard aspect.isFinite, aspect > 0 else { return placeholderAspect }
        return min(max(aspect, MediaAspect.feedCardMin), MediaAspect.feedCardMax)
    }

    /// The chat card: 240 wide, as tall as the media's shape makes it.
    static func cardSize(aspect: CGFloat?) -> CGSize {
        let a = aspect.map(clamp) ?? placeholderAspect
        return CGSize(width: cardWidth, height: (cardWidth / a).rounded())
    }

    /// The Send preview: the full available width, unless that makes it taller
    /// than `maxHeight` — then that height, narrowed to the media's shape.
    static func previewSize(aspect: CGFloat?, availableWidth: CGFloat,
                            maxHeight: CGFloat = previewMaxHeight) -> CGSize {
        let a = aspect.map(clamp) ?? placeholderAspect
        let width = max(availableWidth, 0)
        guard width > 0 else { return .zero }
        if width / a <= maxHeight {
            return CGSize(width: width.rounded(), height: (width / a).rounded())
        }
        return CGSize(width: (maxHeight * a).rounded(), height: maxHeight)
    }
}

/// Why sending a share to one person failed, in the words the Send screen shows
/// (Blank 67 S17 / P-b, the same on web and Android).
enum ShareSendFailure {
    /// The spec's exact sentence. Any 403 gets it — the recipient's settings or
    /// a block refused the share, whatever wording the server used.
    static let notAccepting = "This account is not accepting messages."
    static let generic = "Couldn't send. Please try again."

    static func message(for error: Error) -> String {
        if let api = error as? APIError {
            switch api {
            case .forbidden:
                return notAccepting
            case .network(let urlError):
                return APIError.isOfflineCause(urlError)
                    ? APIError.offlineMessage
                    : APIError.friendlyNetworkMessage(urlError)
            default:
                if let message = api.serverMessage?.trimmingCharacters(in: .whitespacesAndNewlines),
                   !message.isEmpty {
                    return message
                }
                return api.errorDescription ?? generic
            }
        }
        if let urlError = error as? URLError {
            return APIError.friendlyNetworkMessage(urlError)
        }
        return generic
    }

    /// The text under the list after a send: the message alone when one person
    /// was being sent to, else one "Name: message" line per person it failed for.
    static func summary(failures: [(name: String, message: String)], attempted: Int) -> String {
        if attempted == 1, let only = failures.first { return only.message }
        return failures.map { "\($0.name): \($0.message)" }.joined(separator: "\n")
    }
}
