import SwiftUI

/// A profile avatar with the Drops ring around it (A3).
///
/// Only the large avatar at the top of a profile page uses this. The ring
/// means exactly what it means on the Drops tray — blue until the viewer has
/// watched them all, then silver — and `.none` draws the avatar it was given,
/// untouched.
///
/// **The outer frame is the same in all three states.** The ring and its gap
/// are taken out of the photo, not added around it, so the header never moves
/// when a ring appears or goes.
struct DropRingAvatar<Content: View>: View {
    let ring: DropRingState
    let diameter: CGFloat
    @ViewBuilder var content: (CGFloat) -> Content

    /// The tray's numbers (`DropRing` in `Theme.swift`): a 2.5 line and a
    /// 3 pt gap, on each side.
    private let line: CGFloat = 2.5
    private let gap: CGFloat = 3

    private var inset: CGFloat { ring.showsRing ? (line + gap) * 2 : 0 }

    var body: some View {
        ZStack {
            if ring.showsRing {
                Circle()
                    .strokeBorder(ring == .unseen ? DropTheme.blue : DropTheme.silver,
                                  lineWidth: line)
                    .frame(width: diameter, height: diameter)
            }
            content(diameter - inset)
        }
        .frame(width: diameter, height: diameter)
    }
}

/// The sheet a ringed avatar opens (A3).
struct DropRingSheet: View {
    let hasPhoto: Bool
    let onViewDrop: () -> Void
    let onViewPhoto: () -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 0) {
            row(symbol: "circle.dashed", label: "View drop") {
                dismiss()
                onViewDrop()
            }
            if hasPhoto {
                row(symbol: "person.crop.circle", label: "View profile picture") {
                    dismiss()
                    onViewPhoto()
                }
            }
        }
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .presentationDetents([.height(hasPhoto ? 176 : 120)])
        .presentationDragIndicator(.visible)
    }

    private func row(symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                RoundedRectangle(cornerRadius: 9, style: .continuous)
                    .fill(Color.lokipsHover)
                    .frame(width: 36, height: 36)
                    .overlay(
                        Image(systemName: symbol)
                            .font(.system(size: 16))
                            .foregroundStyle(DropTheme.blue)
                    )
                Text(label)
                    .font(.body)
                    .foregroundStyle(.lokipsInk)
                Spacer()
            }
            .padding(.horizontal, 20)
            // At the largest text sizes the row grows rather than clipping.
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("ring-\(symbol)")
    }
}
