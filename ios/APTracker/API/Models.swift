import Foundation

// Shapes returned by the AP Tracker Worker (server/d1-api.js, api/src/serializers.js).
// Everything is optional where older rows may leave a field empty.

struct SessionExchangeResponse: Decodable, Sendable {
    let sessionToken: String
    let expiresAt: String?
}

struct MeResponse: Decodable {
    let user: UserProfile?
    let plants: [PlantMembership]
}

struct UserProfile: Decodable, Hashable {
    let uid: String
    let email: String?
    let displayName: String?
    let fullName: String?
    let photoUrl: String?
    let lastPlantId: String?

    var bestName: String {
        [fullName, displayName, email].compactMap { $0 }.first { !$0.isEmpty } ?? uid
    }
}

struct PlantMembership: Decodable, Hashable, Identifiable {
    let plantId: String
    let plantName: String?
    let role: String?
    let isActive: Bool?
    let permissions: [String: JSONValue]?

    var id: String { plantId }
    var displayName: String { (plantName?.isEmpty == false ? plantName : nil) ?? plantId }

    func can(_ permission: Permission) -> Bool {
        permissions?[permission.rawValue]?.boolValue == true
    }
}

enum Permission: String {
    case viewPlant = "canViewPlant"
    case createIssue = "canCreateIssue"
    case editIssue = "canEditIssue"
    case resolveIssue = "canResolveIssue"
}

struct PlantBootstrap: Decodable {
    let plant: Plant?
    let statusConfig: StatusConfigPayload?
    let pressConfig: PressConfigPayload?
}

struct Plant: Decodable, Hashable {
    let plantId: String
    let name: String?
    let timezone: String?
}

struct StatusConfigPayload: Decodable {
    let statuses: [String: StatusDefinition]?

    private enum CodingKeys: String, CodingKey { case statuses }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        // Skip entries that don't decode (for example "__meta" keys) instead of failing the whole plant.
        let raw = try container.decodeIfPresent([String: JSONValue].self, forKey: .statuses) ?? [:]
        var parsed: [String: StatusDefinition] = [:]
        for (key, value) in raw where !key.hasPrefix("__") {
            if let def = StatusDefinition(key: key, json: value) { parsed[key] = def }
        }
        statuses = parsed
    }
}

struct PressConfigPayload: Decodable {
    /// Row name -> machine codes, as the web app stores it.
    let presses: [String: [String]]

    private enum CodingKeys: String, CodingKey { case presses }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let raw = try container.decodeIfPresent(JSONValue.self, forKey: .presses)
        var parsed: [String: [String]] = [:]
        if let object = raw?.objectValue {
            for (row, machines) in object {
                parsed[row] = (machines.arrayValue ?? []).compactMap { $0.stringValue }.filter { !$0.isEmpty }
            }
        }
        presses = parsed
    }

    init(presses: [String: [String]]) {
        self.presses = presses
    }
}

struct IssueListResponse: Decodable {
    let issues: [Issue]
    let nextCursor: String?

    private enum CodingKeys: String, CodingKey { case issues, nextCursor }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        // One odd legacy row shouldn't hide the whole floor.
        issues = try c.decodeIfPresent(LossyArray<Issue>.self, forKey: .issues)?.values ?? []
        nextCursor = try c.decodeIfPresent(String.self, forKey: .nextCursor)
    }
}

/// Decodes the elements that parse and skips the rest.
struct LossyArray<Element: Decodable>: Decodable {
    let values: [Element]

    init(from decoder: Decoder) throws {
        var container = try decoder.unkeyedContainer()
        var result: [Element] = []
        while !container.isAtEnd {
            if let value = try? container.decode(Element.self) {
                result.append(value)
            } else {
                _ = try? container.decode(JSONValue.self)
            }
        }
        values = result
    }
}

struct IssueResponse: Decodable {
    let issue: Issue
}

