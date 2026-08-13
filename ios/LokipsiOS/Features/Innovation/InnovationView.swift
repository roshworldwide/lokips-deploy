import SwiftUI

/// Innovation ideas marketplace. Single screen — list with inline save
/// toggle + sheet for posting a new idea. Mirrors web's Innovation page.
struct InnovationView: View {
    @Binding var path: NavigationPath
    @Environment(\.authStore) private var authStore

    @State private var ideas: [InnovationIdea] = []
    @State private var query: String = ""
    @State private var isLoading = false
    @State private var error: APIError?
    @State private var searchTask: Task<Void, Never>?
    @State private var showCreate = false
    @State private var isOpeningConversation = false

    private let service = InnovationService()
    private let messageService = MessageService()

    var body: some View {
        VStack(spacing: 0) {
            // Branded "Can We?" tagline — mirrors the web page header
            // (Innovation.tsx:148-151) and Android InnovationScreen.kt:139-146.
            Text("Can We?")
                .font(LokipsFont.sans(22, .semibold))
                .foregroundStyle(.lokipsMuted)
                .frame(maxWidth: .infinity, alignment: .center)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)

            searchField
            Divider()
            content
        }
        .navigationTitle("Innovation")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { showCreate = true } label: {
                    Image(systemName: "lightbulb.fill")
                }
            }
        }
        .sheet(isPresented: $showCreate) {
            NavigationStack {
                CreateInnovationIdeaView { created in
                    ideas.insert(created, at: 0)
                    showCreate = false
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: query) { _, _ in scheduleSearch() }
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.lokipsMuted)
            TextField("Search ideas", text: $query)
                .textInputAutocapitalization(.never)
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

    @ViewBuilder
    private var content: some View {
        if isLoading && ideas.isEmpty {
            ProgressView().padding(40).frame(maxWidth: .infinity)
        } else if ideas.isEmpty {
            EmptyStateView(
                systemImage: "lightbulb",
                title: "No ideas yet",
                message: "Be the first to share your IDEA !",
                action: ("Share an idea", { showCreate = true })
            )
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(ideas) { idea in
                        row(for: idea)
                        Divider().overlay(Color.lokipsBorder).padding(.leading, 60)
                    }
                }
            }
        }
    }

    private func row(for idea: InnovationIdea) -> some View {
        HStack(alignment: .top, spacing: 10) {
            UserAvatar(name: idea.authorName, imageURL: idea.authorAvatar, size: 40)
                .onTapGesture { path.append(FeedTabView.Route.profile(idea.authorHandle)) }

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    // Both the avatar and the name open the profile (Android
                    // InnovationScreen.kt:233-241); the handle/time do not.
                    Text(idea.authorName).font(LokipsFont.sans(13, .semibold))
                        .contentShape(Rectangle())
                        .onTapGesture { path.append(FeedTabView.Route.profile(idea.authorHandle)) }
                    Text("@\(idea.authorHandle)").font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                    Text("·").foregroundStyle(.lokipsMuted)
                    Text(RelativeTime.short(fromUnixMs: idea.createdAt))
                        .font(.system(size: 12)).foregroundStyle(.lokipsMuted)
                }
                Text(idea.title).font(LokipsFont.sans(16, .semibold))
                if !idea.body.isEmpty {
                    Text(idea.body).font(LokipsFont.sans(14)).lineLimit(4)
                }
                if !idea.tags.isEmpty {
                    FlowLayout(spacing: 4) {
                        ForEach(idea.tags, id: \.self) { tag in
                            Text("#\(tag)")
                                .font(LokipsFont.sans(11, .medium))
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .background(Color.lokipsHover)
                                .clipShape(Capsule())
                        }
                    }
                }

                // Send Message — shown only when signed in and viewing someone
                // else's idea (Innovation.tsx:198-203).
                if let me = authStore.user?.id, me != idea.userId, !idea.userId.isEmpty {
                    HStack {
                        Spacer()
                        Button {
                            Task { await openConversation(with: idea) }
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "paperplane.fill").font(.system(size: 14))
                                Text("Send Message").font(LokipsFont.sans(13, .semibold))
                            }
                            .padding(.horizontal, 16).padding(.vertical, 8)
                            .background(Color.lokipsBlue)
                            .foregroundStyle(.white)
                            .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(isOpeningConversation)
                    }
                }
            }

            Spacer(minLength: 8)

            Button {
                Task { await toggleSave(idea) }
            } label: {
                Image(systemName: idea.isSaved ? "bookmark.fill" : "bookmark")
                    .foregroundStyle(idea.isSaved ? .blue : .secondary)
                    .padding(8)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
    }

    // MARK: - Data

    private func load() async {
        isLoading = ideas.isEmpty
        defer { isLoading = false }
        do {
            ideas = try await service.list(query: query.isEmpty ? nil : query)
        } catch let err as APIError {
            error = err
        } catch {}
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            await load()
        }
    }

    /// Find-or-create the DM with an idea's author and hand it to the Messages
    /// tab. Messages is a root tab on iOS, so we broadcast rather than push
    /// (same pattern as `ProfileView.openConversation` / `ToolDetailView`);
    /// Android navigates to its `ConversationRoute` instead.
    private func openConversation(with idea: InnovationIdea) async {
        guard !isOpeningConversation else { return }
        isOpeningConversation = true
        defer { isOpeningConversation = false }
        do {
            let conversationId = try await messageService.findOrCreate(targetUserId: idea.userId)
            NotificationCenter.default.post(
                name: .lokipsOpenConversation,
                object: nil,
                userInfo: [
                    "conversationId": conversationId,
                    "otherUserName": idea.authorName,
                ]
            )
        } catch {
            ToastCenter.shared.show(
                "Could not open the conversation. Please try again.",
                systemImage: "exclamationmark.triangle.fill",
                tint: .red
            )
        }
    }

    private func toggleSave(_ idea: InnovationIdea) async {
        guard let idx = ideas.firstIndex(where: { $0.id == idea.id }) else { return }
        let next = !idea.isSaved
        ideas[idx].isSaved = next
        do {
            let serverState = try await service.toggleSaved(idea.id)
            ideas[idx].isSaved = serverState
        } catch {
            ideas[idx].isSaved = !next
        }
    }
}

