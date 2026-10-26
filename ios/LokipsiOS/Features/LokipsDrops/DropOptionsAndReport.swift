import SwiftUI

/// The two sheets the Drops viewer's `···` opens: the options list (A3) and
/// the report flow (A4).
///
/// Both are **always dark**, whatever the phone is set to, because they open
/// over the dark viewer. That is scoped with `.environment(\.colorScheme,
/// .dark)` on each sheet and never `.preferredColorScheme`, which would also
/// darken the "Drop in" composer and the delete dialogs the viewer opens.

// MARK: - Palette

/// Used only by these two sheets (A8). `danger` is lighter than the app's
/// red so it passes contrast on `group`.
enum DropsSheetPalette {
    static let background = Color(hex: 0x111A2B)
    static let group = Color(hex: 0x1A2333)
    static let groupPressed = Color(hex: 0x222D40)
    static let divider = Color(hex: 0x263247)
    static let textPrimary = Color(hex: 0xF2F5F9)
    static let textSecondary = Color(hex: 0x9AA8BA)
    static let danger = Color(hex: 0xFF5C61)
    static let blue = Color(hex: 0x1565F0)
    static let success = Color(hex: 0x4C8DFF)
    static var successWash: Color { success.opacity(0.15) }
}

// MARK: - Shared rows

struct SheetGroup<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(spacing: 0) { content() }
            .background(DropsSheetPalette.group)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .padding(.horizontal, 16)
    }
}

struct SheetDivider: View {
    var inset: CGFloat = 52

    var body: some View {
        DropsSheetPalette.divider.frame(height: 1).padding(.leading, inset)
    }
}

struct SheetRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? DropsSheetPalette.groupPressed : .clear)
    }
}

struct SheetRow: View {
    let title: String
    let systemImage: String
    var destructive = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 0) {
                Image(systemName: systemImage)
                    .font(.system(size: 19))
                    .frame(width: 22, height: 22)
                    .padding(.leading, 16)
                    .accessibilityHidden(true)
                // 16 + 22 + 14 puts every label at 52.
                Text(title)
                    .font(.system(size: 17))
                    .padding(.leading, 14)
                Spacer(minLength: 8)
            }
            .foregroundStyle(destructive ? DropsSheetPalette.danger : DropsSheetPalette.textPrimary)
            .frame(maxWidth: .infinity, minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(SheetRowStyle())
    }
}

struct SheetPrimaryButton: View {
    let title: String
    var loading = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Text(title).font(.system(size: 17, weight: .semibold)).opacity(loading ? 0 : 1)
                if loading { ProgressView().tint(.white) }
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(DropsSheetPalette.blue, in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(PressFade())
        .disabled(!enabled || loading)
        .opacity(enabled ? 1 : 0.4)
        .accessibilityLabel(loading ? "Sending" : title)
    }
}

struct PressFade: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.85 : 1)
    }
}

// MARK: - The options sheet

enum DropOptionsAction {
    case viewProfile, follow, unfollow, cancelRequest, report, deleteDrop, deleteEvent

    /// The D1 property. Not the enum's own name: the event's values are
    /// fixed by the spec and shared with Android.
    var trackingName: String {
        switch self {
        case .viewProfile: return "view_profile"
        case .follow: return "follow"
        case .unfollow: return "unfollow"
        case .cancelRequest: return "cancel_request"
        case .report: return "report"
        case .deleteDrop: return "delete_drop"
        case .deleteEvent: return "delete_event"
        }
    }
}

/// What the sheet is open for. `segment` is nil on the empty event screen.
struct DropOptionsTarget: Identifiable {
    let id = UUID()
    let segment: DropSegment?
}

struct DropOptionsSheet: View {
    let segment: DropSegment?
    /// Someone else's drop: the identity row, View profile and Follow.
    let showsAuthorRows: Bool
    /// `drops_report_v1` is on.
    let showsReport: Bool
    let followState: FollowState
    let canDeleteDrop: Bool
    let canDeleteEvent: Bool
    let onAction: (DropOptionsAction) -> Void

    @State private var contentHeight: CGFloat = 240

