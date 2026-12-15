import SwiftUI

/// One row in the issue log, laid out like the web issue card.
struct IssueCardView: View {
    @Environment(AppModel.self) private var model
    let issue: Issue

    var body: some View {
        let status = model.catalog.definition(for: issue.statusKey)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 10) {
                MachineBadge(code: issue.machine)
                VStack(alignment: .leading, spacing: 3) {
                    Text(issue.headline)
                        .font(.headline)
                        .foregroundStyle(Theme.text)
                        .lineLimit(2)
                    HStack(spacing: 6) {
                        if let created = issue.createdDate {
                            Text(Formatting.short(created))
                        }
                        if let name = issue.createdByName, !name.isEmpty {
                            Text(name == model.profile?.bestName || issue.createdByUid == model.profile?.uid ? "\(name) (you)" : name)
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(Theme.textMuted)
                    .lineLimit(1)
                }
                Spacer(minLength: 0)
                if issue.highPriority == true {
                    Image(systemName: "flame.fill")
                        .foregroundStyle(Theme.red)
                        .accessibilityLabel("High priority")
                }
            }
            HStack(spacing: 8) {
                StatusPill(status: status, compact: true)
                if let shift = Formatting.shiftLabel(issue.reportingShiftKey) {
                    ShiftBadge(label: shift)
                }
                if let count = issue.photoCount, count > 0 {
                    Label("\(count)", systemImage: "photo")
                        .font(.caption)
                        .foregroundStyle(Theme.textMuted)
                        .accessibilityLabel("\(count) photos")
                }
                Spacer(minLength: 0)
                if let entered = issue.statusEnteredDate {
                    Text(Formatting.relative(entered))
                        .font(.caption2)
                        .foregroundStyle(Theme.textSubtle)
                }
            }
            if let sub = issue.subStatusText {
                Text(sub)
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(status.color)
                    .lineLimit(1)
            }
        }
        .padding(.vertical, 4)
    }
}
