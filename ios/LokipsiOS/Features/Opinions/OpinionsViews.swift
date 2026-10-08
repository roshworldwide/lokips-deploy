import SwiftUI
import PhotosUI
import UIKit

// Lokips app copy of the LokipsOpinions package ("ios_opinions file/"): the
// package's screens and look. Changes, each marked where it is: OpinionsRootView
// can take the app's store, HomeView gets the drawer avatar every root screen
// has, HomeView's `open` is wrapped in a closure, and the logo picker's label
// captures its values — the first two to fit the app (state that survives
// leaving Opinions, a way back), the other two so this builds (the package as
// shipped didn't) with no strict-concurrency warnings. Since 2026-10-03, at the
// client's request: more room between an opinion's votes and its views, the
// writer's anonymous identity at the top of the compose sheet (it was under
// the editor, behind the keyboard), and OpinionsRootView opening a thread the
// Saved page asks for (`OpinionsStore.openRequest`). Since Blank 67
// (2026-10-05): the screens run on the Opinions API — loading, empty and error
// states, paging, a spinner and an inline error while creating or posting —
// and every opinion has the feed post card's ⋯ (delete your own, report
// anyone else's), as does a thread's bar for the topic's creator. A thread and
// My Opinions are lazy lists (rows counted as seen, and pages loaded, as they
// scroll in), and the "bt" mark's colour comes from a stable hash.
public struct OpinionsRootView: View {
    @State private var store = OpinionsStore()
    @State private var composeTopic: Topic?
    @State private var focusOpinion: String?

    public init() {}

    // Lokips: the app's lower nav bar under the Opinions home (Blank 70),
    // from MainTabView.
    private var lowerNavBar: LowerNavBar?

    // Lokips: MainTabView keeps the store, so closing and reopening Opinions
    // keeps what was done there.
    init(store: OpinionsStore, lowerNavBar: LowerNavBar? = nil) {
        _store = State(initialValue: store)
        self.lowerNavBar = lowerNavBar
    }

    public var body: some View {
        // Lokips: the stack lives in the store, so deleting a topic can leave
        // its thread (OpinionsStore.deleteTopic).
        NavigationStack(path: $store.path) {
            // A closure: HomeView's `open` takes only the topic, and a function
            // reference keeps openThread's defaulted second parameter.
            HomeView(store: store, open: { openThread($0.id) }, compose: { composeTopic = $0 }, lowerNavBar: lowerNavBar)
                // Lokips: the Saved page opens a saved topic or opinion here.
                .onChange(of: store.openRequest, initial: true) { _, request in
                    guard let request else { return }
                    store.openRequest = nil
                    focusOpinion = request.opinionId
                    store.path = [.thread(request.topicId)]
                }
                .navigationDestination(for: OpinionsRoute.self) { route in
                    switch route {
                    case .thread(let id):
                        // Lokips: by id — the thread loads its topic when it
                        // isn't here yet (a Saved item, My Opinions).
                        ThreadView(store: store, topicId: id, focusId: focusOpinion, compose: { composeTopic = $0 }, create: { store.path.append(.create) })
                    case .mine:
                        MineView(store: store, open: openThread)
                    case .create:
                        // Lokips: only while Create a Topic is still on top —
                        // the request can finish after Back (OpinionsStore.closeCreate).
                        CreateTopicView(store: store) { store.closeCreate() }
                    }
                }
        }
        .sheet(item: $composeTopic) { topic in
            ComposeView(store: store, topic: topic) { id in
                // Lokips: only from the sheet that posted it — one that's
                // already gone doesn't take the stack somewhere afterwards.
                guard composeTopic?.id == topic.id else { return }
                composeTopic = nil
                focusOpinion = id
                if store.path.last != .thread(topic.id) {
                    store.path.append(.thread(topic.id))
                }
            }
        }
        .opinionsToast(store)
        .tint(LokipsColor.blue)
        // Lokips: the viewer's opinion ID, for the compose sheet.
        .task { await store.ensureViewer() }
    }

    private func openThread(_ topicId: String, opinion: String? = nil) {
        focusOpinion = opinion
        store.path.append(.thread(topicId))
    }
}

enum OpinionsRoute: Hashable {
    case thread(String)
    case mine
    case create
}

enum LokipsColor {
    static let ink = Color(red: 15 / 255, green: 20 / 255, blue: 25 / 255)
    static let muted = Color(red: 83 / 255, green: 100 / 255, blue: 113 / 255)
    static let blue = Color(red: 29 / 255, green: 155 / 255, blue: 240 / 255)
    static let danger = Color(red: 244 / 255, green: 33 / 255, blue: 46 / 255)
    static let line = Color(red: 239 / 255, green: 243 / 255, blue: 244 / 255)
    static let wash = Color(red: 232 / 255, green: 245 / 255, blue: 253 / 255)
}

