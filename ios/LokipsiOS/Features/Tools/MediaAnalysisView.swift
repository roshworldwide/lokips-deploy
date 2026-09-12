import SwiftUI

// MARK: - Result

/// The Insight / Guidance / Tools guide for an uploaded image or video.
///
/// Same visual language as the text-search `StructuredInsightBlock` (sparkles
/// header, blue-tinted insight card, numbered guidance, the shared
/// `AIToolCard` grid) so a media result reads as a Web Network result, not a
/// different feature — which is exactly the spec's intent in returning the
/// same payload shape.
struct MediaAnalysisResultView: View {
    let result: MediaAnalysisResult
    let kind: MediaKind
    @Binding var path: NavigationPath

    private var tools: [Tool] {
        // Dedupe on id (a repeated id in a ForEach traps) and hold the
        // server's own cap of 12, so a server bug can't render a wall.
        var seen = Set<String>()
        return Array(result.tools.compactMap { t -> Tool? in
            guard seen.insert(t.id).inserted else { return nil }
            return Tool.fromMediaAnalysis(t)
        }.prefix(12))
    }

    /// The Grok-only fallback (spec: OpenAI missing or failed twice) ships
    /// "a note that the full guide is temporarily unavailable" — the field
    /// it travels in isn't named. `note` is the client's best reading; if the
    /// server uses another key the signature is still unmistakable (a
    /// success with no guidance), and the user is told either way.
    private var degradationNote: String? {
        if let note = result.note, !note.isEmpty { return note }
        if result.guidance.isEmpty, !result.aiInsight.isEmpty {
            return "The full step-by-step guide is temporarily unavailable. Here's what we could tell from your \(kind == .video ? "video" : "image") — try again later for the guide."
        }
        return nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Degraded-mode note (Grok-only fallback). Shown first so an
                // empty guidance list below reads as "temporarily unavailable"
                // rather than "this video has no steps".
                if let note = degradationNote {
                    noticeRow(icon: "exclamationmark.triangle.fill", text: note, tint: Color(hex: 0xF5A623))
                }

                insightCard

                if let check = result.difficultyRealityCheck {
                    realityCheckCard(check)
                }

                if !result.guidance.isEmpty {
                    guidanceCard
                }

                if let start = result.beginnerFriendlyStartingPoint, !start.isEmpty {
                    noticeRow(icon: "figure.walk", text: start, tint: .lokipsSuccess)
                }

                if !tools.isEmpty {
                    Text("🔧 Tools on Lokips")
                        .font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)],
                              alignment: .leading, spacing: 10) {
                        ForEach(tools) { tool in
                            // Ids are real tools-table rows, so the normal
                            // detail route works. The payload carries no
                            // counts or publisher, so the card hides its
                            // stats row rather than show zeros for a tool
                            // that has hundreds of likes on its own page.
                            AIToolCard(tool: tool, showsStats: false, onOpen: { path.append(MoreRoute.tool(tool.id)) })
                        }
                    }
                }

                if let usage = result.usageRemaining {
                    usageFooter(usage)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
        }
    }

    // MARK: Pieces

    private var insightCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "sparkles").font(.system(size: 14)).foregroundStyle(Color.lokipsBlue)
                Text(kind == .video ? "About this video" : "About this image")
                    .font(LokipsFont.sans(13, .semibold)).foregroundStyle(Color.lokipsBlue)
            }
            Text(result.aiInsight)
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsBlue.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func realityCheckCard(_ c: DifficultyRealityCheck) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Text("Reality check").font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsMuted)
                Spacer()
                if !c.level.isEmpty { chip(c.level.capitalized, tint: levelTint(c.level)) }
                chip(c.beginnerFriendly ? "Beginner friendly" : "Some experience needed",
                     tint: c.beginnerFriendly ? .lokipsSuccess : .lokipsMuted)
            }
            if !c.timeEstimate.isEmpty { metaLine("⏱", c.timeEstimate) }
            if !c.budgetEstimate.isEmpty { metaLine("💰", c.budgetEstimate) }
            if let note = c.note, !note.isEmpty {
                Text(note).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private var guidanceCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("How to make something like this")
                .font(LokipsFont.sans(15, .bold)).foregroundStyle(.lokipsInk)
            ForEach(result.guidanceByPhase, id: \.phase) { group in
                VStack(alignment: .leading, spacing: 8) {
                    Text(group.phase.uppercased())
                        .font(LokipsFont.sans(11, .bold)).foregroundStyle(.lokipsMuted)
                        .kerning(0.6)
                    ForEach(group.steps) { s in
                        HStack(alignment: .top, spacing: 10) {
                            Text("\(s.step)")
                                .font(LokipsFont.sans(12, .bold)).foregroundStyle(.white)
                                .frame(width: 22, height: 22)
                                .background(Color.lokipsBlue).clipShape(Circle())
                            VStack(alignment: .leading, spacing: 3) {
                                Text(s.title).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                                if !s.description.isEmpty {
                                    Text(s.description).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                                // Steps name a category, never a tool — the
                                // real tools are matched separately below.
                                if !s.category.isEmpty { chip(s.category, tint: .lokipsMuted) }
                            }
                        }
                    }
                }
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private func usageFooter(_ u: MediaUsageRemaining) -> some View {
        Text("\(u.images) image and \(u.videos) video analyses left this month.")
            .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            .frame(maxWidth: .infinity, alignment: .center)
            .padding(.top, 4)
    }

    private func noticeRow(icon: String, text: String, tint: Color) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: icon).font(.system(size: 15)).foregroundStyle(tint)
            Text(text).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tint.opacity(0.10))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func metaLine(_ emoji: String, _ text: String) -> some View {
        HStack(spacing: 6) {
            Text(emoji).font(.system(size: 13))
            Text(text).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
        }
    }

    private func chip(_ text: String, tint: Color) -> some View {
        Text(text).font(LokipsFont.sans(11, .semibold)).foregroundStyle(tint)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(tint.opacity(0.12)).clipShape(Capsule())
    }

    private func levelTint(_ level: String) -> Color {
        switch level.lowercased() {
        case "beginner":     return .lokipsSuccess
        case "intermediate": return Color(hex: 0xF5A623)
        case "advanced", "expert": return .lokipsError
        default:             return .lokipsMuted
        }
    }
}

