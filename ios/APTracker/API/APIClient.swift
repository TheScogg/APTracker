import Foundation

enum APIError: LocalizedError {
    case http(status: Int, message: String)
    case invalidResponse(String)

    var errorDescription: String? {
        switch self {
        case .http(let status, let message):
            switch status {
            case 401: return "Your session ended. Please sign in again."
            case 403: return message.isEmpty || message == "Permission denied"
                ? "You don't have permission to do that in this plant."
                : message
            default: return message.isEmpty ? "The server answered \(status)." : message
            }
        case .invalidResponse(let detail):
            return "The server sent something unexpected (\(detail))."
        }
    }

    var status: Int? {
        if case .http(let status, _) = self { return status }
        return nil
    }
}

/// Client for the AP Tracker Worker API. Every call carries the app session token.
final class APIClient: @unchecked Sendable {
    let session: SessionManager
    private let urlSession: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    init(urlSession: URLSession = .shared) {
        self.urlSession = urlSession
        let client = UnownedClient(urlSession: urlSession)
        self.session = SessionManager(exchange: { idToken in try await client.exchange(googleIDToken: idToken) })
    }

    var baseURL: URL { AppConfig.apiBaseURL }

    // MARK: - User and plant

    func me() async throws -> MeResponse {
        try await send("GET", "/api/me")
    }

    func setLastPlant(_ plantId: String) async throws {
        let _: JSONValue = try await send("PATCH", "/api/me", body: ["lastPlantId": plantId])
    }

    func bootstrap(plantId: String) async throws -> PlantBootstrap {
        try await send("GET", "/api/plants/\(seg(plantId))/bootstrap")
    }

    // MARK: - Issues

    func issues(plantId: String, limit: Int = 500) async throws -> [Issue] {
        let response: IssueListResponse = try await send("GET", "/api/plants/\(seg(plantId))/issues", query: ["limit": String(limit)])
        return response.issues
    }

    func issue(plantId: String, issueId: String) async throws -> Issue {
        let response: IssueResponse = try await send("GET", "/api/plants/\(seg(plantId))/issues/\(seg(issueId))")
        return response.issue
    }

    func events(plantId: String, issueId: String) async throws -> [IssueEvent] {
        let response: IssueEventsResponse = try await send("GET", "/api/plants/\(seg(plantId))/issues/\(seg(issueId))/events")
        return response.events
    }

    func attachments(plantId: String, issueId: String) async throws -> [IssueAttachment] {
        let response: AttachmentsResponse = try await send("GET", "/api/plants/\(seg(plantId))/issues/\(seg(issueId))/attachments")
        return response.attachments
    }

    /// POST /api/plants/:plantId/issues/:issueId/status (server/status-change.mjs).
    func changeStatus(plantId: String, issueId: String, statusKey: String, subStatusKey: String, note: String, requestId: String) async throws -> Issue {
        let body: [String: String] = [
            "statusKey": statusKey,
            "subStatusKey": subStatusKey,
            "note": note,
            "dateTime": Formatting.webDateTime(Date()),
            "requestId": requestId,
            "source": "ios"
        ]
        let response: IssueResponse = try await send("POST", "/api/plants/\(seg(plantId))/issues/\(seg(issueId))/status", body: body)
        return response.issue
    }

    /// Uploads one JPEG under plants/:plantId/issues/:issueId/photos/.
    func uploadPhoto(plantId: String, issueId: String, jpeg: Data, fileName: String, takenAt: Date) async throws -> UploadedAttachment {
        let body: [String: String] = [
            "scope": "issue",
            "issueId": issueId,
            "fileName": fileName,
            "contentType": "image/jpeg",
            "dataUrl": "data:image/jpeg;base64," + jpeg.base64EncodedString()
        ]
        let response: UploadResponse = try await send("POST", "/api/plants/\(seg(plantId))/attachments/upload", body: body)
        var attachment = response.attachment
        attachment.takenAt = Formatting.iso(takenAt)
        return attachment
    }

    /// Adds already uploaded photos to an issue (needs canEditIssue).
    func addPhotos(plantId: String, issueId: String, photos: [UploadedAttachment], note: String, requestId: String) async throws -> Issue {
        struct Body: Encodable {
            let attachments: [UploadedAttachment]
            let note: String
            let requestId: String
            let source: String
        }
        let response: IssueResponse = try await send(
            "POST", "/api/plants/\(seg(plantId))/issues/\(seg(issueId))/attachments",
            body: Body(attachments: photos, note: note, requestId: requestId, source: "ios")
        )
        return response.issue
    }