struct HomeView: View {
    @Bindable var store: OpinionsStore
    var open: (Topic) -> Void
    var compose: (Topic) -> Void
    // Lokips: on the home only — a thread, My Opinions or Create a Topic
    // pushed over it replaces the bar, as on Social.
    var lowerNavBar: LowerNavBar? = nil

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                let topics = store.homeTopics
                if topics.isEmpty {
                    // Lokips: the list comes from the server.
                    switch store.homePhase {
                    case .idle, .loading:
                        ProgressView()
                            .padding(.top, 64)
                    case .failed(let message):
                        OpinionsRetry(message: message) { await store.loadHome() }
                            .padding(.top, 64)
                    case .loaded, .missing:
                        Text("No L.Topics yet.")
                            .foregroundStyle(LokipsColor.muted)
                            .padding(.top, 64)
                    }
                } else {
                    ForEach(topics) { topic in
                        TopicCard(store: store, topic: topic, open: { open(topic) }, compose: { compose(topic) })
                            // Lokips: a third of the card showing, as web counts it.
                            .onShown(threshold: 0.35) { store.noteTopicSeen(topic.id) }
                    }
                    // Lokips: the next page, when the end comes into view.
                    if let cursor = store.homeCursor {
                        OpinionsMore(cursor: cursor, error: store.homeMoreError) { await store.loadMoreHome() }
                            .padding(24)
                    }
                }
            }
        }
        .background(Color.white)
        // Lokips: pull to refresh, and a refresh each time the home shows
        // (counts, new topics). A Task: SwiftUI cancels the refresh action's own
        // task when the list redraws mid-load.
        .refreshable { await Task { await store.loadHome() }.value }
        .task { await store.loadHome() }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // Lokips: the drawer avatar every root screen has (Search,
            // Messages, Profile) — the way back to Social from here.
            ToolbarItem(placement: .topBarLeading) {
                DrawerAvatar()
            }
            ToolbarItem(placement: .principal) {
                VStack(spacing: 2) {
                    Text("Opinions").font(.title2.weight(.semibold)).foregroundStyle(LokipsColor.ink)
                    Text("Opinions are anonymous, under your opinion ID.")
                        .font(.caption)
                        .foregroundStyle(LokipsColor.muted)
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: OpinionsRoute.mine) {
                    Text("My Opinions")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(LokipsColor.blue)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .overlay(Capsule().stroke(LokipsColor.blue, lineWidth: 1))
                }
            }
        }
        .overlay(alignment: .bottomTrailing) {
            NavigationLink(value: OpinionsRoute.create) {
                Image(systemName: "plus")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(width: 56, height: 56)
                    .background(LokipsColor.blue, in: Circle())
                    .shadow(radius: 6, y: 3)
            }
            // Lokips: named for VoiceOver (it read "Add"), and for the UI tours.
            .accessibilityLabel("Create a topic")
            .accessibilityIdentifier("opinions-create-topic")
            .padding(20)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let lowerNavBar { lowerNavBar }
        }
    }
}

struct TopicCard: View {
    @Bindable var store: OpinionsStore
    let topic: Topic
    var open: () -> Void
    var compose: () -> Void

    /// Lokips: "by (@handle) · 1 opinion · Created just now" — the handle in
    /// the topic blue, the rest muted.
    private var topicByline: Text {
        let meta = Text(OpinionsFormat.topicMeta(opinions: topic.opinionCount, createdAt: topic.createdAt))
            .foregroundStyle(LokipsColor.muted)
        guard !topic.creatorHandle.isEmpty else { return meta }
        return Text("by (@\(topic.creatorHandle))").fontWeight(.semibold).foregroundStyle(LokipsColor.blue)
            + Text(" · ").foregroundStyle(LokipsColor.muted)
            + meta
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .top, spacing: 12) {
                        TopicMark(name: topic.name, data: topic.logoData)
                        // Lokips (client 2026-10-08): the name always whole,
                        // across the card's width; the creator and the
                        // "N opinions · Created …" line small, under it, and
                        // never cut off. The bold handle beside the name
                        // squeezed long names down to "L.CricketvsFoot…".
                        VStack(alignment: .leading, spacing: 2) {
                            TopicNameText(name: topic.name)
                            topicByline
                                .font(.caption)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                    }
                    Text(topic.description)
                        .font(.body.weight(.semibold))
                        .foregroundStyle(LokipsColor.ink)
                        .multilineTextAlignment(.leading)
                }
            }
            .buttonStyle(.plain)
            HStack(spacing: 8) {
                BlackPill("Write opinion", action: compose)
                BlackPill("View opinion thread", action: open)
                Spacer(minLength: 0)
                ShareLink(item: store.shareURL(topic: topic)) {
                    Image(systemName: "square.and.arrow.up").foregroundStyle(LokipsColor.ink)
                }
                Button { store.toggleSaveTopic(topic.id) } label: {
                    Image(systemName: topic.isSaved ? "bookmark.fill" : "bookmark")
                        .foregroundStyle(topic.isSaved ? LokipsColor.blue : LokipsColor.ink)
                }
                .opinionsSaveButton(saved: topic.isSaved, id: "topic-save")
                Label(OpinionsFormat.count(topic.views), systemImage: "eye")
                    .font(.subheadline)
                    .foregroundStyle(LokipsColor.muted)
                    .labelStyle(.titleAndIcon)
            }
        }
        .padding(16)
        .background(Color.white)
        .overlay(alignment: .bottom) { LokipsColor.line.frame(height: 1) }
        // Lokips: one container per card, for VoiceOver and the UI tours.
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("topic-card-\(topic.slug)")
    }
}