// MARK: - In progress

/// Upload and analysis both take real time — a video can sit at "analyzing"
/// for over a minute while the server samples frames and runs two models.
/// Saying which stage we're in is the difference between "working" and
/// "hung".
struct MediaAnalysisProgressView: View {
    enum Stage { case uploading, analyzing }
    let stage: Stage
    let kind: MediaKind

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "sparkles")
                .font(.system(size: 28)).foregroundStyle(Color.lokipsBlue)
                .symbolEffect(.variableColor.iterative)
            Text(label)
                .font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.center)
            if stage == .analyzing && kind == .video {
                Text("Videos take a little longer — we look at several moments across the clip.")
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    .multilineTextAlignment(.center)
            }
            ProgressView().padding(.top, 4)
        }
        .padding(32)
        .frame(maxWidth: .infinity)
    }

    private var label: String {
        switch stage {
        case .uploading: return kind == .video ? "Uploading your video…" : "Uploading your image…"
        case .analyzing: return kind == .video ? "Watching your video and writing a guide…" : "Reading your image and writing a guide…"
        }
    }
}

// MARK: - Failure

/// A failed analysis. The message is the server's, verbatim — every one of
/// them was written to be shown to the user as-is — and the action beside it
/// is whatever can actually help (see `MediaFailure`):
///
///   403 plan limit  → Upgrade (the spec: "sits next to an Upgrade button"),
///                     plus Try again for once the upgrade is done
///   retryable       → Try again
///   anything else   → Attach another (the same file cannot pass)
struct MediaAnalysisErrorView: View {
    let failure: MediaFailure
    /// false on the top tier, which has no plan to upgrade to.
    var canUpgrade: Bool = true
    let onRetry: () -> Void
    let onReattach: () -> Void
    let onUpgrade: () -> Void

