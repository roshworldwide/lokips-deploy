import Foundation

/// Many list endpoints return `{ items: [...], nextCursor: string | null }`.
/// `Page<T>` is the Swift parallel. Use it directly in service signatures:
///   `func feed(cursor: String?, limit: Int) async throws -> Page<Post>`
struct Page<Item: Decodable>: Decodable {
    let items: [Item]
    let nextCursor: String?

    /// Some backend responses key the list differently per resource
    /// (`{ posts: [], nextCursor }`, `{ replies: [], nextCursor }`, …).
    /// Services do the rename when constructing their `Page`. Decoding here
    /// is intentionally flexible — pass the right keys via custom decoding
    /// on the wrapper.
}

/// Convenience: a paginator that holds the running state for a single list
/// view. Use as `@State private var pager = Paginator<Post>(loader: ...)`.
/// View calls `await pager.loadMoreIfNeeded(currentItem)` on each cell's
/// onAppear and `await pager.refresh()` for pull-to-refresh.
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
