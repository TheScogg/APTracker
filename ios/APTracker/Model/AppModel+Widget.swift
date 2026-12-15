import Foundation
import WidgetKit

/// Keeps the Open Press Issues widget in step with what the app has loaded.
extension AppModel {
    /// Saves the open plant's unresolved issues for the widget, and lends it the session
    /// so it can refresh while the app is closed. Called after every load or change.
    func publishWidgetSnapshot() {
        guard let membership else { return }
        let snapshot = Self.widgetSnapshot(
            plantId: membership.plantId,
            plantName: membership.displayName,
            issues: issues,
            catalog: catalog
        )
        let changed = WidgetSharedStore.saveSnapshot(snapshot)
        let baseURL = api.baseURL
        let plantId = membership.plantId
        Task { [api] in
            // The call that just succeeded left a fresh session, so this doesn't hit the network.
            guard let token = try? await api.session.validToken() else { return }
            let expiresAt = await api.session.currentExpiry
            WidgetSharedStore.saveCredentials(WidgetCredentials(sessionToken: token, expiresAt: expiresAt, apiBaseURL: baseURL, plantId: plantId))
        }
        if changed {
            WidgetCenter.shared.reloadTimelines(ofKind: WidgetSharedStore.openIssuesKind)
        }
    }

    /// Empties the widget when nobody is signed in.
    func clearWidgetSnapshot() {
        WidgetSharedStore.saveSnapshot(nil)
        WidgetSharedStore.saveCredentials(nil)
        WidgetCenter.shared.reloadTimelines(ofKind: WidgetSharedStore.openIssuesKind)
    }

    nonisolated static func widgetSnapshot(plantId: String, plantName: String, issues: [Issue], catalog: StatusCatalog, now: Date = Date()) -> OpenIssuesSnapshot {
        let open = issues
            .filter { !$0.resolved }
            .sorted { ($0.createdDate ?? .distantPast) > ($1.createdDate ?? .distantPast) }
            .map { issue -> WidgetIssue in
                let status = catalog.definition(for: issue.statusKey)
                return WidgetIssue(
                    id: issue.id,
                    machine: issue.machine,
                    headline: issue.headline,
                    statusKey: issue.statusKey,
                    statusLabel: status.label,
                    statusIcon: status.icon,
                    hexColor: catalog.hexColor(for: issue),
                    subStatus: issue.subStatusText,
                    highPriority: issue.highPriority == true,
                    createdAt: issue.createdDate,
                    statusEnteredAt: issue.statusEnteredDate,
                    reportingDateKey: issue.reportingDateKey
                )
            }
        let styles = catalog.statuses.mapValues { WidgetStatusStyle(label: $0.label, icon: $0.icon, hexColor: $0.hexColor) }
        return OpenIssuesSnapshot(plantId: plantId, plantName: plantName, generatedAt: now, issues: open, statuses: styles)
    }
}
