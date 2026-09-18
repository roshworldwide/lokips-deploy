import SwiftUI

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
    func shimmer() -> some View { modifier(ShimmerModifier()) }
}

struct PostCardSkeleton: View {
    private let base = Color.lokipsMuted.opacity(0.15)

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Circle()
                .fill(base)
                .frame(width: 40, height: 40)
                .shimmer()
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Capsule().fill(base).frame(width: 120, height: 12).shimmer()
                    Capsule().fill(base).frame(width: 64, height: 10).shimmer()
                }
                Capsule().fill(base).frame(maxWidth: .infinity).frame(height: 14).shimmer()
                Capsule().fill(base).frame(width: 200, height: 14).shimmer()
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