// MARK: - Create idea sheet

/// PARITY-NOTE: Android `CreateInnovationIdeaSheet` / web `Innovation.tsx`
/// collapse this to a single free-form field mapped to the title (empty body,
/// no tags). iOS deliberately keeps title + body + tags — the API
/// (`CreateInnovationIdeaPayload`) carries all three and `row(for:)` renders
/// them, so converging would delete capture the list still draws. Divergence
/// filed for the other two clients rather than fixed here.
struct CreateInnovationIdeaView: View {
    @Environment(\.dismiss) private var dismiss

    var onCreated: (InnovationIdea) -> Void

    @State private var title: String = ""
    @State private var ideaBody: String = ""
    @State private var tagsRaw: String = ""
    @State private var isSubmitting = false
    @State private var error: String?

    private let service = InnovationService()

    var body: some View {
        Form {
            Section("Idea") {
                TextField("Title", text: $title)
                TextField("Describe it", text: $ideaBody, axis: .vertical)
                    .lineLimit(5...12)
            }
            Section("Tags") {
                TextField("comma,separated", text: $tagsRaw)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            if let error {
                Section { Text(error).foregroundStyle(.red).font(.footnote) }
            }
        }
        .navigationTitle("New idea")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView() } else { Text("Share").bold() }
                }
                .disabled(title.trimmingCharacters(in: .whitespaces).count < 3 || isSubmitting)
            }
        }
    }

    private func submit() async {
        error = nil
        isSubmitting = true
        defer { isSubmitting = false }
        let tags = tagsRaw
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        do {
            let idea = try await service.create(
                CreateInnovationIdeaPayload(
                    title: title.trimmingCharacters(in: .whitespaces),
                    body: ideaBody,
                    tags: tags
                )
            )
            onCreated(idea)
            ToastCenter.shared.show("Idea shared", systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            error = err.errorDescription
        } catch {
            self.error = error.localizedDescription
        }
    }
}
