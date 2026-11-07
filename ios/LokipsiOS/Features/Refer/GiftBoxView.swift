import SwiftUI

struct GiftBoxView: View {
    enum Size {
        case small, stage
        var width: CGFloat { self == .small ? 88 : 176 }
        var height: CGFloat { self == .small ? 108 : 208 }
    }

    enum Mode: Equatable {
        /// Cycle through these gifts (most likely first, A8).
        case cycle([ReferGift])
        /// Stay on one gift; open when `open` is true (the "Your gift" pop-up).
        case hold(ReferGift?, open: Bool)
    }

    let size: Size
    let mode: Mode

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var index = 0
    @State private var cycleOpen = false

    private var gifts: [ReferGift] {
        if case .cycle(let list) = mode {
            return Self.cycleOrder(list)
        }
        return []
    }

    /// Most likely first, equal chances in the list's order, nothing out of stock (A8).
    static func cycleOrder(_ list: [ReferGift]) -> [ReferGift] {
        list.enumerated()
            .filter { $0.element.isAvailable }
            .sorted { ($0.element.chance ?? 0, -$0.offset) > ($1.element.chance ?? 0, -$1.offset) }
            .map(\.element)
    }

    private var shownGift: ReferGift? {
        switch mode {
        case .cycle: gifts.isEmpty ? nil : gifts[index % gifts.count]
        case .hold(let gift, _): gift
        }
    }

    private var isOpen: Bool {
        switch mode {
        case .cycle: reduceMotion ? false : cycleOpen
        case .hold(_, let open): open
        }
    }

    var body: some View {
        let W = size.width, H = size.height
        let stage = size == .stage
        let motion = !reduceMotion

        ZStack(alignment: .topLeading) {
            // Body (bottom), with its ribbon
            GiftBody()
                .frame(width: 0.72 * W, height: 0.34 * H)
                .offset(x: 0.14 * W, y: 0.98 * H - 0.34 * H)

            // Prize circle: under the lid while closed, above everything when open
            prize(W: W, H: H, stage: stage)
                .zIndex(isOpen ? 5 : 1)

            // Lid with its bow
            GiftLid(bowHeight: stage ? 50 : 34)
                .frame(width: 0.80 * W, height: 0.14 * H)
                .rotationEffect(.degrees(isOpen ? -20 : 0), anchor: UnitPoint(x: 0.12, y: 0.8))
                .offset(x: isOpen ? -0.46 * 0.80 * W : 0, y: isOpen ? -0.08 * 0.14 * H : 0)
                .animation(motion ? .refer(0.52) : nil, value: isOpen)
                .offset(x: 0.10 * W, y: 0.52 * H)
                .zIndex(2)

            // Confetti
            confetti(W: W, H: H, motion: motion)
                .zIndex(3)
        }
        .frame(width: W, height: H, alignment: .topLeading)
        .accessibilityHidden(true)
        .task(id: cycleKey) { await runCycle() }
    }

    // MARK: Parts

