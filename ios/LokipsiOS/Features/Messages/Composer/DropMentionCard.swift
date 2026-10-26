import SwiftUI

/// The card a drop mention puts in the 1:1 chat (A2.3).
///
/// Instagram's "Mentioned you in their story": a label, the drop's
/// thumbnail, and — for the mentioned person, while the drop is live and its
/// author's account is public — **Add to your drop**.
struct DropMentionCard: View {

    let message: Message
    let isMine: Bool
    /// Opens the Drops viewer on this drop.
    let onOpenDrop: (DropMentionInfo) -> Void
    /// Opens the reshare composer.
    let onReshare: (DropMentionInfo) -> Void
    /// Until a message request is accepted, a stranger may not put a picture
    /// in someone's Requests: the card is the label on a plain rectangle.
    var isPendingRequest: Bool = false

    private var info: DropMentionInfo { message.dropMention ?? DropMentionInfo() }

    private var label: String {
        if isMine {
            return "You mentioned @\(info.mentionedHandle) in your drop"
        }
        if let event = info.eventName, !event.isEmpty {
            return "Mentioned you in their drop in \(event)"
        }
        return "Mentioned you in their drop"
    }

    /// Only to the mentioned person, only while the drop is live, and only
    /// when its author is public — resharing a private account's drop would
    /// show it to people who don't follow them.
    private var showsButton: Bool {
        !isMine && info.available && info.canReshare
            && !isPendingRequest && DropsFeatureFlags.reshare
    }

    var body: some View {
        VStack(alignment: isMine ? .trailing : .leading, spacing: 6) {
            Text(label)
                .font(LokipsFont.sans(13))
                .foregroundStyle(.lokipsMuted)
                .lineLimit(2)
                .multilineTextAlignment(isMine ? .trailing : .leading)

            if !info.available {
                unavailable
            } else if isPendingRequest {
                // The label only — no thumbnail, no button.
                placeholder(text: nil)
            } else {
                card
            }
        }
        .frame(maxWidth: .infinity, alignment: isMine ? .trailing : .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("drop-mention-card")
    }

    private var card: some View {
        Button {
            onOpenDrop(info)
        } label: {
            ZStack(alignment: .bottom) {
                CachedImage(url: info.thumbnailURL) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        Color.lokipsHover
                    }
                }
                .frame(width: 200, height: 356)
                .clipped()

                if showsButton {
                    Button { onReshare(info) } label: {
                        Text("Add to your drop")
                            .font(LokipsFont.sans(15, .semibold))
                            .foregroundStyle(.lokipsInk)
                            .frame(maxWidth: .infinity)
                            .frame(height: 36)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                    .padding(12)
                    .accessibilityLabel("Add to your drop")
                }
            }
            .frame(width: 200, height: 356)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(Color.lokipsBorder, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Drop by @\(info.authorHandle). Opens the drop.")
    }

    private var unavailable: some View {
        placeholder(text: "This drop is no longer available.")
    }

    /// The 200 × 120 rectangle a card falls back to: a drop that has gone,
    /// and a request that hasn't been accepted.
    private func placeholder(text: String?) -> some View {
        RoundedRectangle(cornerRadius: 16, style: .continuous)
            .fill(Color.lokipsHover)
            .frame(width: 200, height: 120)
            .overlay {
                if let text {
                    Text(text)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 12)
                }
            }
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(Color.lokipsBorder, lineWidth: 1)
            )
    }
}
