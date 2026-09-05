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
            // Reply — the LABEL is "Reply" (a response to a post is a reply
            // here); the underlying `post.comments` wire field keeps its name.
            actionButton(icon: "bubble.left", label: "Reply", count: post.comments, tint: .lokipsMuted, haptic: true, onTap: onReplyTap)
            Spacer(minLength: 0)

            // Repost — green when active
            actionButton(
                icon: "arrow.2.squarepath",
                label: "Repost",
                count: post.reposts,
                tint: post.isReposted ? .lokipsSuccess : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleRepost(post.id) } }
            )
            Spacer(minLength: 0)

            // Like — pink + filled when active
            actionButton(
                icon: post.isLiked ? "heart.fill" : "heart",
                label: "Like",
                count: post.likes,
                tint: post.isLiked ? .lokipsLike : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleLike(post.id) } }
            )
            Spacer(minLength: 0)

            // Share — native share sheet (no count shown). The ITEM is the
            // canonical web URL (recipients land on lokips.com/post/<id>);
            // the post text rides along as the subject/message preview.
            // Before this the share carried only static text with no link
            // (client 2026-08-16, issue 7).
            ShareLink(
                item: ShareLinks.post(post.id),
                subject: Text("Post by @\(post.authorHandle) on Lokips"),
                message: Text(shareText)
            ) {
                actionLabel(icon: "square.and.arrow.up", count: nil, tint: .lokipsMuted)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Share")
            // ShareLink gives no completion callback, so this records the
            // intent to share, not a confirmed share — the sheet can still be
            // dismissed. dest is "external": iOS has no quote-post surface.
            .simultaneousGesture(TapGesture().onEnded {
                Task {
                    await Analytics.shared.track(.postShared, [
                        "post_id": .string(post.id),
                        "dest": .string("external"),
                    ])
                    await Analytics.shared.track(.shareExternal, ["dest": .string("ios_share_sheet")])
                }
            })
            Spacer(minLength: 0)

            // Views / impressions — display only
            if showImpressions {
                // Not a Button, so the label rides on the icon itself.
                actionLabel(icon: "chart.bar", count: post.impressions, tint: .lokipsMuted, label: "Views")
                Spacer(minLength: 0)
            }

            // Save / bookmark — blue + filled when active, no count
            actionButton(
                icon: post.isSaved ? "bookmark.fill" : "bookmark",
                label: "Save",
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
        label: String,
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
        // An explicit label REPLACES the merged child text, so the count comes
        // back as the element's value ("Like, 12").
        .accessibilityLabel(label)
        .accessibilityValue(count.map { CompactNumber.format($0) } ?? "")
    }

    private func actionLabel(icon: String, count: Int?, tint: Color, label: String? = nil) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: iconSize))
                .foregroundStyle(tint)
                // Button call sites get their label from the Button itself
                // (which wins over its children); only the display-only
                // impressions item needs the label on the icon.
                .accessibilityLabel(label ?? "")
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
