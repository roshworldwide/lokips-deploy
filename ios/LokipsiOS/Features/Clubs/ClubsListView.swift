import SwiftUI

/// Browse + search clubs. Tap a card → ClubDetailView. Plus button → create.
struct ClubsListView: View {
    @Binding var path: NavigationPath

    @State private var clubs: [Club] = []
    @State private var query: String = ""
    @State private var category: String = ""
    @State private var isLoading = false
    @State private var error: APIError?
    @State private var searchTask: Task<Void, Never>?
    @State private var showCreate = false

    private let service = ClubService()

    /// Categories used to filter the list. Stays hardcoded — the backend
    /// doesn't have a category catalog endpoint, and these match what the
    /// web's create-club form offers.
    private let categories: [String] = [
        "All", "Technology", "Design", "Engineering", "Product",
        "Founders", "Marketing", "Finance", "Education", "Lifestyle",
    ]

    var body: some View {
        VStack(spacing: 0) {
            searchField
            categoryChips
            Divider()
            content
        }
        .navigationTitle("Clubs")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { showCreate = true } label: {
                    Image(systemName: "plus.app")
                }
            }
        }
        .sheet(isPresented: $showCreate) {
            NavigationStack {
                CreateClubView { created in
                    showCreate = false
                    clubs.insert(created, at: 0)
                    path.append(MoreRoute.club(created.id))
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: query) { _, _ in scheduleSearch() }
        .onChange(of: category) { _, _ in Task { await load() } }
    }

    // MARK: - Header

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search clubs", text: $query)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if !query.isEmpty {
                Button { query = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(Color.lokipsHover)
        .clipShape(Capsule())
        .padding(.horizontal, 16).padding(.vertical, 8)
    }

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(categories, id: \.self) { c in
                    let isSelected = (c == "All" && category.isEmpty) || c.lowercased() == category.lowercased()
                    Button {
                        category = c == "All" ? "" : c.lowercased()
                    } label: {
                        Text(c)
                            .font(LokipsFont.sans(13, .semibold))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(isSelected ? Color.lokipsBlue : Color.lokipsHover)
                            .foregroundStyle(isSelected ? Color.white : Color.lokipsInk)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
    }

    // MARK: - List

    @ViewBuilder
    private var content: some View {
        if isLoading && clubs.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if clubs.isEmpty {
            EmptyStateView(
                systemImage: "person.3",
                title: "No clubs yet",
                message: "Be the first to start a club.",
                action: ("Create a club", { showCreate = true })
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(clubs) { club in
                        Button { path.append(MoreRoute.club(club.id)) } label: {
                            row(for: club)
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 70)
                    }
                }
            }
        }
    }

    private func row(for club: Club) -> some View {
        HStack(alignment: .top, spacing: 12) {
            UserAvatar(name: club.name, imageURL: club.avatar, size: 48)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    Text(club.name).font(LokipsFont.sans(15, .semibold))
                    if club.isPrivate {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 11)).foregroundStyle(.lokipsMuted)
                    }
                }
                if !club.description.isEmpty {
                    Text(club.description).font(.system(size: 13)).foregroundStyle(.lokipsMuted).lineLimit(2)
                }
                HStack(spacing: 8) {
                    Label("\(club.memberCount)", systemImage: "person.2.fill")
                        .font(.system(size: 12))
                        .foregroundStyle(.lokipsMuted)
                    if let category = club.category, !category.isEmpty {
                        Text(category.capitalized)
                            .font(LokipsFont.sans(11, .semibold))
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(Color.lokipsHover)
                            .clipShape(Capsule())
                    }
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(Rectangle())
    }

    // MARK: - Loading

    private func load() async {
        isLoading = clubs.isEmpty
        defer { isLoading = false }
        do {
            clubs = try await service.list(category: category.isEmpty ? nil : category, query: query)
        } catch let err as APIError {
            error = err
        } catch {
            // best-effort
        }
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            await load()
        }
    }
}
