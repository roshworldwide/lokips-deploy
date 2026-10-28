import SwiftUI
import UIKit
import ImageIO

// MARK: - Model

/// A sticker on a drop: text, a GIF or a pack sticker the app bundles, a GIPHY
/// sticker (by GIPHY's id), a time,
/// hashtag, location, poll or link — and Android's mention pill, which this
/// app shows but never makes (mentions here are the Mention tool's, in `meta`).
///
/// The prototype's `DropSticker` (sticker-model.ts) in the same flat JSON as
/// Android (`DropsStickers.kt`) and as the server validates it, strictly
/// (`drops.routes.ts` `Stickers`): the centre in percent (0–100) of the drop's
/// frame, a scale, a rotation in **degrees**, then `type` and the face. It
/// travels as the `stickers` multipart field of POST /drops and comes back on
/// every drop, so keep all three in step.
struct DropSticker: Identifiable, Hashable {
    var id = UUID().uuidString.lowercased()
    var x: Double = 50
    var y: Double = 44
    var scale: Double = 1
    var rotation: Double = 0
    var face: Face

    enum Face: Hashable {
        case text(DropTextStyle)
        case gif(src: String, title: String)
        /// A sticker from the bundled pack (`type: "image"` on the wire).
        case art(src: String)
        /// A GIPHY sticker by GIPHY's id, drawn from GIPHY's CDN; `ratio` is
        /// its width over height, so it has its size before it loads.
        case giphy(id: String, title: String, ratio: Double)
        case time(label: String)
        case hashtag(tag: String)
        case location(name: String)
        case poll(question: String, options: [String])
        /// Shows only its label; a link on a drop is never opened.
        case link(href: String, label: String)
        case mention(handle: String, name: String)
    }

    var textStyle: DropTextStyle? {
        if case .text(let style) = face { return style }
        return nil
    }

    /// The most a drop carries (the server's `Stickers.max(20)`).
    static let maxCount = 20
}

/// The whole look of a text sticker.
struct DropTextStyle: Hashable {
    var text: String
    var font: StoryFont = .modern
    var color: StoryColor = .paper
    var align: StoryAlign = .center
    var ground: TextGround = .none
    var outline = false
    var shadow = false
    var glow = false
    var motion: TextMotion = .none
    /// Points, 18–64 from the editor's rail (the server takes 12–96).
    var size: Double = 32

    /// A paper or ink background flips the text to the other one.
    var ink: StoryColor {
        switch ground {
        case .paper: return .ink
        case .ink: return .paper
        case .none: return color
        }
    }
}

enum StoryFont: String, CaseIterable, Hashable {
    case modern, classic, signature, typewriter, strong, neon, editor, poster, bubble, deco, squeeze

    var label: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }

    /// The prototype's web fonts mapped to the nearest iOS face, as Android
    /// maps them to its own: system faces plus the Caveat the app bundles.
    func font(size: CGFloat) -> Font {
        switch self {
        case .modern: return .system(size: size, weight: .semibold)
        case .classic: return .system(size: size, weight: .medium)
        case .signature, .neon: return .custom("Caveat", size: size * 1.15)
        case .typewriter: return .system(size: size, weight: .medium, design: .monospaced)
        case .strong: return .system(size: size, weight: .heavy)
        case .editor: return .system(size: size, weight: .regular, design: .serif)
        case .poster: return .system(size: size, weight: .black, design: .serif)
        case .bubble: return .system(size: size, weight: .heavy, design: .rounded)
        case .deco: return .system(size: size, weight: .bold, design: .serif)
        case .squeeze: return .system(size: size, weight: .medium).width(.condensed)
        }
    }

    /// Letter spacing, in em.
    var tracking: CGFloat {
        switch self {
        case .modern: return -0.02
        case .strong, .squeeze: return -0.03
        case .editor: return 0.04
        case .deco: return 0.12
        default: return 0
        }
    }

    /// Strong, Deco and Squeeze are set in capitals.
    func shown(_ text: String) -> String {
        switch self {
        case .strong, .deco, .squeeze: return text.uppercased()
        default: return text
        }
    }
}

enum StoryColor: String, CaseIterable, Hashable {
    case paper, ink, blue, pink, silver

    var color: Color {
        switch self {
        case .paper: return DropTheme.paper
        case .ink: return DropTheme.ink
        case .blue: return DropTheme.blue
        case .pink: return DropTheme.pink
        case .silver: return DropTheme.silver
        }
    }
}