struct ThreadView: View {
    @Bindable var store: OpinionsStore
    // Lokips: the id, not a copy of the topic, so its counts stay live and a
    // topic that isn't loaded yet (Saved, My Opinions) can load here.
    let topicId: String
    var focusId: String?
    var compose: (Topic) -> Void
    var create: () -> Void
    @State private var loaded = false
    @State private var confirmingDelete = false
    /// Lokips: the focused opinion is wholly on screen (nil until it's laid out).
    @State private var focusOnScreen: Bool?

    var body: some View {
        let topic = store.topic(id: topicId)
        let state = store.thread(topicId)
        let list = store.threadOpinions(topicId)
        // The focused opinion once it's in the list (it arrives with the page).
        let focusReady = focusId.flatMap { id in list.contains { $0.id == id } ? id : nil }
        ScrollViewReader { proxy in
            ScrollView {
                if let topic {
                    // Lokips: lazy, so a row is built when it scrolls into view
                    // (its view counted once it shows, `onShown`) and the
                    // spinner at the end asks for the next page only when the
                    // reader gets there. A plain VStack built every row and the
                    // spinner up front: views went out for rows nobody saw, and
                    // the spinner's one `.task` ran once, so paging stopped at
                    // the second page (60 opinions).
                    LazyVStack(alignment: .leading, spacing: 12) {
                        Text(topic.description).font(.body.weight(.semibold)).foregroundStyle(LokipsColor.ink)
                        HStack(spacing: 12) {
                            Text("\(OpinionsFormat.count(topic.opinionCount)) opinions")
                            Label(OpinionsFormat.count(topic.views), systemImage: "eye")
                            ShareLink(item: store.shareURL(topic: topic)) {
                                Image(systemName: "square.and.arrow.up")
                            }
                            Button { store.toggleSaveTopic(topic.id) } label: {
                                Image(systemName: topic.isSaved ? "bookmark.fill" : "bookmark")
                            }
                            .foregroundStyle(topic.isSaved ? LokipsColor.blue : LokipsColor.ink)
                            .opinionsSaveButton(saved: topic.isSaved, id: "thread-topic-save")
                        }
                        .font(.subheadline)
                        .foregroundStyle(LokipsColor.muted)
                        Button { compose(topic) } label: {
                            Text("Write opinion")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .frame(height: 40)
                                .background(LokipsColor.ink, in: Capsule())
                        }
                        if list.isEmpty {
                            // Lokips: the opinions come from the server.
                            switch state?.phase ?? .idle {
                            case .idle, .loading:
                                ProgressView()
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 40)
                            case .failed(let message):
                                OpinionsRetry(message: message) { await store.loadThread(topicId, focus: focusId) }
                                    .padding(.vertical, 40)
                            case .loaded, .missing:
                                Text("No opinions yet. Be the first.")
                                    .frame(maxWidth: .infinity)
                                    .foregroundStyle(LokipsColor.muted)
                                    .padding(.vertical, 40)
                            }
                        } else {
                            ForEach(list) { opinion in
                                OpinionCard(store: store, opinion: opinion, highlight: opinion.id == focusId)
                                    .id(opinion.id)
                                    .onShown(threshold: 0.1) { store.noteOpinionSeen(opinion.id) }
                                    .onGeometryChange(for: Bool?.self) { proxy in
                                        // Only the focused row is watched.
                                        guard opinion.id == focusId, let visible = proxy.bounds(of: .scrollView) else { return nil }
                                        return visible.contains(CGRect(origin: .zero, size: proxy.size))
                                    } action: { onScreen in
                                        if let onScreen { focusOnScreen = onScreen }
                                    }
                            }
                            // Lokips: the next page, when the end comes into view.
                            if let cursor = state?.cursor {
                                OpinionsMore(cursor: cursor, error: state?.moreError) { await store.loadMoreThread(topicId) }
                                    .padding(.vertical, 16)
                            }
                        }
                    }
                    .padding(16)
                } else if case .failed(let message) = state?.phase {
                    OpinionsRetry(message: message) { await store.loadThread(topicId, focus: focusId) }
                        .padding(.top, 64)
                } else if state?.phase == .missing {
                    // Lokips: deleted, or its creator's account is gone.
                    Text("This topic is gone.")
                        .frame(maxWidth: .infinity)
                        .foregroundStyle(LokipsColor.muted)
                        .padding(.top, 64)
                } else {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.top, 64)
                }
            }
            .refreshable { await Task { await store.loadThread(topicId, focus: focusId) }.value }
            .onChange(of: focusReady, initial: true) { _, id in
                guard let id else { return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                    // Lokips: not when it's already wholly on screen (one of
                    // the first few). Centring a row that high asks for an
                    // offset above the top of the thread; a lazy list doesn't
                    // always clamp it — opened from Saved on the dark theme,
                    // while the window turns light, it left a blank band of
                    // ~100 pt over the topic. A row below the fold centres
                    // with a positive offset, and the bottom end clamps.
                    guard focusOnScreen != true else { return }
                    proxy.scrollTo(id, anchor: .center)
                }
            }
        }
        .task {
            // Once per visit: coming back from a screen pushed on top (Create a
            // Topic) keeps the thread where it was.
            guard !loaded else { return }
            loaded = true
            store.noteTopicSeen(topicId)
            await store.loadThread(topicId, focus: focusId)
        }
        .background(Color.white)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                if let topic {
                    VStack(spacing: 0) {
                        // Lokips (client 2026-10-08): whole, shrinking to fit.
                        Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue)
                            .lineLimit(1).minimumScaleFactor(0.5).allowsTightening(true)
                        if !topic.creatorHandle.isEmpty {
                            Text("by (@\(topic.creatorHandle))")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(LokipsColor.blue)
                                .lineLimit(1)
                        }
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                HStack(spacing: 12) {
                    VStack(spacing: 0) {
                        Image(systemName: "arrowtriangle.up.fill").font(.system(size: 11))
                        Image(systemName: "arrowtriangle.down.fill").font(.system(size: 11))
                    }
                    .foregroundStyle(LokipsColor.blue)
                    .accessibilityHidden(true)
                    Button(action: create) {
                        Image(systemName: "plus").font(.title3.weight(.semibold)).foregroundStyle(LokipsColor.blue)
                    }
                    .accessibilityLabel("Create a topic")
                    // Lokips (Blank 67 B5): the creator's ⋯ — the feed post
                    // card's menu, with just "Delete topic".
                    if let topic, topic.isMine {
                        Menu {
                            Button("Delete topic", role: .destructive) { confirmingDelete = true }
                        } label: {
                            Image(systemName: "ellipsis")
                                .font(.title3.weight(.semibold))
                                .foregroundStyle(LokipsColor.blue)
                                .frame(width: 28, height: 28)
                                .contentShape(Rectangle())
                        }
                        .accessibilityLabel("Topic options")
                        .accessibilityIdentifier("topic-menu")
                    }
                }
            }
        }
        // Confirmed first: it takes every opinion in the topic with it. On
        // success the store empties the stack — back on the Opinions home.
        .alert("Delete \(topic?.name ?? "this topic")?", isPresented: $confirmingDelete) {
            Button("Delete", role: .destructive) { Task { await store.deleteTopic(topicId) } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("The topic and every opinion in it are removed for everyone. This can't be undone.")
        }
    }
}

