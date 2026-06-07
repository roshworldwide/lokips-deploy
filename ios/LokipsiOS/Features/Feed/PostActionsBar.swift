import SwiftUI

/// The engagement row under every post — a native rendering of the web's
/// UniversalPostActions (`src/components/UniversalPostActions.tsx`): a full-width
/// `justify-between` row of reply · repost · like · share · views · save.
/// State lives in FeedStore; this view just calls store methods.
struct PostActionsBar: View {
    let post: Post
    var onReplyTap: () -> Void = {}
    var compact: Bool = false
    /// The web feed bar shows the impressions/views counter; the post-detail bar
    /// omits it (the detail already has a Replies/Reposts/Likes stat row).
    var showImpressions: Bool = true

    @Environment(\.feedStore) private var store

    private var iconSize: CGFloat { compact ? 15 : 18 }
    private var countSize: CGFloat { compact ? 11 : 13 }

    var body: some View {
        HStack(spacing: 0) {
            // Reply
            actionButton(icon: "bubble.left", count: post.comments, tint: .lokipsMuted, haptic: true, onTap: onReplyTap)
            Spacer(minLength: 0)

            // Repost — green when active
            actionButton(
                icon: "arrow.2.squarepath",
                count: post.reposts,
                tint: post.isReposted ? .lokipsSuccess : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleRepost(post.id) } }
            )
            Spacer(minLength: 0)

            // Like — pink + filled when active
            actionButton(
                icon: post.isLiked ? "heart.fill" : "heart",
                count: post.likes,
                tint: post.isLiked ? .lokipsLike : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleLike(post.id) } }
            )
            Spacer(minLength: 0)

            // Share — native share sheet (no count shown)
            ShareLink(item: shareText) {
                actionLabel(icon: "square.and.arrow.up", count: nil, tint: .lokipsMuted)
            }
            .buttonStyle(.plain)
            Spacer(minLength: 0)

            // Views / impressions — display only
            if showImpressions {
                actionLabel(icon: "chart.bar", count: post.impressions, tint: .lokipsMuted)
                Spacer(minLength: 0)
            }

            // Save / bookmark — blue + filled when active, no count
            actionButton(
                icon: post.isSaved ? "bookmark.fill" : "bookmark",
                count: nil,
                tint: post.isSaved ? .lokipsBlue : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleSave(post.id) } }
            )
        }
    }

    private var shareText: String {
        post.content.isEmpty ? "Check out this post on Lokips" : post.content
    }

    private func actionButton(
        icon: String,
        count: Int?,
        tint: Color,
        haptic: Bool = false,
        onTap: @escaping () -> Void
    ) -> some View {
        Button {
            #if canImport(UIKit)
            if haptic { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
            #endif
            onTap()
        } label: {
            actionLabel(icon: icon, count: count, tint: tint)
        }
        .buttonStyle(.plain)
    }

    private func actionLabel(icon: String, count: Int?, tint: Color) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: iconSize))
                .foregroundStyle(tint)
            if let count {
                Text(CompactNumber.format(count))
                    .font(LokipsFont.sans(countSize))
                    .foregroundStyle(tint)
            }
        }
        // Keep a comfortable hit area (the icon-hugging label alone is too small).
        .padding(.vertical, 8)
        .padding(.horizontal, 6)
        .contentShape(Rectangle())
    }
}
