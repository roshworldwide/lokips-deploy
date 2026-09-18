import SwiftUI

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
    func trackImpression(
        _ event: AnalyticsEvent,
        id: String,
        dwell: Duration = .seconds(1),
        _ properties: [String: AnalyticsValue] = [:]
    ) -> some View {
        modifier(ImpressionModifier(event: event, id: id, dwell: dwell, properties: properties))
    }
}