struct OpinionCard: View {
    @Bindable var store: OpinionsStore
    let opinion: Opinion
    var showIdentity = true
    var highlight = false
    @State private var confirmingDelete = false

    var body: some View {
        // Lokips: the server's counts, which already include your vote (the
        // package added your vote on top of its sample counts).
        let vote = opinion.myVote
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                if showIdentity {
                    BtMark(seed: opinion.avatarSeed)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(opinion.authorOpinionId).font(.subheadline.weight(.bold)).foregroundStyle(LokipsColor.ink)
                        Text(OpinionsFormat.ago(opinion.createdAt)).font(.subheadline).foregroundStyle(LokipsColor.muted)
                    }
                } else {
                    Text(OpinionsFormat.ago(opinion.createdAt)).font(.subheadline).foregroundStyle(LokipsColor.muted)
                }
                Spacer(minLength: 8)
                menu
            }
            Text(opinion.text).font(.body).foregroundStyle(LokipsColor.ink)
            // Lokips (client 2026-10-03): the votes 12 pt apart, the views
            // 24 pt after them, so the counts don't read as one row of numbers.
            HStack(spacing: 12) {
                voteButton(.up, opinion.upvotes, vote == .up ? LokipsColor.blue : LokipsColor.muted)
                voteButton(.down, opinion.downvotes, vote == .down ? LokipsColor.danger : LokipsColor.muted)
                Label(OpinionsFormat.count(opinion.views), systemImage: "eye").foregroundStyle(LokipsColor.muted)
                    .padding(.leading, 12)
                Spacer()
                if let slug = store.slug(for: opinion) {
                    ShareLink(item: store.shareURL(slug: slug, opinionId: opinion.id)) {
                        Image(systemName: "square.and.arrow.up")
                    }
                }
                Button { store.toggleSaveOpinion(opinion.id) } label: {
                    Image(systemName: opinion.isSaved ? "bookmark.fill" : "bookmark")
                }
                .foregroundStyle(opinion.isSaved ? LokipsColor.blue : LokipsColor.muted)
                .opinionsSaveButton(saved: opinion.isSaved, id: "opinion-save")
            }
            .font(.subheadline)
        }
        .padding(highlight ? 8 : 0)
        .background(highlight ? LokipsColor.wash : Color.clear, in: RoundedRectangle(cornerRadius: 16))
        .padding(.vertical, 8)
        // Lokips: one container per opinion, for VoiceOver and the UI tours.
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("opinion-\(opinion.id)")
        .alert("Delete opinion?", isPresented: $confirmingDelete) {
            Button("Delete", role: .destructive) { Task { await store.deleteOpinion(opinion.id) } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("It's removed from the topic for everyone. This can't be undone.")
        }
    }

    /// Lokips (Blank 67 B5): the feed post card's ⋯ (`PostCardView`), for an
    /// opinion — delete your own (confirmed first), report anyone else's.
    private var menu: some View {
        Menu {
            if opinion.isMine {
                Button("Delete opinion", role: .destructive) { confirmingDelete = true }
            } else {
                Button("Report opinion", role: .destructive) { store.report(opinion.id) }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(LokipsColor.muted)
                .frame(width: 28, height: 28)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Opinion options")
        .accessibilityIdentifier("opinion-menu")
    }

    private func voteButton(_ dir: VoteDir, _ count: Int, _ color: Color) -> some View {
        Button { store.vote(opinion.id, dir) } label: {
            HStack(spacing: 4) {
                Image(systemName: dir == .up ? "arrowtriangle.up" : "arrowtriangle.down")
                Text(OpinionsFormat.count(count))
            }
            .foregroundStyle(color)
        }
        .buttonStyle(.plain)
        // Lokips: says what it is and what it counts (it read as a bare number).
        .accessibilityLabel(dir == .up ? "Upvote" : "Downvote")
        .accessibilityValue(OpinionsFormat.count(count))
        .accessibilityAddTraits(opinion.myVote == dir ? .isSelected : [])
        .accessibilityIdentifier(dir == .up ? "vote-up" : "vote-down")
    }
}

struct MineView: View {
    @Bindable var store: OpinionsStore
    var open: (String, String?) -> Void
    @State private var loaded = false

    var body: some View {
        ScrollView {
            // Lokips: lazy, as in a thread — rows counted as seen, and the next
            // page asked for, only when they scroll into view.
            LazyVStack(alignment: .leading, spacing: 12) {
                Text("All your opinions across every topic.")
                    .font(.subheadline)
                    .foregroundStyle(LokipsColor.muted)
                let mine = store.mine
                if mine.isEmpty {
                    // Lokips: the list comes from the server.
                    switch store.minePhase {
                    case .idle, .loading:
                        ProgressView()
                            .frame(maxWidth: .infinity)
                            .padding(.top, 40)
                    case .failed(let message):
                        OpinionsRetry(message: message) { await store.loadMine() }
                            .padding(.top, 40)
                    case .loaded, .missing:
                        Text("You haven't posted an opinion yet.")
                            .frame(maxWidth: .infinity)
                            .foregroundStyle(LokipsColor.muted)
                            .padding(.top, 40)
                    }
                } else {
                    ForEach(mine) { opinion in
                        // Lokips: each row comes with its topic.
                        let topic = opinion.topic ?? store.topic(id: opinion.topicId).map(TopicRef.init)
                        VStack(alignment: .leading, spacing: 6) {
                            if let topic {
                                Button { open(opinion.topicId, opinion.id) } label: {
                                    Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue)
                                }
                                Text(topic.description).font(.subheadline.weight(.semibold)).lineLimit(1)
                            }
                            OpinionCard(store: store, opinion: opinion, showIdentity: false)
                            HStack {
                                Spacer()
                                Button("View all opinions") { open(opinion.topicId, nil) }
                                    .font(.subheadline.weight(.bold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 8)
                                    .overlay(Capsule().stroke(LokipsColor.line))
                            }
                        }
                        .padding(16)
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(LokipsColor.line))
                    }
                    if let cursor = store.mineCursor {
                        OpinionsMore(cursor: cursor, error: store.mineMoreError) { await store.loadMoreMine() }
                            .padding(.vertical, 16)
                    }
                }
            }
            .padding(16)
        }
        .refreshable { await Task { await store.loadMine() }.value }
        .task {
            guard !loaded else { return }
            loaded = true
            await store.loadMine()
        }
        .background(Color.white)
        .navigationTitle("My Opinions")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                // Lokips: the account's real opinion ID (GET /opinions/me).
                if let viewer = store.viewer {
                    Text("My ID: \(viewer.opinionId)").font(.caption2).foregroundStyle(LokipsColor.muted)
                }
            }
        }
    }
}

