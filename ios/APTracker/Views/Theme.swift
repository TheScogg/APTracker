import SwiftUI

/// Colors from the web app's default dark theme (css/styles.css).
enum Theme {
    static let background = Color(hex: "#0d1117")
    static let surface = Color(hex: "#161b22")
    static let surfaceRaised = Color(hex: "#1c2333")
    static let border = Color(hex: "#30363d")
    static let accent = Color(hex: "#f97316")
    static let text = Color(hex: "#e6edf3")
    static let textMuted = Color(hex: "#8b949e")
    static let textSubtle = Color(hex: "#484f58")
    static let green = Color(hex: "#22c55e")
    static let red = Color(hex: "#ef4444")
}

extension Color {
    /// "#rgb", "#rrggbb" or "#rrggbbaa". Falls back to gray.
    init(hex: String) {
        var digits = hex.trimmingCharacters(in: .whitespaces)
        if digits.hasPrefix("#") { digits.removeFirst() }
        if digits.count == 3 { digits = digits.map { "\($0)\($0)" }.joined() }
        var value: UInt64 = 0
        guard [6, 8].contains(digits.count), Scanner(string: digits).scanHexInt64(&value) else {
            self = Color(red: 0.545, green: 0.58, blue: 0.62)
            return
        }
        let hasAlpha = digits.count == 8
        let r = Double((value >> (hasAlpha ? 24 : 16)) & 0xff) / 255
        let g = Double((value >> (hasAlpha ? 16 : 8)) & 0xff) / 255
        let b = Double((value >> (hasAlpha ? 8 : 0)) & 0xff) / 255
        let a = hasAlpha ? Double(value & 0xff) / 255 : 1
        self = Color(.sRGB, red: r, green: g, blue: b, opacity: a)
    }
}

extension StatusDefinition {
    var color: Color { Color(hex: hexColor) }
}

/// The pill the web issue card shows for a status ("🔧 MAINTENANCE").
struct StatusPill: View {
    let status: StatusDefinition
    var compact = false

    var body: some View {
        HStack(spacing: 4) {
            Text(status.icon)
            Text((compact ? status.shortLabel : status.label).uppercased())
                .font(.caption.weight(.semibold))
                .lineLimit(1)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .foregroundStyle(status.color)
        .background(status.color.opacity(0.15), in: Capsule())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Status: \(status.label)")
    }
}

/// The orange press code box on each issue card.
struct MachineBadge: View {
    let code: String

    var body: some View {
        Text(code.isEmpty ? "—" : code)
            .font(.system(.headline, design: .monospaced).weight(.bold))
            .foregroundStyle(Theme.accent)
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .background(Theme.accent.opacity(0.12), in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Theme.border))
            .accessibilityLabel("Press \(code)")
    }
}

struct ShiftBadge: View {
    let label: String

    var body: some View {
        Text(label)
            .font(.caption2.weight(.semibold))
            .foregroundStyle(Color(hex: "#eab308"))
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .overlay(RoundedRectangle(cornerRadius: 4).stroke(Color(hex: "#eab308").opacity(0.6)))
            .accessibilityLabel("\(label) shift")
    }
}
