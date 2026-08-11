import SwiftUI

/// Edit Tool — port of web `src/pages/EditTool.tsx` (Android `EditToolScreen`).
/// Prefills from `ToolService.fetch`, enforces owner-only edit, and saves
/// through `ToolService.update`. Fields: Tool Name, Description, Category
/// (8 fixed web options), Website URL, Price ("Free" or ₹value) and
/// comma-separated Tags.
struct EditToolView: View {
    let toolId: String
    var onSaved: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @Environment(\.authStore) private var authStore

    @State private var isLoadingTool = true
    @State private var name = ""
    @State private var descriptionText = ""
    @State private var category = "AI Tools"
    @State private var websiteUrl = ""
    @State private var price = "Free"
    @State private var tags = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    private let service = ToolService()

    var body: some View {
        Group {
            if isLoadingTool {
                VStack(spacing: 12) {
                    ProgressView()
                    Text("Loading tool...").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                form
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Edit Tool")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private var form: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Tool Information").font(LokipsFont.sans(18, .bold)).foregroundStyle(.lokipsInk)
                    Text("Update your tool information").font(LokipsFont.sans(12)).foregroundStyle(.lokipsMuted)
                }

                editField("Tool Name") {
                    editInput($name, "Enter tool name")
                }
                editField("Description") {
                    editInput($descriptionText, "Describe your tool", multiline: true, minHeight: 130)
                }
                editField("Category") {
                    categoryDropdown
                }
                editField("Website URL") {
                    editInput($websiteUrl, "https://example.com", autocapitalize: false, keyboard: .URL)
                }
                editField("Price") {
                    editInput($price, "Free or ₹999", autocapitalize: false)
                }
                editField("Tags (comma-separated)") {
                    editInput($tags, "AI, Machine Learning, NLP", autocapitalize: false)
                }

                if let errorMessage {
                    Text(errorMessage).font(LokipsFont.sans(13)).foregroundStyle(.lokipsError)
                }

                HStack(spacing: 12) {
                    Button("Cancel") { dismiss() }
                        .buttonStyle(LokipsPillButtonStyle(kind: .outline))
                    Button(isSaving ? "Saving…" : "Save Changes") { Task { await save() } }
                        .buttonStyle(LokipsPillButtonStyle(kind: .filled, isEnabled: !isSaving))
                        .disabled(isSaving)
                }
                .padding(.top, 4)

                Spacer(minLength: 8)
            }
            .padding(16)
        }
    }

    // MARK: - Pieces

    private func editField(_ label: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(LokipsFont.sans(13, .semibold)).foregroundStyle(.lokipsInk)
            content()
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(Color.lokipsSurface)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.lokipsBorder, lineWidth: 1))
        }
    }

    private func editInput(_ text: Binding<String>, _ placeholder: String,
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

    /// The 8 fixed category options the web Edit Tool page offers.
    private var categoryDropdown: some View {
        Menu {
            ForEach(EDIT_TOOL_CATEGORIES, id: \.self) { opt in
                Button(opt) { category = opt }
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

    // MARK: - Data

    private func load() async {
        guard isLoadingTool else { return }
        guard let tool = try? await service.fetch(toolId) else {
            dismiss()
            return
        }
        // Owner-only edit (the backend also enforces this on save).
        if let meId = authStore.user?.id, !tool.ownerId.isEmpty, tool.ownerId != meId {
            dismiss()
            return
        }
        name = tool.name
        descriptionText = tool.description
        category = tool.category ?? "AI Tools"
        websiteUrl = tool.websiteUrl ?? ""
        price = tool.priceInr == 0 ? "Free" : "₹\(tool.priceInr)"
        tags = tool.tags.joined(separator: ", ")
        isLoadingTool = false
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        let priceInr: Int = price.range(of: "free", options: .caseInsensitive) != nil
            ? 0
            : Int(price.filter(\.isNumber)) ?? 0
        let tagList = tags.split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        let site = websiteUrl.trimmingCharacters(in: .whitespaces)
        let website = (site.hasPrefix("http://") || site.hasPrefix("https://") || site.hasPrefix("data:"))
            ? site : nil

        do {
            _ = try await service.update(toolId, UpdateToolPayload(
                name: name,
                description: descriptionText,
                category: category.isEmpty ? nil : category,
                websiteUrl: website,
                priceInr: priceInr,
                tags: tagList
            ))
            ToastCenter.shared.show("Tool updated successfully!",
                                    systemImage: "checkmark.circle.fill", tint: .green)
            dismiss()
            onSaved()
        } catch let err as APIError {
            errorMessage = "Could not save: \(err.errorDescription ?? "Please try again.")"
        } catch {
            errorMessage = "Could not save: Please try again."
        }
    }
}
