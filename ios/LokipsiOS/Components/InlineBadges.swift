import SwiftUI
import UIKit

/// Badges rendered once per size and cached, so they can be concatenated
/// into a `Text` and wrap with the words around them (B4).
///
/// A notification reads "**Bapu Seth** liked your post" as one sentence, so
/// the badges have to live inside the line rather than beside it — and the
/// only thing `Text` will take inline is an image.
@MainActor
enum BadgeImages {
    private static var cache: [String: UIImage] = [:]

    static func image(_ key: String, size: CGFloat, scale: CGFloat,
                      @ViewBuilder _ view: () -> some View) -> UIImage {
        let cacheKey = "\(key)-\(size)-\(scale)"
        if let hit = cache[cacheKey] { return hit }
        let renderer = ImageRenderer(content: view().frame(width: size, height: size))
        renderer.scale = scale
        let image = renderer.uiImage ?? UIImage()
        cache[cacheKey] = image
        return image
    }

    /// Light and dark render the same badges, but Increase Contrast doesn't
    /// — so the cache is dropped when the trait changes rather than serving
    /// the wrong blue.
    static func clear() { cache.removeAll() }
}

/// A name with its badges inside a sentence. The caller appends the rest of
/// the line: `inlineName(…) + Text(" liked your post")`.
@MainActor
func inlineName(
    _ name: String,
    isVerified: Bool,
    plan: SubscriptionTier,
    userType: UserType = .individual,
    nameFont: NameFont,
    scale: CGFloat
) -> Text {
    let size = nameFont.badgeSize
    // Images sit on the baseline, so lift them to the middle of the capitals.
    let offset = nameFont.capHeight / 2 - size / 2
    var line = Text(name).font(nameFont.font)

    if isVerified {
        let image = BadgeImages.image("verified-\(userType.rawValue)", size: size, scale: scale) {
            VerifiedBadge(size: size, userType: userType)
        }
        line = line + Text(" ") + Text(Image(uiImage: image)).baselineOffset(offset)
    }
    if plan.showsBadge {
        let image = BadgeImages.image("plan-\(plan.rawValue)", size: size, scale: scale) {
            SubscriptionBadge(tier: plan, size: size)
        }
        line = line + Text(" ") + Text(Image(uiImage: image)).baselineOffset(offset)
    }
    return line
}

/// What VoiceOver reads for a name and its badges, in words — an image
/// attachment inside a `Text` carries no label of its own (A7).
func spokenName(_ name: String, isVerified: Bool, plan: SubscriptionTier) -> String {
    var parts = [name]
    if isVerified { parts.append("Verified") }
    if let plan = plan.planLabel { parts.append(plan) }
    return parts.joined(separator: ", ")
}