    private func prize(W: CGFloat, H: CGFloat, stage: Bool) -> some View {
        let w = (stage ? 0.46 : 0.58) * W
        let h = (stage ? 0.38 : 0.46) * H
        return ZStack {
            Capsule().fill(ReferColor.surface)
            if let gift = shownGift {
                ReferGiftTile(gift: gift, corner: 12)
                    .padding(0.10 * W + 2)     // CSS padding: 10% of the box's width, inside the 2 border
            }
            Capsule().strokeBorder(ReferColor.prize, style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
        }
        .clipShape(Capsule())
        .frame(width: w, height: h)
        .scaleEffect(isOpen ? 1 : 0.86)
        .animation(reduceMotion ? nil : .refer(0.42), value: isOpen)
        .opacity(isOpen ? 1 : 0)
        .animation(reduceMotion ? nil : .refer(0.28), value: isOpen)
        .offset(x: (W - w) / 2, y: stage ? 0.02 * H : 0)
    }

    private func confetti(W: CGFloat, H: CGFloat, motion: Bool) -> some View {
        // (x, y, colour, round, open dx, open dy, open rotation)
        let pieces: [(CGFloat, CGFloat, Color, Bool, CGFloat, CGFloat, Double)] = [
            (0.12 * W, 0.18 * H, ReferColor.blue, false, -5.6, -7.2, 18),
            (0.28 * W, 0.08 * H, ReferColor.ribbon, true, 0, -6.4, 0),
            (W - 0.18 * W - 6, 0.12 * H, ReferColor.blue, false, 4.8, -5.6, -12),
            (W - 0.08 * W - 6, 0.30 * H, ReferColor.prize, true, 4, 2.4, 0),
            (0.06 * W, 0.26 * H, ReferColor.ribbon, false, -3.2, 3.2, 20),
        ]
        return ZStack(alignment: .topLeading) {
            ForEach(pieces.indices, id: \.self) { i in
                let p = pieces[i]
                RoundedRectangle(cornerRadius: p.3 ? 3 : 1.3, style: .continuous)
                    .fill(p.2)
                    .frame(width: 6, height: 6)
                    .rotationEffect(.degrees(isOpen ? p.6 : 0))
                    .offset(x: isOpen ? p.4 : 0, y: isOpen ? p.5 : 0)
                    .animation(motion ? .refer(0.42) : nil, value: isOpen)
                    .opacity(isOpen ? 1 : 0)
                    .animation(motion ? .refer(0.20) : nil, value: isOpen)
                    .offset(x: p.0, y: p.1)
            }
        }
        .frame(width: W, height: H, alignment: .topLeading)
        .allowsHitTesting(false)
    }

    // MARK: Cycling

    private var cycleKey: String {
        guard case .cycle = mode, !reduceMotion else { return "off" }
        return gifts.map(\.id).joined(separator: ",")
    }

    private func runCycle() async {
        guard case .cycle = mode, !reduceMotion, !gifts.isEmpty else {
            cycleOpen = false
            return
        }
        index = 0
        cycleOpen = false
        do {
            try await Task.sleep(for: .milliseconds(700))
            while true {
                cycleOpen = true
                try await Task.sleep(for: .milliseconds(1600))
                cycleOpen = false
                try await Task.sleep(for: .milliseconds(800))
                index = (index + 1) % max(gifts.count, 1)   // change the gift only once the box is closed
            }
        } catch {
            // Cancelled: the view went away or the list changed.
        }
    }
}

// MARK: - Box pieces

private struct GiftBody: View {
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            ZStack(alignment: .bottom) {
                RoundedRectangle(cornerRadius: 10.4, style: .continuous).fill(ReferColor.blue)
                Rectangle()   // the darker band along the bottom edge
                    .fill(Color(red: 18 / 255, green: 48 / 255, blue: 73 / 255).opacity(0.12))
                    .frame(height: 7.2)
                GiftRibbon().frame(width: 0.22 * w)
                    .frame(maxHeight: .infinity)
            }
            .clipShape(RoundedRectangle(cornerRadius: 10.4, style: .continuous))
        }
    }
}

private struct GiftLid: View {
    let bowHeight: CGFloat

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let bowW = 0.72 * w
            ZStack(alignment: .topLeading) {
                ZStack {
                    RoundedRectangle(cornerRadius: 8, style: .continuous).fill(ReferColor.blue)
                    GiftRibbon().frame(width: 0.22 * w)
                }
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .frame(width: w, height: h)

                GiftBow()
                    .frame(width: bowW, height: bowHeight)
                    .offset(x: (w - bowW) / 2, y: 0.22 * h - bowHeight)
            }
        }
    }
}

private struct GiftRibbon: View {
    var body: some View {
        Rectangle()
            .fill(ReferColor.ribbon)
            .overlay(alignment: .leading) {
                Rectangle().fill(Color(red: 140 / 255, green: 84 / 255, blue: 0).opacity(0.28)).frame(width: 2.9)
            }
            .overlay(alignment: .trailing) {
                Rectangle().fill(Color(red: 140 / 255, green: 84 / 255, blue: 0).opacity(0.28)).frame(width: 2.9)
            }
    }
}

private struct GiftBow: View {
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let loopW = 0.46 * w, loopH = 0.72 * h
            ZStack(alignment: .topLeading) {
                Capsule().strokeBorder(ReferColor.ribbon, lineWidth: 3.5)
                    .frame(width: loopW, height: loopH)
                    .rotationEffect(.degrees(-18))
                    .offset(x: 0, y: 1.6)
                Capsule().strokeBorder(ReferColor.ribbon, lineWidth: 3.5)
                    .frame(width: loopW, height: loopH)
                    .rotationEffect(.degrees(18))
                    .offset(x: w - loopW, y: 1.6)
                RoundedRectangle(cornerRadius: 3.2, style: .continuous)
                    .fill(ReferColor.ribbon)
                    .frame(width: 10.4, height: 10.4)
                    .offset(x: (w - 10.4) / 2, y: h - 10.4)
            }
        }
    }
}

/// A gift's tile: its image, or the "D" tile for Developer Help (A8).
struct ReferGiftTile: View {
    let gift: ReferGift
    var corner: CGFloat = 12

    var body: some View {
        if let url = gift.imageUrl, gift.mark == .image {
            CachedImage(url: url) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFit()
                } else if case .failure = phase {
                    letterTile
                } else {
                    Color.clear
                }
            }
        } else {
            letterTile
        }
    }

    /// The pack only had Developer Help here. A gift with no image yet draws the same way,
    /// and the live ones must not all read "D".
    private var letterTile: some View {
        RoundedRectangle(cornerRadius: corner, style: .continuous)
            .fill(gift.mark == .letterDark ? ReferColor.tileInk : ReferColor.blue)
            .overlay {
                Text(gift.name.prefix(1).uppercased())
                    .referType(.smallSemibold)
                    .foregroundStyle(gift.mark == .letterDark ? .white : ReferColor.onBlue)
            }
    }
}
