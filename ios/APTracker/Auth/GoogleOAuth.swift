import AuthenticationServices
import CryptoKit
import Foundation
import UIKit

struct GoogleTokens: Sendable {
    let idToken: String
    let refreshToken: String?
}

enum GoogleOAuthError: LocalizedError {
    case notConfigured
    case cancelled
    case badCallback(String)
    case tokenExchange(String)

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return "Google sign-in isn't set up in this build. Add the iOS client ID to Config/APTracker.xcconfig."
        case .cancelled:
            return "Sign-in was cancelled."
        case .badCallback(let detail):
            return "Google sign-in didn't finish: \(detail)"
        case .tokenExchange(let detail):
            return "Google sign-in failed: \(detail)"
        }
    }
}

/// Google sign-in for an iOS OAuth client, using the system web sheet and PKCE.
/// No SDK needed: this is the same installed-app flow GoogleSignIn-iOS uses.
@MainActor
final class GoogleOAuth: NSObject, ASWebAuthenticationPresentationContextProviding {
    private static let authorizeURL = URL(string: "https://accounts.google.com/o/oauth2/v2/auth")!
    private static let tokenURL = URL(string: "https://oauth2.googleapis.com/token")!

    private var session: ASWebAuthenticationSession?

    func signIn(loginHint: String? = nil) async throws -> GoogleTokens {
        guard AppConfig.isGoogleSignInConfigured else { throw GoogleOAuthError.notConfigured }
        let clientID = AppConfig.googleClientID
        let scheme = AppConfig.googleRedirectScheme
        let redirectURI = "\(scheme):/oauth2redirect"
        let verifier = Self.randomURLSafeString(byteCount: 48)
        let challenge = Self.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        let state = Self.randomURLSafeString(byteCount: 16)

        var components = URLComponents(url: Self.authorizeURL, resolvingAgainstBaseURL: false)!
        var items = [
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "prompt", value: "select_account")
        ]
        if let loginHint, !loginHint.isEmpty {
            items.append(URLQueryItem(name: "login_hint", value: loginHint))
        }
        components.queryItems = items

        let callbackURL: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: components.url!, callbackURLScheme: scheme) { url, error in
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    continuation.resume(throwing: GoogleOAuthError.cancelled)
                } else if let error {
                    continuation.resume(throwing: GoogleOAuthError.badCallback(error.localizedDescription))
                } else if let url {
                    continuation.resume(returning: url)
                } else {
                    continuation.resume(throwing: GoogleOAuthError.badCallback("no response"))
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() {
                continuation.resume(throwing: GoogleOAuthError.badCallback("the sign-in sheet couldn't open"))
            }
        }
        session = nil

        let query = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let error = query.first(where: { $0.name == "error" })?.value {
            throw GoogleOAuthError.badCallback(error)
        }
        guard query.first(where: { $0.name == "state" })?.value == state else {
            throw GoogleOAuthError.badCallback("state mismatch")
        }
        guard let code = query.first(where: { $0.name == "code" })?.value else {
            throw GoogleOAuthError.badCallback("missing code")
        }
        return try await Self.requestTokens([
            "grant_type": "authorization_code",
            "code": code,
            "client_id": clientID,
            "redirect_uri": redirectURI,
            "code_verifier": verifier
        ])
    }

    /// Gets a fresh Google ID token without showing anything, so floor devices stay signed in across shifts.
    nonisolated static func refresh(refreshToken: String) async throws -> GoogleTokens {
        let tokens = try await requestTokens([
            "grant_type": "refresh_token",
            "refresh_token": refreshToken,
            "client_id": AppConfig.googleClientID
        ])
        // Google usually doesn't send a new refresh token on refresh; keep the old one.
        return GoogleTokens(idToken: tokens.idToken, refreshToken: tokens.refreshToken ?? refreshToken)
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            if let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) {
                return window
            }
            if let scene = scenes.first {
                return UIWindow(windowScene: scene)
            }
            return ASPresentationAnchor()
        }
    }

    private nonisolated static func requestTokens(_ form: [String: String]) async throws -> GoogleTokens {
        var request = URLRequest(url: tokenURL)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        request.httpBody = form
            .map { key, value in "\(key)=\(value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value)" }
            .joined(separator: "&")
            .data(using: .utf8)
        let (data, response) = try await URLSession.shared.data(for: request)
        struct TokenResponse: Decodable {
            let id_token: String?
            let refresh_token: String?
            let error: String?
            let error_description: String?
        }
        let body = try? JSONDecoder().decode(TokenResponse.self, from: data)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode), let idToken = body?.id_token else {
            throw GoogleOAuthError.tokenExchange(body?.error_description ?? body?.error ?? "no ID token returned")
        }
        return GoogleTokens(idToken: idToken, refreshToken: body?.refresh_token)
    }

    private static func randomURLSafeString(byteCount: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        _ = SecRandomCopyBytes(kSecRandomDefault, byteCount, &bytes)
        return base64URL(Data(bytes))
    }

    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