struct CreateTopicView: View {
    @Bindable var store: OpinionsStore
    var done: () -> Void
    @State private var slug = ""
    @State private var description = ""
    // Lokips: the logo as the API takes it — a 160 px square JPEG `data:` URL.
    @State private var logo: OpinionsLogo.Encoded?
    @State private var picker: PhotosPickerItem?
    @State private var logoFailed = false
    /// Lokips: the name (lower-cased) the server says is taken.
    @State private var takenSlug: String?
    @State private var creating = false
    @State private var createError: String?
    /// Lokips: whether the form is still up when its request comes back.
    @State private var presence = ScreenPresence()
    /// Lokips: the field being typed in — Return on the name goes on to the
    /// description, and Create Topic puts the keyboard away.
    @FocusState private var focus: Field?
    private enum Field { case name, description }

    private var invalid: Bool { !slug.isEmpty && slug.range(of: "^[A-Za-z0-9]{1,50}$", options: .regularExpression) == nil }
    // Lokips: taken per the server's live check (or its 409), or a topic already loaded here.
    private var exists: Bool {
        guard !slug.isEmpty else { return false }
        let key = slug.lowercased()
        return takenSlug == key || store.homeTopics.contains { $0.slug.lowercased() == key }
    }
    private var nameOK: Bool { slug.range(of: "^[A-Za-z0-9]{1,50}$", options: .regularExpression) != nil && !exists }
    private var descOK: Bool { !description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && description.count <= 200 }
    /// Lokips: why Create Topic is faded, when the form doesn't already say so
    /// in red (a bad or taken name does).
    private var missing: String? {
        if slug.isEmpty { return "Give your topic a name to create it." }
        if nameOK && !descOK { return "Add a description to create your topic." }
        return nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Topics start with L. and are permanent. Choose wisely.")
                    .font(.subheadline).foregroundStyle(LokipsColor.muted)
                // [logo, slug, logoFailed]: the label closure isn't main-actor
                // isolated, so it takes copies of the values instead of reading the state.
                PhotosPicker(selection: $picker, matching: .images) { [logo, slug, logoFailed] in
                    HStack {
                        if let logo, let image = UIImage(data: logo.jpeg) {
                            Image(uiImage: image).resizable().scaledToFill().frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 12))
                        } else {
                            TopicMark(name: slug.isEmpty ? "L" : "L.\(slug)", data: nil).frame(width: 64, height: 64)
                        }
                        Text(logoFailed ? "That image couldn't be used. PNG or JPG only." : "PNG or JPG only.")
                            .font(.caption)
                            .foregroundStyle(logoFailed ? LokipsColor.danger : LokipsColor.muted)
                    }
                }
                .accessibilityIdentifier("topic-logo-picker")
                .onChange(of: picker) { _, item in
                    Task {
                        guard let data = try? await item?.loadTransferable(type: Data.self) else { return }
                        // Off the main thread: a camera photo is several megapixels.
                        let encoded = await Task.detached { OpinionsLogo.encode(data) }.value
                        logoFailed = encoded == nil
                        if let encoded { logo = encoded }
                    }
                }
                Text("Topic name").font(.subheadline.weight(.bold))
                HStack {
                    Text("L.").foregroundStyle(LokipsColor.muted)
                    TextField("diwali2026", text: $slug)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .name)
                        .submitLabel(.next)
                        .onSubmit { focus = .description }
                        .onChange(of: slug) { _, value in slug = String(value.prefix(50)) }
                }
                .padding(12)
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(invalid || exists ? LokipsColor.danger : LokipsColor.line))
                // Lokips: the live "already exists" check, a beat after typing stops.
                .task(id: slug) {
                    let typed = slug
                    guard typed.range(of: "^[A-Za-z0-9]{1,50}$", options: .regularExpression) != nil else { return }
                    try? await Task.sleep(for: .milliseconds(300))
                    guard !Task.isCancelled else { return }
                    switch await store.slugAvailable(typed) {
                    case false?: takenSlug = typed.lowercased()
                    // Free (again — deleted since a 409): no longer called taken.
                    case true? where takenSlug == typed.lowercased(): takenSlug = nil
                    default: break
                    }
                }
                Text(invalid ? "Letters and numbers only. No spaces or special characters." : exists ? "This topic already exists. Try a different name." : "Letters and numbers only. No spaces or special characters.")
                    .font(.caption)
                    .foregroundStyle(invalid || exists ? LokipsColor.danger : LokipsColor.muted)
                Text("Description").font(.subheadline.weight(.bold))
                TextField("What is this topic about?", text: $description, axis: .vertical)
                    .focused($focus, equals: .description)
                    .lineLimit(3...6)
                    .padding(12)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(LokipsColor.line))
                    .onChange(of: description) { _, value in description = String(value.prefix(200)) }
            }
            .padding(16)
        }
        // Lokips: a drag on the form puts the keyboard away.
        .scrollDismissesKeyboard(.interactively)
        // Lokips (Blank 70 follow-up, "create topic button not working"): the
        // button is pinned under the form, so it rides above the keyboard —
        // it sat under it once the description was typed, with no way to
        // reach it — and the whole capsule takes the tap, not just its words.
        .safeAreaInset(edge: .bottom, spacing: 0) { createBar }
        .background(Color.white)
        .navigationTitle("Create a Topic")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { presence.shown = true }
        .onDisappear { presence.shown = false }
    }

    private var createBar: some View {
        VStack(spacing: 8) {
            // Lokips: why it couldn't be created; the form keeps everything.
            if let createError {
                Text(createError)
                    .font(.subheadline)
                    .foregroundStyle(LokipsColor.danger)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityIdentifier("create-topic-error")
            }
            Button { create() } label: {
                // Lokips: a spinner while the server creates it.
                Group {
                    if creating {
                        ProgressView().tint(.white)
                    } else {
                        Text("Create Topic")
                    }
                }
                .font(.headline)
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 48)
                .background((nameOK && descOK) || creating ? LokipsColor.blue : LokipsColor.blue.opacity(0.4), in: Capsule())
                .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .disabled(!(nameOK && descOK) || creating)
            if let missing, !creating {
                Text(missing)
                    .font(.caption)
                    .foregroundStyle(LokipsColor.muted)
                    .accessibilityIdentifier("create-topic-missing")
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 8)
        .background(Color.white)
        .overlay(alignment: .top) { LokipsColor.line.frame(height: 1) }
    }

    private func create() {
        focus = nil
        creating = true
        createError = nil
        // The request isn't the view's to cancel: a topic the server made
        // goes on home (OpinionsStore.createTopic) even if the form has gone.
        let presence = presence
        Task {
            defer { creating = false }
            do {
                _ = try await store.createTopic(slug: slug, description: description, logo: logo?.dataURL)
                // Lokips: Back was tapped mid-request — the stack is where the
                // user took it; closing "this" form now would take the wrong
                // screen off (or trap on an empty stack).
                if presence.shown { done() }
            } catch APIError.conflict {
                // Taken since the live check (or it couldn't run): said under the name.
                takenSlug = slug.lowercased()
            } catch {
                createError = OpinionsStore.message(error, fallback: "Couldn't create the topic. Please try again.")
            }
        }
    }
}