enum StoryAlign: String, Hashable {
    case left, center, right

    var textAlignment: TextAlignment {
        switch self {
        case .left: return .leading
        case .center: return .center
        case .right: return .trailing
        }
    }

    var horizontal: HorizontalAlignment {
        switch self {
        case .left: return .leading
        case .center: return .center
        case .right: return .trailing
        }
    }
}

enum TextGround: String, Hashable {
    case none, paper, ink
}

enum TextMotion: String, CaseIterable, Hashable {
    case none, type, fade, pop, rise, flicker, pulse, wave
}

// MARK: - Wire format

extension DropSticker: Codable {
    private enum Key: String, CodingKey {
        case id, x, y, scale, rotation, type
        case text, font, color, align, ground, outline, shadow, glow, motion, size
        case src, title, label, tag, name, question, options, href, handle, ratio
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        id = try c.decode(String.self, forKey: .id)
        x = (try? c.decode(Double.self, forKey: .x)) ?? 50
        y = (try? c.decode(Double.self, forKey: .y)) ?? 44
        scale = (try? c.decode(Double.self, forKey: .scale)) ?? 1
        rotation = (try? c.decode(Double.self, forKey: .rotation)) ?? 0
        func string(_ key: Key) throws -> String { try c.decode(String.self, forKey: key) }
        switch try string(.type) {
        case "text":
            // Older drops may carry the prototype's earlier fonts and colours;
            // anything unknown reads as the defaults rather than failing.
            let font = (try? string(.font)).flatMap(StoryFont.init(rawValue:))
                ?? ((try? string(.font)) == "serif" ? .editor : (try? string(.font)) == "mono" ? .typewriter : .modern)
            face = .text(DropTextStyle(
                text: try string(.text),
                font: font,
                color: (try? string(.color)).flatMap(StoryColor.init(rawValue:)) ?? .paper,
                align: (try? string(.align)).flatMap(StoryAlign.init(rawValue:)) ?? .center,
                ground: (try? string(.ground)).flatMap(TextGround.init(rawValue:)) ?? .none,
                outline: (try? c.decode(Bool.self, forKey: .outline)) ?? false,
                shadow: (try? c.decode(Bool.self, forKey: .shadow)) ?? false,
                glow: (try? c.decode(Bool.self, forKey: .glow)) ?? (font == .neon),
                motion: (try? string(.motion)).flatMap(TextMotion.init(rawValue:)) ?? .none,
                size: (try? c.decode(Double.self, forKey: .size)) ?? 32
            ))
        case "gif": face = .gif(src: try string(.src), title: (try? string(.title)) ?? "GIF")
        case "image": face = .art(src: try string(.src))
        case "giphy":
            let id = try string(.src)
            guard DropGiphy.isID(id) else {
                throw DecodingError.dataCorruptedError(forKey: .src, in: c, debugDescription: "not a GIPHY id")
            }
            face = .giphy(id: id, title: (try? string(.title)) ?? "",
                          ratio: (try? c.decode(Double.self, forKey: .ratio)) ?? 1)
        case "time": face = .time(label: try string(.label))
        case "hashtag": face = .hashtag(tag: try string(.tag))
        case "location": face = .location(name: try string(.name))
        case "poll": face = .poll(question: try string(.question), options: try c.decode([String].self, forKey: .options))
        case "link": face = .link(href: try string(.href), label: try string(.label))
        case "mention": face = .mention(handle: try string(.handle), name: (try? string(.name)) ?? "")
        default:
            throw DecodingError.dataCorruptedError(forKey: .type, in: c, debugDescription: "a sticker type this build doesn't know")
        }
    }

