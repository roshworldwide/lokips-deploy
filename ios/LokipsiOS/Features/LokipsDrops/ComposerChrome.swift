import SwiftUI

/// The composer's controls, which have to stay readable over **any** photo or
/// video — white, black, bright or busy (A3.1).
///
/// Plain white icons vanish on a white photo, so everything the composer puts
/// over the media sits on dark frosted glass instead: the real material for
/// the blur, forced dark so it is the same in light mode, plus a stage-blue
/// wash heavy enough that white text keeps 4.5:1 even over pure white. Don't
/// lighten these values.
/// How much stage-blue sits over the blur in `FrostedDark`.
///
/// It was `0.45`, and the comment above it said that kept white text at
/// 4.5:1 over a pure white photo. It didn't: `#0C1424` at 45% over white
/// composites to `#92959C`, which gives white **2.99:1** — below AA, and
/// well short of the `#75797F` ceiling the spec names. At 60% the panel
/// reads `#6D727C` and white gets 4.83:1.
///
/// Its own constant, and not a static on `FrostedDark`, because Swift
/// doesn't allow a static stored property on a generic type — and because
/// the test reads it from here, so the number and its requirement can't
/// drift apart again.
enum FrostedDarkMetrics {
    static let washOpacity: Double = 0.60
}

struct FrostedDark<S: InsettableShape>: View {
    let shape: S

    var body: some View {
        ZStack {
            shape.fill(.ultraThinMaterial)
                .environment(\.colorScheme, .dark)
            shape.fill(DropTheme.stage.opacity(FrostedDarkMetrics.washOpacity))
            shape.strokeBorder(.white.opacity(0.16), lineWidth: 0.5)
        }
        .shadow(color: .black.opacity(0.18), radius: 14, y: 4)
    }
}

/// One tool on the composer's rail.
struct ComposerTool: Identifiable {
    let id: String
    /// Text · Music · Stickers · Mention · More — unchanged.
    let label: String
    /// Today's icon: an SF Symbol, or the "Aa" lettering the Text tool uses.
    let icon: AnyView
    /// That tool's mode is on.
    var active = false
    /// Dimmed — Music until the track API exists, Mention while its flag is
    /// off. A dimmed tool still takes a tap, without a press effect: its
    /// action says why it can't be used yet.
    var enabled = true
    let action: () -> Void
}

/// The tools on one frosted panel, so they read as a group and stay legible
/// whatever is behind them.
struct ComposerToolPanel: View {
    let tools: [ComposerTool]

    var body: some View {
        VStack(spacing: 14) {
            ForEach(tools) { tool in
                Button(action: tool.action) {
                    VStack(spacing: 2) {
                        ZStack {
                            if tool.active {
                                Circle().fill(.white).frame(width: 34, height: 34)
                            }
                            tool.icon
                                .font(.system(size: 22, weight: .regular))
                                .foregroundStyle(tool.active ? DropTheme.ink : .white)
                        }
                        .frame(height: 34)
                        Text(tool.label)
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    .frame(width: 58, height: 56)
                    .contentShape(Rectangle())
                }
                .buttonStyle(ToolPressStyle(pressable: tool.enabled))
                .opacity(tool.enabled ? 1 : 0.4)
                .accessibilityLabel(tool.enabled ? tool.label : "\(tool.label), dimmed")
                .accessibilityIdentifier("drops.tool.\(tool.id)")
            }
        }
        .padding(.vertical, 10)
        .frame(width: 58)
        .background(FrostedDark(shape: Capsule()))
    }
}

struct ToolPressStyle: ButtonStyle {
    /// Off for a dimmed tool: it answers a tap, but doesn't look pressable.
    var pressable = true

    func makeBody(configuration: Configuration) -> some View {
        let pressed = pressable && configuration.isPressed
        return configuration.label
            .background(
                RoundedRectangle(cornerRadius: 12)
                    .fill(.white.opacity(pressed ? 0.12 : 0))
                    .padding(.horizontal, 4)
            )
            .scaleEffect(pressed ? 0.94 : 1)
            .animation(.easeOut(duration: 0.1), value: pressed)
    }
}

/// A short note at the top of the composer — "Music is coming soon." —
/// on the tool panel's frosted glass. The composer shows it for 2 seconds.
struct ComposerNote: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(FrostedDark(shape: Capsule()))
            .accessibilityIdentifier("drops.note")
    }
}

