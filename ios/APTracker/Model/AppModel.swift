import Foundation
import Observation
import UIKit

/// App-wide state: who is signed in, which plant is open, and its issues.
@MainActor
@Observable
final class AppModel {
    enum Phase: Equatable {
        case launching
        case signedOut
        case choosingPlant
        case ready
    }

    enum Scope: String, CaseIterable, Identifiable {
        case open = "Open"
        case today = "Today"
        case week = "Week"
        case all = "All"
        var id: String { rawValue }
    }

    let api: APIClient

    var phase: Phase = .launching
    var signInError: String?
    var isSigningIn = false
    var banner: String?

    var profile: UserProfile?
    var plants: [PlantMembership] = []
    var membership: PlantMembership?
    var catalog = StatusCatalog(statuses: nil)
    var layout = PressLayout(presses: [:])

    var issues: [Issue] = []
    var isRefreshing = false
    var lastRefreshed: Date?

    // Filters (mirroring the web header: time range, my issues, row chips, selected press, search).
    var scope: Scope = .open
    var onlyMine = false
    var hiddenRows: Set<String> = []
    var selectedMachine: String?
    var searchText = ""

    /// Set when the app couldn't reach the server at launch but still has a saved session.
    var canRetryLaunch = false

    @ObservationIgnored private var pollTask: Task<Void, Never>?
    @ObservationIgnored private let googleOAuth = GoogleOAuth()
    private static let fileStamp: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd HH.mm.ss"
        return f
    }()
    static let pollInterval: Duration = .seconds(20)

    init(api: APIClient = APIClient()) {
        self.api = api
    }

    // MARK: - Session

    func start() async {
        guard phase == .launching else { return }
        if await api.session.hasStoredSession {
            await loadUser()
        } else {
            phase = .signedOut
        }
    }

    func retryLaunch() async {
        canRetryLaunch = false
        signInError = nil
        phase = .launching
        await loadUser()
    }

    func signIn() async {
        canRetryLaunch = false
        signInError = nil
        isSigningIn = true
        defer { isSigningIn = false }
        do {
            let hint = await api.session.signedInEmail
            let tokens = try await googleOAuth.signIn(loginHint: hint)
            try await api.session.signIn(with: tokens, email: nil)
            await loadUser()
        } catch GoogleOAuthError.cancelled {
            // Nothing to show.
        } catch {
            signInError = error.localizedDescription
        }
    }

    func signOut() async {
        stopPolling()
        await api.session.signOut()
        profile = nil
        plants = []
        membership = nil
        issues = []
        phase = .signedOut
        clearWidgetSnapshot()
    }

    private func loadUser() async {
        do {
            let me = try await api.me()
            profile = me.user
            await api.session.rememberEmail(me.user?.email)
            plants = me.plants.filter { $0.isActive != false }
            if plants.isEmpty {
                signInError = "This Google account isn't a member of any AP Tracker plant yet. Ask a plant admin to add \(me.user?.email ?? "you")."
                await api.session.signOut()
                phase = .signedOut
                return
            }
            let remembered = UserDefaults.standard.string(forKey: "lastPlantId") ?? me.user?.lastPlantId
            if let match = plants.first(where: { $0.plantId == remembered }) ?? (plants.count == 1 ? plants.first : nil) {
                await open(plant: match)
            } else {
                phase = .choosingPlant
            }
        } catch {
            handle(error, signedOutMessage: true)
        }
    }

    // MARK: - Plant

    func open(plant: PlantMembership) async {
        stopPolling()
        membership = plant
        issues = []
        selectedMachine = nil
        hiddenRows = []
        UserDefaults.standard.set(plant.plantId, forKey: "lastPlantId")
        do {
            async let bootstrap = api.bootstrap(plantId: plant.plantId)
            async let firstIssues = api.issues(plantId: plant.plantId)
            let (config, loaded) = try await (bootstrap, firstIssues)
            catalog = StatusCatalog(statuses: config.statusConfig?.statuses)
            layout = PressLayout(presses: config.pressConfig?.presses ?? [:])
            issues = loaded
            lastRefreshed = Date()
            phase = .ready
            publishWidgetSnapshot()
            startPolling()
            let plantId = plant.plantId
            Task { try? await api.setLastPlant(plantId) }
        } catch {
            handle(error)
            if phase != .signedOut { phase = .choosingPlant }
        }
    }

    func choosePlant() {
        stopPolling()
        phase = .choosingPlant
    }

    // MARK: - Issues

    func refresh() async {
        guard let plantId = membership?.plantId, !isRefreshing else { return }
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let loaded = try await api.issues(plantId: plantId)
            guard membership?.plantId == plantId else { return } // plant changed meanwhile
            issues = loaded
            lastRefreshed = Date()
            publishWidgetSnapshot()
            if banner?.hasPrefix("Can't reach") == true { banner = nil }
        } catch {
            handle(error)
        }
    }

    /// Polls like the web app's SQL mode does, only while the app is on screen.
    func startPolling() {
        guard phase == .ready, pollTask == nil else { return }
        pollTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: AppModel.pollInterval)
                guard !Task.isCancelled, let self else { return }
                await self.refresh()
            }
        }
    }

    func stopPolling() {
        pollTask?.cancel()
        pollTask = nil
    }

    func replace(_ issue: Issue) {
        if let index = issues.firstIndex(where: { $0.id == issue.id }) {
            issues[index] = issue
        } else {
            issues.insert(issue, at: 0)
        }
        publishWidgetSnapshot()
    }

    func can(_ permission: Permission) -> Bool {
        membership?.can(permission) == true
    }

    func canChange(_ issue: Issue, to statusKey: String) -> Bool {
        let resolving = statusKey == "resolved" || issue.resolved
        return can(resolving ? .resolveIssue : .editIssue)
    }

    func changeStatus(of issue: Issue, to statusKey: String, subStatus: String, note: String) async throws {
        guard let plantId = membership?.plantId else { return }
        let updated = try await api.changeStatus(
            plantId: plantId,
            issueId: issue.id,
            statusKey: statusKey,
            subStatusKey: subStatus,
            note: note,
            requestId: UUID().uuidString
        )
        replace(updated)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }

    func createIssue(machine: String, note: String, photos: [PendingPhoto], progress: @escaping (String) -> Void) async throws -> Issue {
        guard let plantId = membership?.plantId else { throw APIError.invalidResponse("no plant open") }
        let issueId = APIClient.newIssueId()
        let uploaded = try await upload(photos, plantId: plantId, issueId: issueId, machine: machine, progress: progress)
        progress("Saving issue…")
        let issue = try await api.createIssue(plantId: plantId, issueId: issueId, machineCode: machine, note: note, photos: uploaded)
        replace(issue)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        return issue
    }

    func addPhotos(to issue: Issue, photos: [PendingPhoto], note: String, progress: @escaping (String) -> Void) async throws {
        guard let plantId = membership?.plantId, !photos.isEmpty else { return }
        let uploaded = try await upload(photos, plantId: plantId, issueId: issue.id, machine: issue.machine, progress: progress)
        progress("Saving…")
        let updated = try await api.addPhotos(plantId: plantId, issueId: issue.id, photos: uploaded, note: note, requestId: UUID().uuidString)
        replace(updated)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }

    private func upload(_ photos: [PendingPhoto], plantId: String, issueId: String, machine: String, progress: (String) -> Void) async throws -> [UploadedAttachment] {
        var uploaded: [UploadedAttachment] = []
        for (index, photo) in photos.enumerated() {
            progress(photos.count == 1 ? "Uploading photo…" : "Uploading photo \(index + 1) of \(photos.count)…")
            guard let jpeg = ImagePrep.jpeg(from: photo.image) else { continue }
            let stamp = Self.fileStamp.string(from: photo.takenAt)
            let safeMachine = machine.replacingOccurrences(of: "[^A-Za-z0-9._-]+", with: "-", options: .regularExpression)
            let fileName = "Press \(safeMachine) \(stamp)-\(index + 1).jpg"
            uploaded.append(try await api.uploadPhoto(plantId: plantId, issueId: issueId, jpeg: jpeg, fileName: fileName, takenAt: photo.takenAt))
        }
        return uploaded
    }

    // MARK: - Filtering

    /// Issues in the selected time range, before row/press/search filters (the map uses these).
    var scopedIssues: [Issue] {
        let now = Date()
        let todayKey = Formatting.dateKey(now)
        let weekAgo = now.addingTimeInterval(-7 * 24 * 3600)
        return issues.filter { issue in
            if onlyMine, let uid = profile?.uid, issue.createdByUid != uid { return false }
            switch scope {
            case .open:
                return !issue.resolved
            case .today:
                if let key = issue.reportingDateKey, !key.isEmpty { return key == todayKey }
                return issue.createdDate.map { Formatting.dateKey($0) == todayKey } ?? false
            case .week:
                return (issue.createdDate ?? .distantPast) >= weekAgo
            case .all:
                return true
            }
        }
    }

    /// What the issue log shows.
    var visibleIssues: [Issue] {
        let query = searchText.trimmingCharacters(in: .whitespaces).lowercased()
        return scopedIssues.filter { issue in
            if let selectedMachine, issue.machine != selectedMachine { return false }
            if !hiddenRows.isEmpty, let row = layout.row(for: issue.machine), hiddenRows.contains(row.name) { return false }
            if query.isEmpty { return true }
            let haystack = [issue.machine, issue.headline, issue.subStatusText ?? "", catalog.definition(for: issue.statusKey).label, issue.createdByName ?? ""]
                .joined(separator: " ").lowercased()
            return haystack.contains(query)
        }
        .sorted { ($0.createdDate ?? .distantPast) > ($1.createdDate ?? .distantPast) }
    }

    /// Unresolved issues per press, newest first, for coloring the map.
    var activeIssuesByMachine: [String: [Issue]] {
        Dictionary(grouping: scopedIssues.filter { !$0.resolved }, by: \.machine)
            .mapValues { $0.sorted { ($0.statusEnteredDate ?? .distantPast) > ($1.statusEnteredDate ?? .distantPast) } }
    }

    func issues(for machine: String) -> [Issue] {
        scopedIssues.filter { $0.machine == machine }
    }

    // MARK: - Errors

    private func handle(_ error: Error, signedOutMessage: Bool = false) {
        if error is SessionError || (error as? APIError)?.status == 401 {
            stopPolling()
            signInError = signedOutMessage ? error.localizedDescription : "Your session ended. Please sign in again."
            phase = .signedOut
            return
        }
        if let urlError = error as? URLError, [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost].contains(urlError.code) {
            banner = "Can't reach AP Tracker. Showing the last data loaded."
            if phase == .launching {
                signInError = "Can't reach AP Tracker. Check the connection and try again."
                canRetryLaunch = true
                phase = .signedOut
            }
            return
        }
        banner = error.localizedDescription
        if phase == .launching { phase = .signedOut; signInError = error.localizedDescription }
    }

    func report(_ error: Error) {
        handle(error)
    }
}
