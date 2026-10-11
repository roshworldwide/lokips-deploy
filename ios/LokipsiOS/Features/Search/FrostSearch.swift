import SwiftUI
import UIKit

/// Search drawn to the "Lokips FrostGlass PhoneFormat" mock exactly (user,
/// 2026-10-11: "the design UI should be exact same as the attached picture").
///
/// Every size in the Search page comes from the user's screenshots of the mock
/// (738 × 1600 px; the mock's phone frame is 696 px wide inside) and is drawn
/// at the same proportion of this screen: `Frost.u` points per mock pixel, so
/// the page looks like the picture on any iPhone. Text is the system font
/// (SF Pro), which the mock renders in; font sizes are in mock px, fitted to
/// the screenshot's text widths. A size noted "px" below is a mock pixel.
@MainActor
enum Frost {
    /// Points per mock pixel: the window's width over the mock frame's 696 px,
    /// the width capped at the largest iPhone so an iPad keeps the phone sizes.
    static var u: CGFloat {
        let width = UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow?.bounds.width }
            .first ?? 402
        return min(width, 440) / 696
    }

    static func font(_ px: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .system(size: px * u, weight: weight)
    }
}

extension Frost {
    /// Undoes SF Pro's size-dependent tracking, which iOS applies to the system
    /// font and a web page (the mock) doesn't: Apple's table, in 1/1000 em, at
    /// the text sizes Search uses (+ below 12 pt, − above). Without it every
    /// line drew 2–4% narrower than the mock's ("Search" 85 px against 90).
    static func untracked(_ size: CGFloat) -> CGFloat {
        let table: [(CGFloat, CGFloat)] = [(6, 41), (7, 34), (8, 26), (9, 19), (10, 12), (11, 6), (12, 0),
                                           (13, -6), (14, -11), (15, -16), (16, -20), (17, -26), (19, -21)]
        guard let lower = table.last(where: { $0.0 <= size }) else { return -size * table[0].1 / 1000 }
        guard let upper = table.first(where: { $0.0 > size }) else { return -size * lower.1 / 1000 }
        let t = lower.1 + (upper.1 - lower.1) * (size - lower.0) / (upper.0 - lower.0)
        return -size * t / 1000
    }
}

extension Text {
    /// The mock's text: SF Pro at `px` mock pixels, spaced as the mock's web
    /// page spaces it (`Frost.untracked`), plus any `tracking` in em.
    @MainActor func frost(_ px: CGFloat, _ weight: Font.Weight = .regular, tracking em: CGFloat = 0) -> Text {
        let size = px * Frost.u
        return font(.system(size: size, weight: weight)).tracking(Frost.untracked(size) + em * size)
    }
}

/// The mock's header: the account's avatar (51 px) at the left, "Search" in
/// the middle, the 🔔 at the right — 14 px from the top of the page.
/// The avatar opens the sidebar; on a search's results it's a back chevron.
struct FrostSearchHeader: View {
    var showsBack: Bool
    var onBack: () -> Void
    var onAvatar: () -> Void
    var unreadNotifications: Int
    var openNotifications: () -> Void

    var body: some View {
        let u = Frost.u
        ZStack {
            Text("Search")
                .frost(26.2, .bold)
                .foregroundStyle(.lokipsInk)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 0) {
                if showsBack {
                    Button(action: onBack) {
                        Image(systemName: "chevron.backward")
                            .font(.system(size: 24 * u, weight: .semibold))
                            .foregroundStyle(.lokipsInk)
                            .frame(width: 51 * u, height: 51 * u, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Back")
                } else {
                    DrawerAvatar(size: 51 * u, action: onAvatar)
                }
                Spacer(minLength: 0)
                Button(action: openNotifications) {
                    Text("🔔")
                        .font(.system(size: 29 * u))
                        .overlay(alignment: .topTrailing) {
                            if unreadNotifications > 0 {
                                Text(unreadNotifications > 9 ? "9+" : "\(unreadNotifications)")
                                    .font(.system(size: 15 * u, weight: .bold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 6 * u)
                                    .padding(.vertical, 1.5 * u)
                                    .background(Color.lokipsError, in: Capsule())
                                    .offset(x: 12 * u, y: -9 * u)
                            }
                        }
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(unreadNotifications > 0 ? "Notifications, \(unreadNotifications) unread" : "Notifications")
                .accessibilityIdentifier("search-header-notifications")
            }
        }
        .frame(height: 51 * u)
        .padding(.leading, 28 * u)
        // The bell's glyph ends 36 px from the frame's right edge.
        .padding(.trailing, 36 * u - max(0, 44 - 28 * u) / 2)
        .padding(.top, 14 * u)
    }
}

/// The mock's search field: a 61 px #EFF3F4 pill, 27.5 px in from each side,
/// 24 px below the header; a 28 px ring (3 px stroke) for the icon, then the
/// placeholder 16 px after it. No mic (user, 2026-10-11).
struct FrostSearchBar: View {
    @Binding var text: String
    var focus: FocusState<Bool>.Binding
    var isSearching: Bool = false
    var onSubmit: () -> Void
    var onClear: () -> Void

    static let placeholder = "Search people, topics, AI tools"

    var body: some View {
        let u = Frost.u
        HStack(spacing: 16 * u) {
            Group {
                if isSearching {
                    ProgressView().controlSize(.small).tint(.lokipsBlue)
                } else {
                    Circle().strokeBorder(Color.lokipsMuted, lineWidth: 3 * u)
                }
            }
            .frame(width: 28 * u, height: 28 * u)
            .accessibilityHidden(true)
            TextField(Self.placeholder, text: $text,
                      prompt: Text(Self.placeholder).frost(22).foregroundStyle(Color.lokipsMuted))
                .font(Frost.font(22))
                .foregroundStyle(.lokipsInk)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .focused(focus)
                .onSubmit(onSubmit)
            if !text.isEmpty {
                Button(action: onClear) {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 26 * u))
                        .foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear")
            }
        }
        .padding(.leading, 24 * u)
        .padding(.trailing, 18 * u)
        .frame(height: 61 * u)
        .background(Color.lokipsHover, in: Capsule())
        .padding(.horizontal, 27.5 * u)
        .padding(.top, 24 * u)
    }
}

/// The mock's tabs: equal thirds; the label (24 px, bold ink when selected,
/// semibold muted otherwise) 41 px below the field; a 92 × 4.4 px blue
/// underline 19 px under it, on the 1.5 px #EFF3F4 hairline. A whole column is
/// the tap target.
struct FrostTabBar<Tab: Hashable>: View {
    let tabs: [(tab: Tab, title: String)]
    let selection: Tab
    let onSelect: (Tab) -> Void

    var body: some View {
        let u = Frost.u
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(tabs, id: \.tab) { item in
                    let isSelected = item.tab == selection
                    Button { onSelect(item.tab) } label: {
                        VStack(spacing: 0) {
                            Text(item.title)
                                .frost(24, isSelected ? .bold : .semibold)
                                .foregroundStyle(isSelected ? Color.lokipsInk : Color.lokipsMuted)
                                .lineLimit(1)
                            Capsule()
                                .fill(isSelected ? Color.lokipsBlue : .clear)
                                .frame(width: 92 * u, height: 4.4 * u)
                                .padding(.top, 19.3 * u)
                        }
                        .padding(.top, 41 * u)
                        .frame(maxWidth: .infinity)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(item.title)
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }
            Rectangle().fill(Color.searchHairline).frame(height: 1.5 * u)
        }
    }
}