    var body: some View {
        VStack(spacing: 12) {
            if showsAuthorRows, let segment {
                identity(segment)
                SheetGroup {
                    SheetRow(title: "View profile", systemImage: "person.crop.circle") {
                        onAction(.viewProfile)
                    }
                    SheetDivider()
                    followRow
                }
                if showsReport {
                    SheetGroup {
                        SheetRow(title: "Report drop", systemImage: "flag", destructive: true) {
                            onAction(.report)
                        }
                    }
                }
            }
            if canDeleteDrop || canDeleteEvent {
                SheetGroup {
                    if canDeleteDrop {
                        SheetRow(title: "Delete drop", systemImage: "trash", destructive: true) {
                            onAction(.deleteDrop)
                        }
                    }
                    if canDeleteDrop && canDeleteEvent { SheetDivider() }
                    if canDeleteEvent {
                        SheetRow(title: "Delete event", systemImage: "trash", destructive: true) {
                            onAction(.deleteEvent)
                        }
                    }
                }
            }
        }
        .padding(.top, 20)
        .padding(.bottom, 16)
        .fixedSize(horizontal: false, vertical: true)
        .background(
            GeometryReader { geo in
                Color.clear.preference(key: SheetHeightKey.self, value: geo.size.height)
            }
        )
        .onPreferenceChange(SheetHeightKey.self) { value in
            // The closure is @Sendable in the iOS 18 SDK; the view is
            // main-actor either way.
            MainActor.assumeIsolated { contentHeight = value }
        }
        .presentationDetents([.height(contentHeight)])
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(20)
        .presentationBackground(DropsSheetPalette.background)
        .environment(\.colorScheme, .dark)
    }

    private func identity(_ segment: DropSegment) -> some View {
        HStack(spacing: 12) {
            Group {
                if let url = segment.authorAvatarURL {
                    DropThumb(url: url)
                } else {
                    DropsSheetPalette.group.overlay(
                        Text(segment.authorName.prefix(1).uppercased())
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(DropsSheetPalette.textSecondary)
                    )
                }
            }
            .frame(width: 40, height: 40)
            .clipShape(Circle())
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                NameWithBadges(text: segment.authorName,
                               isVerified: segment.authorIsVerified,
                               plan: segment.authorPlan,
                               nameFont: .system(17, .semibold),
                               color: DropsSheetPalette.textPrimary)
                Text("@\(segment.authorHandle)")
                    .font(.system(size: 14))
                    .foregroundStyle(DropsSheetPalette.textSecondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .accessibilityElement(children: .combine)
    }

    /// The app already knows the relationship, so this never has to wait for
    /// the server — see `docs/drops-viewer-options.md` §2.
    @ViewBuilder
    private var followRow: some View {
        switch followState {
        case .notFollowing:
            SheetRow(title: "Follow", systemImage: "person.badge.plus") { onAction(.follow) }
        case .following:
            SheetRow(title: "Unfollow", systemImage: "person.badge.minus") { onAction(.unfollow) }
        case .requested:
            SheetRow(title: "Cancel follow request", systemImage: "person.badge.minus") {
                onAction(.cancelRequest)
            }
        }
    }
}

private struct SheetHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

// MARK: - The report flow

/// What the viewer needs once the flow closes: which segments to take out.
struct DropReportOutcome {
    var hidden: Set<String>
}

/// How far the flow got, for `drop_report_abandoned` (D1). Never the text.
struct DropReportProgress {
    var step = "reason"
    var hadDetails = false
}

/// Reason, details, confirmation (A4). One flow for account drops and event
/// drops alike.
struct DropReportFlow: View {
    let segment: DropSegment
    let eventId: String?
    let store: DropsStore
    /// Set once a report is sent; the viewer reads it when the sheet closes.
    @Binding var outcome: DropReportOutcome?
    @Binding var progress: DropReportProgress

    private enum DoneKind: Hashable { case new, already, gone }
    private enum Step: Hashable {
        case reasons
        case details(DropReportReason)
        case done(DropReportReason, DoneKind)
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var step: Step = .reasons
    @State private var details = ""
    @State private var sending = false
    @State private var errorText: String?
    @State private var askDiscard = false
    /// Made once and reused on every retry, so a retry is never a second
    /// report (C2).
    @State private var clientReportId = UUID()
    @AccessibilityFocusState private var titleFocused: Bool

    var body: some View {
        VStack(spacing: 0) {
            headerBar
            Group {
                switch step {
                case .reasons: reasons
                case .details(let reason): detailsStep(reason)
                case .done(let reason, let kind): done(reason, kind)
                }
            }
            .transition(reduceMotion
                        ? .opacity
                        : .asymmetric(insertion: .move(edge: .trailing),
                                      removal: .move(edge: .leading)))
        }
        .foregroundStyle(DropsSheetPalette.textPrimary)
        .presentationDetents([.large])
        .presentationCornerRadius(20)
        .presentationBackground(DropsSheetPalette.background)
        .interactiveDismissDisabled(blocksSwipe)
        .environment(\.colorScheme, .dark)
        .confirmationDialog("Discard this report?", isPresented: $askDiscard,
                            titleVisibility: .visible) {
            Button("Discard", role: .destructive) { dismiss() }
            Button("Keep editing", role: .cancel) {}
        }
        .onChange(of: step) { _, next in
            titleFocused = true
            switch next {
            case .reasons: progress.step = "reason"
            case .details: progress.step = "details"
            case .done: break
            }
        }
    }

    // MARK: The bar across the top

    private var isDone: Bool {
        if case .done = step { return true }
        return false
    }

    /// A swipe down must not throw away typed details, and must not
    /// interrupt a send.
    private var blocksSwipe: Bool {
        if sending { return true }
        if case .details = step, !details.isEmpty { return true }
        return false
    }

    private var headerBar: some View {
        ZStack {
            if !isDone {
                Text("Report").font(.system(size: 17, weight: .semibold))
            }
            HStack {
                if case .details = step {
                    Button { go(.reasons) } label: {
                        Image(systemName: "chevron.left")
                            .font(.system(size: 17, weight: .semibold))
                            .frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Back")
                    .disabled(sending)
                }
                Spacer()
                Button { close() } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 17, weight: .semibold))
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("Close")
                .disabled(sending)
            }
            .padding(.horizontal, 6)
        }
        .frame(height: 56)
        .buttonStyle(.plain)
    }

    private func close() {
        if case .details = step, !details.isEmpty { askDiscard = true } else { dismiss() }
    }

    private func go(_ next: Step) {
        withAnimation(reduceMotion ? .linear(duration: 0.15) : .easeInOut(duration: 0.25)) {
            step = next
        }
    }

    // MARK: Step 1 — the reason

    private var reasons: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Why are you reporting this drop?")
                    .font(.system(size: 22, weight: .bold))
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityFocused($titleFocused)
                Text("Your report is anonymous, except for copyright or trademark reports.")
                    .font(.system(size: 15))
                    .foregroundStyle(DropsSheetPalette.textSecondary)
                    .padding(.top, 6)
                VStack(spacing: 0) {
                    ForEach(DropReportReason.allCases) { reason in
                        Button { pick(reason) } label: {
                            HStack {
                                Text(reason.label).font(.system(size: 17))
                                Spacer(minLength: 8)
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 14, weight: .semibold))
                                    .foregroundStyle(DropsSheetPalette.textSecondary)
                                    .accessibilityHidden(true)
                            }
                            .padding(.horizontal, 16)
                            .frame(maxWidth: .infinity, minHeight: 52)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(SheetRowStyle())
                        if reason != DropReportReason.allCases.last { SheetDivider(inset: 16) }
                    }
                }
                .background(DropsSheetPalette.group)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .padding(.top, 20)
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
    }

