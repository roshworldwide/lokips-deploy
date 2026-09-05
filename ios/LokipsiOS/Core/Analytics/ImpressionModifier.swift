import SwiftUI

/// Fires an impression event only after the view has been on screen for a
/// dwell period, and at most once per id per session.
///
/// The spec defines `post_viewed` as "Post enters viewport ≥ 1s". A plain
/// `onAppear` satisfies neither half: it fires the instant a cell is prepared
/// — including for rows flicked past in a fast scroll — and again every time
/// the list recycles that cell back into view. Both inflate the number, and
/// the spec calls double-firing a blocker in its own right.
///
/// Cancelling the dwell task on disappear is what enforces the "≥ 1s": scroll
/// past quickly and the event is never sent.
struct ImpressionModifier: ViewModifier {
    let event: AnalyticsEvent
    let id: String
    let dwell: Duration
    let properties: [String: AnalyticsValue]

    func body(content: Content) -> some View {
        content.task(id: id) {
            do { try await Task.sleep(for: dwell) } catch { return }
            guard !Task.isCancelled else { return }
            await Analytics.shared.trackOnce(event, key: id, properties)
        }
    }
}

extension View {
    /// Track an impression for `id` once it has been visible for `dwell`.
    func trackImpression(
        _ event: AnalyticsEvent,
        id: String,
        dwell: Duration = .seconds(1),
        _ properties: [String: AnalyticsValue] = [:]
    ) -> some View {
        modifier(ImpressionModifier(event: event, id: id, dwell: dwell, properties: properties))
    }
}