struct Issue: Decodable, Identifiable, Hashable {
    let issueId: String
    let plantId: String?
    let machineCode: String?
    let note: String?
    let description: String?
    let title: String?
    let highPriority: Bool?
    let currentStatusKey: String?
    let currentSubStatusKey: String?
    let currentStatusLabel: String?
    let currentSubStatusLabel: String?
    let currentStatusColor: String?
    let currentStatusEnteredAt: String?
    let currentStatusEnteredByName: String?
    let isOpen: Bool?
    let isResolved: Bool?
    let openedAt: String?
    let resolvedAt: String?
    let reportingDateKey: String?
    let reportingShiftKey: String?
    let latestNotePreview: String?
    let photoCount: Int?
    let createdByUid: String?
    let createdByName: String?
    let createdAt: String?
    let updatedAt: String?
    let legacyStatusHistory: [JSONValue]?

    var statusHistory: [StatusHistoryEntry] {
        (legacyStatusHistory ?? []).compactMap(StatusHistoryEntry.init(json:))
    }

    var id: String { issueId }

    var statusKey: String { currentStatusKey?.isEmpty == false ? currentStatusKey! : (resolved ? "resolved" : "open") }
    var resolved: Bool { isResolved == true || currentStatusKey == "resolved" }
    var machine: String { machineCode ?? "" }
    var createdDate: Date? { Formatting.date(fromISO: createdAt ?? openedAt) }
    var updatedDate: Date? { Formatting.date(fromISO: updatedAt) }
    var statusEnteredDate: Date? { Formatting.date(fromISO: currentStatusEnteredAt) }

    /// The headline the web issue card shows.
    var headline: String {
        let text = [title, note, description].compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }.first { !$0.isEmpty }
        return text ?? "No Description Provided"
    }

    var subStatusText: String? {
        let value = currentSubStatusLabel ?? currentSubStatusKey
        return value?.isEmpty == false ? value : nil
    }
}

struct StatusHistoryEntry: Hashable {
    let status: String?
    let subStatus: String?
    let note: String?
    let dateTime: String?
    let by: String?

    init?(json: JSONValue) {
        guard json.objectValue != nil else { return nil }
        status = json["status"]?.stringValue
        subStatus = json["subStatus"]?.stringValue
        note = json["note"]?.stringValue
        dateTime = json["dateTime"]?.stringValue
        by = json["by"]?.stringValue
    }
}

struct IssueEventsResponse: Decodable {
    let events: [IssueEvent]

    private enum CodingKeys: String, CodingKey { case events }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        events = try c.decodeIfPresent(LossyArray<IssueEvent>.self, forKey: .events)?.values ?? []
    }
}

struct IssueEvent: Decodable, Identifiable, Hashable {
    let eventId: String
    let eventType: String?
    let eventAt: String?
    let actorName: String?
    let payload: JSONValue?

    var id: String { eventId }
    var date: Date? { Formatting.date(fromISO: eventAt) }
}

struct AttachmentsResponse: Decodable {
    let attachments: [IssueAttachment]

    private enum CodingKeys: String, CodingKey { case attachments }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        attachments = try c.decodeIfPresent(LossyArray<IssueAttachment>.self, forKey: .attachments)?.values ?? []
    }
}

struct IssueAttachment: Decodable, Identifiable, Hashable {
    let attachmentId: String
    let type: String?
    let fileName: String?
    let storagePath: String?
    let downloadUrl: String?
    let uploadedByName: String?
    let takenAt: String?
    let uploadedAt: String?

    var id: String { attachmentId }
    var url: URL? { downloadUrl.flatMap { URL(string: $0) } }
    var isPhoto: Bool { (type ?? "photo") == "photo" }
}

struct UploadResponse: Decodable {
    let attachment: UploadedAttachment
}

struct UploadedAttachment: Codable, Hashable {
    let storageBucket: String?
    let storagePath: String
    let contentType: String?
    let sizeBytes: Int?
    let fileName: String?
    let downloadUrl: String?
    var takenAt: String?
}

struct APIErrorBody: Decodable {
    let error: String?
}