    private func pick(_ reason: DropReportReason) {
        DropsTracking.reportReasonSelected(dropId: segment.id, reason: reason.rawValue)
        errorText = nil
        go(.details(reason))
    }

    // MARK: Step 2 — details and submit

    private func detailsStep(_ reason: DropReportReason) -> some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Text(reason.label)
                        .font(.system(size: 22, weight: .bold))
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityFocused($titleFocused)
                    Text(reason.hint)
                        .font(.system(size: 15))
                        .foregroundStyle(DropsSheetPalette.textSecondary)
                        .padding(.top, 6)
                    if let callout = reason.callout {
                        Text(callout)
                            .font(.system(size: 14))
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(DropsSheetPalette.group,
                                        in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .padding(.top, 16)
                    }
                    Text(reason.needsDetails ? "Tell us what's wrong" : "Add details (optional)")
                        .font(.system(size: 15, weight: .semibold))
                        .padding(.top, 20)
                    detailsField(reason)
                    counter
                    guidelinesLine
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 16)
            }
            .scrollDismissesKeyboard(.interactively)

            VStack(spacing: 8) {
                if let errorText {
                    Text(errorText)
                        .font(.system(size: 14))
                        .foregroundStyle(DropsSheetPalette.danger)
                        .multilineTextAlignment(.center)
                }
                SheetPrimaryButton(
                    title: "Submit report",
                    loading: sending,
                    enabled: DropReportRules.canSubmit(reason: reason, details: details)
                ) { submit(reason) }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 12)
        }
    }

    private func detailsField(_ reason: DropReportReason) -> some View {
        TextField(
            "",
            text: $details,
            prompt: Text("Anything that helps our team understand")
                .foregroundStyle(DropsSheetPalette.textSecondary),
            axis: .vertical
        )
        .font(.system(size: 16))
        .lineLimit(5...8)
        .tint(DropsSheetPalette.blue)
        .padding(12)
        .frame(maxWidth: .infinity, minHeight: 120, alignment: .topLeading)
        .background(DropsSheetPalette.group,
                    in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .padding(.top, 8)
        .disabled(sending)
        .accessibilityLabel(reason.needsDetails ? "Tell us what's wrong" : "Add details, optional")
        .onChange(of: details) { old, new in
            // Counted in code points, the same as Android and the server, so
            // text this field accepts is never refused for length.
            if new.codePointCount > DropReportRules.detailsMax {
                details = new.prefixCodePoints(DropReportRules.detailsMax)
            }
            announceCount(old: old.codePointCount,
                          new: min(new.codePointCount, DropReportRules.detailsMax))
            progress.hadDetails = !details.isEmpty
        }
    }

    @ViewBuilder
    private var counter: some View {
        if details.codePointCount >= DropReportRules.counterFrom {
            Text("\(details.codePointCount)/\(DropReportRules.detailsMax)")
                .font(.system(size: 12))
                .foregroundStyle(details.codePointCount >= DropReportRules.detailsMax
                                 ? DropsSheetPalette.danger : DropsSheetPalette.textSecondary)
                .frame(maxWidth: .infinity, alignment: .trailing)
                .padding(.top, 6)
        }
    }

    /// The app has a Community Guidelines page, so the name links to it.
    private var guidelinesLine: some View {
        Group {
            Text("Our safety team reviews reports against the ")
                + Text("Community Guidelines").underline()
                + Text(". You won't see this drop again.")
        }
        .font(.system(size: 14))
        .foregroundStyle(DropsSheetPalette.textSecondary)
        .padding(.top, 16)
        .onTapGesture {
            guard let url = URL(string: LegalLinks.guidelines) else { return }
            openURL(url)
        }
        .accessibilityHint("Opens the Community Guidelines")
    }

    private func announceCount(old: Int, new: Int) {
        for mark in [450, DropReportRules.detailsMax] where old < mark && new >= mark {
            AccessibilityNotification
                .Announcement("\(new) of \(DropReportRules.detailsMax) characters")
                .post()
        }
    }

    private func submit(_ reason: DropReportReason) {
        guard !sending, DropReportRules.canSubmit(reason: reason, details: details) else { return }
        sending = true
        errorText = nil
        let text = details.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            defer { sending = false }
            do {
                let result = try await store.report(
                    segment: segment, reason: reason,
                    details: text.isEmpty ? nil : text,
                    eventId: eventId, clientReportId: clientReportId
                )
                let hidden = result.hiddenSegmentIds.isEmpty ? [segment.id] : result.hiddenSegmentIds
                outcome = DropReportOutcome(hidden: Set(hidden))
                go(.done(reason, result.alreadyReported ? .already : .new))
            } catch DropReportError.notFound(let ids) {
                // Gone, but still take it out of the lists.
                outcome = DropReportOutcome(hidden: Set(ids.isEmpty ? [segment.id] : ids))
                go(.done(reason, .gone))
            } catch DropReportError.rateLimited {
                failed("rate_limited", "You've sent a lot of reports. Try again later.")
            } catch DropReportError.offline {
                failed("offline", "Couldn't send your report. Check your connection and try again.")
            } catch {
                failed("server", "Something went wrong. Try again.")
            }
        }
    }

    private func failed(_ code: String, _ message: String) {
        errorText = message
        DropsTracking.reportFailed(dropId: segment.id, error: code)
        AccessibilityNotification.Announcement(message).post()
    }

    // MARK: Step 3 — done

    private func done(_ reason: DropReportReason, _ kind: DoneKind) -> some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 0) {
                    if kind == .gone {
                        Text("This drop is no longer available.")
                            .font(.system(size: 22, weight: .bold))
                            .multilineTextAlignment(.center)
                            .accessibilityAddTraits(.isHeader)
                            .accessibilityFocused($titleFocused)
                    } else {
                        Circle()
                            .fill(DropsSheetPalette.successWash)
                            .frame(width: 64, height: 64)
                            .overlay(
                                Image(systemName: "checkmark")
                                    .font(.system(size: 28, weight: .semibold))
                                    .foregroundStyle(DropsSheetPalette.success)
                            )
                            .accessibilityHidden(true)
                        Text("Thanks for reporting")
                            .font(.system(size: 22, weight: .bold))
                            .padding(.top, 20)
                            .accessibilityAddTraits(.isHeader)
                            .accessibilityFocused($titleFocused)
                        Text(kind == .already
                             ? "You've already reported this drop. Our team is reviewing it."
                             : "We'll review this drop. You won't see it again.")
                            .font(.system(size: 15))
                            .foregroundStyle(DropsSheetPalette.textSecondary)
                            .multilineTextAlignment(.center)
                            .padding(.top, 8)
                        if reason.showsEmergencyLine {
                            Text("If someone is in immediate danger, contact local emergency services.")
                                .font(.system(size: 15))
                                .foregroundStyle(DropsSheetPalette.textSecondary)
                                .multilineTextAlignment(.center)
                                .padding(.top, 12)
                        }
                    }
                }
                .padding(.horizontal, 32)
                .padding(.top, 40)
                .frame(maxWidth: .infinity)
            }
            SheetPrimaryButton(title: "Done") { dismiss() }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
        }
    }
}
