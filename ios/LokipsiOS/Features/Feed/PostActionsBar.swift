import SwiftUI

/// The four-button engagement row at the bottom of every post card.
/// Reply / Repost / Like / Save (+ optional impressions).
/// State lives in FeedStore; this view just calls store methods.
struct PostActionsBar: View {
    let post: Post
    var onReplyTap: () -> Void = {}
    var compact: Bool = false

    @Environment(\.feedStore) private var store

    var body: some View {
        HStack(spacing: 0) {
            actionButton(
                icon: "message",
                count: post.comments,
                color: .secondary,
                accent: nil,
                onTap: onReplyTap
            )

            actionButton(
                icon: post.isReposted ? "arrow.2.squarepath" : "arrow.2.squarepath",
                count: post.reposts,
                color: post.isReposted ? .green : .secondary,
                accent: nil,
                onTap: { Task { await store.toggleRepost(post.id) } }
            )

            actionButton(
                icon: post.isLiked ? "heart.fill" : "heart",
                count: post.likes,
                color: post.isLiked ? .pink : .secondary,
                accent: nil,
                onTap: { Task { await store.toggleLike(post.id) } }
            )

            actionButton(
                icon: post.isSaved ? "bookmark.fill" : "bookmark",
                count: nil,
                color: post.isSaved ? .blue : .secondary,
                accent: nil,
                onTap: { Task { await store.toggleSave(post.id) } }
            )

            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private func actionButton(
        icon: String,
        count: Int?,
        color: Color,
        accent: Color?,
        onTap: @escaping () -> Void
    ) -> some View {
        Button(action: {
            // Haptic on tap.
            #if canImport(UIKit)
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            #endif
            onTap()
        }) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: compact ? 13 : 15, weight: .semibold))
                    .foregroundStyle(color)
                if let count {
                    Text(CompactNumber.format(count))
                        .font(.system(size: compact ? 11 : 13, weight: .medium))
                        .foregroundStyle(color)
                        .frame(minWidth: 16, alignment: .leading)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
