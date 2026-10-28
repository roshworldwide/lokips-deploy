import SwiftUI

/// The sheet behind the plus button (A4).
///
/// One row per option, in this order, nothing else. Outline icons in a single
/// weight, each in a rounded-square tile — no multicoloured circles.
struct AttachmentSheet: View {

    enum Option: String, CaseIterable, Identifiable {
        case photo, video, file, poll, gif

        var id: String { rawValue }

        var label: String {
            switch self {
            case .photo: return MessagesCopy.photo
            case .video: return MessagesCopy.video
            case .file: return MessagesCopy.file
            case .poll: return MessagesCopy.poll
            case .gif: return MessagesCopy.gif
            }
        }

        var symbol: String {
            switch self {
            case .photo: return "photo"
            case .video: return "video"
            case .file: return "doc"
            case .poll: return "chart.bar"
            case .gif: return "square.stack"
            }
        }

        /// GIF stays visible and switched off until the GIF API exists.
        var isEnabled: Bool {
            switch self {
            case .photo, .video: return true
            case .file: return MessagesFeatureFlags.files
            case .poll: return MessagesFeatureFlags.polls
            case .gif: return MessagesFeatureFlags.gif
            }
        }
    }

    let onPick: (Option) -> Void
    @Environment(\.dismiss) private var dismiss

    private let rowHeight: CGFloat = 56
    private let tile: CGFloat = 36

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Option.allCases) { option in
                row(option)
            }
        }
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .background(Color.lokipsSurface)
        // The sheet is exactly as tall as its rows — no empty space below.
        .presentationDetents([.height(CGFloat(Option.allCases.count) * rowHeight + 32)])
        .presentationDragIndicator(.visible)
    }

    private func row(_ option: Option) -> some View {
        Button {
            onPick(option)
            if option.isEnabled { dismiss() }
        } label: {
            HStack(spacing: 14) {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(Color.lokipsHover)
                    .frame(width: tile, height: tile)
                    .overlay(
                        Image(systemName: option.symbol)
                            .font(.system(size: 17, weight: .regular))
                            .foregroundStyle(.lokipsBlue)
                    )
                Text(option.label)
                    .font(LokipsFont.sans(16))
                    .foregroundStyle(.lokipsInk)
                Spacer()
                if option == .gif && !MessagesFeatureFlags.gif {
                    Text(MessagesCopy.comingSoon)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsMuted)
                }
            }
            .padding(.horizontal, 20)
            .frame(height: rowHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .opacity(option.isEnabled ? 1 : 0.4)
        // SwiftUI has no public "disabled" accessibility trait, and
        // `.disabled(true)` would swallow the tap the tracking event needs
        // (D1: a tap on the off GIF row is how we learn GIFs are wanted), so
        // the state rides in the label instead.
        .accessibilityLabel(option.isEnabled ? option.label : "\(option.label), coming soon")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("composer-option-\(option.rawValue)")
    }
}