/// How long a photo drop stays up: 15s 30s 45s 60s. The same values and
/// binding as before; only the look is the composer's own, in explicit
/// colours so it reads the same in light and dark mode. The white pill slides
/// to the new choice.
struct DropSecondsChooser: View {
    @Binding var seconds: Int
    let choices: [Int]
    @Namespace private var pill

    var body: some View {
        HStack(spacing: 0) {
            ForEach(choices, id: \.self) { value in
                let selected = value == seconds
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) { seconds = value }
                } label: {
                    Text("\(value)s")
                        .font(.system(size: 15, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(selected ? DropTheme.ink : Color.white.opacity(0.8))
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background {
                            if selected {
                                Capsule()
                                    .fill(Color.white)
                                    .padding(3)
                                    .matchedGeometryEffect(id: "pill", in: pill)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(value) seconds")
                .accessibilityAddTraits(selected ? .isSelected : [])
                .accessibilityIdentifier("drops.duration.\(value)")
            }
        }
        .frame(height: 44)
        .background(Color.white.opacity(0.12), in: Capsule())
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.16), lineWidth: 0.5))
    }
}

/// Stickers tool icon: a rounded square with a peeled corner and a smile.
/// Drawn on a 24 x 24 grid, so it scales cleanly and takes .foregroundStyle.
struct StickerIcon: View {
    var size: CGFloat = 22
    var body: some View {
        ZStack {
            StickerIconLines()
                .stroke(style: StrokeStyle(lineWidth: 1.7 * size / 24, lineCap: .round, lineJoin: .round))
            StickerIconEyes().fill()
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

private struct StickerIconLines: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 24
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.minX + x * s, y: rect.minY + y * s) }
        var path = Path()
        // Body: rounded square with the bottom-right corner cut off
        path.move(to: p(8, 3))
        path.addLine(to: p(16, 3))
        path.addArc(tangent1End: p(21, 3), tangent2End: p(21, 8), radius: 5 * s)
        path.addLine(to: p(21, 14))
        path.addLine(to: p(14, 21))
        path.addLine(to: p(8, 21))
        path.addArc(tangent1End: p(3, 21), tangent2End: p(3, 16), radius: 5 * s)
        path.addLine(to: p(3, 8))
        path.addArc(tangent1End: p(3, 3), tangent2End: p(8, 3), radius: 5 * s)
        path.closeSubpath()
        // Peeled corner
        path.move(to: p(21, 14))
        path.addLine(to: p(18, 14))
        path.addArc(tangent1End: p(14, 14), tangent2End: p(14, 18), radius: 4 * s)
        path.addLine(to: p(14, 21))
        // Smile
        path.move(to: p(8, 13.2))
        path.addCurve(to: p(13.9, 13.6), control1: p(9.6, 15.3), control2: p(12.2, 15.4))
        return path
    }
}

private struct StickerIconEyes: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 24
        var path = Path()
        for x in [8.9, 14.1] as [CGFloat] {
            path.addEllipse(in: CGRect(x: rect.minX + (x - 1.1) * s, y: rect.minY + 8.1 * s, width: 2.2 * s, height: 2.2 * s))
        }
        return path
    }
}

/// The two soft gradients over the media (A5). They carry the status bar and
/// the bottom bar's edge without touching the picture anywhere else — the
/// media itself is never blurred, dimmed or recoloured.
struct ComposerEdgeShades: View {
    var body: some View {
        VStack(spacing: 0) {
            LinearGradient(colors: [.black.opacity(0.30), .clear],
                           startPoint: .top, endPoint: .bottom)
                .frame(height: 140)
            Spacer(minLength: 0)
            LinearGradient(colors: [.clear, .black.opacity(0.25)],
                           startPoint: .top, endPoint: .bottom)
                .frame(height: 120)
        }
        .allowsHitTesting(false)
    }
}
