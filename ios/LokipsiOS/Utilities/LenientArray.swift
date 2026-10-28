import Foundation

/// Decodes an array element by element, keeping what decodes and skipping what
/// doesn't.
///
/// A conversation that stops loading because one message in it is a type this
/// build has never heard of is the worst possible failure for a chat: nothing
/// at all is shown, and nothing the user does fixes it. B1 of the composer
/// spec makes the rule explicit — decode each element on its own, skip only
/// that element, log it.
enum LenientArray<Element: Decodable> {

    /// The array under `key`, minus the elements that threw.
    static func decode<K: CodingKey>(
        from container: KeyedDecodingContainer<K>,
        forKey key: K,
        label: String
    ) throws -> [Element] {
        var unkeyed = try container.nestedUnkeyedContainer(forKey: key)
        var out: [Element] = []
        if let count = unkeyed.count { out.reserveCapacity(count) }
        while !unkeyed.isAtEnd {
            do {
                out.append(try unkeyed.decode(Element.self))
            } catch {
                // A throw leaves the cursor where it was, so the bad element
                // has to be consumed by hand — `Skipped` decodes anything and
                // keeps nothing — or the loop never advances. If even that
                // doesn't move it, stop rather than spin.
                let before = unkeyed.currentIndex
                _ = try? unkeyed.decode(Skipped.self)
                #if DEBUG
                print("[decode] skipped one \(label): \(error)")
                #endif
                if unkeyed.currentIndex == before { break }
            }
        }
        return out
    }

    /// Swallows one element of any shape.
    private struct Skipped: Decodable {
        init(from decoder: Decoder) throws {
            _ = try? decoder.singleValueContainer()
        }
    }
}
