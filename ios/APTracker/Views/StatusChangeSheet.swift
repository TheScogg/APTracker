import SwiftUI

/// Move an issue to another status (route it to a team, resolve or reopen it),
/// like swiping a card in the web app.
struct StatusChangeSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let issue: Issue

    @State private var statusKey: String = ""
    @State private var subStatus: String = ""
    @State private var note = ""
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        MachineBadge(code: issue.machine)
                        Text(issue.headline).lineLimit(2)
                    }
                    LabeledContent("Now") {
                        StatusPill(status: model.catalog.definition(for: issue.statusKey), compact: true)
                    }
                }

                Section("Move to") {
                    ForEach(choices) { status in
                        Button {
                            withAnimation {
                                statusKey = status.key
                                subStatus = ""
                            }
                        } label: {
                            HStack {
                                Text(status.icon).frame(width: 28)
                                Text(status.label).foregroundStyle(Theme.text)
                                Spacer()
                                if statusKey == status.key {
                                    Image(systemName: "checkmark.circle.fill").foregroundStyle(status.color)
                                }
                            }
                        }
                        .disabled(!model.canChange(issue, to: status.key))
                        .listRowBackground(statusKey == status.key ? status.color.opacity(0.15) : nil)
                    }
                }

                if let selected, !selected.subs.isEmpty, selected.key != "resolved" {
                    Section("Reason") {
                        Picker("Reason", selection: $subStatus) {
                            Text("None").tag("")
                            ForEach(selected.subs, id: \.self) { sub in
                                Text(sub).tag(sub)
                            }
                        }
                        .pickerStyle(.navigationLink)
                    }
                }

                Section(statusKey == "resolved" ? "Resolution note" : "Note") {
                    TextField(statusKey == "resolved" ? "What fixed it?" : "Optional", text: $note, axis: .vertical)
                        .lineLimit(2...6)
                }

                if let error {
                    Section { Text(error).foregroundStyle(Theme.red) }
                }
            }
            .navigationTitle(issue.resolved ? "Reopen issue" : "Change status")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button("Save") { Task { await save() } }
                            .disabled(!canSave)
                    }
                }
            }
            .interactiveDismissDisabled(saving)
            .onAppear {
                if statusKey.isEmpty {
                    statusKey = issue.resolved ? "open" : ""
                }
            }
        }
        .presentationDetents([.large])
    }

    private var choices: [StatusDefinition] {
        model.catalog.ordered.filter { issue.resolved ? $0.key != "resolved" : true }
    }

    private var selected: StatusDefinition? {
        statusKey.isEmpty ? nil : model.catalog.definition(for: statusKey)
    }

    private var canSave: Bool {
        guard !statusKey.isEmpty, model.canChange(issue, to: statusKey) else { return false }
        // Re-picking the current status only makes sense with a new reason or note.
        if statusKey == issue.statusKey && subStatus == (issue.currentSubStatusKey ?? "") && note.trimmingCharacters(in: .whitespaces).isEmpty {
            return false
        }
        return true
    }

    private func save() async {
        saving = true
        error = nil
        do {
            try await model.changeStatus(of: issue, to: statusKey, subStatus: subStatus, note: note.trimmingCharacters(in: .whitespacesAndNewlines))
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
        saving = false
    }
}
