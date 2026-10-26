import SwiftUI

/// The WhatsApp-style overlay: the chat blurs, the pressed message lifts in
/// place, five quick reactions sit above it and the same actions as before
/// sit below it (A1–A5).
///
/// It is hosted by the chat's **root**, so the blur covers the header and the
/// message bar too, and it draws the real bubble view rather than a
/// screenshot — the ticks, the time and the reaction pill are all live.
struct MessageActionsOverlay<Bubble: View>: View {

    let bubbleRect: CGRect
    let isMine: Bool
    let items: [MessageActionItem]
    /// Nil hides the reaction bar (A4: a pending request, or a message that
    /// is still uploading or failed). The menu still shows.
    let reactions: [MessageReaction]?
    let onReact: (String) -> Void
    let onClose: () -> Void
    @ViewBuilder let bubble: () -> Bubble

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var open = false
    @State private var menuSize: CGSize = .zero
    @State private var dragDown: CGFloat = 0
    /// VoiceOver lands on the first emoji, or on the first menu row when
    /// there is no bar.
    @AccessibilityFocusState private var focusFirst: Bool
    @AccessibilityFocusState private var focusFirstRow: Bool
    /// Somewhere for the other buttons' modifier to point, so only the first
    /// one is ever marked focused.
    @AccessibilityFocusState private var focusUnused: Bool

    private let barHeight: CGFloat = 52
    private let menuWidth: CGFloat = 240

    /// 5 cells of 44 with 4 between them, and 10 at each end.
    private var barWidth: CGFloat {
        CGFloat(QuickReactions.all.count) * 44 + CGFloat(QuickReactions.all.count - 1) * 4 + 20
    }

    private var barSize: CGSize {
        reactions == nil ? .zero : CGSize(width: barWidth, height: barHeight)
    }

    var body: some View {
        GeometryReader { geo in
            let layout = layoutActions(
                bubble: bubbleRect,
                isMine: isMine,
                barSize: barSize,
                menuSize: CGSize(width: menuWidth,
                                 height: menuSize.height > 0 ? menuSize.height : estimatedMenuHeight),
                container: CGRect(origin: .zero, size: geo.size),
                safe: EdgeInsets(top: geo.safeAreaInsets.top, leading: geo.safeAreaInsets.leading,
                                 bottom: geo.safeAreaInsets.bottom, trailing: geo.safeAreaInsets.trailing)
            )

            ZStack(alignment: .topLeading) {
                background
                liftedBubble(layout)
                if reactions != nil {
                    reactionBar
                        .frame(width: layout.bar.width, height: layout.bar.height)
                        .position(x: layout.bar.midX, y: layout.bar.midY)
                }
                menu
                    .frame(width: layout.menu.width)
                    .position(x: layout.menu.midX,
                              y: layout.menu.minY + (menuSize.height > 0 ? menuSize.height : estimatedMenuHeight) / 2)
                    .offset(y: dragDown)
            }
            .ignoresSafeArea()
        }
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { close() }
        .onAppear {
            if reduceMotion {
                open = true
            } else {
                withAnimation(.spring(response: 0.3, dampingFraction: 0.78)) { open = true }
            }
            if reactions == nil { focusFirstRow = true } else { focusFirst = true }
        }
    }

    // MARK: Pieces

    private var background: some View {
        Rectangle()
            .fill(.ultraThinMaterial)
            .overlay(Color.black.opacity(colorScheme == .dark ? 0.35 : 0.10))
            .ignoresSafeArea()
            .opacity(open ? 1 : 0)
            .contentShape(Rectangle())
            .onTapGesture { close() }
            .accessibilityHidden(true)
    }

    /// The real bubble, at its real place, lifted. A tap on it closes too.
    private func liftedBubble(_ layout: ActionsLayout) -> some View {
        bubble()
            .frame(width: layout.bubble.width, height: layout.bubble.height, alignment: .top)
            .clipped()
            .mask(alignment: .top) {
                if layout.bubbleClipped {
                    // Cut to the room left, with the last 40 pt fading out,
                    // so it reads as continuing rather than chopped.
                    LinearGradient(
                        stops: [.init(color: .black, location: 0),
                                .init(color: .black, location: max(0, 1 - 40 / max(1, layout.bubble.height))),
                                .init(color: .clear, location: 1)],
                        startPoint: .top, endPoint: .bottom
                    )
                } else {
                    Rectangle()
                }
            }
            .scaleEffect(open && !reduceMotion ? 1.02 : 1)
            .shadow(color: .black.opacity(0.18), radius: 16, y: 6)
            .position(x: layout.bubble.midX, y: layout.bubble.midY)
            .onTapGesture { close() }
    }

