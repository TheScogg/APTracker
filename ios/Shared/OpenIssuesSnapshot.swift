import Foundation
import Security

// Shared by the app and the Open Issues widget (both targets compile this folder).
// The app writes a snapshot of the open plant's unresolved issues into the App Group
// container, plus a copy of its session so the widget can refresh on its own.

/// One unresolved issue, already resolved against the plant's status config.
struct WidgetIssue: Codable, Hashable, Identifiable, Sendable {
    let id: String
    let machine: String
    let headline: String
    let statusKey: String
    let statusLabel: String
    let statusIcon: String
    let hexColor: String
    let subStatus: String?
    let highPriority: Bool
    let createdAt: Date?
    let statusEnteredAt: Date?
    /// The issue's reporting day ("yyyy-MM-dd"), when the server gave one.
    let reportingDateKey: String?

    /// True when the issue was reported on the given day.
    func isReported(onDayKey dayKey: String, calendar: Calendar = .current) -> Bool {
        if let reportingDateKey, !reportingDateKey.isEmpty { return reportingDateKey == dayKey }
        guard let createdAt else { return false }
        return OpenIssuesSnapshot.dayKey(createdAt, calendar: calendar) == dayKey
    }
}

/// How a status looks, so the widget can label issues it fetched itself.
struct WidgetStatusStyle: Codable, Hashable, Sendable {
    let label: String
    let icon: String
    let hexColor: String
}

struct OpenIssuesSnapshot: Codable, Hashable, Sendable {
    let plantId: String
    let plantName: String
    let generatedAt: Date
    /// Unresolved issues, newest first.
    let issues: [WidgetIssue]
    let statuses: [String: WidgetStatusStyle]

    func reportedToday(now: Date = Date(), calendar: Calendar = .current) -> [WidgetIssue] {
        let key = Self.dayKey(now, calendar: calendar)
        return issues.filter { $0.isReported(onDayKey: key, calendar: calendar) }
    }

    /// High priority first, then the newest.
    var sortedForDisplay: [WidgetIssue] {
        issues.sorted { a, b in
            if a.highPriority != b.highPriority { return a.highPriority }
            return (a.createdAt ?? .distantPast) > (b.createdAt ?? .distantPast)
        }
    }

    func style(for statusKey: String) -> WidgetStatusStyle {
        statuses[statusKey] ?? WidgetStatusStyle(label: statusKey.capitalized, icon: "●", hexColor: "#8b949e")
    }

    static func dayKey(_ date: Date, calendar: Calendar = .current) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}

/// The session the widget borrows from the app (stored in the shared keychain group).
struct WidgetCredentials: Codable, Sendable {
    let sessionToken: String
    let expiresAt: Date?
    let apiBaseURL: URL
    let plantId: String

    var isUsable: Bool {
        guard let expiresAt else { return true }
        return expiresAt.timeIntervalSinceNow > 60
    }
}

enum WidgetSharedStore {
    /// Kind string of the Open Issues widget, used to ask WidgetKit for a reload.
    static let openIssuesKind = "OpenPressIssues"

    /// From APTRACKER_APP_GROUP in Config/APTracker.xcconfig, through each target's Info.plist.
    static var appGroupID: String? {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "APTrackerAppGroup") as? String ?? "")
            .trimmingCharacters(in: .whitespaces)
        return raw.isEmpty || raw.contains("$(") ? nil : raw
    }

    private static let snapshotFileName = "open-issues-snapshot.json"
    private static let keychainService = "com.aptracker.floor.widget"
    private static let keychainAccount = "widgetCredentials"

    private static var snapshotURL: URL? {
        guard let appGroupID,
              let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID)
        else { return nil }
        return folder.appendingPathComponent(snapshotFileName)
    }

    // Default date coding (a Double) round-trips exactly, so saveSnapshot can tell when nothing changed.
    private static let encoder = JSONEncoder()
    private static let decoder = JSONDecoder()

    // MARK: Snapshot

    static func loadSnapshot() -> OpenIssuesSnapshot? {
        guard let url = snapshotURL, let data = try? Data(contentsOf: url) else { return nil }
        return try? decoder.decode(OpenIssuesSnapshot.self, from: data)
    }

    /// Returns true when the stored snapshot changed.
    @discardableResult
    static func saveSnapshot(_ snapshot: OpenIssuesSnapshot?) -> Bool {
        guard let url = snapshotURL else { return false }
        guard let snapshot else {
            let existed = FileManager.default.fileExists(atPath: url.path)
            try? FileManager.default.removeItem(at: url)
            return existed
        }
        let previous = loadSnapshot()
        guard let data = try? encoder.encode(snapshot) else { return false }
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        // generatedAt changes every time, so compare what the widget shows.
        return previous?.issues != snapshot.issues || previous?.plantId != snapshot.plantId || previous?.statuses != snapshot.statuses
    }

    // MARK: Credentials

    static func loadCredentials() -> WidgetCredentials? {
        guard var query = keychainQuery() else { return nil }
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return try? decoder.decode(WidgetCredentials.self, from: data)
    }

    static func saveCredentials(_ credentials: WidgetCredentials?) {
        guard let query = keychainQuery() else { return }
        SecItemDelete(query as CFDictionary)
        guard let credentials, let data = try? encoder.encode(credentials) else { return }
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    private static func keychainQuery() -> [String: Any]? {
        guard let appGroupID else { return nil }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            // An App Group ID doubles as a keychain access group shared by the app and its widget.
            kSecAttrAccessGroup as String: appGroupID
        ]
    }
}
