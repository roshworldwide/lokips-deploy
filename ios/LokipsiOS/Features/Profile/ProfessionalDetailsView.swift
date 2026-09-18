import SwiftUI
import ImageIO
import UniformTypeIdentifiers

struct ProfessionalDetailsView: View {
    @Environment(\.authStore) private var authStore

    private static let maxResumeMB = 10

    private static let resumeTypes: [String: String] = [
        "pdf": "application/pdf",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "txt": "text/plain",
        "md": "text/markdown",
        "rtf": "application/rtf",
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "webp": "image/webp",
        "heic": "image/heic",
        "heif": "image/heif",
    ]

    private static var resumeContentTypes: [UTType] {
        var types: [UTType] = [.pdf, .plainText, .rtf, .png, .jpeg, .image, .text]
        if let docx = UTType("org.openxmlformats.wordprocessingml.document") {
            types.append(docx)
        }
        if let webp = UTType("org.webmproject.webp") {
            types.append(webp)
        }
        types.append(.data)
        return types
    }

    @State private var data = ProfessionalData()
    @State private var resumeName: String?
    @State private var parsedAt: Int64?
    @State private var parsingAvailable = true
    @State private var loading = true
    @State private var loadFailed = false
    @State private var parsing = false
    @State private var saving = false
    @State private var published = false
    @State private var canPublish = false
    @State private var publishing = false
    @State private var notice: String?
    @State private var noticeIsWarning = false
    @State private var showFileImporter = false

    private let service = ProfessionalService()

