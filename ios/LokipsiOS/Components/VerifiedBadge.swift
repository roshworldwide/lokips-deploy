import SwiftUI

/// Lokips's verified seal: a 10-point rounded star, **drawn in code**.
///
/// It is a shape, never a character. That is the point of it: anyone can type
/// ✓ or ✅ into a display name, and the old mark — a blue circle with an SF
/// Symbol tick — was close enough to those to be faked. A vector seal can't
/// be typed, and names can no longer contain tick-like symbols either.
///
/// The geometry is fixed by the badge spec (A2) and reproduced exactly on
/// Android and web, so don't adjust the numbers to taste: the three clients
/// have to draw the same mark.
struct LokipsSeal: Shape {
    var points = 10
    var innerRatio: CGFloat = 0.87
    /// Each corner is cut halfway along the edges meeting at it, and the
    /// vertex becomes the control point — that is what rounds the lobes.
    var cornerCut: CGFloat = 0.5

    func path(in rect: CGRect) -> Path {
        let side = min(rect.width, rect.height)
        let centre = CGPoint(x: rect.midX, y: rect.midY)
        let outer = side / 2
        let inner = outer * innerRatio
        let count = points * 2
        // Alternating outer and inner vertices, every 18°, first point up.
        let vertices: [CGPoint] = (0..<count).map { i in
            let radius = i.isMultiple(of: 2) ? outer : inner
            let angle = -CGFloat.pi / 2 + CGFloat.pi * CGFloat(i) / CGFloat(points)
            return CGPoint(x: centre.x + radius * cos(angle),
                           y: centre.y + radius * sin(angle))
        }
        func lerp(_ a: CGPoint, _ b: CGPoint, _ t: CGFloat) -> CGPoint {
            CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t)
        }
        var path = Path()
        path.move(to: lerp(vertices[0], vertices[count - 1], cornerCut))
        for i in 0..<count {
            let current = vertices[i]
            let next = vertices[(i + 1) % count]
            path.addQuadCurve(to: lerp(current, next, cornerCut), control: current)
        }
        path.closeSubpath()
        return path
    }
}

/// The white check inside the seal, on the same 24-unit grid.
struct LokipsCheck: Shape {
    func path(in rect: CGRect) -> Path {
        let k = min(rect.width, rect.height) / 24
        let x0 = rect.midX - 12 * k
        let y0 = rect.midY - 12 * k
        var path = Path()
        path.move(to: CGPoint(x: x0 + 7.5 * k, y: y0 + 12.4 * k))
        path.addLine(to: CGPoint(x: x0 + 10.6 * k, y: y0 + 15.4 * k))
        path.addLine(to: CGPoint(x: x0 + 16.5 * k, y: y0 + 9.2 * k))
        return path
    }
}

/// The seal at a given size. Flat colour, no gradient, outline or shadow, and
/// the same on every background including the blue profile banner.
///
/// **Company accounts keep their own colour.** The badge spec gives one blue
/// seal for everyone; this app has always marked organisations in gold, and
/// the distinction was kept deliberately (2026-10-25, the app owner's call),
/// so the shape is the spec's and the fill is the account's. Android and web
/// need the same two colours, or the three clients disagree about who is an
/// organisation.
struct VerifiedBadge: View {
    let size: CGFloat
    var userType: UserType = .individual
    @Environment(\.colorSchemeContrast) private var contrast

    init(size: CGFloat = 14, userType: UserType = .individual) {
        self.size = size
        self.userType = userType
    }

    /// Lokips blue, or the organisation gold, each with a darker form for
    /// Increase Contrast (A3 gives the blue pair; the gold pair is this
    /// app's own and wants a designer's eye on the exact value).
    private var fill: Color {
        switch userType {
        case .company:
            return contrast == .increased
                ? Color(red: 0xC9 / 255, green: 0x87 / 255, blue: 0x20 / 255)   // #C98720
                : Color(red: 0xF5 / 255, green: 0xA6 / 255, blue: 0x23 / 255)   // #F5A623
        case .individual, .club:
            return contrast == .increased
                ? Color(red: 13 / 255, green: 79 / 255, blue: 209 / 255)        // #0D4FD1
                : Color(red: 21 / 255, green: 101 / 255, blue: 240 / 255)       // #1565F0
        }
    }

    var body: some View {
        ZStack {
            LokipsSeal().fill(fill)
            LokipsCheck().stroke(
                .white,
                style: StrokeStyle(lineWidth: size * 0.1, lineCap: .round, lineJoin: .round)
            )
        }
        .frame(width: size, height: size)
        .accessibilityElement()
        .accessibilityLabel("Verified")
        .accessibilityAddTraits(.isImage)
    }
}

#if DEBUG
#Preview("Seal sizes") {
    VStack(alignment: .leading, spacing: 16) {
        ForEach([24.5, 15, 14, 13], id: \.self) { size in
            HStack(spacing: 8) {
                VerifiedBadge(size: size)
                VerifiedBadge(size: size, userType: .company)
                Text(String(format: "%.1f pt", size)).font(.footnote)
            }
        }
    }
    .padding()
}
#endif
