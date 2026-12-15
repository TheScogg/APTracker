import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Form {
            Section("Signed in") {
                LabeledContent("Name", value: model.profile?.bestName ?? "—")
                if let email = model.profile?.email {
                    LabeledContent("Email", value: email)
                }
            }

            Section("Plant") {
                LabeledContent("Current", value: model.membership?.displayName ?? "—")
                if let role = model.membership?.role {
                    LabeledContent("Role", value: role.capitalized)
                }
                if model.plants.count > 1 {
                    Button("Switch plant") {
                        dismiss()
                        model.choosePlant()
                    }
                }
                PermissionRow(title: "Log issues", allowed: model.can(.createIssue))
                PermissionRow(title: "Change status and add photos", allowed: model.can(.editIssue))
                PermissionRow(title: "Resolve and reopen", allowed: model.can(.resolveIssue))
            }

            Section {
                NavigationLink("Server") { ServerSettingsForm() }
                LabeledContent("Version", value: AppConfig.appVersion)
            }

            Section {
                Button("Sign out", role: .destructive) {
                    dismiss()
                    Task { await model.signOut() }
                }
            }
        }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Done") { dismiss() }
            }
        }
    }
}

private struct PermissionRow: View {
    let title: String
    let allowed: Bool

    var body: some View {
        HStack {
            Text(title)
            Spacer()
            Image(systemName: allowed ? "checkmark.circle.fill" : "minus.circle")
                .foregroundStyle(allowed ? Theme.green : Theme.textSubtle)
                .accessibilityLabel(allowed ? "Allowed" : "Not allowed")
        }
    }
}

/// Lets testers point the app at another Worker (for example a staging one).
struct ServerSettingsForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var address = AppConfig.apiBaseURL.absoluteString
    @State private var error: String?

    var body: some View {
        Form {
            Section {
                TextField("https://ap-tracker.com", text: $address)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            } header: {
                Text("AP Tracker server")
            } footer: {
                if let error {
                    Text(error).foregroundStyle(Theme.red)
                } else {
                    Text("Default: \(AppConfig.defaultAPIBaseURL.absoluteString). Sign in again after changing it.")
                }
            }
            Section {
                Button("Use default") {
                    address = AppConfig.defaultAPIBaseURL.absoluteString
                }
            }
        }
        .navigationTitle("Server")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    guard let url = AppConfig.normalizedServerURL(address) else {
                        error = "Enter an address like https://ap-tracker.com"
                        return
                    }
                    AppConfig.apiBaseURL = url
                    dismiss()
                }
            }
        }
    }
}