    var body: some View {
        ScrollView {
            if loading {
                ProgressView().padding(40).frame(maxWidth: .infinity)
            } else {
                VStack(alignment: .leading, spacing: 24) {
                    Group {
                        resumeSection
                        headlineSection
                    }
                    Group {
                        experiencesSection
                        educationSection
                        skillsSection
                    }
                    Group {
                        certificationsSection
                        projectsSection
                        languagesSection
                    }
                    Group {
                        awardsSection
                        achievementsSection
                        linksSection
                    }
                    publishSection
                    saveButton
                }
                .padding(20)
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Professional Details")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: Self.resumeContentTypes) { result in
            if case .success(let url) = result {
                Task { await handleFile(url) }
            }
        }
    }

    private var resumeSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "sparkles").font(.system(size: 15)).foregroundStyle(.lokipsBlue)
                Text("Upload Resume").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            }
            Text("We read the file and fill in any section you've left blank — anything you've already written is kept exactly as it is. Nothing is saved until you tap Save.")
                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)

            if let resumeName {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 10) {
                        Image(systemName: "doc.text").font(.system(size: 18)).foregroundStyle(.lokipsBlue)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(resumeName)
                                .font(LokipsFont.sans(14, .medium)).foregroundStyle(.lokipsInk)
                                .lineLimit(1).truncationMode(.middle)
                            Text(parsedAt.map { "Imported \(RelativeTime.short(fromUnixMs: $0))" }
                                 ?? "Uploaded · nothing could be read from it")
                                .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        }
                    }
                    HStack(spacing: 8) {
                        outlineButton("Replace") { showFileImporter = true }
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
                    Text("PDF, Word (.docx), text or a photo · up to \(Self.maxResumeMB) MB")
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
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
            if !parsingAvailable && !parsing {
                Text("Auto-fill is unavailable right now — you can still upload the file and fill the sections in yourself.")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    .padding(.top, 2)
            }
            if let notice, !parsing {
                let accent: Color = noticeIsWarning ? .lokipsError : .lokipsBlue
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: noticeIsWarning ? "exclamationmark.circle.fill" : "checkmark.circle.fill")
                        .font(.system(size: 14)).foregroundStyle(accent)
                    Text(notice)
                        .font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(accent.opacity(0.08))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(accent.opacity(0.25), lineWidth: 1))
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

    private func rowField<Element: Identifiable, Value>(
        _ list: Binding<[Element]>,
        _ id: Element.ID,
        _ keyPath: WritableKeyPath<Element, Value>,
        _ fallback: Value
    ) -> Binding<Value> {
        Binding(
            get: { list.wrappedValue.first { $0.id == id }?[keyPath: keyPath] ?? fallback },
            set: { newValue in
                guard let i = list.wrappedValue.firstIndex(where: { $0.id == id }) else { return }
                list.wrappedValue[i][keyPath: keyPath] = newValue
            }
        )
    }

    private func ordinal<T: Identifiable>(of id: T.ID, in list: [T]) -> Int {
        (list.firstIndex { $0.id == id } ?? 0) + 1
    }

    private var experiencesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Work Experience") {
                data.experiences.append(ProfessionalExperience())
            }
            ForEach(data.experiences) { row in
                EntryCard(
                    title: cardTitle([row.title, row.company], fallback: "Experience \(ordinal(of: row.id, in: data.experiences))"),
                    onRemove: { data.experiences.removeAll { $0.id == row.id } }
                ) {
                    TextField("Job title", text: rowField($data.experiences, row.id, \.title, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Company", text: rowField($data.experiences, row.id, \.company, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Employment type (e.g. Full-time)", text: rowField($data.experiences, row.id, \.employmentType, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Start (e.g. Jan 2022)", text: rowField($data.experiences, row.id, \.startDate, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("End (or Present)", text: rowField($data.experiences, row.id, \.endDate, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                        .disabled(row.current)
                        .opacity(row.current ? 0.5 : 1)
                    Toggle(isOn: Binding(
                        get: { data.experiences.first { $0.id == row.id }?.current ?? false },
                        set: { v in
                            guard let i = data.experiences.firstIndex(where: { $0.id == row.id }) else { return }
                            data.experiences[i].current = v
                            if v { data.experiences[i].endDate = "" }
                        }
                    )) {
                        Text("I currently work here").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    }
                    .tint(.lokipsBlue)
                    TextField("Location (optional)", text: rowField($data.experiences, row.id, \.location, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Responsibilities — one per line", text: linesBinding(rowField($data.experiences, row.id, \.description, [])), axis: .vertical)
                        .lineLimit(3...8)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Key achievements / impact — one per line", text: linesBinding(rowField($data.experiences, row.id, \.achievements, [])), axis: .vertical)
                        .lineLimit(2...6)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Technologies — comma separated", text: commaBinding(rowField($data.experiences, row.id, \.technologies, [])))
                        .textFieldStyle(LokipsTextFieldStyle())
                }
            }
        }
    }

    private var educationSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Education") {
                data.education.append(ProfessionalEducation())
            }
            ForEach(data.education) { row in
                EntryCard(
                    title: cardTitle([row.institution], fallback: "Education \(ordinal(of: row.id, in: data.education))"),
                    onRemove: { data.education.removeAll { $0.id == row.id } }
                ) {
                    TextField("School / University", text: rowField($data.education, row.id, \.institution, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Degree", text: rowField($data.education, row.id, \.degree, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Field of study", text: rowField($data.education, row.id, \.fieldOfStudy, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("CGPA / % (optional)", text: rowField($data.education, row.id, \.grade, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Start year", text: rowField($data.education, row.id, \.startYear, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("End year", text: rowField($data.education, row.id, \.endYear, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Location (optional)", text: rowField($data.education, row.id, \.location, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Notes (optional)", text: rowField($data.education, row.id, \.description, ""), axis: .vertical)
                        .lineLimit(2...5)
                        .textFieldStyle(LokipsTextFieldStyle())
                }
            }
        }
    }

    private var skillsSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Skills").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            ProfessionalSkillsInput(skills: $data.skills)
        }
    }

    private var certificationsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Certifications") {
                data.certifications.append(ProfessionalCertification())
            }
            ForEach(data.certifications) { row in
                EntryCard(
                    title: cardTitle([row.name], fallback: "Certification \(ordinal(of: row.id, in: data.certifications))"),
                    onRemove: { data.certifications.removeAll { $0.id == row.id } }
                ) {
                    TextField("Name", text: rowField($data.certifications, row.id, \.name, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Issuer", text: rowField($data.certifications, row.id, \.issuer, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Year", text: rowField($data.certifications, row.id, \.year, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Credential ID (optional)", text: rowField($data.certifications, row.id, \.credentialId, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Credential URL (optional)", text: rowField($data.certifications, row.id, \.credentialUrl, ""))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .textFieldStyle(LokipsTextFieldStyle())
                    Toggle(isOn: Binding(
                        get: { data.certifications.first { $0.id == row.id }?.noExpiry ?? true },
                        set: { v in
                            guard let i = data.certifications.firstIndex(where: { $0.id == row.id }) else { return }
                            data.certifications[i].noExpiry = v
                            if v { data.certifications[i].expiryDate = "" }
                        }
                    )) {
                        Text("Doesn't expire").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    }
                    .tint(.lokipsBlue)
                    if !row.noExpiry {
                        TextField("Expires (e.g. Mar 2027)", text: rowField($data.certifications, row.id, \.expiryDate, ""))
                            .textFieldStyle(LokipsTextFieldStyle())
                    }
                }
            }
        }
    }

    private var projectsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Projects") {
                data.projects.append(ProfessionalProject())
            }
            ForEach(data.projects) { row in
                EntryCard(
                    title: cardTitle([row.title], fallback: "Project \(ordinal(of: row.id, in: data.projects))"),
                    onRemove: { data.projects.removeAll { $0.id == row.id } }
                ) {
                    TextField("Title", text: rowField($data.projects, row.id, \.title, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("What it does", text: rowField($data.projects, row.id, \.description, ""), axis: .vertical)
                        .lineLimit(2...6)
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Technologies — comma separated", text: commaBinding(rowField($data.projects, row.id, \.technologies, [])))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("GitHub URL (optional)", text: rowField($data.projects, row.id, \.githubUrl, ""))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Live URL (optional)", text: rowField($data.projects, row.id, \.liveUrl, ""))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .textFieldStyle(LokipsTextFieldStyle())
                    Toggle(isOn: rowField($data.projects, row.id, \.featured, false)) {
                        Text("Feature this project").font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                    }
                    .tint(.lokipsBlue)
                }
            }
        }
    }

    private var languagesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Languages") {
                data.languages.append(ProfessionalLanguage())
            }
            ForEach(data.languages) { row in
                EntryCard(
                    title: cardTitle([row.language], fallback: "Language \(ordinal(of: row.id, in: data.languages))"),
                    onRemove: { data.languages.removeAll { $0.id == row.id } }
                ) {
                    TextField("Language", text: rowField($data.languages, row.id, \.language, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    Picker("Proficiency", selection: rowField($data.languages, row.id, \.proficiency, "")) {
                        ForEach(ProfessionalLanguage.proficiencies, id: \.self) { level in
                            Text(level).tag(level)
                        }
                    }
                    .pickerStyle(.menu)
                    .tint(.lokipsBlue)
                }
            }
        }
    }

    private var awardsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionHeader("Awards & honours") {
                data.awards.append(ProfessionalAward())
            }
            ForEach(data.awards) { row in
                EntryCard(
                    title: cardTitle([row.title], fallback: "Award \(ordinal(of: row.id, in: data.awards))"),
                    onRemove: { data.awards.removeAll { $0.id == row.id } }
                ) {
                    TextField("Title", text: rowField($data.awards, row.id, \.title, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Awarded by", text: rowField($data.awards, row.id, \.organization, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Year", text: rowField($data.awards, row.id, \.year, ""))
                        .textFieldStyle(LokipsTextFieldStyle())
                    TextField("Details (optional)", text: rowField($data.awards, row.id, \.description, ""), axis: .vertical)
                        .lineLimit(2...5)
                        .textFieldStyle(LokipsTextFieldStyle())
                }
            }
        }
    }

    private var achievementsSection: some View {
        labeled("Achievements / Awards — one per line") {
            TextField("", text: linesBinding($data.achievements), axis: .vertical)
                .lineLimit(3...8)
                .textFieldStyle(LokipsTextFieldStyle())
        }
    }

    private var linksSection: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Professional links").font(LokipsFont.sans(16, .semibold)).foregroundStyle(.lokipsInk)
            Group {
                linkField("Portfolio / personal website", placeholder: "https://yourname.dev", text: $data.portfolioUrl)
                linkField("LinkedIn", placeholder: "https://linkedin.com/in/you", text: $data.linkedinUrl)
                linkField("GitHub", placeholder: "https://github.com/you", text: $data.githubUrl)
                linkField("Website", placeholder: "https://example.com", text: $data.websiteUrl)
                linkField("Twitter / X", placeholder: "https://x.com/you", text: $data.twitterUrl)
            }
            Group {
                linkField("LeetCode", placeholder: "https://leetcode.com/you", text: $data.leetcodeUrl)
                linkField("Codeforces", placeholder: "https://codeforces.com/profile/you", text: $data.codeforcesUrl)
                linkField("HackerRank", placeholder: "https://hackerrank.com/you", text: $data.hackerrankUrl)
                linkField("Behance", placeholder: "https://behance.net/you", text: $data.behanceUrl)
                linkField("Dribbble", placeholder: "https://dribbble.com/you", text: $data.dribbbleUrl)
            }
        }
    }

    private func linkField(_ label: String, placeholder: String, text: Binding<String>) -> some View {
        labeled(label) {
            TextField(placeholder, text: text)
                .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                .textFieldStyle(LokipsTextFieldStyle())
        }
    }

    private var publishSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle(isOn: Binding(
                get: { published },
                set: { newValue in Task { await setPublished(newValue) } }
            )) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Publish Corporate View").font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                    Text(published
                         ? "Your profile shows a Corporate View link."
                         : "Your profile stays social until you turn this on.")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }
            }
            .tint(.lokipsBlue)
            .disabled(publishing || saving || parsing || loadFailed || (!published && !canPublish))

            if !published && !canPublish {
                Text("Add a resume, experience, education or skills first, then save.")
                    .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
        }
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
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
            .disabled(saving || parsing || loadFailed)
        }
        .padding(.top, 8)
    }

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

    private func linesBinding(_ array: Binding<[String]>) -> Binding<String> {
        Binding(
            get: { array.wrappedValue.joined(separator: "\n") },
            set: { array.wrappedValue = $0.components(separatedBy: "\n") }
        )
    }

    private func commaBinding(_ array: Binding<[String]>) -> Binding<String> {
        Binding(
            get: { array.wrappedValue.joined(separator: ", ") },
            set: { text in
                array.wrappedValue = text
                    .components(separatedBy: ",")
                    .map { $0.trimmingCharacters(in: .whitespaces) }
            }
        )
    }

    private static func splitLines(_ lines: [String]) -> [String] {
        lines.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    private func load() async {
        guard loading else { return }
        do {
            let r = try await service.me()
            data = r.data
            resumeName = r.resumeName
            parsedAt = r.parsedAt
            parsingAvailable = r.parsingAvailable
            published = r.published
            canPublish = r.canPublish
            loadFailed = false
        } catch {
            loadFailed = true
            notice = "We couldn't load your professional details. Pull to retry — saving is disabled so nothing gets overwritten."
            noticeIsWarning = true
        }
        loading = false
    }

    nonisolated private static func jpegData(from data: Data) -> Data? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(
            out, UTType.jpeg.identifier as CFString, 1, nil
        ) else { return nil }
        CGImageDestinationAddImageFromSource(
            dest, src, 0, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary
        )
        guard CGImageDestinationFinalize(dest) else { return nil }
        return out as Data
    }

    private func handleFile(_ url: URL) async {
        let secured = url.startAccessingSecurityScopedResource()
        defer { if secured { url.stopAccessingSecurityScopedResource() } }

        let ext = url.pathExtension.lowercased()
        guard let mime = Self.resumeTypes[ext] else {
            let name = ext.isEmpty ? "That file" : ".\(ext) files"
            ToastCenter.shared.show("\(name) can't be read — upload a PDF, a Word .docx, or a photo of your resume.",
                                    systemImage: "doc.text", tint: .red)
            return
        }
        let declared = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        guard declared <= Self.maxResumeMB * 1024 * 1024 else {
            ToastCenter.shared.show("Resumes must be under \(Self.maxResumeMB) MB.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
            return
        }
        guard var fileData = await Task.detached(priority: .userInitiated) { () -> Data? in
            try? Data(contentsOf: url)
        }.value else {
            ToastCenter.shared.show("Couldn't read that file. Try saving it to Files first, then upload it.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
            return
        }
        guard fileData.count <= Self.maxResumeMB * 1024 * 1024 else {
            ToastCenter.shared.show("Resumes must be under \(Self.maxResumeMB) MB.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
            return
        }
        var mimeToSend = mime
        var nameToSend = url.lastPathComponent
        if mime.hasPrefix("image/"), mime != "image/jpeg", mime != "image/png", mime != "image/webp" {
            if let jpeg = await Task.detached(priority: .userInitiated) { [fileData] in
                Self.jpegData(from: fileData)
            }.value {
                fileData = jpeg
                mimeToSend = "image/jpeg"
                nameToSend = (nameToSend as NSString).deletingPathExtension + ".jpg"
            } else {
                ToastCenter.shared.show("Couldn't read that photo. Try a PNG or JPEG.",
                                        systemImage: "exclamationmark.triangle.fill", tint: .red)
                return
            }
        }
        parsing = true
        notice = nil
        defer { parsing = false }
        do {
            let res = try await service.uploadResume(
                fileData: fileData,
                filename: nameToSend,
                mime: mimeToSend
            )
            resumeName = res.resumeName ?? nameToSend
            await Analytics.shared.track(.resumeUploaded, ["file_type": .string(ext)])
            if res.parsed, let parsed = res.data {
                data = Self.mergeParsed(prev: data, parsed: parsed)
                parsedAt = Int64(Date().timeIntervalSince1970 * 1000)
            } else {
                parsedAt = nil
            }
            noticeIsWarning = !res.parsed
            notice = res.message
            if res.parsed, let parsed = res.data {
                await Analytics.shared.track(.resumeParseSucceeded, [
                    "fields_count": .int(Self.filledFieldCount(parsed)),
                ])
            } else {
                await Analytics.shared.track(.resumeParseFailed, ["reason": .string("unreadable")])
            }
        } catch let err as APIError {
            await Analytics.shared.track(.resumeParseFailed, ["reason": .string(AnalyticsReason.of(err))])
            ToastCenter.shared.show(err.errorDescription ?? "Resume upload failed",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            ToastCenter.shared.show("Resume upload failed",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    private func removeResume() async {
        do {
            try await service.deleteResume()
            resumeName = nil
            parsedAt = nil
            notice = nil
            noticeIsWarning = false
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
        var payload = data
        payload.achievements = Self.splitLines(payload.achievements)
        payload.skills = Self.splitLines(payload.skills)
        payload.skillLevels = payload.skillLevels.filter {
            !$0.skill.trimmingCharacters(in: .whitespaces).isEmpty
        }
        payload.experiences = payload.experiences.map { exp in
            var e = exp
            e.description = Self.splitLines(e.description)
            e.achievements = Self.splitLines(e.achievements)
            e.technologies = Self.splitLines(e.technologies)
            return e
        }
        payload.projects = payload.projects.map { project in
            var p = project
            p.technologies = Self.splitLines(p.technologies)
            return p
        }
        do {
            let saved = try await service.save(payload)
            data = saved
            if let fresh = try? await service.me() {
                published = fresh.published
                canPublish = fresh.canPublish
            }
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

    private func setPublished(_ next: Bool) async {
        guard !publishing else { return }
        publishing = true
        defer { publishing = false }
        let previous = published
        published = next
        do {
            published = try await service.setPublished(next)
            ToastCenter.shared.show(published ? "Corporate View published" : "Corporate View hidden",
                                    systemImage: "checkmark.circle.fill", tint: .green)
        } catch let err as APIError {
            published = previous
            ToastCenter.shared.show(err.errorDescription ?? "Couldn't update Corporate View.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        } catch {
            published = previous
            ToastCenter.shared.show("Couldn't update Corporate View.",
                                    systemImage: "exclamationmark.triangle.fill", tint: .red)
        }
    }

    static func filledFieldCount(_ d: ProfessionalData) -> Int {
        var n = 0
        for scalar in [d.currentRole, d.currentCompany, d.industry, d.yearsOfExperience,
                       d.summary, d.portfolioUrl, d.linkedinUrl, d.githubUrl, d.websiteUrl,
                       d.twitterUrl, d.leetcodeUrl, d.codeforcesUrl, d.hackerrankUrl,
                       d.behanceUrl, d.dribbbleUrl] {
            if !scalar.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { n += 1 }
        }
        for count in [d.experiences.count, d.education.count, d.skills.count,
                      d.skillLevels.count, d.certifications.count, d.projects.count,
                      d.languages.count, d.awards.count, d.achievements.count] {
            if count > 0 { n += 1 }
        }
        return n
    }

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
        out.skillLevels = prev.skillLevels.isEmpty ? parsed.skillLevels : prev.skillLevels
        out.certifications = prev.certifications.isEmpty ? parsed.certifications : prev.certifications
        out.projects = prev.projects.isEmpty ? parsed.projects : prev.projects
        out.languages = prev.languages.isEmpty ? parsed.languages : prev.languages
        out.awards = prev.awards.isEmpty ? parsed.awards : prev.awards
        out.achievements = prev.achievements.isEmpty ? parsed.achievements : prev.achievements
        out.portfolioUrl = pick(prev.portfolioUrl, parsed.portfolioUrl)
        out.linkedinUrl = pick(prev.linkedinUrl, parsed.linkedinUrl)
        out.githubUrl = pick(prev.githubUrl, parsed.githubUrl)
        out.websiteUrl = pick(prev.websiteUrl, parsed.websiteUrl)
        out.twitterUrl = pick(prev.twitterUrl, parsed.twitterUrl)
        out.leetcodeUrl = pick(prev.leetcodeUrl, parsed.leetcodeUrl)
        out.codeforcesUrl = pick(prev.codeforcesUrl, parsed.codeforcesUrl)
        out.hackerrankUrl = pick(prev.hackerrankUrl, parsed.hackerrankUrl)
        out.behanceUrl = pick(prev.behanceUrl, parsed.behanceUrl)
        out.dribbbleUrl = pick(prev.dribbbleUrl, parsed.dribbbleUrl)
        return out
    }
}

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

private struct ProfessionalSkillsInput: View {
    @Binding var skills: [String]
    @State private var draft = ""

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
                    guard v.contains(",") else { return }
                    let parts = v.components(separatedBy: ",")
                    let complete = v.hasSuffix(",") ? parts : parts.dropLast()
                    for part in complete { add(part) }
                    draft = v.hasSuffix(",") ? "" : (parts.last ?? "")
                }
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

struct ProfessionalDetailsReadOnlyContent: View {
    let data: ProfessionalData

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Group {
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
            }
            Group {
                if !data.projects.isEmpty {
                    group("Projects") {
                        ForEach(data.projects.indices, id: \.self) { i in
                            let p = data.projects[i]
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.title)
                                    .font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsInk)
                                if !p.description.isEmpty {
                                    Text(p.description).font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                                }
                                let tech = p.technologies.filter { !$0.isEmpty }.joined(separator: " · ")
                                if !tech.isEmpty {
                                    Text(tech).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                                }
                            }
                        }
                    }
                }
                if !data.languages.isEmpty {
                    group("Languages") {
                        ForEach(data.languages.indices, id: \.self) { i in
                            let l = data.languages[i]
                            Text([l.language, l.proficiency].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsInk)
                        }
                    }
                }
                if !data.awards.isEmpty {
                    group("Awards & honours") {
                        ForEach(data.awards.indices, id: \.self) { i in
                            let a = data.awards[i]
                            VStack(alignment: .leading, spacing: 2) {
                                Text([a.title, a.organization, a.year].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
                                if !a.description.isEmpty {
                                    Text(a.description).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                                }
                            }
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
                    ("Website", data.websiteUrl),
                    ("Twitter / X", data.twitterUrl),
                    ("LeetCode", data.leetcodeUrl),
                    ("Codeforces", data.codeforcesUrl),
                    ("HackerRank", data.hackerrankUrl),
                    ("Behance", data.behanceUrl),
                    ("Dribbble", data.dribbbleUrl),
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
