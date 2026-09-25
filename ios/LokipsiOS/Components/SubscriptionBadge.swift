import SwiftUI

struct SubscriptionBadge: View {
    let tier: SubscriptionTier
    var size: CGFloat = 14

    private static let shineMinPx: CGFloat = 40

    @State private var phase: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        switch tier {
        case .portfolio:  seal(.portfolio)
        case .bureaucrat: seal(.bureaucrat)
        default:          EmptyView()
        }
    }


    @ViewBuilder
    private func wrappedArc(
        from start: CGFloat, length: CGFloat, colour: Color, width: CGFloat
    ) -> some View {
        let s = start.truncatingRemainder(dividingBy: 1)
        let style = StrokeStyle(lineWidth: width, lineCap: .round)
        if s + length <= 1 {
            TierSealShape.rim.trim(from: s, to: s + length).stroke(colour, style: style)
        } else {
            ZStack {
                TierSealShape.rim.trim(from: s, to: 1).stroke(colour, style: style)
                TierSealShape.rim.trim(from: 0, to: s + length - 1).stroke(colour, style: style)
            }
        }
    }

    private func seal(_ ink: TierInk) -> some View {
        ZStack {
            TierSealShape.hexagon
                .fill(LinearGradient(colors: ink.stops, startPoint: .top, endPoint: .bottom))
            TierSealShape.hexagon
                .stroke(ink.edge, style: StrokeStyle(lineWidth: 0.7, lineJoin: .round))
            TierSealShape.crown.fill(ink.glyph)
            TierSealShape.rim
                .stroke(ink.rim.opacity(0.18), style: StrokeStyle(lineWidth: 0.7, lineJoin: .round))

            if size >= Self.shineMinPx && !reduceMotion {
                ZStack {
                    wrappedArc(from: phase, length: 0.22,
                               colour: ink.rim.opacity(0.38), width: 1.1)
                    wrappedArc(from: phase + 0.14, length: 0.08,
                               colour: ink.spark, width: 1.5)
                }
                .blur(radius: 0.6)
                .onAppear {
                    withAnimation(.linear(duration: 3.4).repeatForever(autoreverses: false)) {
                        phase = 1
                    }
                }
            }
        }
        .frame(width: 24, height: 24)
        .scaleEffect(size / 24, anchor: .center)
        .frame(width: size, height: size)
        .allowsHitTesting(false)
        .accessibilityLabel(ink.label)
    }
}

private struct TierInk {
    let stops: [Color]
    let edge: Color
    let glyph: Color
    let rim: Color
    let spark: Color
    let label: String

    static let bureaucrat = TierInk(
        stops: [Color(hex: 0xFF9C86), Color(hex: 0xDC2F2A), Color(hex: 0x8A1014)],
        edge: Color(hex: 0x64090D),
        glyph: Color(hex: 0x45080A),
        rim: Color(hex: 0xFFD9CD),
        spark: Color(hex: 0xFFF1EB),
        label: "Bureaucrat tier"
    )

    static let portfolio = TierInk(
        stops: [Color(hex: 0x8FD1FF), Color(hex: 0x2E7FF0), Color(hex: 0x0F4EA8)],
        edge: Color(hex: 0x073C82),
        glyph: Color(hex: 0x052A5C),
        rim: Color(hex: 0xD9EEFF),
        spark: Color(hex: 0xF2FAFF),
        label: "Portfolio tier"
    )
}

enum TierSealShape {
    static let hexagon = TierPath { p in
        p.move(to: CGPoint(x: 12, y: 1))
        p.addLine(to: CGPoint(x: 21.5, y: 6.5))
        p.addLine(to: CGPoint(x: 21.5, y: 17.5))
        p.addLine(to: CGPoint(x: 12, y: 23))
        p.addLine(to: CGPoint(x: 2.5, y: 17.5))
        p.addLine(to: CGPoint(x: 2.5, y: 6.5))
        p.closeSubpath()
    }

    static let crown = TierPath { p in
        p.move(to: CGPoint(x: 7.3, y: 15.2))
        p.addLine(to: CGPoint(x: 7.3, y: 8))
        p.addLine(to: CGPoint(x: 10.15, y: 10.9))
        p.addLine(to: CGPoint(x: 12, y: 6.8))
        p.addLine(to: CGPoint(x: 13.85, y: 10.9))
        p.addLine(to: CGPoint(x: 16.7, y: 8))
        p.addLine(to: CGPoint(x: 16.7, y: 15.2))
        p.closeSubpath()
        p.addRect(CGRect(x: 7.3, y: 16.4, width: 9.4, height: 1.7))
    }

    static let rim = TierPath { p in
        p.move(to: CGPoint(x: 12, y: 1.8))
        p.addLine(to: CGPoint(x: 20.83, y: 6.9))
        p.addLine(to: CGPoint(x: 20.83, y: 17.1))
        p.addLine(to: CGPoint(x: 12, y: 22.2))
        p.addLine(to: CGPoint(x: 3.17, y: 17.1))
        p.addLine(to: CGPoint(x: 3.17, y: 6.9))
        p.closeSubpath()
    }
}

struct TierPath: Shape {
    let build: @Sendable (inout Path) -> Void
    init(_ build: @escaping @Sendable (inout Path) -> Void) { self.build = build }
    func path(in rect: CGRect) -> Path {
        var p = Path()
        build(&p)
        return p
    }
}

#Preview {
    VStack(spacing: 16) {
        HStack(spacing: 12) {
            ForEach([16, 20, 28, 40], id: \.self) { s in
                SubscriptionBadge(tier: .bureaucrat, size: CGFloat(s))
            }
        }
        HStack(spacing: 12) {
            ForEach([16, 20, 28, 40], id: \.self) { s in
                SubscriptionBadge(tier: .portfolio, size: CGFloat(s))
            }
        }
    }
    .padding()
}
