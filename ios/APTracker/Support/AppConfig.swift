import Foundation

/// Build-time settings from Config/APTracker.xcconfig (through Info.plist),
/// plus the server address the user can override in Settings.
enum AppConfig {
    private static let serverOverrideKey = "apiBaseURLOverride"

    static var defaultAPIBaseURL: URL {
        let raw = Bundle.main.object(forInfoDictionaryKey: "APTrackerAPIBaseURL") as? String ?? ""
        return URL(string: raw.trimmingCharacters(in: .whitespaces)) ?? URL(string: "https://ap-tracker.com")!
    }

    /// The server the app talks to. Settings can point it somewhere else (for example a staging Worker).
    static var apiBaseURL: URL {
        get {
            if let raw = UserDefaults.standard.string(forKey: serverOverrideKey),
               let url = normalizedServerURL(raw) {
                return url
            }
            return defaultAPIBaseURL
        }
        set {
            if newValue == defaultAPIBaseURL {
                UserDefaults.standard.removeObject(forKey: serverOverrideKey)
            } else {
                UserDefaults.standard.set(newValue.absoluteString, forKey: serverOverrideKey)
            }
        }
    }

    static var googleClientID: String {
        (Bundle.main.object(forInfoDictionaryKey: "APTrackerGoogleClientID") as? String ?? "")
            .trimmingCharacters(in: .whitespaces)
    }

    static var googleRedirectScheme: String {
        (Bundle.main.object(forInfoDictionaryKey: "APTrackerGoogleRedirectScheme") as? String ?? "")
            .trimmingCharacters(in: .whitespaces)
    }

    static var isGoogleSignInConfigured: Bool {
        googleClientID.hasSuffix(".apps.googleusercontent.com") && googleRedirectScheme.hasPrefix("com.googleusercontent.apps.")
    }

    /// Accepts "ap-tracker.com", "https://ap-tracker.com/" and similar. Returns nil for anything that isn't http(s).
    static func normalizedServerURL(_ raw: String) -> URL? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        if !text.contains("://") { text = "https://" + text }
        while text.hasSuffix("/") { text.removeLast() }
        guard let url = URL(string: text),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              url.host != nil else { return nil }
        return url
    }

    static var appVersion: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        return "\(version) (\(build))"
    }
}