struct ComposeView: View {
    @Bindable var store: OpinionsStore
    let topic: Topic
    var posted: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var blocked = false
    // Lokips: posting is a request now — a spinner meanwhile, and an inline
    // error that keeps the draft.
    @State private var posting = false
    @State private var postError: String?
    // Lokips: the mark the opinion is posted with, so the one shown here is
    // the one it gets (as on web and Android).
    @State private var avatarSeed = "draft-" + UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(8).lowercased()
    @FocusState private var writing: Bool

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                Text(topic.name).font(.title3.weight(.bold)).foregroundStyle(LokipsColor.blue)
                Text(topic.description).font(.body.weight(.semibold))
                Text("Writing in \(topic.name)").font(.subheadline).foregroundStyle(LokipsColor.blue)
                // Lokips (client 2026-10-03): who you'll appear as, above the
                // editor so it stays in view while the keyboard is up — the
                // account's real opinion ID (GET /opinions/me); until it loads,
                // the same words without it.
                HStack(spacing: 10) {
                    BtMark(seed: avatarSeed)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(store.viewer.map { "You'll appear as \($0.opinionId)" } ?? "You'll appear under your anonymous opinion ID")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(LokipsColor.ink)
                        Text("Anonymous to others, always.")
                            .font(.subheadline)
                            .foregroundStyle(LokipsColor.muted)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("compose-identity")
                // Lokips (client 2026-10-03): show where you're typing — the
                // field is outlined (blue while focused), has a placeholder and
                // a blue caret, and is focused when the sheet opens.
                ZStack(alignment: .bottomTrailing) {
                    ZStack(alignment: .topLeading) {
                        TextEditor(text: $text)
                            .focused($writing)
                            .scrollContentBackground(.hidden)
                            .tint(LokipsColor.blue)
                            .frame(minHeight: 180)
                            .onChange(of: text) { _, value in
                                if value.count > 5000 {
                                    text = String(value.prefix(5000))
                                    blocked = true
                                } else {
                                    blocked = false
                                }
                            }
                        if text.isEmpty {
                            Text("What do you think? Speak freely.")
                                .foregroundStyle(LokipsColor.muted)
                                .padding(.top, 8)
                                .padding(.leading, 5)
                                .allowsHitTesting(false)
                        }
                    }
                    .padding(.horizontal, 8)
                    .padding(.top, 4)
                    .padding(.bottom, 22)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(writing ? LokipsColor.blue : LokipsColor.line, lineWidth: writing ? 1.5 : 1)
                    )
                    Text("\(text.count)/5000")
                        .font(.caption)
                        .foregroundStyle(LokipsColor.muted)
                        .padding(8)
                }
                if blocked {
                    Text("Max 5000 characters.").font(.subheadline).foregroundStyle(LokipsColor.danger)
                }
                if let postError {
                    Text("Couldn't post your opinion. \(postError)")
                        .font(.subheadline)
                        .foregroundStyle(LokipsColor.danger)
                        .accessibilityIdentifier("compose-error")
                }
                Spacer()
            }
            .padding(16)
            .navigationTitle("Write your opinion")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                // Lokips: not while posting — the opinion would land anyway and
                // open its thread after the sheet had been cancelled.
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(posting) }
                ToolbarItem(placement: .confirmationAction) {
                    if posting {
                        ProgressView()
                    } else {
                        Button("Post opinion") { post() }
                            .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
            .interactiveDismissDisabled(posting)
            .task {
                // A sheet can't take focus mid-presentation; give it a beat.
                try? await Task.sleep(for: .milliseconds(350))
                writing = true
            }
            .task { await store.ensureViewer() }
        }
    }

    private func post() {
        posting = true
        postError = nil
        Task {
            defer { posting = false }
            do {
                let opinion = try await store.postOpinion(topicId: topic.id, text: text, avatarSeed: avatarSeed)
                posted(opinion.id)
            } catch {
                postError = OpinionsStore.message(error, fallback: "Please try again.")
            }
        }
    }
}

