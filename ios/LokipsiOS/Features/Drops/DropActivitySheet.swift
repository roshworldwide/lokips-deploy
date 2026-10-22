import SwiftUI

/// Your own drop's activity: the replies people sent you and who saw it (a
/// heart on those who liked it), from the server's owner-only lists. The
/// handoff left counts on your own drops unbuilt for want of an API; the API
/// has them now, and without this nobody could ever read a drop's replies.
@MainActor
struct DropActivitySheet: View {
    let store: DropsStore
    let segment: DropSegment
    @Environment(\.dismiss) private var dismiss
    @State private var viewers: [DropViewer] = []
    @State private var replies: [DropReply] = []
    @State private var loading = true
    @State private var failed = false

    var body: some View {
        NavigationStack {
            List {
                if loading {
                    HStack { Spacer(); ProgressView(); Spacer() }
                } else if failed {
                    Text("Couldn't load this drop's activity.").foregroundStyle(.secondary)
                } else {
                    Section("Replies") {
                        if replies.isEmpty {
                            Text("No replies yet.").foregroundStyle(.secondary)
                        }
                        ForEach(replies) { reply in
                            VStack(alignment: .leading, spacing: 3) {
                                HStack {
                                    Text(reply.authorName).font(.subheadline.weight(.semibold))
                                    Spacer()
                                    Text(reply.createdAt.formatted(.relative(presentation: .named)))
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                                Text(reply.text).font(.subheadline)
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                    Section("Seen by \(viewers.count)") {
                        if viewers.isEmpty {
                            Text("No one has seen it yet.").foregroundStyle(.secondary)
                        }
                        ForEach(viewers) { viewer in
                            HStack(spacing: 12) {
                                AsyncImage(url: viewer.avatarURL) { $0.resizable().scaledToFill() } placeholder: {
                                    Color.gray.opacity(0.2)
                                }
                                .frame(width: 36, height: 36)
                                .clipShape(Circle())
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(viewer.name).font(.subheadline.weight(.semibold))
                                    Text("@\(viewer.handle)").font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if viewer.liked {
                                    Image(systemName: "heart.fill")
                                        .foregroundStyle(Color(dropsHex: DropsPalette.pink))
                                        .accessibilityLabel("Liked")
                                }
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
            }
            .navigationTitle("Activity")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
        .task { await load() }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            async let seen = store.viewers(segmentId: segment.id)
            async let sent = store.replies(segmentId: segment.id)
            (viewers, replies) = try await (seen, sent)
            failed = false
        } catch {
            failed = true
        }
    }
}