    /// Exactly the keys the server's strict schema takes, inside its limits,
    /// so a drop is never refused over a sticker.
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(String(id.prefix(64)), forKey: .id)
        try c.encode(min(100, max(0, x)), forKey: .x)
        try c.encode(min(100, max(0, y)), forKey: .y)
        try c.encode(min(4, max(0.2, scale)), forKey: .scale)
        try c.encode(Self.degrees(rotation), forKey: .rotation)
        func clip(_ s: String, _ n: Int) -> String {
            String(s.trimmingCharacters(in: .whitespacesAndNewlines).prefix(n))
        }
        switch face {
        case .text(let s):
            try c.encode("text", forKey: .type)
            try c.encode(clip(s.text, 500), forKey: .text)
            try c.encode(s.font.rawValue, forKey: .font)
            try c.encode(s.color.rawValue, forKey: .color)
            try c.encode(s.align.rawValue, forKey: .align)
            try c.encode(s.ground.rawValue, forKey: .ground)
            try c.encode(s.outline, forKey: .outline)
            try c.encode(s.shadow, forKey: .shadow)
            try c.encode(s.glow, forKey: .glow)
            try c.encode(s.motion.rawValue, forKey: .motion)
            try c.encode(min(96, max(12, s.size)), forKey: .size)
        case .gif(let src, let title):
            try c.encode("gif", forKey: .type)
            try c.encode(src, forKey: .src)
            try c.encode(String(title.prefix(40)), forKey: .title)
        case .art(let src):
            try c.encode("image", forKey: .type)
            try c.encode(src, forKey: .src)
        case .giphy(let id, let title, let ratio):
            try c.encode("giphy", forKey: .type)
            try c.encode(id, forKey: .src)
            try c.encode(String(title.prefix(80)), forKey: .title)
            try c.encode(DropGiphy.clamp(ratio), forKey: .ratio)
        case .time(let label):
            try c.encode("time", forKey: .type)
            try c.encode(clip(label, 40), forKey: .label)
        case .hashtag(let tag):
            try c.encode("hashtag", forKey: .type)
            try c.encode(clip(tag, 40), forKey: .tag)
        case .location(let name):
            try c.encode("location", forKey: .type)
            try c.encode(clip(name, 60), forKey: .name)
        case .poll(let question, let options):
            try c.encode("poll", forKey: .type)
            try c.encode(clip(question, 120), forKey: .question)
            try c.encode(Array(options.map { clip($0, 60) }.prefix(4)), forKey: .options)
        case .link(let href, let label):
            try c.encode("link", forKey: .type)
            try c.encode(String(href.prefix(300)), forKey: .href)
            try c.encode(clip(label, 100), forKey: .label)
        case .mention(let handle, let name):
            try c.encode("mention", forKey: .type)
            try c.encode(clip(handle, 40), forKey: .handle)
            try c.encode(String(name.prefix(80)), forKey: .name)
        }
    }

    /// Any angle, as the same angle between -180 and 180.
    static func degrees(_ value: Double) -> Double {
        guard value.isFinite else { return 0 }
        let a = value.truncatingRemainder(dividingBy: 360)
        return a > 180 ? a - 360 : (a < -180 ? a + 360 : a)
    }

    /// The `stickers` multipart field, or nil when there are none.
    static func field(_ stickers: [DropSticker]) -> String? {
        guard !stickers.isEmpty,
              let data = try? JSONEncoder().encode(Array(stickers.prefix(maxCount))) else { return nil }
        return String(data: data, encoding: .utf8)
    }
}

/// One element of a drop's `stickers`. A type this build doesn't know (a newer
/// one) is skipped, never the whole drop.
struct LossyDropSticker: Decodable {
    let sticker: DropSticker?
    init(from decoder: Decoder) throws {
        sticker = try? DropSticker(from: decoder)
    }
}

// MARK: - What the app bundles

/// One sticker of the bundled pack: its file id, a label for VoiceOver, and
/// its gallery section.
struct DropArt: Identifiable, Hashable {
    let id: String
    let label: String
    let group: String
}

