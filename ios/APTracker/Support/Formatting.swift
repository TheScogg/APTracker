import Foundation

enum Formatting {
    private static let isoWithFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoPlain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    static func date(fromISO value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        return isoWithFraction.date(from: value) ?? isoPlain.date(from: value)
    }

    static func iso(_ date: Date) -> String {
        isoWithFraction.string(from: date)
    }

    /// Same shape as fmtDate() in the web app: "Dec 4, 2026 2:41 PM".
    static func webDateTime(_ date: Date, locale: Locale = .current) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.setLocalizedDateFormatFromTemplate("MMMdyyyy")
        let t = DateFormatter()
        t.locale = locale
        t.setLocalizedDateFormatFromTemplate("hmm")
        return "\(f.string(from: date)) \(t.string(from: date))"
    }

    /// "yyyy-MM-dd" in the device's time zone, like localDateStr() in the web app.
    static func dateKey(_ date: Date, calendar: Calendar = .current) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func minutesIntoDay(_ date: Date, calendar: Calendar = .current) -> Int {
        let parts = calendar.dateComponents([.hour, .minute], from: date)
        return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
    }

    static func relative(_ date: Date, now: Date = Date()) -> String {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .short
        return f.localizedString(for: date, relativeTo: now)
    }

    static func short(_ date: Date) -> String {
        date.formatted(.dateTime.month(.abbreviated).day().hour().minute())
    }

    /// Shift labels used by the web app ("first" -> "1st").
    static func shiftLabel(_ key: String?) -> String? {
        switch key?.lowercased() {
        case "first", "1", "1st": return "1st"
        case "second", "2", "2nd": return "2nd"
        case "third", "3", "3rd": return "3rd"
        case let other?: return other.isEmpty ? nil : other
        case nil: return nil
        }
    }
}
