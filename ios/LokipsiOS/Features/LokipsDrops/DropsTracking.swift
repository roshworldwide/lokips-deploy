import Foundation

/// D2 of `Lokips_Mentions_Previews_Ring_iOS.md`, in one place.
///
/// No handles, names, captions or message text ever ride on these — ids and
/// the listed flags only, as Tracking v3 requires.
enum DropsTracking {

    static func chipShown(dropId: String, target: String) {
        Task { await Analytics.shared.track(.dropTagChipShown, [
            "drop_id": .string(dropId),
            "target": .string(target),
        ]) }
    }

    static func mentionCardOpened(dropId: String, available: Bool) {
        Task { await Analytics.shared.track(.dropMentionCardOpened, [
            "drop_id": .string(dropId),
            "available": .bool(available),
        ]) }
    }

    static func reshareStarted(dropId: String) {
        Task { await Analytics.shared.track(.dropReshareStarted, [
            "drop_id": .string(dropId),
        ]) }
    }

    static func reshareDiscarded(dropId: String, edited: Bool) {
        Task { await Analytics.shared.track(.dropReshareDiscarded, [
            "drop_id": .string(dropId),
            "edited": .bool(edited),
        ]) }
    }

    /// `source` is `profile` for the ring's View drop, `message_card` for the
    /// card in Messages, and `notification` for a push.
    static func ringOpened(source: String) {
        Task { await Analytics.shared.track(.dropRingOpened, [
            "source": .string(source),
        ]) }
    }

    // MARK: The viewer's options and reports (D1)

    static func optionsOpened(dropId: String, inEvent: Bool, ownDrop: Bool) {
        Task { await Analytics.shared.track(.dropOptionsOpened, [
            "drop_id": .string(dropId),
            "in_event": .bool(inEvent),
            "own_drop": .bool(ownDrop),
        ]) }
    }

    static func optionsAction(dropId: String, action: String) {
        Task { await Analytics.shared.track(.dropOptionsAction, [
            "drop_id": .string(dropId),
            "action": .string(action),
        ]) }
    }

    static func reportStarted(dropId: String, inEvent: Bool) {
        Task { await Analytics.shared.track(.dropReportStarted, [
            "drop_id": .string(dropId),
            "in_event": .bool(inEvent),
        ]) }
    }

    static func reportReasonSelected(dropId: String, reason: String) {
        Task { await Analytics.shared.track(.dropReportReasonSelected, [
            "drop_id": .string(dropId),
            "reason": .string(reason),
        ]) }
    }

    /// `step` and `had_details` only — **never** what was typed.
    static func reportAbandoned(dropId: String, step: String, hadDetails: Bool) {
        Task { await Analytics.shared.track(.dropReportAbandoned, [
            "drop_id": .string(dropId),
            "step": .string(step),
            "had_details": .bool(hadDetails),
        ]) }
    }

    static func reportFailed(dropId: String, error: String) {
        Task { await Analytics.shared.track(.dropReportFailed, [
            "drop_id": .string(dropId),
            "error": .string(error),
        ]) }
    }

    static func photoViewed(isSelf: Bool, userId: String) {
        Task { await Analytics.shared.track(.profilePhotoViewed, [
            "self": .bool(isSelf),
            "viewed_user_id": .string(userId),
        ]) }
    }
}
