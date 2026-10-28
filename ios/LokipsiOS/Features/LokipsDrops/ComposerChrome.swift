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
    /// Dimmed and inert — Music until the track API exists, Mention while its
    /// flag is off.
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
                .buttonStyle(ToolPressStyle())
                .disabled(!tool.enabled)
                .opacity(tool.enabled ? 1 : 0.4)
                .accessibilityLabel(tool.enabled ? tool.label : "\(tool.label), dimmed")
                .accessibilityIdentifier("composer-tool-\(tool.id)")
            }
        }
        .padding(.vertical, 10)
        .frame(width: 58)
        .background(FrostedDark(shape: Capsule()))
    }
}

struct ToolPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(
                RoundedRectangle(cornerRadius: 12)
                    .fill(.white.opacity(configuration.isPressed ? 0.12 : 0))
                    .padding(.horizontal, 4)
            )
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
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
