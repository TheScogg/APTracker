import SwiftUI

/// The main screen: floor map plus issue log. Side by side on iPad, stacked on iPhone.
struct FloorView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var path: [String] = []
    @State private var showSettings = false
    @State private var newIssueMachine: NewIssueTarget?
    @State private var statusTarget: Issue?
    @State private var photoTarget: Issue?

    var body: some View {
        @Bindable var model = model
        NavigationStack(path: $path) {
            Group {
                if sizeClass == .regular {
                    HStack(spacing: 0) {
                        ScrollView {
                            FloorMapView(onNewIssue: startNewIssue)
                                .padding()
                        }
                        .frame(maxWidth: .infinity)
                        .background(Theme.background)
                        Divider()
                        issueLog
                            .frame(width: 420)
                    }
                } else {
                    issueLog
                }
            }
            .navigationTitle(model.membership?.displayName ?? "AP Tracker")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: String.self) { issueId in
                IssueDetailView(issueId: issueId)
            }
            .toolbar { toolbar }
            .searchable(text: $model.searchText, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search issues")
            .safeAreaInset(edge: .top, spacing: 0) {
                if let banner = model.banner {
                    BannerView(text: banner) { model.banner = nil }
                }
            }
        }
        .sheet(item: $newIssueMachine) { target in
            NewIssueView(initialMachine: target.machine)
        }
        .sheet(item: $statusTarget) { issue in
            StatusChangeSheet(issue: issue)
        }
        .sheet(item: $photoTarget) { issue in
            AddPhotosSheet(issue: issue)
        }
        .sheet(isPresented: $showSettings) {
            NavigationStack { SettingsView() }
        }
    }

    private var issueLog: some View {
        List {
            if sizeClass != .regular {
                Section {
                    FloorMapView(onNewIssue: startNewIssue)
                        .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                        .listRowBackground(Theme.background)
                }
            }

            Section {
                let issues = model.visibleIssues
                if issues.isEmpty {
                    ContentUnavailableView(
                        model.issues.isEmpty ? "No issues yet" : "Nothing matches",
                        systemImage: "checkmark.seal",
                        description: Text(emptyText)
                    )
                    .listRowBackground(Theme.background)
                } else {
                    ForEach(issues) { issue in
                        NavigationLink(value: issue.id) {
                            IssueCardView(issue: issue)
                        }
                        .listRowBackground(Theme.surface)
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            resolveAction(for: issue)
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            if model.can(.editIssue) || model.can(.resolveIssue) {
                                Button {
                                    statusTarget = issue
                                } label: {
                                    Label("Status", systemImage: "arrow.triangle.swap")
                                }
                                .tint(Theme.accent)
                            }
                            if model.can(.editIssue) {
                                Button {
                                    photoTarget = issue
                                } label: {
                                    Label("Photo", systemImage: "camera")
                                }
                                .tint(Color(hex: "#3b82f6"))
                            }
                        }
                        .contextMenu {
                            Button("Change status", systemImage: "arrow.triangle.swap") { statusTarget = issue }
                                .disabled(!(model.can(.editIssue) || model.can(.resolveIssue)))
                            Button("Add photos", systemImage: "camera") { photoTarget = issue }
                                .disabled(!model.can(.editIssue))
                            if model.can(.createIssue) {
                                Button("New issue on \(issue.machine)", systemImage: "plus") { startNewIssue(issue.machine) }
                            }
                        }
                    }
                }
            } header: {
                IssueLogHeader()
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(Theme.background)
        .refreshable { await model.refresh() }
    }

    @ViewBuilder
    private func resolveAction(for issue: Issue) -> some View {
        if model.can(.resolveIssue) {
            if issue.resolved {
                Button {
                    statusTarget = issue
                } label: {
                    Label("Reopen", systemImage: "arrow.uturn.backward")
                }
                .tint(Color(hex: "#ef4444"))
            } else {
                Button {
                    Task {
                        do {
                            try await model.changeStatus(of: issue, to: "resolved", subStatus: "", note: "")
                        } catch {
                            model.report(error)
                        }
                    }
                } label: {
                    Label("Resolve", systemImage: "checkmark")
                }
                .tint(Theme.green)
            }
        }
    }

    private var emptyText: String {
        if model.selectedMachine != nil { return "No issues on this press for the selected range." }
        switch model.scope {
        case .open: return "Every press is clear."
        case .today: return "Nothing logged today."
        case .week: return "Nothing logged this week."
        case .all: return "Tap a press to log the first issue."
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button {
                showSettings = true
            } label: {
                AppLogo(size: 28)
            }
            .accessibilityLabel("Settings")
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
            if model.isRefreshing {
                ProgressView()
            }
            if model.can(.createIssue) {
                Button {
                    startNewIssue(model.selectedMachine ?? "")
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("New issue")
            }
        }
    }

    private func startNewIssue(_ machine: String) {
        guard model.can(.createIssue) else { return }
        newIssueMachine = NewIssueTarget(machine: machine)
    }
}

struct NewIssueTarget: Identifiable {
    let id = UUID()
    let machine: String
}

/// "ISSUE LOG · 4 issues", the time range and My Issues toggle.
private struct IssueLogHeader: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("ISSUE LOG")
                    .font(.system(.subheadline, design: .monospaced).weight(.bold))
                    .foregroundStyle(Theme.text)
                Text("\(model.visibleIssues.count) issues")
                    .font(.caption.monospaced())
                    .foregroundStyle(Theme.textMuted)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 2)
                    .overlay(Capsule().stroke(Theme.border))
                Spacer()
                if let machine = model.selectedMachine {
                    Button {
                        model.selectedMachine = nil
                    } label: {
                        Label(machine, systemImage: "xmark.circle.fill")
                            .font(.caption.weight(.semibold))
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.mini)
                    .accessibilityLabel("Clear press filter \(machine)")
                }
            }
            Picker("Range", selection: $model.scope) {
                ForEach(AppModel.Scope.allCases) { scope in
                    Text(scope.rawValue).tag(scope)
                }
            }
            .pickerStyle(.segmented)
            Toggle("My issues only", isOn: $model.onlyMine)
                .font(.footnote)
                .tint(Theme.accent)
        }
        .textCase(nil)
        .padding(.bottom, 4)
    }
}

struct BannerView: View {
    let text: String
    let onClose: () -> Void

    var body: some View {
        HStack(alignment: .top) {
            Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Color(hex: "#eab308"))
            Text(text).font(.footnote).foregroundStyle(Theme.text)
            Spacer()
            Button(action: onClose) {
                Image(systemName: "xmark").font(.footnote)
            }
            .accessibilityLabel("Dismiss")
        }
        .padding(10)
        .background(Theme.surfaceRaised)
    }
}
