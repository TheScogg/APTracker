import SwiftUI
import WidgetKit

@main
struct APTrackerWidgetBundle: WidgetBundle {
    var body: some Widget {
        OpenIssuesWidget()
    }
}

/// Today's open press issues for the plant open in the app.
struct OpenIssuesWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetSharedStore.openIssuesKind, provider: OpenIssuesProvider()) { entry in
            OpenIssuesWidgetView(entry: entry)
                .containerBackground(WidgetTheme.background, for: .widget)
        }
        .configurationDisplayName("Open Press Issues")
        .description("Unresolved press issues on the floor today, newest first.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

/// Colors from the app's Theme (the widget doesn't compile the app's view code).
enum WidgetTheme {
    static let background = Color(widgetHex: "#0d1117")
    static let accent = Color(widgetHex: "#f97316")
    static let text = Color(widgetHex: "#e6edf3")
    static let textMuted = Color(widgetHex: "#8b949e")
    static let border = Color(widgetHex: "#30363d")
    static let red = Color(widgetHex: "#ef4444")
    static let green = Color(widgetHex: "#22c55e")
}

struct OpenIssuesWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: OpenIssuesEntry

    var body: some View {
        switch entry.state {
        case .needsApp:
            NeedsAppView(family: family)
        case .loaded(let snapshot, _):
            switch family {
            case .accessoryInline:
                Text("\(snapshot.issues.count) open · \(snapshot.reportedToday(now: entry.date).count) new today")
            case .accessoryCircular:
                CircularView(snapshot: snapshot, now: entry.date)
            case .accessoryRectangular:
                RectangularView(snapshot: snapshot, now: entry.date)
            case .systemSmall:
                SmallView(snapshot: snapshot, now: entry.date)
            case .systemLarge:
                ListView(snapshot: snapshot, now: entry.date, rows: 6)
            default:
                ListView(snapshot: snapshot, now: entry.date, rows: 2)
            }
        }
    }
}

// MARK: - Home Screen

private struct Header: View {
    let snapshot: OpenIssuesSnapshot
    let now: Date

