import SwiftUI

/// A profile photo shown large — tap the avatar on a profile (Blank 67 B9).
/// Like instagram.com: a big circle over the dimmed page, closed by a tap
/// outside it or the ×. Android's `ImageViewer(circular = true)` and the web
/// viewer look the same.
///
/// Meant for a full-screen cover presented WITHOUT its slide (see `present`):
/// the cover's own background is cleared, and this fades the dim and the photo
/// in over the page, and out again before it lets the cover go.
struct AvatarViewer: View {
    let url: URL
    let name: String
    @Binding var isPresented: Bool

    @State private var shown = false

    /// Opens the viewer bound to `isPresented` without the cover's slide-up.
    @MainActor
    static func present(_ isPresented: Binding<Bool>) {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) { isPresented.wrappedValue = true }
    }

    var body: some View {
        GeometryReader { geo in
            // Square that fits either way round, capped so an iPad doesn't
            // get a wall-sized face.
            let side = max(0, min(min(geo.size.width, geo.size.height) - 64, 360))
            ZStack {
                Color.black.opacity(shown ? 0.85 : 0)
                    .ignoresSafeArea()
                    .contentShape(Rectangle())
                    .onTapGesture { close() }
                    .accessibilityHidden(true)

                CachedImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    case .failure:
                        UserAvatar(name: name, imageURL: nil, size: side)
                    default:
                        ProgressView().tint(.white)
                    }
                }
                .frame(width: side, height: side)
                .clipShape(Circle())
                .scaleEffect(shown ? 1 : 0.86)
                .opacity(shown ? 1 : 0)
                .accessibilityElement()
                .accessibilityLabel("\(name)'s profile photo")
                .accessibilityAddTraits(.isImage)
                .accessibilityIdentifier("avatar-viewer-photo")
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .overlay(alignment: .topTrailing) {
            Button { close() } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(Color.white.opacity(0.18))
                    .clipShape(Circle())
            }
            .buttonStyle(.plain)
            .padding(16)
            .opacity(shown ? 1 : 0)
            .accessibilityLabel("Close")
            .accessibilityIdentifier("avatar-viewer-close")
        }
        .presentationBackground(.clear)
        // VoiceOver's escape (a two-finger Z) closes it like the ×.
        .accessibilityAction(.escape) { close() }
        .onAppear { withAnimation(.easeOut(duration: 0.2)) { shown = true } }
    }

    private func close() {
        withAnimation(.easeIn(duration: 0.15)) {
            shown = false
        } completion: {
            var transaction = Transaction()
            transaction.disablesAnimations = true
            withTransaction(transaction) { isPresented = false }
        }
    }
}
