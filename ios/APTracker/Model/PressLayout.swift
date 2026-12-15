import Foundation

/// The plant's press rows (plant_press_config.presses_json: row name -> machine codes).
struct PressLayout: Equatable {
    struct Row: Identifiable, Equatable {
        let name: String
        let machines: [String]
        var id: String { name }

        /// "Row 3" -> "R3", like the web map's row filter chips.
        var shortName: String {
            let digits = name.filter(\.isNumber)
            if name.lowercased().hasPrefix("row"), !digits.isEmpty { return "R" + digits }
            return name
        }
    }

    let rows: [Row]

    init(presses: [String: [String]]) {
        // JSON objects don't keep their key order once decoded, so sort rows naturally
        // ("Row 2" before "Row 10") and keep catch-all rows at the end.
        let catchAll: Set<String> = ["other", "auxiliary", "misc"]
        rows = presses
            .map { Row(name: $0.key, machines: $0.value) }
            .filter { !$0.machines.isEmpty }
            .sorted { lhs, rhs in
                let l = catchAll.contains(lhs.name.lowercased())
                let r = catchAll.contains(rhs.name.lowercased())
                if l != r { return r }
                return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
            }
    }

    var allMachines: [String] { rows.flatMap(\.machines) }

    func row(for machine: String) -> Row? {
        rows.first { $0.machines.contains(machine) }
    }
}
