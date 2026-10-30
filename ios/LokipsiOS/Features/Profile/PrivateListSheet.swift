import SwiftUI

/// Which of a private account's lists is locked (A5).
enum PrivateListKind: String, Identifiable {
    case followers, following

    var id: String { rawValue }

    var title: String {
        self == .followers ? "Followers are private" : "Following is private"
    }

    func body(handle: String) -> String {
        self == .followers
            ? "Only @\(handle) and their approved followers can see who follows them."
            : "Only @\(handle) and their approved followers can see who they follow."
    }

    /// `private_list_locked_shown` (C6): the sheet or the list screen showed it.
    func trackShown() {
        let list = rawValue
        Task { await Analytics.shared.track(.privateListLockedShown, ["list": .string(list)]) }
    }
}

/// The lock, title and body. The sheet's content, and the list screen's when
/// the server refuses the list (B4), there with no OK.
struct PrivateListMessage: View {
    let kind: PrivateListKind
    let handle: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "lock.fill")
                .font(.system(size: 28, weight: .semibold))
                .foregroundStyle(.lokipsMuted)
                .accessibilityHidden(true)
            Text(kind.title)
                .font(.headline)
                .foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.center)
            Text(kind.body(handle: handle))
                .font(.subheadline)
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("private-list-message")
    }
}

/// A count's tap on a profile whose lists this viewer can't see (A3, A5): a
/// sheet as tall as its content, closed by OK or a drag down.
///
/// The text scrolls if the largest text sizes make it taller than the
/// screen, and OK sits below it, so it never scrolls out of reach.
struct PrivateListSheet: View {
    let kind: PrivateListKind
    let handle: String

    @Environment(\.dismiss) private var dismiss
    /// The app's secondary pill is 48 tall at the default size; it grows
    /// with the text inside it.
    @ScaledMetric(relativeTo: .body) private var buttonHeight: CGFloat = 48
    @State private var messageHeight: CGFloat = 120

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                PrivateListMessage(kind: kind, handle: handle)
                    .padding(.horizontal, 24)
                    .padding(.top, 28)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { messageHeight = $0 }
            }
            .scrollBounceBehavior(.basedOnSize)

            Button("OK") { dismiss() }
                .buttonStyle(LokipsPillButtonStyle(kind: .outline, height: buttonHeight))
                .padding(.horizontal, 24)
                .padding(.top, 20)
                .padding(.bottom, 16)
                .accessibilityIdentifier("private-list-ok")
        }
        .presentationDetents([.height(messageHeight + buttonHeight + 36)])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.lokipsBackground)
    }
}
