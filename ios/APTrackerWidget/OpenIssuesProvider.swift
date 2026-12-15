import Foundation
import WidgetKit

struct OpenIssuesEntry: TimelineEntry {
    enum State {
        /// Issues to show. `isLive` is false when the widget fell back to what the app last saved.
        case loaded(OpenIssuesSnapshot, isLive: Bool)
        /// Nobody is signed in to the app yet, or no plant is open.
        case needsApp
    }

    let date: Date
    let state: State

    static let placeholder = OpenIssuesEntry(date: Date(), state: .loaded(.preview, isLive: true))
}

/// Builds the widget timeline: a fresh fetch from the server when the app's session is still good,
/// otherwise the snapshot the app last saved.
struct OpenIssuesProvider: TimelineProvider {
    /// WidgetKit spaces these out to fit its daily budget, so asking every 15 minutes is a ceiling.
    static let refreshInterval: TimeInterval = 15 * 60

    func placeholder(in context: Context) -> OpenIssuesEntry {
        .placeholder
    }

    func getSnapshot(in context: Context, completion: @escaping (OpenIssuesEntry) -> Void) {
        if context.isPreview {
            completion(.placeholder)
            return
        }
        completion(Self.storedEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<OpenIssuesEntry>) -> Void) {
        Task {
            let entry = await Self.freshEntry()
            let now = Date()
            // Also refresh just after midnight so "new today" starts over.
            let midnight = Calendar.current.nextDate(after: now, matching: DateComponents(hour: 0, minute: 1), matchingPolicy: .nextTime) ?? now
            let next = min(now.addingTimeInterval(Self.refreshInterval), midnight)
            completion(Timeline(entries: [entry], policy: .after(next)))
        }
    }

    static func storedEntry(now: Date = Date()) -> OpenIssuesEntry {
        guard let snapshot = WidgetSharedStore.loadSnapshot() else {
            return OpenIssuesEntry(date: now, state: .needsApp)
        }
        return OpenIssuesEntry(date: now, state: .loaded(snapshot, isLive: false))
    }

    static func freshEntry() async -> OpenIssuesEntry {
        let stored = WidgetSharedStore.loadSnapshot()
        guard let credentials = WidgetSharedStore.loadCredentials(), credentials.isUsable else {
            return storedEntry()
        }
        do {
            let issues = try await WidgetAPI.openIssues(credentials: credentials, statuses: stored?.statuses ?? [:])
            let snapshot = OpenIssuesSnapshot(
                plantId: credentials.plantId,
                plantName: stored?.plantId == credentials.plantId ? stored?.plantName ?? credentials.plantId : credentials.plantId,
                generatedAt: Date(),
                issues: issues,
                statuses: stored?.statuses ?? [:]
            )
            // Keep it so the next fallback is as recent as possible.
            WidgetSharedStore.saveSnapshot(snapshot)
            return OpenIssuesEntry(date: Date(), state: .loaded(snapshot, isLive: true))
        } catch WidgetAPI.Failure.sessionRejected {
            // The app renews its session; until then show what it saved.
            WidgetSharedStore.saveCredentials(nil)
            return storedEntry()
        } catch {
            return storedEntry()
        }
    }
}

/// The one call the widget makes: GET /api/plants/:plantId/issues with the app's session token.
enum WidgetAPI {
    enum Failure: Error {
        case sessionRejected
        case http(Int)
        case badURL
    }

    /// Just the issue fields the widget shows (shape from api/src/serializers.js).
    private struct IssueDTO: Decodable {
        let issueId: String
        let machineCode: String?
        let title: String?
        let note: String?
        let description: String?
        let highPriority: Bool?
        let currentStatusKey: String?
        let currentStatusLabel: String?
        let currentSubStatusKey: String?
        let currentSubStatusLabel: String?
        let currentStatusColor: String?
        let currentStatusEnteredAt: String?
        let isResolved: Bool?
        let createdAt: String?
        let openedAt: String?
        let reportingDateKey: String?
    }

    private struct ListDTO: Decodable {
        let issues: [Lossy]

        /// Skips rows that don't decode instead of failing the whole list.
        struct Lossy: Decodable {
            let value: IssueDTO?
            init(from decoder: Decoder) throws {
                value = try? IssueDTO(from: decoder)
            }
        }
    }