    /// Logs a new Open issue for a press (needs canCreateIssue). The server builds it like the web app does.
    func createIssue(plantId: String, issueId: String, machineCode: String, note: String, photos: [UploadedAttachment], at date: Date = Date()) async throws -> Issue {
        struct Body: Encodable {
            let issueId: String
            let machineCode: String
            let note: String
            let dateTime: String
            let dateKey: String
            let localMinutes: Int
            let photos: [UploadedAttachment]
            let source: String
        }
        let body = Body(
            issueId: issueId,
            machineCode: machineCode,
            note: note,
            dateTime: Formatting.webDateTime(date),
            dateKey: Formatting.dateKey(date),
            localMinutes: Formatting.minutesIntoDay(date),
            photos: photos,
            source: "ios"
        )
        let response: IssueResponse = try await send("POST", "/api/plants/\(seg(plantId))/capture/issues", body: body)
        return response.issue
    }

    static func newIssueId() -> String {
        "ios_" + UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    }

    // MARK: - Plumbing

    private func seg(_ value: String) -> String {
        var allowed = CharacterSet.urlPathAllowed
        allowed.remove(charactersIn: "/")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    private func makeRequest(_ method: String, _ path: String, query: [String: String], body: Data?, token: String) throws -> URLRequest {
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw APIError.invalidResponse("bad server address")
        }
        let basePath = components.percentEncodedPath.hasSuffix("/") ? String(components.percentEncodedPath.dropLast()) : components.percentEncodedPath
        components.percentEncodedPath = basePath + path
        if !query.isEmpty {
            components.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        guard let url = components.url else { throw APIError.invalidResponse("bad URL") }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = body != nil && body!.count > 500_000 ? 120 : 30
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return request
    }

    private func send<Response: Decodable>(_ method: String, _ path: String, query: [String: String] = [:]) async throws -> Response {
        try await perform(method, path, query: query, body: nil)
    }

    private func send<Response: Decodable, Body: Encodable>(_ method: String, _ path: String, query: [String: String] = [:], body: Body) async throws -> Response {
        try await perform(method, path, query: query, body: try encoder.encode(body))
    }

    private func perform<Response: Decodable>(_ method: String, _ path: String, query: [String: String], body: Data?) async throws -> Response {
        var token = try await session.validToken()
        var (data, http) = try await load(try makeRequest(method, path, query: query, body: body, token: token))
        if http.statusCode == 401 {
            token = try await session.renewAfterRejection(of: token)
            (data, http) = try await load(try makeRequest(method, path, query: query, body: body, token: token))
        }
        guard (200..<300).contains(http.statusCode) else {
            if http.statusCode == 401 { await session.signOut() }
            let message = (try? decoder.decode(APIErrorBody.self, from: data))?.error ?? ""
            throw APIError.http(status: http.statusCode, message: message)
        }
        do {
            return try decoder.decode(Response.self, from: data)
        } catch {
            if (http.value(forHTTPHeaderField: "Content-Type") ?? "").contains("text/html") {
                throw APIError.invalidResponse("a web page instead of data; check the server address in Settings")
            }
            throw APIError.invalidResponse(String(describing: error))
        }
    }

    private func load(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await urlSession.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.invalidResponse("no HTTP response") }
        return (data, http)
    }
}

/// The one call that doesn't use an app session: trading a Google ID token for one.
private struct UnownedClient: Sendable {
    let urlSession: URLSession

    func exchange(googleIDToken: String) async throws -> SessionExchangeResponse {
        var components = URLComponents(url: AppConfig.apiBaseURL, resolvingAgainstBaseURL: false)!
        components.percentEncodedPath = components.percentEncodedPath.trimmingCharacters(in: CharacterSet(charactersIn: "/")).isEmpty
            ? "/api/session/exchange"
            : "/" + components.percentEncodedPath.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/api/session/exchange"
        var request = URLRequest(url: components.url!)
        request.httpMethod = "POST"
        request.timeoutInterval = 30
        request.setValue("Bearer \(googleIDToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await urlSession.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode(APIErrorBody.self, from: data))?.error ?? ""
            throw APIError.http(status: status == 401 ? 400 : status, message: message.isEmpty
                ? "The server didn't accept this Google account."
                : "The server didn't accept this Google account: \(message)")
        }
        return try JSONDecoder().decode(SessionExchangeResponse.self, from: data)
    }
}
