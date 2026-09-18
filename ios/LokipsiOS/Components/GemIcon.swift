import SwiftUI

struct GemIcon: View {
    static let sentinel = "lokips.gem"

    var size: CGFloat = 22
    var lineWidth: CGFloat = 1.8
    var color: Color = .lokipsInk

    var body: some View {
        GemShape()
            .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

struct GemShape: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 24
        let ox = rect.minX + (rect.width - 24 * s) / 2
        let oy = rect.minY + (rect.height - 24 * s) / 2
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: ox + x * s, y: oy + y * s)
        }

        var path = Path()

        path.move(to: p(6, 3))
        path.addLine(to: p(18, 3))
        path.addLine(to: p(22, 9))
        path.addLine(to: p(12, 22))
        path.addLine(to: p(2, 9))
        path.closeSubpath()

        path.move(to: p(11, 3))
        path.addLine(to: p(8, 9))
        path.addLine(to: p(12, 22))
        path.addLine(to: p(16, 9))
        path.addLine(to: p(13, 3))

        path.move(to: p(2, 9))
        path.addLine(to: p(22, 9))

        return path
    }
}

#Preview {
    HStack(spacing: 16) {
        GemIcon(size: 22)
        GemIcon(size: 32)
        GemIcon(size: 44, lineWidth: 2.4)
    }
    .padding()
}
