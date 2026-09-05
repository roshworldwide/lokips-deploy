import SwiftUI
import PhotosUI

/// Publish Your AI Innovation — full in-app create form (port of the web
/// `src/pages/Publish.tsx` + `PublishToolForm`, mirrored from Android's
/// `PublishToolScreen`): a "Listing on" selector (Web Network Live vs Profile
/// Offline), core fields (name/category/custom category/tagline/description),
/// banner upload, technical info (website URL, libraries, tech stacks),
/// contact info (live only), pricing (live only) and keywords (live only),
/// plus a "Publish to Lokips" submit backed by `ToolService.create`.
struct PublishToolView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    // Form state
    @State private var listingLive = true
    @State private var name = ""
    @State private var category = DEFAULT_TOOL_CATEGORY
    @State private var customCategory = ""
    @State private var tagline = ""
    @State private var descriptionText = ""
    @State private var websiteUrl = ""
    @State private var techStacks = ""
    @State private var contactEmail = ""
    @State private var contactPhone = ""
    @State private var allowMessages = true
    @State private var isFree = false
    @State private var price = ""
    @State private var keywords = ""

    // Banner upload
    @State private var bannerPicker: PhotosPickerItem?
    @State private var bannerImage: UIImage?

    @State private var isSubmitting = false
    @State private var errorMessage: String?

    // Success state — set once `create` lands; short-circuits the whole form
    // (Android `PublishToolViewModel.UiState.publishedToolName/publishedLive`).
    @State private var publishedToolName: String?
    @State private var publishedLive = false

    private let service = ToolService()
    private let uploadService = UploadService()

    private var isCompany: Bool { authStore.user?.type == .company }
    private var canSubmit: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty && !isSubmitting
    }

    var body: some View {
        Group {
            if !authStore.isSignedIn {
                // Authentication Required — mirrors Publish.tsx:212-227.
                EmptyStateView(
                    systemImage: "shield",
                    title: "Authentication Required",
                    message: "Please sign in to your Lokips account to publish AI tools, models, or datasets to the Web Network.",
                    action: ("Return Home", { dismiss() })
                )
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .padding(.top, 80)
            } else if let publishedToolName {
                publishSuccess(publishedToolName)
            } else {
                form
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Publish")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: bannerPicker) { _, item in
            Task {
                guard let item,
                      let data = try? await item.loadTransferable(type: Data.self),
                      let img = UIImage(data: data) else { return }
                bannerImage = img
            }
        }
    }

    // MARK: - Success state

    /// Full-screen confirmation once the tool is created — mirrors Android's
    /// `PublishSuccessState` / web's `ToolPublishSuccessModal`. Keeps the
    /// "Publish" title bar and its back arrow; "Done" pops the screen.
    private func publishSuccess(_ toolName: String) -> some View {
        VStack(spacing: 0) {
            Spacer()
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 64)).foregroundStyle(.lokipsSuccess)
            Spacer().frame(height: 16)
            Text("Tool Published! 🎉")
                .font(LokipsFont.sans(22, .bold)).foregroundStyle(.lokipsInk)
                .multilineTextAlignment(.center)
            Spacer().frame(height: 8)
            Text(publishedLive
                 ? "\"\(toolName)\" is now live on the Web Network and searchable by everyone."
                 : "\"\(toolName)\" is saved to your profile as an offline project.")
                .font(LokipsFont.sans(15)).foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
            Spacer().frame(height: 24)
            Button("Done") { dismiss() }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled))
                .padding(.horizontal, 32)
            Spacer()
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var form: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                // Header
                VStack(spacing: 8) {
                    Text("Publish Your AI Innovation ✨")
                        .font(LokipsFont.sans(24, .bold)).foregroundStyle(.lokipsInk)
                        .multilineTextAlignment(.center)
                    Text("Share your tools and models with the global Lokips community. Reach thousands of developers, researchers, and enterprise buyers.")
                        .font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)

                // Duplicate / error banner — Publish.tsx:240-268.
                if let message = errorMessage {
                    HStack(alignment: .top) {
                        Text(message)
                            .font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsError)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Button { errorMessage = nil } label: {
                            Image(systemName: "xmark").font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(.lokipsError)
                        }.buttonStyle(.plain)
                    }
                    .padding(14)
                    .background(Color.lokipsError.opacity(0.10))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsError, lineWidth: 1))
                }

                listingSelector

                formSection("Details") {
                    fieldLabel("Tool Name")
                    formField($name, "e.g. GhostCoder Pro")
                    fieldDivider
                    fieldLabel("Category")
                    groupedCategoryPicker
                    if category == "Other" {
                        fieldDivider
                        fieldLabel("Custom Category Name")
                        formField($customCategory, "Enter your custom category (e.g., Quantum Computing, Blockchain AI)")
                    }
                    fieldDivider
                    fieldLabel("Tagline")
                    formField($tagline, "Short, catchy description for search results")
                    fieldDivider
                    fieldLabel("Detailed Description")
                    formField($descriptionText, "Explain how your AI works, use cases, and technical requirements...",
                              multiline: true, minHeight: 120)
                }

                // Tool Banner
                formSection("Tool Banner") {
                    fieldLabel("Tool Banner *")
                    PhotosPicker(selection: $bannerPicker, matching: .images) {
                        ZStack {
                            if let bannerImage {
                                Image(uiImage: bannerImage)
                                    .resizable().scaledToFill()
                                    .frame(maxWidth: .infinity).frame(height: 160)
                                    .clipped()
                            } else {
                                VStack(spacing: 6) {
                                    Image(systemName: "photo").font(.system(size: 28)).foregroundStyle(.lokipsMuted)
                                    Text("Upload banner").font(LokipsFont.sans(14, .semibold)).foregroundStyle(.lokipsBlue)
                                }
                                .frame(maxWidth: .infinity).frame(height: 96)
                            }
                        }
                        .background(Color.lokipsHover)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    Text("Upload a banner image for your tool page (required, recommended: 1200x400px)")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }

                // Technical Information
                formSection("Technical Information") {
                    fieldLabel(listingLive ? "Website or Tool URL *" : "Website or Tool URL (Optional)")
                    formField($websiteUrl, "https://yourtool.com", autocapitalize: false, keyboard: .URL)
                    Text(listingLive
                         ? "Required for live listings - users will access your tool via this URL"
                         : "Optional for offline projects - add if you want followers to try your tool")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    fieldDivider
                    fieldLabel(isCompany ? "Libraries Upload (Optional)" : "Libraries Upload *")
                    Text(isCompany
                         ? "Upload code libraries to enable collaboration requests"
                         : "Required — upload your code libraries or project files")
                        .font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                    fieldDivider
                    fieldLabel("Tech Stacks")
                    formField($techStacks,
                              "JavaScript, Node.js, Python, React — what languages and resources were used to build this (optional)",
                              multiline: true, minHeight: 90, autocapitalize: false)
                }

                if listingLive {
                    // Contact Information — live only
                    formSection("Contact Information") {
                        fieldLabel("Contact Email (Optional)")
                        formField($contactEmail, "contact@yourcompany.com", autocapitalize: false, keyboard: .emailAddress)
                        Text("Buyers can contact you directly").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        fieldDivider
                        fieldLabel("Contact Phone (Optional)")
                        formField($contactPhone, "+1 (555) 123-4567", autocapitalize: false, keyboard: .phonePad)
                        Text("For enterprise inquiries").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                        fieldDivider
                        labeledSwitch(
                            title: "Allow Direct Messages",
                            subtitle: "Users can message you directly through Lokips platform",
                            isOn: $allowMessages
                        )
                    }

                    // Pricing — live only
                    formSection("Pricing") {
                        labeledSwitch(
                            title: "Free of Charge",
                            subtitle: "Make this tool available for free to all users.",
                            isOn: $isFree
                        )
                        if !isFree {
                            fieldDivider
                            fieldLabel("Price (USD)")
                            formField($price, "49.99", autocapitalize: false, keyboard: .decimalPad)
                        }
                    }

                    // Keywords — live only
                    formSection(nil, footer: "Enter up to 5 keywords separated by commas. These will be used as hashtags for search.") {
                        fieldLabel("Keywords (Max 5)")
                        formField($keywords, "AI, MachineLearning, OpenSource, Python, API", autocapitalize: false)
                    }
                }

                Button(isSubmitting ? "Publishing…" : "Publish to Lokips") {
                    Task { await submit() }
                }
                .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: canSubmit, fontSize: 16))
                .disabled(!canSubmit)

                Spacer(minLength: 8)
            }
            .padding(16)
        }
    }

    // MARK: - Listing on: selector (prominent)

    private var listingSelector: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Listing on:").font(LokipsFont.sans(17, .bold)).foregroundStyle(.lokipsInk)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    segment(true, "🌐 Web Network (Live)")
                    segment(false, "🔒 Profile (Offline)")
                }
            }
            Text(listingLive
                 ? "✨ Your tool will be visible to all users on the Web Network and searchable by everyone on platform"
                 : "🔐 Your project will only be visible to your followers on your profile - perfect for work-in-progress")
                .font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.lokipsBlue.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.lokipsBlue.opacity(0.20), lineWidth: 2))
    }

    private func segment(_ value: Bool, _ label: String) -> some View {
        let isOn = listingLive == value
        return Button { listingLive = value } label: {
            Text(label)
                .font(LokipsFont.sans(13, .semibold))
                .foregroundStyle(isOn ? Color.white : Color.lokipsInk)
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(isOn ? Color.lokipsBlue : Color.lokipsHover)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    /// Grouped category dropdown — mirrors the web `<Select>` grouped by
    /// `TOOL_CATEGORY_GROUPS` with a trailing "Other" option.
    private var groupedCategoryPicker: some View {
        Menu {
            ForEach(TOOL_CATEGORY_GROUPS, id: \.group) { group in
                Section(group.group) {
                    ForEach(group.tasks, id: \.self) { task in
                        Button(task) { category = task }
                    }
                }
            }
            Section("Other") {
                Button("Other (specify below)") { category = "Other" }
            }
        } label: {
            HStack {
                Text(category.isEmpty ? "Select a category" : category)
                    .font(LokipsFont.sans(15)).foregroundStyle(.lokipsInk)
                Spacer()
                Image(systemName: "chevron.down").font(.system(size: 14)).foregroundStyle(.lokipsMuted)
            }
            .contentShape(Rectangle())
        }
    }

    // MARK: - Reusable form pieces

    @ViewBuilder
    private func formSection(_ header: String?, footer: String? = nil,
                             @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let header {
                Text(header.uppercased())
                    .font(LokipsFont.sans(12, .semibold)).foregroundStyle(.lokipsMuted)
            }
            VStack(alignment: .leading, spacing: 10) { content() }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(Color.lokipsSurface)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
            if let footer {
                Text(footer).font(.system(size: 13)).foregroundStyle(.lokipsMuted)
            }
        }
    }

    private func fieldLabel(_ text: String) -> some View {
        Text(text).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
    }

    private var fieldDivider: some View {
        Divider().overlay(Color.lokipsBorder)
    }

    private func formField(_ text: Binding<String>, _ placeholder: String,
                           multiline: Bool = false, minHeight: CGFloat = 0,
                           autocapitalize: Bool = true,
                           keyboard: UIKeyboardType = .default) -> some View {
        TextField(placeholder, text: text, axis: multiline ? .vertical : .horizontal)
            .font(LokipsFont.sans(15))
            .foregroundStyle(.lokipsInk)
            .textInputAutocapitalization(autocapitalize ? .sentences : .never)
            .autocorrectionDisabled(!autocapitalize)
            .keyboardType(keyboard)
            .frame(minHeight: minHeight, alignment: .topLeading)
    }

    private func labeledSwitch(title: String, subtitle: String, isOn: Binding<Bool>) -> some View {
        Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(LokipsFont.sans(15, .semibold)).foregroundStyle(.lokipsInk)
                Text(subtitle).font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
            }
        }
        .tint(.lokipsBlue)
    }

    // MARK: - Submit

    /// Resize+upload the banner (if any), then create the tool. Mirrors the web
    /// `createTool()` payload: only name/tagline/description/category/image/
    /// websiteUrl/priceInr/isPublished/tags are persisted server-side.
    private func submit() async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        // Resolve category: "Other" → user's custom category.
        let custom = customCategory.trimmingCharacters(in: .whitespaces)
        let resolvedCategory = (category == "Other" && !custom.isEmpty) ? custom : category

        var imageUrl: String?
        if let bannerImage {
            imageUrl = try? await uploadService.uploadImage(bannerImage).url
        }

        let keywordList = keywords.split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        let priceInr = isFree ? 0 : Int(price.filter(\.isNumber)) ?? 0
        let site = websiteUrl.trimmingCharacters(in: .whitespaces)

        do {
            let created = try await service.create(CreateToolPayload(
                name: name.trimmingCharacters(in: .whitespaces),
                tagline: tagline.trimmingCharacters(in: .whitespaces),
                description: descriptionText.trimmingCharacters(in: .whitespaces),
                category: resolvedCategory.isEmpty ? nil : resolvedCategory,
                image: imageUrl,
                websiteUrl: site.isEmpty ? nil : site,
                priceInr: priceInr,
                isPublished: listingLive,
                tags: Array(keywordList.prefix(5))
            ))
            // Swap the form for the confirmation state rather than toasting and
            // popping — the offline-project explanation is easy to miss otherwise.
            publishedLive = listingLive
            publishedToolName = created.name
            // `listingLive` is the Web Network / private choice on the form.
            // size_mb is the banner image; the tool itself is a listing, not
            // an uploaded artifact, so there is no package size to report.
            await Analytics.shared.track(.wnToolUploaded, [
                "visibility": .string(listingLive ? "network" : "private"),
                "size_mb": .double(Double(bannerImage?.jpegData(compressionQuality: 0.9)?.count ?? 0) / 1_048_576.0),
            ])
        } catch let err as APIError {
            errorMessage = "Error publishing tool: \(err.errorDescription ?? "Please try again.")"
        } catch {
            errorMessage = "Error publishing tool: Please try again."
        }
    }
}

#Preview {
    NavigationStack { PublishToolView() }
}