/// The same pack and GIFs Android bundles (`assets/drops/`), so a sticker made
/// on either app shows on both. Files live in `Art/` as `drop-art-<id>.webp`
/// and `drop-gif-<id>.gif`; the id is what travels.
enum DropArtCatalog {
    /// The "Lokips Drops — Desi Vibes" pack v1.1, in its manifest order.
    static let art: [DropArt] = [
        DropArt(id: "bhai_kya_scene_hai", label: "Bhai Kya Scene Hai?", group: "Desi Vibes"),
        DropArt(id: "party_kab_hai", label: "Party Kab Hai?", group: "Desi Vibes"),
        DropArt(id: "chai_peelo", label: "Chai Peelo", group: "Desi Vibes"),
        DropArt(id: "jugaad_zindabad", label: "Jugaad Zindabad", group: "Desi Vibes"),
        DropArt(id: "full_josh", label: "Full Josh", group: "Desi Vibes"),
        DropArt(id: "arre_waah", label: "Arre Waah!", group: "Desi Vibes"),
        DropArt(id: "bas_kar_pagle", label: "Bas Kar Pagle, Rulayega Kya?", group: "Desi Vibes"),
        DropArt(id: "mast_mahaul", label: "Mast Mahaul", group: "Desi Vibes"),
        DropArt(id: "paisa_vasool", label: "Paisa Vasool", group: "Desi Vibes"),
        DropArt(id: "chill_maar", label: "Chill Maar", group: "Desi Vibes"),
        DropArt(id: "ist_late", label: "IST, 2 Ghante Late", group: "Desi Vibes"),
        DropArt(id: "khana_lag_gaya", label: "Khana Lag Gaya!", group: "Desi Vibes"),
        DropArt(id: "selfie_time", label: "Selfie Time!", group: "Desi Vibes"),
        DropArt(id: "mummy_ko_mat_batana", label: "Mummy Ko Mat Batana", group: "Desi Vibes"),
        DropArt(id: "sab_moh_maya_hai", label: "Sab Moh Maya Hai", group: "Desi Vibes"),
        DropArt(id: "kaand_ho_gaya", label: "Kaand Ho Gaya!", group: "Desi Vibes"),
        DropArt(id: "thoda_adjust_karo", label: "Thoda Adjust Karo", group: "Desi Vibes"),
        DropArt(id: "bindaas", label: "Bindaas", group: "Desi Vibes"),
        DropArt(id: "nachne_ka_mann_hai", label: "Nachne Ka Mann Hai", group: "Desi Vibes"),
        DropArt(id: "diwali_wali_party", label: "Diwali Wali Party", group: "Desi Vibes"),
        DropArt(id: "came_for_the_food", label: "I Came For The Food", group: "English"),
        DropArt(id: "vibe_check_passed", label: "Vibe Check: Passed", group: "English"),
        DropArt(id: "main_character_energy", label: "Main Character Energy", group: "English"),
        DropArt(id: "social_battery_low", label: "Social Battery 1%", group: "English"),
        DropArt(id: "plot_twist", label: "Plot Twist!", group: "English"),
        DropArt(id: "whos_paying", label: "Who's Paying?", group: "English"),
        DropArt(id: "brb_dancing", label: "BRB, Dancing", group: "English"),
        DropArt(id: "zero_chill", label: "Zero Chill", group: "English"),
        DropArt(id: "fashionably_late", label: "Fashionably Late", group: "English"),
        DropArt(id: "save_me_a_seat", label: "Save Me A Seat", group: "English"),
        DropArt(id: "tu_rehne_de_bhai", label: "Tu Rehne De Bhai", group: "Friend Roast"),
        DropArt(id: "filter_ka_kamaal", label: "Filter Ka Kamaal Hai", group: "Friend Roast"),
        DropArt(id: "tera_kuch_nahi_ho_sakta", label: "Tera Kuch Nahi Ho Sakta", group: "Friend Roast"),
        DropArt(id: "aaya_bada_dj", label: "Aaya Bada DJ", group: "Friend Roast"),
        DropArt(id: "treat_de_kanjoos", label: "Treat De, Kanjoos!", group: "Friend Roast"),
        DropArt(id: "patakha_entry", label: "Patakha Entry!", group: "Diwali"),
        DropArt(id: "laddoo_kahan_hai", label: "Laddoo Kahan Hai?", group: "Diwali"),
        DropArt(id: "safai_se_thak_gaya", label: "Diwali Ki Safai, Thak Gaya Yaar", group: "Diwali"),
        DropArt(id: "taash_party_shuru", label: "Taash Party Shuru!", group: "Diwali"),
        DropArt(id: "happy_diwali_bhai_log", label: "Happy Diwali, Bhai Log!", group: "Diwali"),
    ]

    static var groups: [(name: String, art: [DropArt])] {
        var order: [String] = []
        var byGroup: [String: [DropArt]] = [:]
        for item in art {
            if byGroup[item.group] == nil { order.append(item.group) }
            byGroup[item.group, default: []].append(item)
        }
        return order.map { ($0, byGroup[$0] ?? []) }
    }

    /// The prototype's GIF library. There is no GIF search service: these are
    /// the GIFs, here and on Android.
    static let gifs = [
        "ok", "lol", "wow", "hi", "bye", "yes", "no", "nah", "omg",
        "bruh", "mood", "same", "wait", "wild", "slay", "peak", "ship", "lessgo",
    ]

    static let hashtags = ["lokips", "mumbai", "drops", "cricket", "startup", "india", "today", "work"]
    static let locations = ["Mumbai", "Bandra", "Worli", "Pune", "Bengaluru", "Delhi", "Kalaburagi"]
}

