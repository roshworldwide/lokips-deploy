import SwiftUI

/// Text for the automated-account pill. The server sends `isBot` (or
/// `authorIsBot` / `actorIsBot`) only for a bot while its badge is switched
/// on, so that flag alone decides; an empty label falls back to the default.
enum BotBadgeText {
    static let fallback = "Automated"

    static func label(isBot: Bool?, label: String?) -> String? {
        guard isBot == true else { return nil }
        let trimmed = label?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? fallback : trimmed
    }
}

/// Pill placed right after a display name to mark an automated account.
/// Renders nothing for a nil label, so call sites pass the model's badge
/// label unconditionally.
struct BotBadge: View {
    let label: String?
    var size: CGFloat = 10

    var body: some View {
        if let label, !label.isEmpty {
            Text(label)
                .font(LokipsFont.sans(size, .semibold))
                .foregroundStyle(.lokipsMuted)
                .lineLimit(1)
                .fixedSize()
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(Color.lokipsHover)
                .clipShape(Capsule())
                .allowsHitTesting(false)
                .accessibilityLabel("\(label) account")
        }
    }
}

#Preview {
    VStack(alignment: .leading, spacing: 12) {
        HStack(spacing: 4) {
            Text("Market Digest").font(LokipsFont.sans(15, .bold)).lineLimit(1)
            BotBadge(label: BotBadgeText.fallback)
            Text("@digest").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted).lineLimit(1)
        }
        BotBadge(label: "News bot", size: 11)
        BotBadge(label: nil)
    }
    .padding()
}
