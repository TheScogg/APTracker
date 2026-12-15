import SwiftUI

/// Log a new Open issue on a press, with optional photos.
struct NewIssueView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    @State private var machine: String
    @State private var note = ""
    @State private var photos: [PendingPhoto] = []
    @State private var saving = false
    @State private var progress = ""
    @State private var error: String?
    @FocusState private var noteFocused: Bool

    init(initialMachine: String) {
        _machine = State(initialValue: initialMachine)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Press") {
                    Picker("Press", selection: $machine) {
                        Text("Choose…").tag("")
                        ForEach(model.layout.rows) { row in
                            Section(row.name) {
                                ForEach(row.machines, id: \.self) { code in
                                    Text(code).tag(code)
                                }
                            }
                        }
                    }
                    .pickerStyle(.navigationLink)
                    if !machine.isEmpty {
                        let open = model.issues(for: machine).filter { !$0.resolved }
                        if !open.isEmpty {
                            Label("\(open.count) open issue\(open.count == 1 ? "" : "s") on this press already", systemImage: "info.circle")
                                .font(.footnote)
                                .foregroundStyle(Color(hex: "#eab308"))
                        }
                    }
                }

                Section("What's wrong?") {
                    TextField("Describe the issue", text: $note, axis: .vertical)
                        .lineLimit(3...8)
                        .focused($noteFocused)
                }

                PhotoPickerSection(photos: $photos)

                if let error {
                    Section { Text(error).foregroundStyle(Theme.red) }
                }
            }
            .navigationTitle(machine.isEmpty ? "New issue" : "New issue · \(machine)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Log issue") { Task { await save() } }
                        .disabled(machine.isEmpty || saving)
                }
            }
            .overlay {
                if saving {
                    SavingOverlay(text: progress)
                }
            }
            .interactiveDismissDisabled(saving)
            .onAppear { if !machine.isEmpty { noteFocused = true } }
        }
    }

    private func save() async {
        saving = true
        error = nil
        do {
            _ = try await model.createIssue(machine: machine, note: note.trimmingCharacters(in: .whitespacesAndNewlines), photos: photos) { text in
                progress = text
            }
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
        saving = false
    }
}

/// Add photos (and an optional note) to an existing issue.
struct AddPhotosSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let issue: Issue

    @State private var photos: [PendingPhoto] = []
    @State private var note = ""
    @State private var saving = false
    @State private var progress = ""
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        MachineBadge(code: issue.machine)
                        Text(issue.headline).lineLimit(2)
                    }
                }
                PhotoPickerSection(photos: $photos)
                Section("Note") {
                    TextField("Optional", text: $note, axis: .vertical).lineLimit(1...4)
                }
                if let error {
                    Section { Text(error).foregroundStyle(Theme.red) }
                }
            }
            .navigationTitle("Add photos")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Upload") { Task { await save() } }
                        .disabled(photos.isEmpty || saving)
                }
            }
            .overlay {
                if saving { SavingOverlay(text: progress) }
            }
            .interactiveDismissDisabled(saving)
        }
    }

    private func save() async {
        saving = true
        error = nil
        do {
            try await model.addPhotos(to: issue, photos: photos, note: note.trimmingCharacters(in: .whitespacesAndNewlines)) { text in
                progress = text
            }
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
        saving = false
    }
}

struct SavingOverlay: View {
    let text: String

    var body: some View {
        ZStack {
            Color.black.opacity(0.4).ignoresSafeArea()
            VStack(spacing: 12) {
                ProgressView()
                Text(text.isEmpty ? "Saving…" : text).font(.callout)
            }
            .padding(24)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
        }
    }
}
