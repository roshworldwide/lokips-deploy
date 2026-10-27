import SwiftUI

/// The Text tool (the prototype's `text-editor.tsx`, as Android has it): type
/// over the drop, then Done. Size on the left rail, fonts in a row, colour,
/// background, alignment and effects in the bar; Undo steps back through the
/// last 12 looks. A tap outside the text is Done too. Blank text closes
/// without changing anything.
struct DropTextEditor: View {
    /// The text being edited, or nil for a new one.
    let draft: DropSticker?
    /// The finished sticker, or nil when nothing should change.
    let onDone: (DropSticker?) -> Void

    @State private var look: DropTextStyle
    @State private var past: [DropTextStyle] = []
    @State private var drawer: Drawer = .none
    @FocusState private var focused: Bool

    private enum Drawer { case none, color, effects }

    init(draft: DropSticker?, onDone: @escaping (DropSticker?) -> Void) {
        self.draft = draft
        self.onDone = onDone
        _look = State(initialValue: draft?.textStyle ?? DropTextStyle(text: ""))
    }

    private struct LookPreset: Identifiable {
        let name: String
        var outline = false
        var shadow = false
        var glow = false
        var motion: TextMotion = .none
        var id: String { name }
    }

    private let presets: [LookPreset] = [
        LookPreset(name: "Clean"),
        LookPreset(name: "Stroke", outline: true),
        LookPreset(name: "Shadow", shadow: true),
        LookPreset(name: "Neon", glow: true),
        LookPreset(name: "Fade", motion: .fade),
        LookPreset(name: "Pop", motion: .pop),
        LookPreset(name: "Rise", motion: .rise),
        LookPreset(name: "Flicker", motion: .flicker),
        LookPreset(name: "Pulse", motion: .pulse),
        LookPreset(name: "Wave", motion: .wave),
        LookPreset(name: "Type", motion: .type),
    ]

    var body: some View {
        ZStack {
            DropTheme.ink.opacity(0.45)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { finish() }
                .accessibilityHidden(true)
            VStack(spacing: 0) {
                HStack {
                    barText("Undo", id: "drops.text.undo") { undo() }
                        .disabled(past.isEmpty)
                        .opacity(past.isEmpty ? 0.4 : 1)
                    Spacer()
                    barText("Done", id: "drops.text.done") { finish() }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)

                ZStack(alignment: .topLeading) {
                    field
                        .padding(.horizontal, 56)
                        .padding(.top, 48)
                        .frame(maxWidth: .infinity, alignment: frameAlignment)
                    SizeRail(value: Binding(get: { look.size }, set: { look.size = $0 }), onStart: snapshot)
                        .padding(.leading, 8)
                        .padding(.top, 24)
                }
                .frame(maxHeight: .infinity, alignment: .top)

                if drawer == .color { colorRow }
                if drawer == .effects { effectsRow }
                fontsRow
                bar
            }
        }
        .onAppear { focused = true }
    }

    private var frameAlignment: Alignment {
        switch look.align {
        case .left: return .leading
        case .center: return .center
        case .right: return .trailing
        }
    }

    // MARK: The text