/// Decoded once and kept: the pack's WebPs and the GIFs' frames.
@MainActor
enum DropArtImages {
    private static var art: [String: UIImage] = [:]
    private static var gifs: [String: UIImage] = [:]

    static func art(_ id: String) -> UIImage? {
        if let hit = art[id] { return hit }
        guard let url = Bundle.main.url(forResource: "drop-art-\(id)", withExtension: "webp"),
              let image = UIImage(contentsOfFile: url.path) else { return nil }
        art[id] = image
        return image
    }

    /// Every frame with its own delay, so it plays at the GIF's speed.
    static func gif(_ id: String) -> UIImage? {
        if let hit = gifs[id] { return hit }
        guard let url = Bundle.main.url(forResource: "drop-gif-\(id)", withExtension: "gif"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = DropAnimation.decode(source).image else { return nil }
        gifs[id] = image
        return image
    }
}

/// An animated GIF or WebP (GIPHY's) as one `UIImage`, every frame keeping its
/// delay. `maxPixel` scales the frames down as they're decoded, and a long
/// animation keeps every other frame (or every third), so a sticker never
/// holds more than `maxFrames` frames.
enum DropAnimation {
    static let maxFrames = 60

    /// The image and roughly what its frames weigh in memory.
    static func decode(_ source: CGImageSource, maxPixel: Int? = nil) -> (image: UIImage?, bytes: Int) {
        let count = CGImageSourceGetCount(source)
        guard count > 0 else { return (nil, 0) }
        let step = max(1, Int((Double(count) / Double(maxFrames)).rounded(.up)))
        let options = maxPixel.map {
            [kCGImageSourceCreateThumbnailFromImageAlways: true,
             kCGImageSourceCreateThumbnailWithTransform: true,
             kCGImageSourceShouldCacheImmediately: true,
             kCGImageSourceThumbnailMaxPixelSize: $0] as CFDictionary
        }
        var frames: [UIImage] = []
        var duration = 0.0
        var bytes = 0
        for index in stride(from: 0, to: count, by: step) {
            let frame = options.map { CGImageSourceCreateThumbnailAtIndex(source, index, $0) }
                ?? CGImageSourceCreateImageAtIndex(source, index, nil)
            guard let frame else { continue }
            frames.append(UIImage(cgImage: frame))
            bytes += frame.bytesPerRow * frame.height
            for skipped in index..<min(index + step, count) { duration += delay(source, skipped) }
        }
        guard let first = frames.first else { return (nil, 0) }
        let image = frames.count > 1 ? (UIImage.animatedImage(with: frames, duration: duration) ?? first) : first
        return (image, bytes)
    }

    private static func delay(_ source: CGImageSource, _ index: Int) -> Double {
        let props = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any]
        let delay: Double?
        if let gif = props?[kCGImagePropertyGIFDictionary] as? [CFString: Any] {
            delay = (gif[kCGImagePropertyGIFUnclampedDelayTime] as? Double) ?? (gif[kCGImagePropertyGIFDelayTime] as? Double)
        } else if let webp = props?[kCGImagePropertyWebPDictionary] as? [CFString: Any] {
            delay = (webp[kCGImagePropertyWebPUnclampedDelayTime] as? Double) ?? (webp[kCGImagePropertyWebPDelayTime] as? Double)
        } else {
            delay = nil
        }
        guard let delay, delay >= 0.02 else { return 0.1 }
        return delay
    }
}

// MARK: - GIPHY

/// GIPHY stickers in the GIF tab (GET /drops/gifs). The server keeps the key;
/// the app sees GIPHY's ids and its CDN. A placed one is drawn from its id
/// alone, as every app does, so a drop never carries a URL.
enum DropGiphy {
    /// What the server's sticker schema takes: 1–64 ASCII letters and digits.
    static func isID(_ id: String) -> Bool {
        !id.isEmpty && id.count <= 64 && id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    /// The full-size animation, transparent.
    static func url(id: String) -> URL? {
        isID(id) ? URL(string: "https://media.giphy.com/media/\(id)/giphy.webp") : nil
    }

    /// Width over height, inside the server's 0.2–5.
    static func clamp(_ ratio: Double) -> Double {
        ratio.isFinite ? min(5, max(0.2, ratio)) : 1
    }

    /// Its size on the canvas: the long side `long` points.
    static func size(ratio: Double, long: CGFloat) -> CGSize {
        let r = CGFloat(clamp(ratio))
        return r >= 1 ? CGSize(width: long, height: long / r) : CGSize(width: long * r, height: long)
    }
}

/// One page of GET /drops/gifs. `enabled` false: the server has no GIPHY key
/// (or no such route), and the tray shows the bundled GIFs.
struct DropGifPage: Decodable, Equatable, Sendable {
    var enabled: Bool
    var gifs: [DropGiphyResult]
    var next: Int?

