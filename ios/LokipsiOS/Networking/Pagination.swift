import Foundation

struct Page<Item: Decodable>: Decodable {
    let items: [Item]
    let nextCursor: String?

}

@Observable
@MainActor
final class Paginator<Item: Identifiable & Sendable> {
    private(set) var items: [Item] = []
    private(set) var isLoading: Bool = false
    private(set) var isRefreshing: Bool = false
    private(set) var error: APIError?
    private(set) var hasMore: Bool = true

    private var cursor: String?
    private let loader: (String?) async throws -> (items: [Item], nextCursor: String?)
    private var inflight: Task<Void, Never>?

    init(loader: @escaping (String?) async throws -> (items: [Item], nextCursor: String?)) {
        self.loader = loader
    }

    func refresh() async {
        inflight?.cancel()
        isRefreshing = true
        error = nil
        let task = Task {
            do {
                let page = try await loader(nil)
                self.items = page.items
                self.cursor = page.nextCursor
                self.hasMore = page.nextCursor != nil
            } catch let e as APIError {
                self.error = e
            } catch {
                self.error = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
            }
            self.isRefreshing = false
        }
        inflight = task
        await task.value
    }

    func loadMoreIfNeeded(_ item: Item) async {
        guard hasMore, !isLoading, !isRefreshing else { return }
        guard let last = items.last, last.id == item.id else { return }
        isLoading = true
        do {
            let page = try await loader(cursor)
            self.items.append(contentsOf: page.items)
            self.cursor = page.nextCursor
            self.hasMore = page.nextCursor != nil
        } catch let e as APIError {
            self.error = e
        } catch {
            self.error = .server(statusCode: 0, message: error.localizedDescription, requestId: nil)
        }
        isLoading = false
    }
}
