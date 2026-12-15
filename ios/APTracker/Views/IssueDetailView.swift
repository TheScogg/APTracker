import SwiftUI

/// Issue detail: status, photos and the event timeline.
struct IssueDetailView: View {
    @Environment(AppModel.self) private var model
    let issueId: String

    @State private var events: [IssueEvent] = []
    @State private var attachments: [IssueAttachment] = []
    @State private var loading = false
    @State private var loadError: String?
    @State private var showStatus = false
    @State private var showPhotos = false
    @State private var viewing: IssueAttachment?

    private var issue: Issue? { model.issues.first { $0.id == issueId } }

    var body: some View {
        Group {
            if let issue {
                content(issue)
            } else if loading {
                ProgressView()
            } else {
                ContentUnavailableView("Issue not found", systemImage: "questionmark.folder", description: Text(loadError ?? "It may have been deleted."))
            }
        }
        .background(Theme.background)
        .navigationTitle(issue.map { "Press \($0.machine)" } ?? "Issue")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: issue?.updatedAt) { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showStatus) {
            if let issue { StatusChangeSheet(issue: issue) }
        }
        .sheet(isPresented: $showPhotos) {
            if let issue { AddPhotosSheet(issue: issue) }
        }
        .fullScreenCover(item: $viewing) { attachment in
            PhotoViewer(attachment: attachment)
        }
    }

    @ViewBuilder
    private func content(_ issue: Issue) -> some View {
        let status = model.catalog.definition(for: issue.statusKey)
        List {
            Section {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .top, spacing: 10) {
                        MachineBadge(code: issue.machine)
                        Text(issue.headline)
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(Theme.text)
                    }
                    HStack(spacing: 8) {
                        StatusPill(status: status)
                        if let shift = Formatting.shiftLabel(issue.reportingShiftKey) { ShiftBadge(label: shift) }
                        if issue.highPriority == true {
                            Label("High priority", systemImage: "flame.fill").font(.caption).foregroundStyle(Theme.red)
                        }
                    }
                    if let sub = issue.subStatusText {
                        Text(sub).font(.subheadline.weight(.medium)).foregroundStyle(status.color)
                    }
                    if let description = issue.description, !description.isEmpty, description != issue.headline {
                        Text(description).font(.body).foregroundStyle(Theme.textMuted)
                    }
                    Group {
                        if let created = issue.createdDate {
                            Text("Logged \(created.formatted(date: .abbreviated, time: .shortened))\(issue.createdByName.map { " by \($0)" } ?? "")")
                        }
                        if let entered = issue.statusEnteredDate {
                            Text("\(status.label) since \(entered.formatted(date: .abbreviated, time: .shortened))\(issue.currentStatusEnteredByName.map { " · \($0)" } ?? "")")
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(Theme.textMuted)
                }
                .padding(.vertical, 4)

                HStack(spacing: 10) {
                    if model.can(.editIssue) || model.can(.resolveIssue) {
                        Button {
                            showStatus = true
                        } label: {
                            Label(issue.resolved ? "Reopen" : "Change status", systemImage: issue.resolved ? "arrow.uturn.backward" : "arrow.triangle.swap")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    if model.can(.editIssue) {
                        Button {
                            showPhotos = true
                        } label: {
                            Label("Add photos", systemImage: "camera")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                    }
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
            .listRowBackground(Theme.surface)

            let photos = attachments.filter(\.isPhoto)
            if !photos.isEmpty {
                Section("Photos (\(photos.count))") {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(photos) { photo in
                                Button { viewing = photo } label: {
                                    RemoteImage(url: photo.url)
                                        .frame(width: 110, height: 110)
                                        .clipShape(RoundedRectangle(cornerRadius: 8))
                                }
                                .accessibilityLabel("Photo \(photo.fileName ?? "")")
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }
                .listRowBackground(Theme.surface)
            }

            Section("Timeline") {
                if events.isEmpty {
                    if loading {
                        ProgressView()
                    } else {
                        ForEach(Array(issue.statusHistory.enumerated().reversed()), id: \.offset) { _, entry in
                            HistoryRow(entry: entry)
                        }
                    }
                } else {
                    ForEach(events.reversed()) { event in
                        TimelineRow(event: event)
                    }
                }
                if let loadError {
                    Text(loadError).font(.footnote).foregroundStyle(Theme.red)
                }
            }
            .listRowBackground(Theme.surface)
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
    }

    private func load() async {
        guard let plantId = model.membership?.plantId else { return }
        loading = true
        defer { loading = false }
        do {
            async let fresh = model.api.issue(plantId: plantId, issueId: issueId)
            async let loadedEvents = model.api.events(plantId: plantId, issueId: issueId)
            async let loadedAttachments = model.api.attachments(plantId: plantId, issueId: issueId)
            let (issue, events, attachments) = try await (fresh, loadedEvents, loadedAttachments)
            if issue.updatedAt != self.issue?.updatedAt || self.issue == nil { model.replace(issue) }
            self.events = events
            self.attachments = attachments
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
    }
}

/// One event from /issues/:id/events.
private struct TimelineRow: View {
    @Environment(AppModel.self) private var model
    let event: IssueEvent

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Circle()
                .fill(dotColor)
                .frame(width: 10, height: 10)
                .padding(.top, 5)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.text)
                if let detail, !detail.isEmpty {
                    Text(detail).font(.footnote).foregroundStyle(Theme.textMuted)
                }
                HStack(spacing: 4) {
                    if let name = event.actorName, !name.isEmpty { Text(name) }
                    if let date = event.date { Text("· \(date.formatted(date: .abbreviated, time: .shortened))") }
                }
                .font(.caption)
                .foregroundStyle(Theme.textSubtle)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var payload: JSONValue { event.payload ?? .null }

    private var title: String {
        switch event.eventType {
        case "issue_created": return "Issue logged"
        case "status_changed":
            let to = model.catalog.definition(for: payload["toStatusKey"]?.stringValue)
            let sub = payload["toSubStatusKey"]?.stringValue ?? ""
            return "\(to.icon) \(to.label)" + (sub.isEmpty ? "" : " · \(sub)")
        case "issue_resolved": return "Resolved"
        case "issue_reopened": return "Reopened"
        case "photo_attached":
            let count = Int(payload["count"]?.doubleValue ?? 1)
            return count == 1 ? "Photo added" : "\(count) photos added"
        case "issue_edited": return "Issue edited"
        case "workflow_state_changed": return "Workflow updated"
        case let other?: return other.replacingOccurrences(of: "_", with: " ").capitalized
        case nil: return "Update"
        }
    }

    private var detail: String? {
        switch event.eventType {
        case "status_changed":
            return payload["note"]?.stringValue
        case "issue_resolved":
            return payload["resolutionNote"]?.stringValue
        case "issue_reopened":
            return payload["reason"]?.stringValue
        case "issue_created", "photo_attached":
            return payload["note"]?.stringValue
        default:
            return payload["note"]?.stringValue
        }
    }

    private var dotColor: Color {
        switch event.eventType {
        case "status_changed": return model.catalog.definition(for: payload["toStatusKey"]?.stringValue).color
        case "issue_resolved": return Theme.green
        case "issue_reopened": return Theme.red
        default: return Theme.textMuted
        }
    }
}

/// Fallback timeline from the issue's status history, for issues without events.
private struct HistoryRow: View {
    @Environment(AppModel.self) private var model
    let entry: StatusHistoryEntry

    var body: some View {
        let status = model.catalog.definition(for: entry.status)
        HStack(alignment: .top, spacing: 10) {
            Circle().fill(status.color).frame(width: 10, height: 10).padding(.top, 5)
            VStack(alignment: .leading, spacing: 3) {
                Text("\(status.icon) \(status.label)" + ((entry.subStatus ?? "").isEmpty ? "" : " · \(entry.subStatus!)"))
                    .font(.subheadline.weight(.semibold))
                if let note = entry.note, !note.isEmpty {
                    Text(note).font(.footnote).foregroundStyle(Theme.textMuted)
                }
                Text([entry.by, entry.dateTime].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(Theme.textSubtle)
            }
        }
    }
}

struct RemoteImage: View {
    let url: URL?
    var contentMode: ContentMode = .fill

    var body: some View {
        AsyncImage(url: url) { phase in
            switch phase {
            case .success(let image):
                image.resizable().aspectRatio(contentMode: contentMode)
            case .failure:
                Image(systemName: "photo.badge.exclamationmark")
                    .foregroundStyle(Theme.textMuted)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Theme.surfaceRaised)
            default:
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Theme.surfaceRaised)
            }
        }
    }
}

private struct PhotoViewer: View {
    @Environment(\.dismiss) private var dismiss
    let attachment: IssueAttachment

    var body: some View {
        NavigationStack {
            RemoteImage(url: attachment.url, contentMode: .fit)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color.black)
                .navigationTitle(attachment.uploadedByName ?? "Photo")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") { dismiss() }
                    }
                    if let url = attachment.url {
                        ToolbarItem(placement: .topBarLeading) {
                            ShareLink(item: url)
                        }
                    }
                }
        }
    }
}