    static let off = DropGifPage(enabled: false, gifs: [], next: nil)

    init(enabled: Bool, gifs: [DropGiphyResult], next: Int?) {
        self.enabled = enabled
        self.gifs = gifs
        self.next = next
    }

    /// A result that doesn't read is left out, not the page.
    init(from decoder: Decoder) throws {
        struct Lossy: Decodable {
            let result: DropGiphyResult?
            init(from decoder: Decoder) throws { result = try? DropGiphyResult(from: decoder) }
        }
        let c = try decoder.container(keyedBy: CodingKeys.self)
        enabled = try c.decode(Bool.self, forKey: .enabled)
        gifs = (try c.decodeIfPresent([Lossy].self, forKey: .gifs) ?? []).compactMap(\.result)
            .filter { DropGiphy.isID($0.id) }
        next = try c.decodeIfPresent(Int.self, forKey: .next)
    }

    private enum CodingKeys: String, CodingKey { case enabled, gifs, next }
}

/// One GIPHY sticker in the tray: `url` is GIPHY's small preview.
struct DropGiphyResult: Decodable, Hashable, Identifiable, Sendable {
    let id: String
    let title: String
    let url: URL
    let width: Double
    let height: Double

    var ratio: Double { height > 0 ? DropGiphy.clamp(width / height) : 1 }
}

/// GIPHY's animations, downloaded once (through their own disk cache) and
/// decoded off the main thread. Two views asking for the same one share a
/// download.
@MainActor
final class DropRemoteImages {
    static let shared = DropRemoteImages()

    private let cache = NSCache<NSString, UIImage>()
    private var loading: [String: Task<UIImage?, Never>] = [:]

    private nonisolated static let session: URLSession = {
        let config = URLSessionConfiguration.default
        let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appendingPathComponent("drop-giphy", isDirectory: true)
        config.urlCache = URLCache(memoryCapacity: 4 << 20, diskCapacity: 64 << 20, directory: folder)
        config.requestCachePolicy = .returnCacheDataElseLoad
        return URLSession(configuration: config)
    }()

    private init() {
        cache.totalCostLimit = 96 << 20
    }

    func cached(_ url: URL, maxPixel: Int) -> UIImage? {
        cache.object(forKey: Self.key(url, maxPixel) as NSString)
    }

    func image(_ url: URL, maxPixel: Int) async -> UIImage? {
        let key = Self.key(url, maxPixel)
        if let hit = cache.object(forKey: key as NSString) { return hit }
        if let running = loading[key] { return await running.value }
        let task = Task<UIImage?, Never> {
            let decoded = await Self.fetch(url, maxPixel: maxPixel)
            if let image = decoded.image {
                cache.setObject(image, forKey: key as NSString, cost: decoded.bytes)
            }
            loading[key] = nil
            return decoded.image
        }
        loading[key] = task
        return await task.value
    }

    /// GIPHY doesn't make a WebP of everything (a missing one is a 404 that
    /// still carries an image), but its GIF always exists: a WebP that isn't
    /// there falls back to the GIF beside it.
    private nonisolated static func fetch(_ url: URL, maxPixel: Int) async -> (image: UIImage?, bytes: Int) {
        var candidates = [url]
        if url.pathExtension == "webp" { candidates.append(url.deletingPathExtension().appendingPathExtension("gif")) }
        for candidate in candidates {
            guard let (data, response) = try? await session.data(from: candidate),
                  (response as? HTTPURLResponse)?.statusCode == 200,
                  let source = CGImageSourceCreateWithData(data as CFData, nil) else { continue }
            let decoded = DropAnimation.decode(source, maxPixel: maxPixel)
            if decoded.image != nil { return decoded }
        }
        return (nil, 0)
    }

    private static func key(_ url: URL, _ maxPixel: Int) -> String { "\(maxPixel)|\(url.absoluteString)" }
}

// MARK: - Faces

/// How a sticker looks, at its own size (the stage scales and turns it).
struct DropStickerFace: View {
    let sticker: DropSticker
    var animate = true

