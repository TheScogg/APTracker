import SwiftUI

/// The press map: row filter chips, then one card per row with a chip per press.
/// A press is tinted with the status of its newest unresolved issue.
struct FloorMapView: View {
    @Environment(AppModel.self) private var model
    let onNewIssue: (String) -> Void

    var body: some View {
        let active = model.activeIssuesByMachine
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("FLOOR MAP")
                    .font(.system(.caption, design: .monospaced).weight(.bold))
                    .kerning(1.5)
                    .foregroundStyle(Theme.textMuted)
                Spacer()
                if let refreshed = model.lastRefreshed {
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text("Updated \(Formatting.relative(refreshed, now: context.date))")
                            .font(.caption2)
                            .foregroundStyle(Theme.textSubtle)
                    }
                }
            }

            if model.layout.rows.count > 1 {
                RowFilterChips()
            }

            if model.layout.rows.isEmpty {
                Text("This plant has no presses set up yet. An admin can add them in the web app.")
                    .font(.footnote)
                    .foregroundStyle(Theme.textMuted)
            }

            ForEach(model.layout.rows.filter { !model.hiddenRows.contains($0.name) }) { row in
                PressRowCard(row: row, active: active, onNewIssue: onNewIssue)
            }
        }
    }
}

private struct RowFilterChips: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let active = model.activeIssuesByMachine
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(model.layout.rows) { row in
                    let shown = !model.hiddenRows.contains(row.name)
                    let hasIssues = row.machines.contains { active[$0] != nil }
                    Button {
                        if shown { model.hiddenRows.insert(row.name) } else { model.hiddenRows.remove(row.name) }
                    } label: {
                        HStack(spacing: 4) {
                            if hasIssues {
                                Circle().fill(shown ? Color.white : Theme.accent).frame(width: 5, height: 5)
                            }
                            Text(row.shortName)
                        }
                        .font(.system(.caption, design: .monospaced).weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .foregroundStyle(shown ? Color.white : Theme.textMuted)
                        .background(shown ? Theme.accent : Theme.surface, in: RoundedRectangle(cornerRadius: 6))
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(shown ? Theme.accent : Theme.border))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(row.name), \(shown ? "shown" : "hidden")")
                }
                if !model.hiddenRows.isEmpty {
                    Button("All") { model.hiddenRows.removeAll() }
                        .font(.caption.weight(.semibold))
                        .buttonStyle(.bordered)
                        .controlSize(.small)
                }
            }
        }
    }
}

private struct PressRowCard: View {
    @Environment(AppModel.self) private var model
    let row: PressLayout.Row
    let active: [String: [Issue]]
    let onNewIssue: (String) -> Void

    private let columns = [GridItem(.adaptive(minimum: 58, maximum: 90), spacing: 6)]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Text(row.name.uppercased())
                    .font(.system(.caption, design: .monospaced).weight(.bold))
                    .foregroundStyle(Theme.text)
                ForEach(statusCounts) { entry in
                    HStack(spacing: 3) {
                        Text("\(entry.count)")
                        Text(entry.status.icon)
                    }
                    .font(.caption2.monospaced())
                    .foregroundStyle(entry.status.color)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .overlay(Capsule().stroke(entry.status.color.opacity(0.6)))
                    .accessibilityLabel("\(entry.count) \(entry.status.label)")
                }
                Spacer()
            }
            LazyVGrid(columns: columns, spacing: 6) {
                ForEach(row.machines, id: \.self) { machine in
                    PressChip(
                        machine: machine,
                        issues: active[machine] ?? [],
                        isSelected: model.selectedMachine == machine
                    )
                    .onTapGesture {
                        withAnimation(.snappy) {
                            model.selectedMachine = model.selectedMachine == machine ? nil : machine
                        }
                    }
                    .contextMenu {
                        if model.can(.createIssue) {
                            Button("New issue on \(machine)", systemImage: "plus") { onNewIssue(machine) }
                        }
                        Button("Show issues", systemImage: "list.bullet") { model.selectedMachine = machine }
                    }
                }
            }
        }
        .padding(12)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Theme.border))
    }

    private struct StatusCount: Identifiable {
        let status: StatusDefinition
        let count: Int
        var id: String { status.key }
    }

    private var statusCounts: [StatusCount] {
        var counts: [String: Int] = [:]
        for machine in row.machines {
            for issue in active[machine] ?? [] { counts[issue.statusKey, default: 0] += 1 }
        }
        return counts
            .map { StatusCount(status: model.catalog.definition(for: $0.key), count: $0.value) }
            .sorted { $0.status.order < $1.status.order }
    }
}

struct PressChip: View {
    @Environment(AppModel.self) private var model
    let machine: String
    let issues: [Issue]
    let isSelected: Bool

    var body: some View {
        let tint = issues.first.map { Color(hex: model.catalog.hexColor(for: $0)) }
        Text(machine)
            .font(.system(.footnote, design: .monospaced).weight(.bold))
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .frame(maxWidth: .infinity, minHeight: 40)
            .foregroundStyle(tint == nil ? Theme.text : Color.white)
            .background((tint ?? Theme.background).opacity(tint == nil ? 1 : 0.85), in: RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(isSelected ? Color(hex: "#38bdf8") : Theme.border, lineWidth: isSelected ? 2 : 1)
            )
            .overlay(alignment: .topTrailing) {
                if issues.count > 1 {
                    Text("\(issues.count)")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(.white)
                        .padding(4)
                        .background(Circle().fill(Theme.accent))
                        .offset(x: 5, y: -5)
                }
            }
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityAddTraits(.isButton)
            .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private var accessibilityText: String {
        guard let first = issues.first else { return "Press \(machine), no open issues" }
        let status = model.catalog.definition(for: first.statusKey).label
        return "Press \(machine), \(issues.count) open, latest \(status)"
    }
}