/// Lokips (client 2026-10-08): a topic's name, always whole. Long names step
/// down a size at a time (17, 15, 13 pt) to stay on one line, and only past
/// the smallest wrap onto more — never cut off with "…".
struct TopicNameText: View {
    let name: String

    var body: some View {
        ViewThatFits(in: .horizontal) {
            line(.headline)
            line(.subheadline.weight(.semibold))
            line(.footnote.weight(.semibold))
            Text(name)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(LokipsColor.blue)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func line(_ font: Font) -> some View {
        Text(name).font(font).foregroundStyle(LokipsColor.blue).lineLimit(1)
    }
}

struct TopicMark: View {
    let name: String
    let data: Data?
    var body: some View {
        Group {
            if let data, let image = UIImage(data: data) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Text(String(name.dropFirst(2).first ?? "L").uppercased())
                    .font(.headline.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(LinearGradient(colors: [LokipsColor.blue, Color(red: 142 / 255, green: 205 / 255, blue: 248 / 255)], startPoint: .topLeading, endPoint: .bottomTrailing))
            }
        }
        .frame(width: 40, height: 40)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

struct BtMark: View {
    let seed: String
    var body: some View {
        Text("bt")
            .font(.caption.weight(.bold))
            .foregroundStyle(.white)
            .frame(width: 36, height: 36)
            .background(Self.palette[Self.paletteIndex(seed)], in: RoundedRectangle(cornerRadius: 8))
    }

    /// The package's five colours: #1D9BF0, #F91880, #00BA7C, #FFD400, #7856FF.
    static let palette: [Color] = [LokipsColor.blue, Color(red: 249 / 255, green: 24 / 255, blue: 128 / 255), Color(red: 0, green: 186 / 255, blue: 124 / 255), Color(red: 1, green: 212 / 255, blue: 0), Color(red: 120 / 255, green: 86 / 255, blue: 1)]

    /// Lokips: the seed's colour, picked exactly as Android's `btColor`
    /// (`LTopicCard.kt`) picks it — 32-bit FNV-1a over the seed's UTF-16
    /// units, unsigned, modulo 5 — so an opinion's mark is the same colour on
    /// every launch and on both apps. It was `seed.hashValue`, which Swift
    /// seeds afresh in every process. (Web's `avatarBackground` differs: seven
    /// colours and gradients.)
    static func paletteIndex(_ seed: String) -> Int {
        var hash: UInt32 = 2_166_136_261
        for unit in seed.utf16 {
            hash ^= UInt32(unit)
            hash = hash &* 16_777_619
        }
        return Int(hash % UInt32(palette.count))
    }
}

/// Lokips: whether a screen is still showing, for work that outlives it. A
/// class, so a task started on the screen reads the current answer, not the
/// view's state as it was when the task began.
@MainActor
final class ScreenPresence {
    var shown = false
}

struct BlackPill: View {
    let title: String
    let action: () -> Void
    init(_ title: String, action: @escaping () -> Void) { self.title = title; self.action = action }
    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(.bold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .frame(maxWidth: .infinity)
                .frame(height: 32)
                .background(LokipsColor.ink, in: Capsule())
        }
        .frame(maxWidth: 140)
    }
}

/// Lokips: the end of a paged list (home, a thread, My Opinions) — a spinner
/// that asks for the next page when it comes into view, or, when that page
/// didn't load, why and Try again.
struct OpinionsMore: View {
    /// The page it asks for.
    let cursor: String
    let error: String?
    let load: () async -> Void

    var body: some View {
        if let error {
            OpinionsRetry(message: error, retry: load)
        } else {
            ProgressView()
                .frame(maxWidth: .infinity)
                // One spinner per page: the next page's is a new view, so its
                // `.task` runs again when it comes into view — even when the
                // page just loaded left it on screen. (The store runs the load
                // in a task of its own, so the spinner scrolling away doesn't
                // cancel it — `OpinionsStore.loadMore`.)
                .id("more-\(cursor)")
                .task { await load() }
        }
    }
}

/// Lokips: a list that couldn't load — why, and a way to try again.
struct OpinionsRetry: View {
    let message: String
    let retry: () async -> Void
    @State private var retrying = false

    var body: some View {
        VStack(spacing: 12) {
            Text(message)
                .font(.subheadline)
                .foregroundStyle(LokipsColor.muted)
                .multilineTextAlignment(.center)
            Button {
                retrying = true
                Task {
                    await retry()
                    retrying = false
                }
            } label: {
                Text("Try again")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(LokipsColor.blue)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .overlay(Capsule().stroke(LokipsColor.blue, lineWidth: 1))
            }
            .disabled(retrying)
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
    }
}

extension View {
    /// Lokips: the store's toast as the package shows it — a blue capsule near
    /// the bottom, for 2.2 s (a newer one gets its own 2.2 s).
    func opinionsToast(_ store: OpinionsStore) -> some View {
        overlay(alignment: .bottom) {
            if let toast = store.toast {
                Text(toast)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(LokipsColor.blue, in: Capsule())
                    .padding(.bottom, 28)
                    .accessibilityIdentifier("opinions-toast")
                    .task(id: toast) {
                        try? await Task.sleep(for: .seconds(2.2))
                        guard !Task.isCancelled, store.toast == toast else { return }
                        store.toast = nil
                    }
            }
        }
    }

    /// Lokips: `action` when the view comes into sight in its scroll view —
    /// at least `threshold` of it showing (iOS 18's scroll visibility, what
    /// web's IntersectionObserver does). `onAppear` alone runs early in a lazy
    /// stack, for the rows it builds just past the bottom edge, and counted
    /// views for them; iOS 17 has no visibility hook, so there it's that.
    func onShown(threshold: Double, perform action: @escaping () -> Void) -> some View {
        modifier(OnShown(threshold: threshold, action: action))
    }

    /// Lokips: a bookmark that says what it does, and whether it's on.
    func opinionsSaveButton(saved: Bool, id: String) -> some View {
        accessibilityLabel(saved ? "Unsave" : "Save")
            .accessibilityValue(saved ? "Saved" : "Not saved")
            .accessibilityIdentifier(id)
    }
}

private struct OnShown: ViewModifier {
    let threshold: Double
    let action: () -> Void

    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.onScrollVisibilityChange(threshold: threshold) { visible in
                if visible { action() }
            }
        } else {
            content.onAppear(perform: action)
        }
    }
}

extension Topic: Hashable {
    public func hash(into hasher: inout Hasher) { hasher.combine(id) }
}