    static func openIssues(credentials: WidgetCredentials, statuses: [String: WidgetStatusStyle]) async throws -> [WidgetIssue] {
        guard var components = URLComponents(url: credentials.apiBaseURL, resolvingAgainstBaseURL: false) else { throw Failure.badURL }
        var allowed = CharacterSet.urlPathAllowed
        allowed.remove(charactersIn: "/")
        let plant = credentials.plantId.addingPercentEncoding(withAllowedCharacters: allowed) ?? credentials.plantId
        let basePath = components.percentEncodedPath.hasSuffix("/") ? String(components.percentEncodedPath.dropLast()) : components.percentEncodedPath
        components.percentEncodedPath = basePath + "/api/plants/\(plant)/issues"
        components.queryItems = [URLQueryItem(name: "limit", value: "500")]
        guard let url = components.url else { throw Failure.badURL }

        var request = URLRequest(url: url)
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(credentials.sessionToken)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw Failure.sessionRejected }
        guard (200..<300).contains(status) else { throw Failure.http(status) }

        let list = try JSONDecoder().decode(ListDTO.self, from: data)
        return list.issues.compactMap(\.value).compactMap { dto in
            let key = dto.currentStatusKey?.isEmpty == false ? dto.currentStatusKey! : (dto.isResolved == true ? "resolved" : "open")
            guard dto.isResolved != true, key != "resolved" else { return nil }
            let style = statuses[key]
            let headline = [dto.title, dto.note, dto.description]
                .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
                .first { !$0.isEmpty } ?? "No Description Provided"
            let sub = dto.currentSubStatusLabel ?? dto.currentSubStatusKey
            return WidgetIssue(
                id: dto.issueId,
                machine: dto.machineCode ?? "",
                headline: headline,
                statusKey: key,
                statusLabel: style?.label ?? dto.currentStatusLabel ?? key.capitalized,
                statusIcon: style?.icon ?? "●",
                hexColor: style?.hexColor ?? Self.hex(dto.currentStatusColor) ?? "#8b949e",
                subStatus: sub?.isEmpty == false ? sub : nil,
                highPriority: dto.highPriority == true,
                createdAt: parseISO(dto.createdAt ?? dto.openedAt),
                statusEnteredAt: parseISO(dto.currentStatusEnteredAt),
                reportingDateKey: dto.reportingDateKey
            )
        }
        .sorted { ($0.createdAt ?? .distantPast) > ($1.createdAt ?? .distantPast) }
    }

    private static func hex(_ value: String?) -> String? {
        guard let value = value?.trimmingCharacters(in: .whitespaces), value.hasPrefix("#"),
              [4, 7, 9].contains(value.count) else { return nil }
        return value
    }

    private static func parseISO(_ value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: value) { return date }
        return ISO8601DateFormatter().date(from: value)
    }
}

extension OpenIssuesSnapshot {
    /// Sample data for the widget gallery.
    static var preview: OpenIssuesSnapshot {
        let now = Date()
        func issue(_ id: String, _ machine: String, _ text: String, _ key: String, _ label: String, _ icon: String, _ hex: String, minutesAgo: Double, hot: Bool = false) -> WidgetIssue {
            WidgetIssue(id: id, machine: machine, headline: text, statusKey: key, statusLabel: label, statusIcon: icon, hexColor: hex,
                        subStatus: nil, highPriority: hot, createdAt: now.addingTimeInterval(-minutesAgo * 60),
                        statusEnteredAt: now.addingTimeInterval(-minutesAgo * 30), reportingDateKey: nil)
        }
        return OpenIssuesSnapshot(
            plantId: "preview",
            plantName: "Plant 4",
            generatedAt: now,
            issues: [
                issue("1", "4.11", "Die leaking oil at the back platen", "maintenance", "Maintenance", "🔧", "#eab308", minutesAgo: 25, hot: true),
                issue("2", "2.07", "Short shots on cavity 3", "quality", "Quality", "✨", "#06b6d4", minutesAgo: 70),
                issue("3", "1.02", "Robot dropping parts", "controlman", "Controlman", "🎛️", "#38bdf8", minutesAgo: 140),
                issue("4", "3.15", "Mold change scheduled", "open", "Open", "📍", "#ef4444", minutesAgo: 60 * 20)
            ],
            statuses: [:]
        )
    }
}