    var body: some View {
        switch sticker.face {
        case .text(let style):
            DropTextFace(style: style, animate: animate)
        case .gif(let src, _):
            DropGifView(id: src, animate: animate)
                .frame(width: 112, height: 112)
                .clipShape(RoundedRectangle(cornerRadius: 6))
        case .art(let src):
            if let image = DropArtImages.art(src) {
                Image(uiImage: image).resizable().scaledToFit().frame(width: 144, height: 144)
            }
        case .giphy(let id, _, let ratio):
            let size = DropGiphy.size(ratio: ratio, long: 160)
            DropRemoteGifView(url: DropGiphy.url(id: id), animate: animate)
                .frame(width: size.width, height: size.height)
        case .time(let label):
            pill(label, background: DropTheme.paper, foreground: DropTheme.ink)
        case .hashtag(let tag):
            pill("#\(tag)", background: DropTheme.blue, foreground: DropTheme.paper)
        case .mention(let handle, _):
            pill("@\(handle)", background: DropTheme.paper, foreground: DropTheme.ink)
        case .location(let name):
            HStack(spacing: 4) {
                Image(systemName: "mappin.and.ellipse")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(DropTheme.blue)
                Text(name)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(DropTheme.ink)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(DropTheme.paper, in: Capsule())
        case .poll(let question, let options):
            VStack(alignment: .leading, spacing: 6) {
                Text(question)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(DropTheme.ink)
                ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                    Text(option)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(DropTheme.blue)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Self.blueSoft, in: Capsule())
                        .padding(.top, 2)
                }
            }
            .padding(12)
            .frame(width: 208, alignment: .leading)
            .background(DropTheme.paper, in: RoundedRectangle(cornerRadius: 8))
            .shadow(color: .black.opacity(0.18), radius: 8, y: 3)
        case .link(_, let label):
            VStack(alignment: .leading, spacing: 2) {
                Text("Link")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(DropTheme.blue)
                Text(label)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(DropTheme.ink)
                    .lineLimit(1)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: 208, alignment: .leading)
            .background(DropTheme.paper, in: RoundedRectangle(cornerRadius: 8))
            .shadow(color: .black.opacity(0.18), radius: 8, y: 3)
        }
    }

    static let blueSoft = Color(hex: 0xE8F0FE)

    private func pill(_ text: String, background: Color, foreground: Color) -> some View {
        Text(text)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(foreground)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(background, in: Capsule())
    }
}

/// A bundled GIF, playing.
struct DropGifView: View {
    let id: String
    var animate = true

    var body: some View {
        DropAnimatedImage(image: DropArtImages.gif(id), animate: animate, mode: .scaleAspectFill)
    }
}

/// A GIPHY animation by URL, with a soft placeholder until it arrives.
struct DropRemoteGifView: View {
    let url: URL?
    var maxPixel = 480
    var animate = true
    var placeholder = Color.white.opacity(0.14)
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                DropAnimatedImage(image: image, animate: animate, mode: .scaleAspectFit)
            } else {
                RoundedRectangle(cornerRadius: 8).fill(placeholder)
            }
        }
        .task(id: url) {
            guard let url else { return }
            let images = DropRemoteImages.shared
            image = images.cached(url, maxPixel: maxPixel)
            if image == nil { image = await images.image(url, maxPixel: maxPixel) }
        }
    }
}

/// A `UIImageView` playing an animated `UIImage` (SwiftUI's `Image` shows
/// only its first frame).
struct DropAnimatedImage: UIViewRepresentable {
    let image: UIImage?
    var animate = true
    var mode: UIView.ContentMode = .scaleAspectFit

    func makeUIView(context: Context) -> UIImageView {
        let view = UIImageView()
        view.clipsToBounds = true
        view.setContentHuggingPriority(.defaultLow, for: .horizontal)
        view.setContentHuggingPriority(.defaultLow, for: .vertical)
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        view.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        view.isAccessibilityElement = false
        return view
    }

    func updateUIView(_ view: UIImageView, context: Context) {
        view.contentMode = mode
        view.image = animate ? image : (image?.images?.first ?? image)
        if animate { view.startAnimating() }
    }
}

/// A text sticker: its font, colour, a rounded background per line, stroke,
/// shadow or glow, and motion. Fade, Pop, Rise and Type play once when it
/// appears; Flicker, Pulse and Wave loop.
struct DropTextFace: View {
    let style: DropTextStyle
    var animate = true
    @State private var shownAt = Date()

    private var motion: TextMotion { animate ? style.motion : .none }

