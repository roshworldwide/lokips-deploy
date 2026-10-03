import SwiftUI
import PhotosUI
import UIKit

// Lokips app copy of the LokipsOpinions package ("ios_opinions file/"), kept
// line for line. Changes, each marked where it is: OpinionsRootView can take
// the app's store, HomeView gets the drawer avatar every root screen has,
// HomeView's `open` is wrapped in a closure, and the logo picker's label
// captures its values — the first two to fit the app (state that survives
// leaving Opinions, a way back), the other two so this builds (the package as
// shipped didn't) with no strict-concurrency warnings. Since 2026-10-03, at the
// client's request: more room between an opinion's votes and its views, the
// writer's anonymous identity at the top of the compose sheet (it was under
// the editor, behind the keyboard), and OpinionsRootView opening a thread the
// Saved page asks for (`OpinionsStore.openRequest`).
public struct OpinionsRootView: View {
    @State private var store = OpinionsStore()
    @State private var path: [OpinionsRoute] = []
    @State private var composeTopic: Topic?
    @State private var focusOpinion: String?

    public init() {}

    // Lokips: MainTabView keeps the store, so closing and reopening Opinions
    // keeps what was done there.
    init(store: OpinionsStore) { _store = State(initialValue: store) }

    public var body: some View {
        NavigationStack(path: $path) {
            // A closure: HomeView's `open` takes only the topic, and a function
            // reference keeps openThread's defaulted second parameter.
            HomeView(store: store, open: { openThread($0) }, compose: { composeTopic = $0 })
                // Lokips: the Saved page opens a saved topic or opinion here.
                .onChange(of: store.openRequest, initial: true) { _, request in
                    guard let request else { return }
                    store.openRequest = nil
                    focusOpinion = request.opinionId
                    path = [.thread(request.topicId)]
                }
                .navigationDestination(for: OpinionsRoute.self) { route in
                    switch route {
                    case .thread(let id):
                        if let topic = store.topic(id: id) {
                            ThreadView(store: store, topic: topic, focusId: focusOpinion, compose: { composeTopic = topic }, create: { path.append(.create) })
                        }
                    case .mine:
                        MineView(store: store, open: openThread)
                    case .create:
                        CreateTopicView(store: store) { path.removeLast() }
                    }
                }
        }
        .sheet(item: $composeTopic) { topic in
            ComposeView(store: store, topic: topic) { id in
                composeTopic = nil
                focusOpinion = id
                if path.last != .thread(topic.id) {
                    path.append(.thread(topic.id))
                }
            }
        }
        .overlay(alignment: .bottom) {
            if let toast = store.toast {
                Text(toast)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(LokipsColor.blue, in: Capsule())
                    .padding(.bottom, 28)
                    .onAppear {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { store.toast = nil }
                    }
            }
        }
        .tint(LokipsColor.blue)
    }

    private func openThread(_ topic: Topic, opinion: String? = nil) {
        focusOpinion = opinion
        path.append(.thread(topic.id))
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

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if store.featuredTopics.isEmpty {
                    Text("No L.Topics yet.")
                        .foregroundStyle(LokipsColor.muted)
                        .padding(.top, 64)
                } else {
                    ForEach(store.featuredTopics) { topic in
                        TopicCard(store: store, topic: topic, open: { open(topic) }, compose: { compose(topic) })
                            .onAppear { store.recordTopicView(topic.id) }
                    }
                }
            }
        }
        .background(Color.white)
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
            .padding(20)
        }
    }
}

