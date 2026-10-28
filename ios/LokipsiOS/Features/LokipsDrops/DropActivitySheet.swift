import SwiftUI

/// A4: who saw your drop and who liked it, in one sheet.
///
/// Both sections live here together — the spec asks for them "available in
/// the same sheet", and the data makes that natural: `GET /drops/:id/viewers`
/// returns one list where a liker is a viewer with `liked` set, so the two
/// counts are two filters of the same rows and can never disagree.
struct DropActivitySheet: View {
    let activity: DropActivity
    /// Pulls the list again; the sheet shows what is already loaded while
    /// it runs, so opening it a second time never blanks.
    let reload: () async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var tab: Tab = .viewers

    enum Tab: String, CaseIterable, Identifiable {
        case viewers, likes
        var id: String { rawValue }
        var title: String { self == .viewers ? "Viewers" : "Likes" }
        var icon: String { self == .viewers ? "eye" : "heart" }
    }

    private var rows: [DropViewer] {
        tab == .viewers ? activity.viewers : activity.likers
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                picker
                if !activity.loaded {
                    ProgressView()
                        .tint(DropsSheetPalette.textSecondary)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if rows.isEmpty {
                    empty
                } else {
                    list
                }
            }
            .background(DropsSheetPalette.background)
            .navigationTitle("Activity")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .foregroundStyle(DropsSheetPalette.blue)
                }
            }
            .toolbarBackground(DropsSheetPalette.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        // The sheet's own dark background. Without it the sheet is drawn on
        // the system's material and the black viewer shows through as a
        // flash while it slides away (A5).
        .presentationBackground(DropsSheetPalette.background)
        .task { await reload() }
    }

    private var picker: some View {
        HStack(spacing: 8) {
            ForEach(Tab.allCases) { option in
                let on = tab == option
                Button { tab = option } label: {
                    HStack(spacing: 6) {
                        Image(systemName: option.icon)
                            .font(.system(size: 14, weight: .semibold))
                        Text("\(option.title) \(count(option))")
                            .font(.system(size: 15, weight: .semibold))
                    }
                    .foregroundStyle(on ? .white : DropsSheetPalette.textSecondary)
                    .padding(.horizontal, 14)
                    .frame(height: 34)
                    .background(on ? DropsSheetPalette.blue : DropsSheetPalette.group, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    private func count(_ option: Tab) -> Int {
        option == .viewers ? activity.viewCount : activity.likeCount
    }

    private var empty: some View {
        VStack(spacing: 6) {
            Text(tab == .viewers ? "No views yet." : "No likes yet.")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(DropsSheetPalette.textPrimary)
            Text(tab == .viewers
                 ? "People who watch this drop show up here."
                 : "Hearts on this drop show up here.")
                .font(.system(size: 14))
                .foregroundStyle(DropsSheetPalette.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(rows) { person in
                    HStack(spacing: 12) {
                        UserAvatar(name: person.name, imageURL: person.avatarURL?.absoluteString, size: 40)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(person.name)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(DropsSheetPalette.textPrimary)
                            Text("@\(person.handle)")
                                .font(.system(size: 13))
                                .foregroundStyle(DropsSheetPalette.textSecondary)
                        }
                        Spacer(minLength: 8)
                        // On the Viewers list a heart marks the ones who
                        // also liked it, so the two sections read as one
                        // set rather than two unrelated lists.
                        if person.liked {
                            Image(systemName: "heart.fill")
                                .font(.system(size: 14))
                                .foregroundStyle(DropsSheetPalette.danger)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel(person.liked
                                        ? "\(person.name), @\(person.handle), liked"
                                        : "\(person.name), @\(person.handle)")
                    Divider().overlay(DropsSheetPalette.divider).padding(.leading, 68)
                }
            }
            .padding(.bottom, 24)
        }
    }
}

/// A4: one heart rising from the count and fading as it goes.
struct DropLikeBubble: Identifiable, Equatable {
    let id = UUID()
    /// How far off the straight line up this one drifts, so a run of them
    /// doesn't look like a single column.
    let drift: CGFloat
    let scale: CGFloat

    static func random() -> DropLikeBubble {
        DropLikeBubble(drift: .random(in: -18...18), scale: .random(in: 0.7...1.15))
    }
}

/// The hearts themselves, drawn over the activity row.
struct DropLikeBubbles: View {
    let bubbles: [DropLikeBubble]

    var body: some View {
        ZStack {
            ForEach(bubbles) { bubble in
                RisingHeart(bubble: bubble)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

private struct RisingHeart: View {
    let bubble: DropLikeBubble
    @State private var up = false

    var body: some View {
        Image(systemName: "heart.fill")
            .font(.system(size: 13))
            .foregroundStyle(DropTheme.pink)
            .scaleEffect(bubble.scale)
            .offset(x: up ? bubble.drift : 0, y: up ? -54 : 0)
            .opacity(up ? 0 : 0.9)
            .onAppear {
                withAnimation(.easeOut(duration: 1.6)) { up = true }
            }
    }
}