    var body: some View {
        TimelineView(.animation(paused: motion == .none)) { context in
            let t = context.date.timeIntervalSince(shownAt)
            block(revealed: revealed(at: t))
                .modifier(MotionEffect(motion: motion, time: t, lift: 9.6, bob: 3.2))
        }
        .onAppear { shownAt = Date() }
        .onChange(of: style) { shownAt = Date() }
        .accessibilityElement()
        .accessibilityLabel(style.text)
    }

    /// How much of the text Type has typed out so far.
    private func revealed(at t: TimeInterval) -> Int? {
        guard motion == .type else { return nil }
        let count = style.text.count
        let duration = min(4, max(0.2, Double(count) * 0.05))
        return Int((min(1, t / duration) * Double(count)).rounded())
    }

    private func block(revealed: Int?) -> some View {
        let size = CGFloat(style.size)
        let padX = size * 0.28
        let padY = size * 0.06
        let text = style.font.shown(revealed.map { String(style.text.prefix($0)) } ?? style.text)
        let lines = text.components(separatedBy: "\n")
        return VStack(alignment: style.align.horizontal, spacing: 0) {
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Text(line.isEmpty ? " " : line)
                    .font(style.font.font(size: size))
                    .tracking(style.font.tracking * size)
                    .lineSpacing(size * 0.1)
                    .multilineTextAlignment(style.align.textAlignment)
                    .foregroundStyle(style.ink.color)
                    .modifier(TextOutline(on: style.outline, color: style.ink == .ink ? DropTheme.paper : DropTheme.ink))
                    .padding(.horizontal, padX)
                    .padding(.vertical, padY)
                    .background {
                        if style.ground != .none, !line.isEmpty {
                            RoundedRectangle(cornerRadius: padX * 0.7)
                                .fill(style.ground == .paper ? DropTheme.paper : DropTheme.ink)
                        }
                    }
            }
        }
        .frame(maxWidth: 256)
        .fixedSize(horizontal: false, vertical: true)
        .shadow(color: glowColor ?? .clear, radius: glowColor == nil ? 0 : 7)
        .shadow(color: glowColor ?? .clear, radius: glowColor == nil ? 0 : 7)
        .shadow(color: style.shadow && glowColor == nil ? Color(hex: 0x0C1424).opacity(0.55) : .clear,
                radius: style.shadow ? 4.5 : 0, y: style.shadow ? 3 : 0)
    }

    private var glowColor: Color? {
        style.glow || style.font == .neon ? style.color.color : nil
    }
}

/// A 1.5 pt stroke around each letter, from four hard shadows.
private struct TextOutline: ViewModifier {
    let on: Bool
    let color: Color

    func body(content: Content) -> some View {
        if on {
            content
                .shadow(color: color, radius: 0, x: 1.5, y: 0)
                .shadow(color: color, radius: 0, x: -1.5, y: 0)
                .shadow(color: color, radius: 0, x: 0, y: 1.5)
                .shadow(color: color, radius: 0, x: 0, y: -1.5)
        } else {
            content
        }
    }
}

/// The motions, as Android and the prototype play them.
private struct MotionEffect: ViewModifier {
    let motion: TextMotion
    let time: TimeInterval
    let lift: CGFloat
    let bob: CGFloat

    func body(content: Content) -> some View {
        content
            .opacity(opacity)
            .scaleEffect(scale)
            .offset(y: offset)
    }

    /// Ease-out-expo progress through a one-off motion.
    private func enter(_ duration: Double) -> Double {
        let p = min(1, max(0, time / duration))
        return p >= 1 ? 1 : 1 - pow(2, -10 * p)
    }

    private func phase(_ period: Double) -> Double {
        time.truncatingRemainder(dividingBy: period) / period
    }

    private var opacity: Double {
        switch motion {
        case .fade: return enter(0.7)
        case .rise: return enter(0.55)
        case .flicker:
            let p = phase(1.4)
            if p < 0.45 { return 1 - 0.65 * (p / 0.45) }
            if p < 0.55 { return 0.35 + 0.65 * ((p - 0.45) / 0.1) }
            return 1
        default: return 1
        }
    }

    private var scale: Double {
        switch motion {
        case .pop: return 0.72 + 0.28 * enter(0.45)
        case .pulse: return 1 + 0.05 * sin(phase(1.6) * .pi)
        default: return 1
        }
    }

    private var offset: CGFloat {
        switch motion {
        case .rise: return (1 - enter(0.55)) * lift
        case .wave: return -bob * sin(phase(1.15) * .pi)
        default: return 0
        }
    }
}