struct TopicCard: View {
    @Bindable var store: OpinionsStore
    let topic: Topic
    var open: () -> Void
    var compose: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .top, spacing: 12) {
                        TopicMark(name: topic.name, data: topic.logoData)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue).lineLimit(1)
                            Text("\(OpinionsFormat.count(topic.opinionCount)) opinions · Created \(OpinionsFormat.ago(topic.createdAt))")
                                .font(.subheadline)
                                .foregroundStyle(LokipsColor.muted)
                        }
                        Spacer(minLength: 8)
                        if !topic.creatorHandle.isEmpty {
                            Text("by (@\(topic.creatorHandle))")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(LokipsColor.blue)
                        }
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
                    Image(systemName: store.savedTopics.contains(topic.id) ? "bookmark.fill" : "bookmark")
                        .foregroundStyle(store.savedTopics.contains(topic.id) ? LokipsColor.blue : LokipsColor.ink)
                }
                Label(OpinionsFormat.count(topic.views), systemImage: "eye")
                    .font(.subheadline)
                    .foregroundStyle(LokipsColor.muted)
                    .labelStyle(.titleAndIcon)
            }
        }
        .padding(16)
        .background(Color.white)
        .overlay(alignment: .bottom) { LokipsColor.line.frame(height: 1) }
    }
}

struct ThreadView: View {
    @Bindable var store: OpinionsStore
    let topic: Topic
    var focusId: String?
    var compose: () -> Void
    var create: () -> Void

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(topic.description).font(.body.weight(.semibold)).foregroundStyle(LokipsColor.ink)
                    HStack(spacing: 12) {
                        Text("\(OpinionsFormat.count(topic.opinionCount)) opinions")
                        Label(OpinionsFormat.count(topic.views), systemImage: "eye")
                        ShareLink(item: store.shareURL(topic: topic)) {
                            Image(systemName: "square.and.arrow.up")
                        }
                        Button { store.toggleSaveTopic(topic.id) } label: {
                            Image(systemName: store.savedTopics.contains(topic.id) ? "bookmark.fill" : "bookmark")
                        }
                        .foregroundStyle(store.savedTopics.contains(topic.id) ? LokipsColor.blue : LokipsColor.ink)
                    }
                    .font(.subheadline)
                    .foregroundStyle(LokipsColor.muted)
                    Button(action: compose) {
                        Text("Write opinion")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: 40)
                            .background(LokipsColor.ink, in: Capsule())
                    }
                    let list = store.rankedOpinions(topicId: topic.id)
                    if list.isEmpty {
                        Text("No opinions yet. Be the first.")
                            .frame(maxWidth: .infinity)
                            .foregroundStyle(LokipsColor.muted)
                            .padding(.vertical, 40)
                    } else {
                        ForEach(list) { opinion in
                            OpinionCard(store: store, opinion: opinion, highlight: opinion.id == focusId)
                                .id(opinion.id)
                                .onAppear { store.recordOpinionView(opinion.id) }
                        }
                    }
                }
                .padding(16)
            }
            .onAppear {
                store.recordTopicView(topic.id)
                if let focusId {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                        proxy.scrollTo(focusId, anchor: .center)
                    }
                }
            }
        }
        .background(Color.white)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue).lineLimit(1)
                    if !topic.creatorHandle.isEmpty {
                        Text("by (@\(topic.creatorHandle))")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(LokipsColor.blue)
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
                }
            }
        }
    }
}

struct OpinionCard: View {
    @Bindable var store: OpinionsStore
    let opinion: Opinion
    var showIdentity = true
    var highlight = false

