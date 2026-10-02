import SwiftUI

struct PostActionsBar: View {
    let post: Post
    var onReplyTap: () -> Void = {}
    var compact: Bool = false
    var showImpressions: Bool = true

    @Environment(\.feedStore) private var store
    @State private var showSendSheet = false

    private var iconSize: CGFloat { compact ? 15 : 18 }
    private var countSize: CGFloat { compact ? 11 : 13 }

    var body: some View {
        HStack(spacing: 0) {
            actionButton(icon: "bubble.left", label: "Reply", count: post.comments, tint: .lokipsMuted, haptic: true, onTap: onReplyTap)
            Spacer(minLength: 0)

            actionButton(
                icon: "arrow.2.squarepath",
                label: "Repost",
                count: post.reposts,
                tint: post.isReposted ? .lokipsSuccess : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleRepost(post.id) } }
            )
            Spacer(minLength: 0)

            actionButton(
                icon: post.isLiked ? "heart.fill" : "heart",
                label: "Like",
                count: post.likes,
                tint: post.isLiked ? .lokipsLike : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleLike(post.id) } }
            )
            Spacer(minLength: 0)

            // A post with media opens the in-app Send screen (share spec §1);
            // Copy link and WhatsApp live in that screen's header, so leaving
            // Lokips is still one tap. A text-only post has nothing to preview,
            // so it keeps the system share sheet.
            if post.media.first != nil {
                Button {
                    showSendSheet = true
                    Task {
                        await Analytics.shared.track(.postShared, [
                            "post_id": .string(post.id),
                            "dest": .string("inbox"),
                        ])
                    }
                } label: {
                    actionLabel(icon: "square.and.arrow.up", count: nil, tint: .lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Share")
            } else {
            ShareLink(
                item: ShareLinks.post(post.id),
                subject: Text("Post by @\(post.authorHandle) on Lokips"),
                message: Text(shareText)
            ) {
                actionLabel(icon: "square.and.arrow.up", count: nil, tint: .lokipsMuted)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Share")
            .simultaneousGesture(TapGesture().onEnded {
                Task {
                    await Analytics.shared.track(.postShared, [
                        "post_id": .string(post.id),
                        "dest": .string("external"),
                    ])
                    await Analytics.shared.track(.shareExternal, ["dest": .string("ios_share_sheet")])
                }
            })
            }
            Spacer(minLength: 0)

            if showImpressions {
                actionLabel(icon: "chart.bar", count: post.impressions, tint: .lokipsMuted, label: "Views")
                Spacer(minLength: 0)
            }

            actionButton(
                icon: post.isSaved ? "bookmark.fill" : "bookmark",
                label: "Save",
                count: nil,
                tint: post.isSaved ? .lokipsBlue : .lokipsMuted,
                haptic: true,
                onTap: { Task { await store.toggleSave(post.id) } }
            )
        }
        .sheet(isPresented: $showSendSheet) {
            SendPostView(
                postId: post.id,
                mediaURL: post.media.first.flatMap(URL.init(string:)),
                isVideo: post.mediaType == .video,
                authorHandle: post.authorHandle,
                authorAvatarURL: post.authorAvatar.flatMap(URL.init(string:))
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
        .accessibilityLabel(label)
        .accessibilityValue(count.map { CompactNumber.format($0) } ?? "")
    }

    private func actionLabel(icon: String, count: Int?, tint: Color, label: String? = nil) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: iconSize))
                .foregroundStyle(tint)
                .accessibilityLabel(label ?? "")
            if let count {
                Text(CompactNumber.format(count))
                    .font(LokipsFont.sans(countSize))
                    .foregroundStyle(tint)
            }
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 6)
        .contentShape(Rectangle())
    }
}
