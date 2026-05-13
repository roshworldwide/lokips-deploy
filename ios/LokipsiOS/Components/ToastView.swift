import SwiftUI

/// Lightweight transient toast. Driven by a `ToastCenter` singleton attached
/// at the App root so any view can call `ToastCenter.shared.show(...)`.
///
/// Usage:
///   In any view: `ToastCenter.shared.show("Post deleted")`
///   In RootView: `.overlay(alignment: .top) { ToastHost() }`
@Observable
@MainActor
final class ToastCenter {
    static let shared = ToastCenter()

    var current: Toast?
    private var task: Task<Void, Never>?

    struct Toast: Identifiable, Equatable {
        let id = UUID()
        let message: String
        var systemImage: String?
        var tint: Color = .primary
    }

    func show(_ message: String, systemImage: String? = nil, tint: Color = .primary, duration: TimeInterval = 2.0) {
        task?.cancel()
        current = Toast(message: message, systemImage: systemImage, tint: tint)
        task = Task {
            try? await Task.sleep(nanoseconds: UInt64(duration * 1_000_000_000))
            if !Task.isCancelled {
                self.current = nil
            }
        }
    }
}

/// Add this once near the top of the root view tree to render any active
/// toast. Z-index above all content.
struct ToastHost: View {
    @State private var center = ToastCenter.shared

    var body: some View {
        VStack {
            if let toast = center.current {
                HStack(spacing: 10) {
                    if let icon = toast.systemImage {
                        Image(systemName: icon)
                            .foregroundStyle(toast.tint)
                    }
                    Text(toast.message)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(Color(.separator).opacity(0.4), lineWidth: 0.5))
                .shadow(color: .black.opacity(0.12), radius: 14, x: 0, y: 6)
                .transition(.move(edge: .top).combined(with: .opacity))
                .padding(.top, 8)
            }
        }
        .animation(.spring(duration: 0.25), value: center.current)
        .frame(maxWidth: .infinity, alignment: .top)
        .allowsHitTesting(false)
    }
}
