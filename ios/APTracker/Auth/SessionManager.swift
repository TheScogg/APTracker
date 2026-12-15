import Foundation

enum SessionError: LocalizedError {
    case signedOut

    var errorDescription: String? {
        "Your session ended. Please sign in again."
    }
}

/// Holds the 12-hour AP Tracker app session from /api/session/exchange and
/// renews it with the stored Google refresh token when it runs out.
actor SessionManager {
    private enum Keys {
        static let sessionToken = "sessionToken"
        static let sessionExpiresAt = "sessionExpiresAt"
        static let googleRefreshToken = "googleRefreshToken"
        static let email = "signedInEmail"
    }

    private var sessionToken: String?
    private var expiresAt: Date?
    private var googleRefreshToken: String?
    private var refreshTask: Task<String, Error>?

    /// Exchanges a Google ID token for an app session (POST /api/session/exchange).
    private let exchange: @Sendable (String) async throws -> SessionExchangeResponse

    init(exchange: @escaping @Sendable (String) async throws -> SessionExchangeResponse) {
        self.exchange = exchange
        sessionToken = Keychain.string(for: Keys.sessionToken)
        expiresAt = Formatting.date(fromISO: Keychain.string(for: Keys.sessionExpiresAt))
        googleRefreshToken = Keychain.string(for: Keys.googleRefreshToken)
    }

    var hasStoredSession: Bool {
        sessionToken != nil || googleRefreshToken != nil
    }

    var signedInEmail: String? { Keychain.string(for: Keys.email) }

    /// When the current app session runs out (shared with the widget).
    var currentExpiry: Date? { expiresAt }

    /// A token that is good for at least a few more minutes.
    func validToken() async throws -> String {
        if let sessionToken, let expiresAt, expiresAt.timeIntervalSinceNow > 300 {
            return sessionToken
        }
        if let sessionToken, expiresAt == nil {
            return sessionToken
        }
        return try await renew()
    }

    /// Called after the server answers 401 to a token we thought was valid.
    func renewAfterRejection(of token: String) async throws -> String {
        if let sessionToken, sessionToken != token { return sessionToken }
        sessionToken = nil
        return try await renew()
    }

    func signIn(with google: GoogleTokens, email: String?) async throws {
        let response = try await exchange(google.idToken)
        store(response)
        if let refresh = google.refreshToken {
            googleRefreshToken = refresh
            Keychain.set(refresh, for: Keys.googleRefreshToken)
        }
        Keychain.set(email, for: Keys.email)
    }

    func rememberEmail(_ email: String?) {
        if let email, !email.isEmpty { Keychain.set(email, for: Keys.email) }
    }

    func signOut() {
        refreshTask?.cancel()
        refreshTask = nil
        sessionToken = nil
        expiresAt = nil
        googleRefreshToken = nil
        Keychain.set(nil, for: Keys.sessionToken)
        Keychain.set(nil, for: Keys.sessionExpiresAt)
        Keychain.set(nil, for: Keys.googleRefreshToken)
    }

    private func renew() async throws -> String {
        if let refreshTask { return try await refreshTask.value }
        guard let refreshToken = googleRefreshToken else { throw SessionError.signedOut }
        let exchange = self.exchange
        let task = Task<String, Error> {
            let google = try await GoogleOAuth.refresh(refreshToken: refreshToken)
            let response = try await exchange(google.idToken)
            self.store(response)
            return response.sessionToken
        }
        refreshTask = task
        defer { refreshTask = nil }
        do {
            return try await task.value
        } catch {
            if case GoogleOAuthError.tokenExchange = error {
                // The refresh token was revoked or expired, so the user has to sign in again.
                signOut()
                throw SessionError.signedOut
            }
            throw error
        }
    }

    private func store(_ response: SessionExchangeResponse) {
        sessionToken = response.sessionToken
        expiresAt = Formatting.date(fromISO: response.expiresAt) ?? Date().addingTimeInterval(11 * 3600)
        Keychain.set(response.sessionToken, for: Keys.sessionToken)
        Keychain.set(Formatting.iso(expiresAt!), for: Keys.sessionExpiresAt)
    }
}