    var body: some View {
        let vote = store.votes[opinion.id]
        let up = opinion.upvotes + (vote == .up ? 1 : 0)
        let down = opinion.downvotes + (vote == .down ? 1 : 0)
        VStack(alignment: .leading, spacing: 8) {
            if showIdentity {
                HStack(spacing: 10) {
                    BtMark(seed: opinion.avatarSeed)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(opinion.authorId).font(.subheadline.weight(.bold)).foregroundStyle(LokipsColor.ink)
                        Text(OpinionsFormat.ago(opinion.createdAt)).font(.subheadline).foregroundStyle(LokipsColor.muted)
                    }
                }
            } else {
                Text(OpinionsFormat.ago(opinion.createdAt)).font(.subheadline).foregroundStyle(LokipsColor.muted)
            }
            Text(opinion.text).font(.body).foregroundStyle(LokipsColor.ink)
            // Lokips (client 2026-10-03): the votes 12 pt apart, the views
            // 24 pt after them, so the counts don't read as one row of numbers.
            HStack(spacing: 12) {
                voteButton(.up, up, vote == .up ? LokipsColor.blue : LokipsColor.muted)
                voteButton(.down, down, vote == .down ? LokipsColor.danger : LokipsColor.muted)
                Label(OpinionsFormat.count(opinion.views), systemImage: "eye").foregroundStyle(LokipsColor.muted)
                    .padding(.leading, 12)
                Spacer()
                if let topic = store.topic(id: opinion.topicId) {
                    ShareLink(item: store.shareURL(topic: topic, opinionId: opinion.id)) {
                        Image(systemName: "square.and.arrow.up")
                    }
                }
                Button { store.toggleSaveOpinion(opinion.id) } label: {
                    Image(systemName: store.savedOpinions.contains(opinion.id) ? "bookmark.fill" : "bookmark")
                }
                .foregroundStyle(store.savedOpinions.contains(opinion.id) ? LokipsColor.blue : LokipsColor.muted)
            }
            .font(.subheadline)
        }
        .padding(highlight ? 8 : 0)
        .background(highlight ? LokipsColor.wash : Color.clear, in: RoundedRectangle(cornerRadius: 16))
        .padding(.vertical, 8)
    }

    private func voteButton(_ dir: VoteDir, _ count: Int, _ color: Color) -> some View {
        Button { store.toggleVote(opinion.id, dir) } label: {
            HStack(spacing: 4) {
                Image(systemName: dir == .up ? "arrowtriangle.up" : "arrowtriangle.down")
                Text(OpinionsFormat.count(count))
            }
            .foregroundStyle(color)
        }
        .buttonStyle(.plain)
    }
}

struct MineView: View {
    @Bindable var store: OpinionsStore
    var open: (Topic, String?) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text("All your opinions across every topic.")
                    .font(.subheadline)
                    .foregroundStyle(LokipsColor.muted)
                if store.mine.isEmpty {
                    Text("You haven't posted an opinion yet.")
                        .frame(maxWidth: .infinity)
                        .foregroundStyle(LokipsColor.muted)
                        .padding(.top, 40)
                } else {
                    ForEach(store.mine) { opinion in
                        if let topic = store.topic(id: opinion.topicId) {
                            VStack(alignment: .leading, spacing: 6) {
                                Button { open(topic, opinion.id) } label: {
                                    Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue)
                                }
                                Text(topic.description).font(.subheadline.weight(.semibold)).lineLimit(1)
                                OpinionCard(store: store, opinion: opinion, showIdentity: false)
                                HStack {
                                    Spacer()
                                    Button("View all opinions") { open(topic, nil) }
                                        .font(.subheadline.weight(.bold))
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 8)
                                        .overlay(Capsule().stroke(LokipsColor.line))
                                }
                            }
                            .padding(16)
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(LokipsColor.line))
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(Color.white)
        .navigationTitle("My Opinions")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Text("My ID: \(store.viewer.opinionId)").font(.caption2).foregroundStyle(LokipsColor.muted)
            }
        }
    }
}

struct CreateTopicView: View {
    @Bindable var store: OpinionsStore
    var done: () -> Void
    @State private var slug = ""
    @State private var description = ""
    @State private var logo: Data?
    @State private var picker: PhotosPickerItem?

