import SwiftUI

/// The faceted gem used for Executive Room.
///
/// SF Symbols has no cut gem — `diamond.fill` is a plain rhombus, which is not
/// what the design calls for. Drawn here instead so iOS and web share one
/// silhouette: the geometry is lucide's `Gem` (the icon the web build uses),
/// normalised from its 24×24 viewBox, so the two platforms cannot drift.
///
/// Stroke-based like the rest of the drawer glyphs, and it scales with the
/// requested size rather than being a fixed raster.
struct GemIcon: View {
    /// Marker used where an icon is identified by a system-symbol name string
    /// (the nav drawer's item tuples). Not a real SF Symbol.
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

/// lucide `Gem`, path-for-path:
///   M6 3h12l4 6-10 13L2 9Z   — the outline
///   M11 3 8 9l4 13 4-13-3-6  — the crown facets
///   M2 9h20                  — the girdle
struct GemShape: Shape {
    func path(in rect: CGRect) -> Path {
        // lucide authors on a 24×24 grid; map that onto whatever we are given.
        let s = min(rect.width, rect.height) / 24
        let ox = rect.minX + (rect.width - 24 * s) / 2
        let oy = rect.minY + (rect.height - 24 * s) / 2
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: ox + x * s, y: oy + y * s)
        }

        var path = Path()

        // Outline: M6 3 h12 l4 6 -10 13 L2 9 Z
        path.move(to: p(6, 3))
        path.addLine(to: p(18, 3))
        path.addLine(to: p(22, 9))
        path.addLine(to: p(12, 22))
        path.addLine(to: p(2, 9))
        path.closeSubpath()

        // Crown facets: M11 3 8 9 l4 13 4-13 -3-6
        path.move(to: p(11, 3))
        path.addLine(to: p(8, 9))
        path.addLine(to: p(12, 22))
        path.addLine(to: p(16, 9))
        path.addLine(to: p(13, 3))

        // Girdle: M2 9 h20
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