    var body: some View {
        let newToday = snapshot.reportedToday(now: now).count
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("\(snapshot.issues.count)")
                .font(.system(.title, design: .rounded).weight(.bold))
                .foregroundStyle(snapshot.issues.isEmpty ? WidgetTheme.green : WidgetTheme.accent)
                .contentTransition(.numericText())
            VStack(alignment: .leading, spacing: 0) {
                Text(snapshot.issues.count == 1 ? "open issue" : "open issues")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(WidgetTheme.text)
                Text("\(newToday) new today · \(snapshot.plantName)")
                    .font(.caption2)
                    .foregroundStyle(WidgetTheme.textMuted)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct UpdatedFooter: View {
    let snapshot: OpenIssuesSnapshot

    var body: some View {
        Text("Updated \(snapshot.generatedAt, style: .time)")
            .font(.caption2)
            .foregroundStyle(WidgetTheme.textMuted)
    }
}

private struct SmallView: View {
    let snapshot: OpenIssuesSnapshot
    let now: Date

    var body: some View {
        let newToday = snapshot.reportedToday(now: now).count
        let hot = snapshot.issues.filter(\.highPriority).count
        VStack(alignment: .leading, spacing: 4) {
            Label("Open issues", systemImage: "wrench.and.screwdriver.fill")
                .font(.caption.weight(.semibold))
                .foregroundStyle(WidgetTheme.textMuted)
                .labelStyle(.titleAndIcon)
            Text("\(snapshot.issues.count)")
                .font(.system(size: 44, weight: .bold, design: .rounded))
                .foregroundStyle(snapshot.issues.isEmpty ? WidgetTheme.green : WidgetTheme.accent)
                .minimumScaleFactor(0.6)
            Text("\(newToday) new today")
                .font(.caption.weight(.medium))
                .foregroundStyle(WidgetTheme.text)
            if hot > 0 {
                Label("\(hot) high priority", systemImage: "flame.fill")
                    .font(.caption2)
                    .foregroundStyle(WidgetTheme.red)
            }
            Spacer(minLength: 0)
            UpdatedFooter(snapshot: snapshot)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct ListView: View {
    let snapshot: OpenIssuesSnapshot
    let now: Date
    let rows: Int

    var body: some View {
        let issues = snapshot.sortedForDisplay
        VStack(alignment: .leading, spacing: 6) {
            Header(snapshot: snapshot, now: now)
            if issues.isEmpty {
                Spacer(minLength: 0)
                Label("No open issues. The floor is clear.", systemImage: "checkmark.circle.fill")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(WidgetTheme.green)
                Spacer(minLength: 0)
            } else {
                ForEach(issues.prefix(rows)) { issue in
                    IssueRow(issue: issue)
                }
                Spacer(minLength: 0)
            }
            HStack {
                if issues.count > rows {
                    Text("+\(issues.count - rows) more")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(WidgetTheme.accent)
                }
                Spacer(minLength: 0)
                UpdatedFooter(snapshot: snapshot)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

private struct IssueRow: View {
    let issue: WidgetIssue

    var body: some View {
        let color = Color(widgetHex: issue.hexColor)
        HStack(spacing: 8) {
            Text(issue.machine.isEmpty ? "—" : issue.machine)
                .font(.system(.caption, design: .monospaced).weight(.bold))
                .foregroundStyle(WidgetTheme.accent)
                .frame(minWidth: 38)
                .padding(.vertical, 3)
                .background(WidgetTheme.accent.opacity(0.12), in: RoundedRectangle(cornerRadius: 5))
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    if issue.highPriority {
                        Image(systemName: "flame.fill").foregroundStyle(WidgetTheme.red)
                    }
                    Text(issue.headline)
                        .foregroundStyle(WidgetTheme.text)
                        .lineLimit(1)
                }
                .font(.caption.weight(.semibold))
                HStack(spacing: 4) {
                    Circle().fill(color).frame(width: 6, height: 6)
                    Text(issue.subStatus.map { "\(issue.statusLabel) · \($0)" } ?? issue.statusLabel)
                        .lineLimit(1)
                    if let created = issue.createdAt {
                        Spacer(minLength: 4)
                        Text(created, style: .relative)
                            .monospacedDigit()
                            .lineLimit(1)
                            .layoutPriority(-1)
                    }
                }
                .font(.caption2)
                .foregroundStyle(WidgetTheme.textMuted)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Press \(issue.machine), \(issue.headline), \(issue.statusLabel)\(issue.highPriority ? ", high priority" : "")")
    }
}

// MARK: - Lock Screen

private struct CircularView: View {
    let snapshot: OpenIssuesSnapshot
    let now: Date

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text("\(snapshot.issues.count)")
                    .font(.system(.title2, design: .rounded).weight(.bold))
                    .minimumScaleFactor(0.5)
                Text("open")
                    .font(.system(size: 10, weight: .semibold))
            }
        }
        .widgetAccentable()
        .accessibilityLabel("\(snapshot.issues.count) open press issues")
    }
}

private struct RectangularView: View {
    let snapshot: OpenIssuesSnapshot
    let now: Date

    var body: some View {
        let first = snapshot.sortedForDisplay.first
        VStack(alignment: .leading, spacing: 1) {
            Text("\(snapshot.issues.count) open · \(snapshot.reportedToday(now: now).count) new today")
                .font(.headline)
                .widgetAccentable()
            if let first {
                Text("\(first.machine) \(first.headline)")
                    .font(.caption)
                    .lineLimit(1)
                Text(first.statusLabel)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else {
                Text("The floor is clear")
                    .font(.caption)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Not signed in

private struct NeedsAppView: View {
    let family: WidgetFamily

    var body: some View {
        switch family {
        case .accessoryInline:
            Text("Open AP Tracker to sign in")
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "person.crop.circle.badge.exclamationmark")
            }
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Text("AP Tracker").font(.headline)
                Text("Open the app to sign in").font(.caption)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: "wrench.and.screwdriver.fill")
                    .font(.title2)
                    .foregroundStyle(WidgetTheme.accent)
                Text("Open AP Tracker")
                    .font(.headline)
                    .foregroundStyle(WidgetTheme.text)
                Text("Sign in and pick a plant to see its open press issues here.")
                    .font(.caption)
                    .foregroundStyle(WidgetTheme.textMuted)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

extension Color {
    /// "#rgb" or "#rrggbb". Falls back to gray. Named apart from the app's Color(hex:).
    init(widgetHex hex: String) {
        var digits = hex.trimmingCharacters(in: .whitespaces)
        if digits.hasPrefix("#") { digits.removeFirst() }
        if digits.count == 3 { digits = digits.map { "\($0)\($0)" }.joined() }
        var value: UInt64 = 0
        guard digits.count >= 6, Scanner(string: String(digits.prefix(6))).scanHexInt64(&value) else {
            self = Color(red: 0.545, green: 0.58, blue: 0.62)
            return
        }
        self = Color(.sRGB,
                     red: Double((value >> 16) & 0xff) / 255,
                     green: Double((value >> 8) & 0xff) / 255,
                     blue: Double(value & 0xff) / 255,
                     opacity: 1)
    }
}

#Preview(as: .systemMedium) {
    OpenIssuesWidget()
} timeline: {
    OpenIssuesEntry.placeholder
}