    private var invalid: Bool { !slug.isEmpty && slug.range(of: "^[A-Za-z0-9]{1,50}$", options: .regularExpression) == nil }
    private var exists: Bool { store.topics.contains { $0.slug.lowercased() == slug.lowercased() } && !slug.isEmpty }
    private var nameOK: Bool { slug.range(of: "^[A-Za-z0-9]{1,50}$", options: .regularExpression) != nil && !exists }
    private var descOK: Bool { !description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && description.count <= 200 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Topics start with L. and are permanent. Choose wisely.")
                    .font(.subheadline).foregroundStyle(LokipsColor.muted)
                // [logo, slug]: the label closure isn't main-actor isolated, so
                // it takes copies of the two values instead of reading the state.
                PhotosPicker(selection: $picker, matching: .images) { [logo, slug] in
                    HStack {
                        if let logo, let image = UIImage(data: logo) {
                            Image(uiImage: image).resizable().scaledToFill().frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 12))
                        } else {
                            TopicMark(name: slug.isEmpty ? "L" : "L.\(slug)", data: nil).frame(width: 64, height: 64)
                        }
                        Text("PNG or JPG only.").font(.caption).foregroundStyle(LokipsColor.muted)
                    }
                }
                .onChange(of: picker) { _, item in
                    Task {
                        if let data = try? await item?.loadTransferable(type: Data.self), UIImage(data: data) != nil {
                            logo = data
                        }
                    }
                }
                Text("Topic name").font(.subheadline.weight(.bold))
                HStack {
                    Text("L.").foregroundStyle(LokipsColor.muted)
                    TextField("diwali2026", text: $slug)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onChange(of: slug) { _, value in slug = String(value.prefix(50)) }
                }
                .padding(12)
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(invalid || exists ? LokipsColor.danger : LokipsColor.line))
                Text(invalid ? "Letters and numbers only. No spaces or special characters." : exists ? "This topic already exists. Try a different name." : "Letters and numbers only. No spaces or special characters.")
                    .font(.caption)
                    .foregroundStyle(invalid || exists ? LokipsColor.danger : LokipsColor.muted)
                Text("Description").font(.subheadline.weight(.bold))
                TextField("What is this topic about?", text: $description, axis: .vertical)
                    .lineLimit(3...6)
                    .padding(12)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(LokipsColor.line))
                    .onChange(of: description) { _, value in description = String(value.prefix(200)) }
                Button("Create Topic") {
                    if store.createTopic(slug: slug, description: description, logo: logo) != nil { done() }
                }
                .font(.headline)
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 48)
                .background((nameOK && descOK) ? LokipsColor.blue : LokipsColor.blue.opacity(0.4), in: Capsule())
                .disabled(!(nameOK && descOK))
            }
            .padding(16)
        }
        .background(Color.white)
        .navigationTitle("Create a Topic")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct ComposeView: View {
    @Bindable var store: OpinionsStore
    let topic: Topic
    var posted: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var blocked = false
    @FocusState private var writing: Bool

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                Text(topic.name).font(.title3.weight(.bold)).foregroundStyle(LokipsColor.blue)
                Text(topic.description).font(.body.weight(.semibold))
                Text("Writing in \(topic.name)").font(.subheadline).foregroundStyle(LokipsColor.blue)
                // Lokips (client 2026-10-03): who you'll appear as, above the
                // editor so it stays in view while the keyboard is up.
                HStack(spacing: 10) {
                    BtMark(seed: store.viewer.opinionId)
                    VStack(alignment: .leading, spacing: 0) {
                        Text("You'll appear as \(store.viewer.opinionId)")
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
                Spacer()
            }
            .padding(16)
            .navigationTitle("Write your opinion")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Post opinion") {
                        if let id = store.postOpinion(topicId: topic.id, text: text) { posted(id) }
                    }
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .task {
                // A sheet can't take focus mid-presentation; give it a beat.
                try? await Task.sleep(for: .milliseconds(350))
                writing = true
            }
        }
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
            .background(color, in: RoundedRectangle(cornerRadius: 8))
    }
    private var color: Color {
        let palette: [Color] = [LokipsColor.blue, Color(red: 249 / 255, green: 24 / 255, blue: 128 / 255), Color(red: 0, green: 186 / 255, blue: 124 / 255), Color(red: 1, green: 212 / 255, blue: 0), Color(red: 120 / 255, green: 86 / 255, blue: 1)]
        let index = abs(seed.hashValue) % palette.count
        return palette[index]
    }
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

extension Topic: Hashable {
    public func hash(into hasher: inout Hasher) { hasher.combine(id) }
}
