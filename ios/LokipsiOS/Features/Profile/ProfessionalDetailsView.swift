import SwiftUI
import UniformTypeIdentifiers

/// Structured "Professional Details" editor — port of the web
/// `ProfessionalDetailsSection.tsx`, backed by `/professional/*`.
///
/// Resume-first: upload a PDF once and the backend AI-parses it into
/// structured data (experience, education, skills, certifications…), which is
/// returned for REVIEW — the parsed data pre-fills the form but is never
/// auto-saved; the user must press Save (PUT replaces the whole document).
struct ProfessionalDetailsView: View {
    @Environment(\.authStore) private var authStore

    private static let maxResumeMB = 10

    @State private var data = ProfessionalData()
    @State private var resumeName: String?
    @State private var parsingAvailable = true
    @State private var loading = true
    @State private var parsing = false
    @State private var saving = false
    @State private var notice: String?
    @State private var showFileImporter = false

    // Open to Work / Hiring live on the user row (web: the parent owns them),
    // so they PATCH the profile immediately rather than riding the PUT.
    @State private var openToWork = false
    @State private var isHiring = false

    private let service = ProfessionalService()

    var body: some View {
        ScrollView {
            if loading {
                ProgressView().padding(40).frame(maxWidth: .infinity)
            } else {
                VStack(alignment: .leading, spacing: 24) {
                    resumeSection
                    togglesSection
                    headlineSection
                    experiencesSection
                    educationSection
                    skillsSection
                    certificationsSection
                    achievementsSection
                    linksSection
                    saveButton
                }
                .padding(20)
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Professional Details")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.pdf]) { result in
            if case .success(let url) = result {
                Task { await handleFile(url) }
            }
        }
    }

    // MARK: - Resume upload

    private var resumeSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "sparkles").font(.system(size: 15)).foregroundStyle(.lokipsBlue)
                Text("Upload Resume").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            }
            Text("Upload a PDF and we'll fill in everything below automatically. You can edit any field afterwards.")
                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)

            if let resumeName {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 10) {
                        Image(systemName: "doc.text").font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                        Text(resumeName)
                            .font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
                            .lineLimit(1).truncationMode(.middle)
                    }
                    HStack(spacing: 8) {
                        outlineButton("Re-upload") { showFileImporter = true }
                        if parsingAvailable {
                            outlineButton(parsing ? "Parsing…" : "Parse again") { Task { await reparse() } }
                        }
                        Button { Task { await removeResume() } } label: {
                            Text("Remove")
                                .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsError)
                                .padding(.horizontal, 12).padding(.vertical, 7)
                        }
                        .buttonStyle(.plain)
                        .disabled(parsing)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                .padding(.top, 4)
            } else {
                VStack(spacing: 10) {
                    Image(systemName: "square.and.arrow.up")
                        .font(.system(size: 28)).foregroundStyle(.lokipsMuted)
                    Text("Upload your resume")
                        .font(LokipsFont.sans(15, .medium)).foregroundStyle(.lokipsInk)
                    Text("PDF only, up to \(Self.maxResumeMB) MB")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                    Button { showFileImporter = true } label: {
                        HStack(spacing: 8) {
                            if parsing { ProgressView().tint(.white).scaleEffect(0.8) }
                            Text(parsing ? "Reading your resume…" : "Choose File")
                                .font(LokipsFont.sans(14, .bold))
                        }
                        .foregroundStyle(.white)
                        .padding(.horizontal, 20).padding(.vertical, 9)
                        .background(Color.lokipsBlue).clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(parsing)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 32)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Color.lokipsBorder, style: StrokeStyle(lineWidth: 2, dash: [6]))
                )
                .padding(.top, 4)
            }

            if parsing {
                HStack(spacing: 8) {
                    ProgressView().scaleEffect(0.8)
                    Text("Reading your resume and filling in the fields…")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                }
                .padding(.top, 4)
            }
            if let notice, !parsing {
                Text(notice)
                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsBlue)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.lokipsBlue.opacity(0.10))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .padding(.top, 4)
            }
        }
    }

    private func outlineButton(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                .padding(.horizontal, 12).padding(.vertical, 7)
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(parsing)
    }

    // MARK: - Availability toggles

    private var togglesSection: some View {
        VStack(spacing: 8) {
            Toggle(isOn: Binding(
                get: { openToWork },
                set: { v in
                    openToWork = v
                    Task { await authStore.updateProfile(UpdateProfilePayload(openToWork: v)) }
                }
            )) {
                Text("Open to Work").font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
            }
            .tint(.lokipsSuccess)
            Toggle(isOn: Binding(
                get: { isHiring },
                set: { v in
                    isHiring = v
                    Task { await authStore.updateProfile(UpdateProfilePayload(isHiring: v)) }
                }
            )) {
                Text("Hiring").font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
            }
            .tint(Color(hex: 0x7C3AED))
        }
    }

    // MARK: - Headline

    private var headlineSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            labeled("Current Role") {
                TextField("Senior Product Designer", text: $data.currentRole)
                    .textFieldStyle(LokipsTextFieldStyle())
            }
            labeled("Current Company") {
                TextField("Acme Inc.", text: $data.currentCompany)
                    .textFieldStyle(LokipsTextFieldStyle())
            }
            labeled("Industry") {
                TextField("Software", text: $data.industry)
                    .textFieldStyle(LokipsTextFieldStyle())
            }
            labeled("Years of Experience") {
                TextField("5", text: $data.yearsOfExperience)
                    .textFieldStyle(LokipsTextFieldStyle())
            }
            labeled("Professional Summary") {
                TextField("A sentence or two about what you do.", text: $data.summary, axis: .vertical)
                    .lineLimit(3...6)
                    .textFieldStyle(LokipsTextFieldStyle())
            }
        }
    }

    // MARK: - Experience

    private var experiencesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Work Experience") {
                data.experiences.append(ProfessionalExperience())
            }
            ForEach(data.experiences.indices, id: \.self) { i in
                EntryCard(
                    title: cardTitle([data.experiences[i].title, data.experiences[i].company], fallback: "Experience \(i + 1)"),
                    onRemove: { data.experiences.remove(at: i) }
                ) {
                    TextField("Job title", text: $data.experiences[i].title)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Company", text: $data.experiences[i].company)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Start (e.g. Jan 2022)", text: $data.experiences[i].startDate)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("End (or Present)", text: $data.experiences[i].endDate)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Location (optional)", text: $data.experiences[i].location)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Responsibilities — one per line", text: linesBinding($data.experiences[i].description), axis: .vertical)
                        .lineLimit(3...8)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Key achievements / impact — one per line", text: linesBinding($data.experiences[i].achievements), axis: .vertical)
                        .lineLimit(2...6)
                        .textFieldStyle(LokipsTextFieldStyle())
                }
            }
        }
    }

    // MARK: - Education

    private var educationSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Education") {
                data.education.append(ProfessionalEducation())
            }
            ForEach(data.education.indices, id: \.self) { i in
                EntryCard(
                    title: cardTitle([data.education[i].institution], fallback: "Education \(i + 1)"),
                    onRemove: { data.education.remove(at: i) }
                ) {
                    TextField("School / University", text: $data.education[i].institution)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Degree", text: $data.education[i].degree)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Field of study", text: $data.education[i].fieldOfStudy)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("CGPA / % (optional)", text: $data.education[i].grade)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Start year", text: $data.education[i].startYear)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("End year", text: $data.education[i].endYear)
                        .textFieldStyle(LokipsTextFieldStyle())
                }
            }
        }
    }

    // MARK: - Skills

    private var skillsSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Skills").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            ProfessionalSkillsInput(skills: $data.skills)
        }
    }

    // MARK: - Certifications

    private var certificationsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Certifications") {
                data.certifications.append(ProfessionalCertification())
            }
            ForEach(data.certifications.indices, id: \.self) { i in
                EntryCard(
                    title: cardTitle([data.certifications[i].name], fallback: "Certification \(i + 1)"),
                    onRemove: { data.certifications.remove(at: i) }
                ) {
                    TextField("Name", text: $data.certifications[i].name)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Issuer", text: $data.certifications[i].issuer)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Year", text: $data.certifications[i].year)
                        .textFieldStyle(LokipsTextFieldStyle())
                }
            }
        }
    }

    // MARK: - Achievements + links

    private var achievementsSection: some View {
        labeled("Achievements / Awards — one per line") {
            TextField("", text: linesBinding($data.achievements), axis: .vertical)
                .lineLimit(3...8)
                .textFieldStyle(LokipsTextFieldStyle())
        }
    }

    private var linksSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            labeled("Portfolio / Website") {
                TextField("https://", text: $data.portfolioUrl)
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())
            }
            labeled("LinkedIn") {
                TextField("https://linkedin.com/in/…", text: $data.linkedinUrl)
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())
            }
            labeled("GitHub") {
                TextField("https://github.com/…", text: $data.githubUrl)
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .textFieldStyle(LokipsTextFieldStyle())
            }
        }
    }

    private var saveButton: some View {
        HStack {
            Spacer()
            Button { Task { await save() } } label: {
                HStack(spacing: 8) {
                    if saving { ProgressView().tint(.white).scaleEffect(0.8) }
                    Text(saving ? "Saving…" : "Save professional details")
                        .font(LokipsFont.sans(14, .bold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 20).padding(.vertical, 10)
                .background(Color.lokipsBlue).clipShape(Capsule())
            }
            .buttonStyle(.plain)
            .disabled(saving)
        }
        .padding(.top, 8)
    }

    // MARK: - Small helpers

    private func sectionHeader(_ title: String, onAdd: @escaping () -> Void) -> some View {
        HStack {
            Text(title).font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            Spacer()
            Button(action: onAdd) {
                Label("Add", systemImage: "plus")
                    .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.lokipsBorder, lineWidth: 1))
            }
            .buttonStyle(.plain)
        }
    }

    private func labeled(_ label: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
            content()
        }
    }

    private func cardTitle(_ candidates: [String], fallback: String) -> String {
        candidates.first { !$0.trimmingCharacters(in: .whitespaces).isEmpty } ?? fallback
    }

    /// Multi-line array field <-> raw text. Lines are kept verbatim while
    /// typing (so newlines aren't eaten) and normalized (trim + drop blanks)
    /// in `save()` — the web splits eagerly, which fights the keyboard.
    private func linesBinding(_ array: Binding<[String]>) -> Binding<String> {
        Binding(
            get: { array.wrappedValue.joined(separator: "\n") },
            set: { array.wrappedValue = $0.components(separatedBy: "\n") }
        )
    }

    private static func splitLines(_ lines: [String]) -> [String] {
        lines.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    // MARK: - Data

    private func load() async {
        guard loading else { return }
        do {
            let r = try await service.me()
            data = r.data
            resumeName = r.resumeName
            parsingAvailable = r.parsingAvailable
        } catch {
            // first-time users simply have nothing yet
        }
        openToWork = authStore.user?.openToWork ?? false
        isHiring = authStore.user?.isHiring ?? false
        loading = false
    }

    private func handleFile(_ url: URL) async {
        let secured = url.startAccessingSecurityScopedResource()
        defer { if secured { url.stopAccessingSecurityScopedResource() } }
        guard url.pathExtension.lowercased() == "pdf" else {
            ToastCenter.shared.show("Please upload your resume as a PDF.",
                                    systemImage: "doc.text", tint: .red)
            return
        }
        guard let fileData = try? Data(contentsOf: url) else {
            ToastCenter.shared.show("Couldn't read that file.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
            return
        }
        guard fileData.count <= Self.maxResumeMB * 1024 * 1024 else {
            ToastCenter.shared.show("Resumes must be under \(Self.maxResumeMB) MB.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
            return
        }
        parsing = true
        notice = nil
        defer { parsing = false }
        do {
            let res = try await service.uploadResume(pdfData: fileData, filename: url.lastPathComponent)
            resumeName = res.resumeName ?? url.lastPathComponent
            if res.parsed, let parsed = res.data {
                // Merge: never blank out something the user already typed.
                // Shown for REVIEW only — nothing is saved until Save.
                data = Self.mergeParsed(prev: data, parsed: parsed)
            }
            notice = res.message
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Resume upload failed",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Resume upload failed",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func reparse() async {
        parsing = true
        notice = nil
        defer { parsing = false }
        do {
            let res = try await service.reparseResume()
            if res.parsed, let parsed = res.data {
                data = Self.mergeParsed(prev: data, parsed: parsed)
            }
            notice = res.message
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Could not re-parse",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Could not re-parse",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func removeResume() async {
        do {
            try await service.deleteResume()
            resumeName = nil
            notice = nil
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't remove the resume.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't remove the resume.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        // Normalize the line-based arrays before the PUT (web `splitLines`).
        var payload = data
        payload.achievements = Self.splitLines(payload.achievements)
        payload.experiences = payload.experiences.map { exp in
            var e = exp
            e.description = Self.splitLines(e.description)
            e.achievements = Self.splitLines(e.achievements)
            return e
        }
        do {
            let saved = try await service.save(payload)
            data = saved
            ToastCenter.shared.show("Professional details saved",
                                    systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't save professional details.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Couldn't save professional details.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    /// Merge AI output over what's on screen WITHOUT destroying manual edits:
    /// scalars only fill blanks; lists are replaced only when currently empty.
    static func mergeParsed(prev: ProfessionalData, parsed: ProfessionalData) -> ProfessionalData {
        func pick(_ a: String, _ b: String) -> String {
            a.trimmingCharacters(in: .whitespaces).isEmpty ? b : a
        }
        var out = ProfessionalData()
        out.currentRole = pick(prev.currentRole, parsed.currentRole)
        out.currentCompany = pick(prev.currentCompany, parsed.currentCompany)
        out.industry = pick(prev.industry, parsed.industry)
        out.yearsOfExperience = pick(prev.yearsOfExperience, parsed.yearsOfExperience)
        out.summary = pick(prev.summary, parsed.summary)
        out.experiences = prev.experiences.isEmpty ? parsed.experiences : prev.experiences
        out.education = prev.education.isEmpty ? parsed.education : prev.education
        out.skills = prev.skills.isEmpty ? parsed.skills : prev.skills
        out.certifications = prev.certifications.isEmpty ? parsed.certifications : prev.certifications
        out.achievements = prev.achievements.isEmpty ? parsed.achievements : prev.achievements
        out.portfolioUrl = pick(prev.portfolioUrl, parsed.portfolioUrl)
        out.linkedinUrl = pick(prev.linkedinUrl, parsed.linkedinUrl)
        out.githubUrl = pick(prev.githubUrl, parsed.githubUrl)
        return out
    }
}

// MARK: - Entry card

/// A titled card wrapper used for each experience / education / certification
/// entry (web `EntryCard`).
private struct EntryCard<Content: View>: View {
    let title: String
    let onRemove: () -> Void
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(title).font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                Spacer()
                Button(action: onRemove) {
                    Image(systemName: "trash")
                        .font(.system(size: 14)).foregroundStyle(.lokipsMuted)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Remove \(title)")
            }
            content
        }
        .padding(16)
        .background(Color.lokipsHover.opacity(0.2))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
    }
}

// MARK: - Skills tag input

/// Comma/return-driven tag input with autocomplete over `SkillSuggestions`
/// (port of web `SkillsInput`). Free text is still accepted — the catalog only
/// speeds up the common cases.
private struct ProfessionalSkillsInput: View {
    @Binding var skills: [String]
    @State private var draft = ""

    /// Web's filter: case-insensitive contains, minus what's already added,
    /// capped at 8, and only once the trimmed draft is non-empty.
    private var suggestions: [String] {
        SkillSuggestions.matches(for: draft, excluding: skills)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !skills.isEmpty {
                FlowLayout(spacing: 8) {
                    ForEach(skills, id: \.self) { skill in
                        HStack(spacing: 4) {
                            Text(skill).font(LokipsFont.sans(13))
                            Button {
                                skills.removeAll { $0 == skill }
                            } label: {
                                Image(systemName: "xmark").font(.system(size: 9, weight: .bold))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Remove \(skill)")
                        }
                        .foregroundStyle(.lokipsBlue)
                        .padding(.horizontal, 12).padding(.vertical, 5)
                        .background(Color.lokipsBlue.opacity(0.10))
                        .clipShape(Capsule())
                    }
                }
            }
            TextField("Type a skill and press Enter…", text: $draft)
                .textFieldStyle(LokipsTextFieldStyle())
                .onSubmit { add(draft) }
                .onChange(of: draft) { _, v in
                    if v.contains(",") {
                        add(v.replacingOccurrences(of: ",", with: ""))
                    }
                }
            // Web floats these in an absolutely-positioned dropdown; inside a
            // scrolling form an inline list is the right iOS treatment.
            if !suggestions.isEmpty {
                VStack(spacing: 0) {
                    ForEach(suggestions, id: \.self) { s in
                        Button { add(s) } label: {
                            Text(s)
                                .font(LokipsFont.sans(14))
                                .foregroundStyle(.lokipsInk)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 12).padding(.vertical, 8)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        if s != suggestions.last {
                            Divider().overlay(Color.lokipsBorder)
                        }
                    }
                }
                .background(Color.lokipsBackground)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
            }
        }
    }

    private func add(_ value: String) {
        let v = value.trimmingCharacters(in: .whitespaces)
        draft = ""
        guard !v.isEmpty else { return }
        guard !skills.contains(where: { $0.lowercased() == v.lowercased() }) else { return }
        skills.append(v)
    }
}

// MARK: - Read-only variant

/// Read-only rendering of another user's professional details
/// (`ProfessionalService.byUsername`) — embedded in `ProfileView`'s
/// individual "Professional Details" section. Only non-empty groups render.
struct ProfessionalDetailsReadOnlyContent: View {
    let data: ProfessionalData

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !data.yearsOfExperience.isEmpty {
                labeledValue("Years of Experience", data.yearsOfExperience)
            }
            if !data.summary.isEmpty {
                labeledValue("Summary", data.summary)
            }
            if !data.experiences.isEmpty {
                group("Work Experience") {
                    ForEach(data.experiences.indices, id: \.self) { i in
                        let exp = data.experiences[i]
                        VStack(alignment: .leading, spacing: 2) {
                            Text([exp.title, exp.company].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                            let dates = [exp.startDate, exp.endDate].filter { !$0.isEmpty }.joined(separator: " – ")
                            let line = [dates, exp.location].filter { !$0.isEmpty }.joined(separator: " · ")
                            if !line.isEmpty {
                                Text(line).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            }
                            ForEach(exp.description.filter { !$0.isEmpty }, id: \.self) { line in
                                Text("• \(line)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                            }
                        }
                    }
                }
            }
            if !data.education.isEmpty {
                group("Education") {
                    ForEach(data.education.indices, id: \.self) { i in
                        let ed = data.education[i]
                        VStack(alignment: .leading, spacing: 2) {
                            Text(ed.institution)
                                .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                            let line = [
                                [ed.degree, ed.fieldOfStudy].filter { !$0.isEmpty }.joined(separator: ", "),
                                [ed.startYear, ed.endYear].filter { !$0.isEmpty }.joined(separator: " – "),
                                ed.grade,
                            ].filter { !$0.isEmpty }.joined(separator: " · ")
                            if !line.isEmpty {
                                Text(line).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                            }
                        }
                    }
                }
            }
            if !data.skills.isEmpty {
                group("Skills") {
                    FlowLayout(spacing: 6) {
                        ForEach(data.skills, id: \.self) { skill in
                            Text(skill)
                                .font(LokipsFont.sans(12, .medium)).foregroundStyle(.lokipsInk)
                                .padding(.horizontal, 10).padding(.vertical, 4)
                                .background(Color.lokipsHover).clipShape(Capsule())
                        }
                    }
                }
            }
            if !data.certifications.isEmpty {
                group("Certifications") {
                    ForEach(data.certifications.indices, id: \.self) { i in
                        let c = data.certifications[i]
                        Text([c.name, c.issuer, c.year].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    }
                }
            }
            let achievements = data.achievements.filter { !$0.isEmpty }
            if !achievements.isEmpty {
                group("Achievements") {
                    ForEach(achievements, id: \.self) { line in
                        Text("• \(line)").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    }
                }
            }
            let links: [(String, String)] = [
                ("Portfolio", data.portfolioUrl),
                ("LinkedIn", data.linkedinUrl),
                ("GitHub", data.githubUrl),
            ].filter { !$0.1.isEmpty }
            if !links.isEmpty {
                group("Links") {
                    ForEach(links, id: \.0) { link in
                        if let url = URL(string: link.1.hasPrefix("http") ? link.1 : "https://\(link.1)") {
                            Link(destination: url) {
                                Text("\(link.0): \(link.1)")
                                    .font(LokipsFont.sans(13)).foregroundStyle(.lokipsBlue)
                                    .lineLimit(1).truncationMode(.middle)
                            }
                        } else {
                            Text("\(link.0): \(link.1)")
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                        }
                    }
                }
            }
        }
    }

    private func labeledValue(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            Text(value).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
        }
    }

    private func group(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            content()
        }
    }
}