    private var field: some View {
        let size = CGFloat(look.size)
        return TextField("", text: $look.text, prompt: Text("Add text").foregroundStyle(.white.opacity(0.55)), axis: .vertical)
            .font(look.font.font(size: size))
            .tracking(look.font.tracking * size)
            .textInputAutocapitalization(look.font.shown("a") == "A" ? .characters : .sentences)
            .multilineTextAlignment(look.align.textAlignment)
            .foregroundStyle(look.ink.color)
            .tint(look.ground == .paper ? DropTheme.ink : .white)
            .focused($focused)
            .padding(.horizontal, size * 0.28)
            .padding(.vertical, size * 0.06)
            .background {
                if look.ground != .none {
                    RoundedRectangle(cornerRadius: size * 0.2)
                        .fill(look.ground == .paper ? DropTheme.paper : DropTheme.ink)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: 256)
            .shadow(color: look.glow || look.font == .neon ? look.color.color : .clear, radius: 7)
            .accessibilityIdentifier("drops.text.field")
    }

    // MARK: Drawers

    private var colorRow: some View {
        HStack(spacing: 12) {
            ForEach(StoryColor.allCases, id: \.self) { color in
                Button {
                    snapshot()
                    look.color = color
                } label: {
                    Circle()
                        .fill(color.color)
                        .frame(width: 30, height: 30)
                        .padding(3)
                        .overlay(Circle().strokeBorder(look.color == color ? .white : .clear, lineWidth: 2))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(color.rawValue.capitalized)
                .accessibilityAddTraits(look.color == color ? .isSelected : [])
                .accessibilityIdentifier("drops.text.color.\(color.rawValue)")
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.bottom, 8)
    }

    private var effectsRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(presets) { preset in
                    let on = look.outline == preset.outline && look.shadow == preset.shadow
                        && look.glow == preset.glow && look.motion == preset.motion
                    Button {
                        snapshot()
                        look.outline = preset.outline
                        look.shadow = preset.shadow
                        look.glow = preset.glow
                        look.motion = preset.motion
                    } label: {
                        Text(preset.name)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(on ? DropTheme.ink : .white)
                            .padding(.horizontal, 14)
                            .frame(height: 36)
                            .background(on ? Color.white : Color.white.opacity(0.14), in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal, 16)
        }
        .padding(.bottom, 8)
    }

    private var fontsRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(StoryFont.allCases, id: \.self) { font in
                    let on = look.font == font
                    Button {
                        snapshot()
                        look.font = font
                    } label: {
                        Text(font.shown(font.label))
                            .font(font.font(size: 16))
                            .foregroundStyle(on ? DropTheme.ink : .white)
                            .padding(.horizontal, 12)
                            .frame(height: 40)
                            .background(on ? Color.white : Color.clear, in: RoundedRectangle(cornerRadius: 6))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(font.label)
                    .accessibilityAddTraits(on ? .isSelected : [])
                    .accessibilityIdentifier("drops.text.font.\(font.rawValue)")
                }
            }
            .padding(.horizontal, 16)
        }
        .padding(.bottom, 8)
    }

    // MARK: The bar

    private var bar: some View {
        HStack {
            barMark("Fonts", id: "drops.text.fonts", on: drawer == .none) {
                drawer = .none
            } icon: {
                Text("Aa").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
            }
            barMark("Color", id: "drops.text.colors", on: drawer == .color) {
                drawer = drawer == .color ? .none : .color
            } icon: {
                Circle()
                    .fill(AngularGradient(colors: [DropTheme.pink, DropTheme.blue, .white, DropTheme.pink], center: .center))
                    .frame(width: 24, height: 24)
            }
            barMark("Background", id: "drops.text.background", on: look.ground != .none) {
                snapshot()
                look.ground = look.ground == .none ? .paper : (look.ground == .paper ? .ink : .none)
            } icon: {
                Circle()
                    .fill(look.ground == .paper ? DropTheme.paper : (look.ground == .ink ? DropTheme.ink : .clear))
                    .overlay(Circle().strokeBorder(.white, lineWidth: 2))
                    .frame(width: 24, height: 24)
            }
            barMark("Alignment", id: "drops.text.align", on: look.align != .center) {
                snapshot()
                look.align = look.align == .left ? .center : (look.align == .center ? .right : .left)
            } icon: {
                Image(systemName: look.align == .left ? "text.alignleft" : (look.align == .center ? "text.aligncenter" : "text.alignright"))
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.white)
            }
            barMark("Effects", id: "drops.text.effects", on: drawer == .effects) {
                drawer = drawer == .effects ? .none : .effects
            } icon: {
                Image(systemName: "sparkles")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(.white)
            }
        }
        .padding(.horizontal, 8)
        .frame(height: 56)
        .background(DropTheme.ink.opacity(0.7), in: Capsule())
        .padding(.horizontal, 12)
        .padding(.bottom, 12)
    }

    private func barMark<Icon: View>(_ label: String, id: String, on: Bool, action: @escaping () -> Void,
                                     @ViewBuilder icon: () -> Icon) -> some View {
        Button(action: action) {
            icon()
                .frame(width: 44, height: 44)
                .background(on ? Color.white.opacity(0.18) : .clear, in: Circle())
                .frame(maxWidth: .infinity)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier(id)
    }

    private func barText(_ title: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
    }

    // MARK: Undo and Done

    private func snapshot() {
        past.append(look)
        if past.count > 12 { past.removeFirst() }
    }

    private func undo() {
        guard let previous = past.popLast() else { return }
        look = previous
    }

    private func finish() {
        let text = look.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else {
            onDone(nil)
            return
        }
        var style = look
        style.text = text
        style.glow = style.glow || style.font == .neon
        var sticker = draft ?? DropSticker(face: .text(style))
        sticker.face = .text(style)
        onDone(sticker)
    }
}

/// Text size, 18 to 64: drag along the rail, top is biggest.
private struct SizeRail: View {
    @Binding var value: Double
    let onStart: () -> Void
    @State private var dragging = false

    private let height: CGFloat = 200
    private let range = 18.0...64.0

    var body: some View {
        let fraction = (value - range.lowerBound) / (range.upperBound - range.lowerBound)
        ZStack(alignment: .top) {
            Capsule()
                .fill(.white.opacity(0.35))
                .frame(width: 4, height: height)
            Circle()
                .fill(.white)
                .frame(width: 22, height: 22)
                .offset(y: (1 - fraction) * (height - 22))
        }
        .frame(width: 44, height: height)
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { drag in
                    if !dragging { dragging = true; onStart() }
                    let p = 1 - min(1, max(0, drag.location.y / height))
                    value = (range.lowerBound + p * (range.upperBound - range.lowerBound)).rounded()
                }
                .onEnded { _ in dragging = false }
        )
        .accessibilityElement()
        .accessibilityLabel("Text size")
        .accessibilityValue("\(Int(value))")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: value = min(range.upperBound, value + 2)
            case .decrement: value = max(range.lowerBound, value - 2)
            @unknown default: break
            }
        }
    }
}
