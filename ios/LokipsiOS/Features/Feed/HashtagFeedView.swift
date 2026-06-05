import SwiftUI

/// Posts filtered by hashtag. No infinite scroll on the backend
/// (`GET /posts/by-hashtag/:tag` returns up to `limit` results without a
/// cursor), so we fetch one page and call it done. P3 can paginate if needed.
struct HashtagFeedView: View {
    let tag: String
    @Binding var path: NavigationPath

    @Environment(\.feedStore) private var store

    @State private var posts: [Post] = []
    @State private var isLoading = false
    @State private var error: APIError?

    private let service = PostService()

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if isLoading && posts.isEmpty {
                    ForEach(0..<4, id: \.self) { _ in
                        PostCardSkeleton()
                        Divider()
                    }
                } else if posts.isEmpty {
                    EmptyStateView(
                        systemImage: "number",
                        title: "No posts for #\(tag)",
                        message: "Be the first to use this hashtag."
                    )
                    .padding(.top, 40)
                } else {
                    ForEach(posts) { post in
                        PostCardView(
                            postId: post.id,
                            onOpenDetail: { p in path.append(FeedTabView.Route.post(p.id)) },
                            onOpenProfile: { handle in path.append(FeedTabView.Route.profile(handle)) },
                            onOpenHashtag: { newTag in path.append(FeedTabView.Route.hashtag(newTag)) }
                        )
                    }
                }
            }
        }
        .navigationTitle("#\(tag)")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let fetched = try await service.postsByHashtag(tag)
            // Push into the global store so PostCardView reads from a shared
            // source of truth (so engagement stays in sync).
            for post in fetched {
                if store.post(for: post.id) == nil {
                    store.prepend(post)
                }
            }
            posts = fetched
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }
}
