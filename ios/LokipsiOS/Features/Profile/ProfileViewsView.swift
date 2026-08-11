import SwiftUI

/// Recent visitors to the signed-in user's profile (web "Profile Views").
/// Backed by GET /users/:id/profile-views (owner-only).
struct ProfileViewsView: View {
    let userId: String
    @Binding var path: NavigationPath

    @State private var views: [ProfileVisit] = []
    @State private var isLoading = false
    private let service = UserService()

    var body: some View {
        ScrollView {
            if isLoading && views.isEmpty {
                ProgressView().padding(40).frame(maxWidth: .infinity)
            } else if !views.contains(where: { $0.viewer != nil }) {
                // Android parity: visits whose viewer row is gone count as
                // nothing to show.
                EmptyStateView(systemImage: "eye", title: "No profile views yet",
                               message: "People who view your profile will show up here.")
                    .padding(.top, 50)
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(views) { visit in
                        if let viewer = visit.viewer {
                            Button { path.append(FeedTabView.Route.profile(viewer.username)) } label: {
                                HStack(spacing: 12) {
                                    UserAvatar(name: viewer.name, imageURL: viewer.avatar, size: 44)
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(viewer.name).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                                        Text("@\(viewer.username)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                                    }
                                    Spacer()
                                    Text(RelativeTime.short(fromUnixMs: visit.ts))
                                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                                }
                                .padding(.horizontal, 16).padding(.vertical, 10)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            Divider().overlay(Color.lokipsBorder).padding(.leading, 72)
                        }
                    }
                }
            }
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Color.lokipsBackground)
        .navigationTitle("Profile views")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        views = (try? await service.profileViews(forUserId: userId)) ?? []
    }
}