    private var reactionBar: some View {
        HStack(spacing: 4) {
            ForEach(Array(QuickReactions.all.enumerated()), id: \.offset) { index, item in
                let isMineReaction = (reactions ?? []).contains {
                    $0.mine && QuickReactions.sameEmoji($0.emoji, item.emoji)
                }
                Button {
                    onReact(item.emoji)
                } label: {
                    Text(item.emoji)
                        .font(.system(size: 30))
                        .frame(width: 44, height: 44)
                        .background {
                            if isMineReaction {
                                Circle().fill(Color.lokipsHover).frame(width: 40, height: 40)
                            }
                        }
                }
                .buttonStyle(.plain)
                .scaleEffect(open || reduceMotion ? 1 : 0.5)
                .animation(reduceMotion ? nil
                           : .spring(response: 0.3, dampingFraction: 0.7).delay(Double(index) * 0.015),
                           value: open)
                .accessibilityLabel(isMineReaction
                                    ? "Remove reaction (\(item.name))"
                                    : "React with \(item.name)")
                .accessibilityFocused(index == 0 ? $focusFirst : $focusUnused)
            }
        }
        .padding(.horizontal, 10)
        .frame(height: barHeight)
        .background(Capsule().fill(.regularMaterial))
        .shadow(color: .black.opacity(0.12), radius: 20, y: 6)
        .scaleEffect(open || reduceMotion ? 1 : 0.6,
                     anchor: isMine ? .bottomTrailing : .bottomLeading)
        .opacity(open ? 1 : 0)
    }

    private var menu: some View {
        VStack(spacing: 0) {
            ForEach(Array(above.enumerated()), id: \.element.id) { _, item in
                row(item)
            }
            if !above.isEmpty && !below.isEmpty {
                Rectangle().fill(Color.lokipsBorder).frame(height: 0.5)
            }
            ForEach(Array(below.enumerated()), id: \.element.id) { _, item in
                row(item)
            }
        }
        .background(
            GeometryReader { geo in
                Color.clear.preference(key: MenuSizeKey.self, value: geo.size)
            }
        )
        .onPreferenceChange(MenuSizeKey.self) { menuSize = $0 }
        .background(
            RoundedRectangle(cornerRadius: 16, style: .continuous).fill(.regularMaterial)
        )
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.12), radius: 24, y: 8)
        .scaleEffect(open || reduceMotion ? 1 : 0.9,
                     anchor: isMine ? .topTrailing : .topLeading)
        .opacity(open ? 1 : 0)
        .animation(reduceMotion ? .easeInOut(duration: 0.15)
                   : .easeOut(duration: 0.18).delay(0.03), value: open)
        .gesture(
            // A pull down on the menu puts it away, as it does on a sheet.
            DragGesture()
                .onChanged { value in dragDown = max(0, value.translation.height) }
                .onEnded { value in
                    if value.translation.height > 40 { close() } else { dragDown = 0 }
                }
        )
    }

    private var above: [MessageActionItem] { items.filter { !$0.belowDivider } }
    private var below: [MessageActionItem] { items.filter(\.belowDivider) }

    private var estimatedMenuHeight: CGFloat {
        CGFloat(items.count) * 48 + (above.isEmpty || below.isEmpty ? 0 : 0.5)
    }

    private func row(_ item: MessageActionItem) -> some View {
        Button {
            close(then: item.run)
        } label: {
            HStack(spacing: 14) {
                Image(systemName: item.symbol)
                    .font(.system(size: 20))
                    .frame(width: 24)
                Text(item.label)
                    .font(.body)
                Spacer(minLength: 0)
            }
            .foregroundStyle(item.tone == .destructive ? Color.lokipsError : Color.lokipsInk)
            .padding(.horizontal, 16)
            // Grows with Dynamic Type rather than clipping.
            .frame(minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressedRowStyle())
        .accessibilityIdentifier("action-\(item.id)")
        .accessibilityFocused(reactions == nil && item.id == items.first?.id
                              ? $focusFirstRow : $focusUnused)
    }

    // MARK: Closing

    /// The overlay goes first, then the action runs exactly as it always
    /// has — a confirmation or a toast never appears behind the blur.
    private func close(then run: (() -> Void)? = nil) {
        let duration = reduceMotion ? 0.15 : 0.18
        withAnimation(.easeInOut(duration: duration)) {
            open = false
        } completion: {
            onClose()
            run?()
        }
    }
}

private struct MenuSizeKey: PreferenceKey {
    static let defaultValue: CGSize = .zero
    static func reduce(value: inout CGSize, nextValue: () -> CGSize) {
        let next = nextValue()
        if next != .zero { value = next }
    }
}

/// A pressed row fills with `field`, and nothing else.
private struct PressedRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? Color.lokipsHover : Color.clear)
    }
}

/// The pill that straddles a bubble's bottom edge (A4).
struct ReactionPill: View {
    let reactions: [MessageReaction]

    private var shown: [MessageReaction] { Array(reactions.pillOrder.prefix(3)) }
    private var total: Int { reactions.totalCount }

    var body: some View {
        HStack(spacing: 2) {
            ForEach(shown) { reaction in
                Text(reaction.emoji).font(.system(size: 15))
            }
            if total >= 2 {
                Text("\(total)")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.lokipsMuted)
                    .contentTransition(.opacity)
            }
        }
        .padding(.horizontal, 6)
        .frame(height: 24)
        .background(Capsule().fill(Color.lokipsSurface))
        // The border is the chat's own background, so the pill reads as cut
        // out of the bubble rather than stuck on it.
        .overlay(Capsule().stroke(Color.lokipsBackground, lineWidth: 2))
        .shadow(color: .black.opacity(0.08), radius: 2)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityHint("Double tap to change your reaction.")
        .accessibilityIdentifier("reaction-pill")
    }

    private var accessibilityLabel: String {
        let parts = reactions.pillOrder.map { "\(QuickReactions.name(for: $0.emoji)) \($0.count)" }
        return "Reactions: " + parts.joined(separator: ", ")
    }
}
