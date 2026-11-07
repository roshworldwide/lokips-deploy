import Foundation
import SwiftUI

enum ReferInviteLink {
    /// "https://lokips.com/invite/gocha7k2" or "lokips://invite/gocha7k2" → "gocha7k2"
    static func code(from url: URL) -> String? {
        let parts = url.pathComponents.filter { $0 != "/" }
        let segments: [String]
        if url.scheme == "lokips", url.host == "invite" {
            segments = ["invite"] + parts
        } else if url.scheme == "https", url.host == "lokips.com" || url.host == "www.lokips.com" {
            segments = parts
        } else {
            return nil
        }
        guard segments.count == 2, segments[0] == "invite" else { return nil }
        let code = segments[1].lowercased()
        return code.range(of: "^[a-z0-9]{4,16}$", options: .regularExpression) != nil ? code : nil
    }

    /// What someone put in the sign-up field. The app only shows inviters their link, so people paste that, with or
    /// without "https://", or the whole shared message. Anything that isn't a link is taken as the code itself.
    static func code(fromTyped text: String) -> String {
        let last = text.split(whereSeparator: \.isWhitespace).last.map(String.init) ?? ""
        for candidate in [last, "https://\(last)"] {
            if let url = URL(string: candidate), let code = code(from: url) { return code }
        }
        return last.lowercased()
    }

    private static let pendingKey = "refer.pendingInviteCode"
    private static let invitedKey = "refer.showInvitedBy"
    private static let invitedOwnerKey = "refer.showInvitedBy.owner"

    /// Posted when a link sets a new pending code, so an open sign-up screen fills it in.
    static let pendingCodeChanged = Notification.Name("ReferInviteLink.pendingCodeChanged")

    /// The code to fill in on the sign-up screen. Just the code, never a token.
    static var pendingCode: String? {
        get { UserDefaults.standard.string(forKey: pendingKey) }
        set {
            UserDefaults.standard.set(newValue, forKey: pendingKey)
            NotificationCenter.default.post(name: pendingCodeChanged, object: nil)
        }
    }

    /// The account `invitedByToShow` is for: if its first lookup fails and someone else signs in, it isn't theirs.
    static var invitedByOwner: String? {
        get { UserDefaults.standard.string(forKey: invitedOwnerKey) }
        set { UserDefaults.standard.set(newValue, forKey: invitedOwnerKey) }
    }

    /// Set after sign-up with a code, cleared once the pop-up has shown.
    static var invitedByToShow: String? {
        get { UserDefaults.standard.string(forKey: invitedKey) }
        set { UserDefaults.standard.set(newValue, forKey: invitedKey) }
    }
}

struct ReferInvitedItem: Identifiable {
    let code: String
    let inviter: ReferInviter.Person
    var id: String { code }
}

struct ReferInvitedPopup: View {
    let inviter: ReferInviter.Person
    let follow: (_ inviter: ReferInviter.Person) async throws -> Void    // the app's existing follow call
    let track: (_ event: String, _ properties: [String: String]) -> Void
    let done: () -> Void

    @State private var following = false
    @State private var followFailed = false

    var body: some View {
        let first = inviter.firstName ?? inviter.name ?? inviter.handle
        ReferPopupCard(title: "\(first) invited you to Lokips",
                       description: "Follow \(first) to help them unlock their joining gift.",
                       close: finish) {
            VStack(spacing: 12) {
                UserAvatar(name: first, imageURL: inviter.avatarUrl?.absoluteString, size: 64)
                    .accessibilityHidden(true)

                if followFailed {
                    Text("Couldn't follow \(first). Try again.")
                        .referType(.small).foregroundStyle(ReferColor.muted).multilineTextAlignment(.center)
                }
                Button {
                    following = true
                    followFailed = false
                    Task {
                        // Stays open on a failure: this follow is what counts toward the inviter's gift, and
                        // nothing else in the app will ask for it again.
                        do {
                            try await follow(inviter)
                            track("refer_invited_follow", [:])
                            finish()
                        } catch {
                            following = false
                            followFailed = true
                        }
                    }
                } label: { Text("Follow \(first)") }
                .buttonStyle(ReferButtonStyle(kind: .filled, fullWidth: true))
                .disabled(following)

                Button("Not now", action: finish)
                    .buttonStyle(ReferButtonStyle(kind: .secondary, fullWidth: true))
            }
        }
    }

    private func finish() {
        ReferInviteLink.invitedByToShow = nil
        ReferInviteLink.invitedByOwner = nil
        referWithoutSlide(done)      // fades out instead of sliding down
    }
}
