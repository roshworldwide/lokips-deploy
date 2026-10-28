import SwiftUI

/// Create poll (A9, B6). A full-height sheet: the question, the options with
/// drag handles, and the multiple-answers toggle.
struct PollComposerView: View {

    /// What Send hands back.
    struct Draft: Equatable {
        let question: String
        let options: [String]
        let multiple: Bool
    }

    let onSend: (Draft) -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var question = ""
    @State private var options: [Row] = [Row(), Row()]
    @State private var multiple = true
    @State private var discardShown = false
    @FocusState private var focused: Field?

    private enum Field: Hashable {
        case question
        case option(UUID)
    }

    struct Row: Identifiable, Equatable {
        let id = UUID()
        var text: String = ""
    }

    /// The rules themselves live in `ComposerRules`, where they are tested.
    private var filled: [String] { ComposerRules.filledOptions(options.map(\.text)) }

    private var duplicateRowIds: Set<UUID> {
        let indexes = ComposerRules.duplicateIndexes(in: options.map(\.text))
        return Set(indexes.compactMap { options.indices.contains($0) ? options[$0].id : nil })
    }

    private var canSend: Bool {
        ComposerRules.canSendPoll(question: question, options: options.map(\.text))
    }

    private var hasAnything: Bool {
        !question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !filled.isEmpty
    }

    var body: some View {
        NavigationStack {
            List {
                questionSection
                optionsSection
                settingsSection
            }
            .listStyle(.insetGrouped)
            // The drag handles show without delete buttons.
            .environment(\.editMode, .constant(.active))
            .onChange(of: focused) { _, _ in pruneEmptyRows() }
            .navigationTitle(MessagesCopy.createPoll)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        if hasAnything { discardShown = true } else { close(sent: false) }
                    } label: {
                        Image(systemName: "xmark").foregroundStyle(.lokipsInk)
                    }
                    .accessibilityLabel(MessagesCopy.cancel)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button(MessagesCopy.send) { send() }
                        .font(LokipsFont.sans(16, .semibold))
                        .foregroundStyle(canSend ? Color.lokipsBlue : Color.lokipsMuted)
                        .disabled(!canSend)
                        .accessibilityIdentifier("poll-send")
                }
            }
            .confirmationDialog(MessagesCopy.discardPollTitle, isPresented: $discardShown,
                                titleVisibility: .visible) {
                Button(MessagesCopy.discard, role: .destructive) { close(sent: false) }
                Button(MessagesCopy.keepEditing, role: .cancel) {}
            }
        }
        .presentationDetents([.large])
    }

    // MARK: Sections

    private var questionSection: some View {
        Section(MessagesCopy.questionHeader) {
            VStack(alignment: .trailing, spacing: 2) {
                TextField(MessagesCopy.askAQuestion, text: $question, axis: .vertical)
                    .lineLimit(1...3)
                    .font(LokipsFont.sans(16))
                    .focused($focused, equals: .question)
                    .onChange(of: question) { _, value in
                        question = String(value.prefix(MessagesConstants.pollQuestionMax))
                    }
                    .accessibilityIdentifier("poll-question")
                counter(for: question, limit: MessagesConstants.pollQuestionMax)
            }
        }
        .moveDisabled(true)
    }

    private var optionsSection: some View {
        Section(MessagesCopy.optionsHeader) {
            ForEach($options) { $row in
                VStack(alignment: .trailing, spacing: 2) {
                    TextField(placeholder(for: row), text: $row.text)
                        .font(LokipsFont.sans(16))
                        .submitLabel(.next)
                        .focused($focused, equals: .option(row.id))
                        .onChange(of: row.text) { _, value in
                            row.text = String(value.prefix(MessagesConstants.pollOptionMax))
                            growIfNeeded()
                        }
                        .onSubmit { focusNext(after: row.id) }
                    if duplicateRowIds.contains(row.id) {
                        Text(MessagesCopy.optionsMustDiffer)
                            .font(LokipsFont.sans(12))
                            .foregroundStyle(.lokipsError)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    counter(for: row.text, limit: MessagesConstants.pollOptionMax)
                }
                .deleteDisabled(true)
            }
            .onMove { from, to in
                options.move(fromOffsets: from, toOffset: to)
            }
        }
    }

    private var settingsSection: some View {
        Section {
            Toggle(MessagesCopy.allowMultipleAnswers, isOn: $multiple)
                .font(LokipsFont.sans(16))
                .tint(.lokipsBlue)
                .accessibilityIdentifier("poll-multiple")
        }
        .moveDisabled(true)
    }

    /// The last row is the "Add an option" one until it has text.
    private func placeholder(for row: Row) -> String {
        guard let index = options.firstIndex(of: row) else { return MessagesCopy.addAnOption }
        if index < MessagesConstants.pollOptionsMin { return MessagesCopy.optionPlaceholder(index + 1) }
        return index == options.count - 1 ? MessagesCopy.addAnOption : MessagesCopy.optionPlaceholder(index + 1)
    }

    /// Only in a field's last 20 characters.
    @ViewBuilder
    private func counter(for text: String, limit: Int) -> some View {
        let remaining = limit - text.count
        if remaining <= MessagesConstants.fieldCounterShowsFromRemaining {
            Text(MessagesCopy.charactersLeft(max(0, remaining)))
                .font(LokipsFont.sans(11))
                .foregroundStyle(remaining <= 0 ? Color.lokipsError : Color.lokipsMuted)
        }
    }

    // MARK: Behaviour

    /// A new empty row appears once the last one has text, up to 12.
    private func growIfNeeded() {
        guard options.count < MessagesConstants.pollOptionsMax else { return }
        guard let last = options.last,
              !last.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        options.append(Row())
    }

    /// Return moves to the next row; from the last one it makes a new one.
    private func focusNext(after id: UUID) {
        guard let index = options.firstIndex(where: { $0.id == id }) else { return }
        if index + 1 < options.count {
            focused = .option(options[index + 1].id)
        } else if options.count < MessagesConstants.pollOptionsMax {
            let row = Row()
            options.append(row)
            focused = .option(row.id)
        }
    }

    /// Clearing a row removes it once focus leaves it — never the row being
    /// typed in, and never below two rows plus the empty "Add an option" one.
    private func pruneEmptyRows() {
        guard options.count > MessagesConstants.pollOptionsMin else { return }
        var kept = options.filter { row in
            if focused == .option(row.id) { return true }
            return !row.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
        while kept.count < MessagesConstants.pollOptionsMin { kept.append(Row()) }
        if kept.allSatisfy({ !$0.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }),
           kept.count < MessagesConstants.pollOptionsMax {
            kept.append(Row())
        }
        guard kept.map(\.id) != options.map(\.id) else { return }
        options = kept
    }

    private func send() {
        guard canSend else { return }
        let draft = Draft(
            question: question.trimmingCharacters(in: .whitespacesAndNewlines),
            options: ComposerRules.sendableOptions(options.map(\.text)),
            multiple: multiple
        )
        onSend(draft)
        close(sent: true)
    }

    private func close(sent: Bool) {
        MessagesTracking.pollComposerClosed(sent: sent, optionCount: filled.count)
        dismiss()
    }
}