    private var isPlanLimit: Bool { failure.action == .upgrade }

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: isPlanLimit ? "lock.fill" : "exclamationmark.triangle.fill")
                .font(.system(size: 28))
                .foregroundStyle(isPlanLimit ? Color(hex: 0xF5A623) : .lokipsError)
            Text(failure.message)
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            switch failure.action {
            case .upgrade:
                if canUpgrade {
                    VStack(spacing: 10) {
                        primaryButton("Upgrade", action: onUpgrade)
                        HStack(spacing: 10) {
                            // For after the upgrade: the file is still here.
                            secondaryButton("Try again", action: onRetry)
                            secondaryButton("Not now", action: onReattach)
                        }
                    }
                } else {
                    // Top tier: nothing to upgrade to and nothing a retry can
                    // change until the month rolls over.
                    primaryButton("OK", action: onReattach)
                }
            case .retry:
                HStack(spacing: 10) {
                    primaryButton("Try again", action: onRetry)
                    secondaryButton("Attach another", action: onReattach)
                }
            case .reattach:
                primaryButton("Attach another", action: onReattach)
            }
        }
        .padding(28)
        .frame(maxWidth: .infinity)
    }

    private func primaryButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(LokipsFont.sans(15, .bold)).foregroundStyle(.white)
                .padding(.horizontal, 22).padding(.vertical, 12)
                .background(Color.lokipsBlue).clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func secondaryButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                .padding(.horizontal, 18).padding(.vertical, 12)
                .overlay(Capsule().stroke(Color.lokipsBorder, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Attachment

/// The file that is (or was just) being analysed: the bytes that go up, the
/// extension the server keys on, and a small preview for the chip.
struct AttachedMedia {
    let data: Data
    let ext: String
    let kind: MediaKind
    let thumbnail: UIImage?
}

/// "This is what you attached" — sits above every stage of a media search.
/// Its ✕ removes the attachment, which is also how a typed question goes
/// back to being a text search. The 24-hour line is the spec's storage
/// rule, stated where the user can see it.
struct MediaAttachmentChip: View {
    let media: AttachedMedia
    let onRemove: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            preview
                .frame(width: 44, height: 44)
                .clipShape(RoundedRectangle(cornerRadius: 8))
                // On the clipped 44pt square, not the unclipped scaledToFill
                // image — otherwise a landscape frame pushes the badge out
                // of view.
                .overlay(alignment: .bottomTrailing) {
                    if media.kind == .video, media.thumbnail != nil {
                        Image(systemName: "play.fill")
                            .font(.system(size: 10)).foregroundStyle(.white)
                            .padding(3).background(Color.black.opacity(0.55)).clipShape(Circle())
                            .padding(2)
                    }
                }
            VStack(alignment: .leading, spacing: 2) {
                Text(media.kind == .video ? "Video attached" : "Image attached")
                    .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                Text("\(Self.size(media.data.count)) · deleted from our servers after 24 hours")
                    .font(LokipsFont.sans(11)).foregroundStyle(.lokipsMuted)
                    .lineLimit(2)
            }
            Spacer(minLength: 4)
            Button(action: onRemove) {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 20)).foregroundStyle(.lokipsMuted)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Remove attachment")
        }
        .padding(8)
        .background(Color.lokipsHover)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    @ViewBuilder
    private var preview: some View {
        if let image = media.thumbnail {
            Image(uiImage: image).resizable().scaledToFill()
        } else {
            ZStack {
                Color.lokipsBorder.opacity(0.5)
                Image(systemName: media.kind == .video ? "film" : "photo")
                    .font(.system(size: 18)).foregroundStyle(.lokipsMuted)
            }
        }
    }

    static func size(_ bytes: Int) -> String {
        let mb = Double(bytes) / (1024 * 1024)
        if mb >= 1 { return String(format: "%.1f MB", mb) }
        return "\(max(1, bytes / 1024)) KB"
    }
}
