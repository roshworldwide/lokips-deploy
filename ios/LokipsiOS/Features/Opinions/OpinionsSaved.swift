import SwiftUI

// The app's side of Opinions (the package copy itself stays in OpinionsModel /
// OpinionsViews): the store as an environment value, and Saved → Opinions.

private struct OpinionsStoreKey: @preconcurrency EnvironmentKey {
    @MainActor static let defaultValue = OpinionsStore()
}

extension EnvironmentValues {
    /// MainTabView's Opinions store — the one the Opinions screens use.
    var opinionsStore: OpinionsStore {
        get { self[OpinionsStoreKey.self] }
        set { self[OpinionsStoreKey.self] = newValue }
    }
}

extension Notification.Name {
    /// Opens Opinions at a topic's thread (userInfo `topicId`, optional
    /// `opinionId` to land on). MainTabView handles it.
    static let lokipsOpenOpinion = Notification.Name("LokipsOpenOpinion")
}

/// Saved → Opinions (client 2026-10-03; the package README: "Saved items
/// belong in the existing Lokips save section"): the L.Topics and opinions
/// saved in Opinions. A tap opens the topic's thread, at the opinion.
struct SavedOpinionsList: View {
    @Environment(\.opinionsStore) private var store

    var body: some View {
        let topics = store.topics.filter { store.savedTopics.contains($0.id) }
        let opinions = store.opinions
            .filter { store.savedOpinions.contains($0.id) }
            .sorted { $0.createdAt > $1.createdAt }
        if topics.isEmpty && opinions.isEmpty {
            EmptyStateView(
                systemImage: "bookmark",
                title: "No saved opinions yet",
                message: "Save an L.Topic or an opinion with its bookmark in Opinions to keep it here."
            )
            .padding(.top, 40)
            Spacer()
        } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if !topics.isEmpty {
                        header("L.Topics")
                        ForEach(topics) { topic in topicRow(topic) }
                    }
                    if !opinions.isEmpty {
                        header("Opinions")
                        ForEach(opinions) { opinion in opinionRow(opinion) }
                    }
                }
            }
        }
    }

    private func header(_ title: String) -> some View {
        Text(title)
            .font(LokipsFont.sans(15, .bold))
            .foregroundStyle(.lokipsInk)
            .padding(.horizontal, 16)
            .padding(.top, 16)
            .padding(.bottom, 4)
            .accessibilityAddTraits(.isHeader)
    }

    private func open(_ topicId: String, _ opinionId: String? = nil) {
        var info: [String: String] = ["topicId": topicId]
        if let opinionId { info["opinionId"] = opinionId }
        NotificationCenter.default.post(name: .lokipsOpenOpinion, object: nil, userInfo: info)
    }

    private func topicRow(_ topic: Topic) -> some View {
        Button { open(topic.id) } label: {
            HStack(alignment: .top, spacing: 12) {
                TopicMark(name: topic.name, data: topic.logoData)
                VStack(alignment: .leading, spacing: 2) {
                    Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue).lineLimit(1)
                    Text(topic.description)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(LokipsColor.ink)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    Text("\(OpinionsFormat.count(topic.opinionCount)) opinions")
                        .font(.subheadline)
                        .foregroundStyle(LokipsColor.muted)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .overlay(alignment: .bottom) { LokipsColor.line.frame(height: 1) }
        .accessibilityIdentifier("saved-topic-\(topic.id)")
    }

    private func opinionRow(_ opinion: Opinion) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let topic = store.topic(id: opinion.topicId) {
                Button { open(topic.id, opinion.id) } label: {
                    Text(topic.name).font(.headline).foregroundStyle(LokipsColor.blue)
                }
                .buttonStyle(.plain)
            }
            OpinionCard(store: store, opinion: opinion)
            HStack {
                Spacer()
                Button("View in thread") { open(opinion.topicId, opinion.id) }
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(LokipsColor.ink)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .overlay(Capsule().stroke(LokipsColor.line))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .overlay(alignment: .bottom) { LokipsColor.line.frame(height: 1) }
        .accessibilityIdentifier("saved-opinion-\(opinion.id)")
    }
}
