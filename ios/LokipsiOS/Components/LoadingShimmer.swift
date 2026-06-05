import SwiftUI

/// Shimmer placeholder used while feed/profile/etc. data loads.
/// Applies to any view via `.shimmer()` modifier.
struct ShimmerModifier: ViewModifier {
    @State private var phase: CGFloat = -0.6

    func body(content: Content) -> some View {
        content
            .overlay(
                GeometryReader { geo in
                    LinearGradient(
                        colors: [
                            .clear,
                            .white.opacity(0.35),
                            .clear,
                        ],
                        startPoint: .leading,
                        endPoint: .trailing
                    )
                    .frame(width: geo.size.width * 0.5)
                    .offset(x: phase * geo.size.width)
                    .blendMode(.plusLighter)
                }
                .allowsHitTesting(false)
                .mask(content)
            )
            .onAppear {
                withAnimation(.linear(duration: 1.4).repeatForever(autoreverses: false)) {
                    phase = 1.4
                }
            }
    }
}

extension View {
    /// Apply a horizontal shimmer (left-to-right shine). Combine with a
    /// gray fill for the typical placeholder look.
    func shimmer() -> some View { modifier(ShimmerModifier()) }
}

/// Skeleton row that approximates a post card while loading.
struct PostCardSkeleton: View {
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Circle()
                .fill(Color(.systemGray5))
                .frame(width: 40, height: 40)
                .shimmer()
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Capsule().fill(Color(.systemGray5)).frame(width: 120, height: 12).shimmer()
                    Capsule().fill(Color(.systemGray6)).frame(width: 64, height: 10).shimmer()
                }
                Capsule().fill(Color(.systemGray5)).frame(maxWidth: .infinity, maxHeight: 14).shimmer()
                Capsule().fill(Color(.systemGray5)).frame(width: 200, height: 14).shimmer()
            }
        }
        .padding(16)
    }
}

#Preview {
    VStack(spacing: 0) {
        PostCardSkeleton()
        Divider()
        PostCardSkeleton()
    }
}
