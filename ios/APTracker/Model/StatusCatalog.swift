import Foundation

/// One status from the plant's status config (plant_status_config.statuses_json).
struct StatusDefinition: Hashable, Identifiable {
    let key: String
    let label: String
    let shortLabel: String
    let icon: String
    /// A #RRGGBB color resolved from swipeColor / cssColor.
    let hexColor: String
    let subs: [String]
    let order: Double

    var id: String { key }

    init(key: String, label: String, shortLabel: String? = nil, icon: String, hexColor: String, subs: [String], order: Double) {
        self.key = key
        self.label = label
        self.shortLabel = shortLabel ?? label
        self.icon = icon
        self.hexColor = hexColor
        self.subs = subs
        self.order = order
    }

    init?(key: String, json: JSONValue) {
        guard json.objectValue != nil else { return nil }
        let label = json["label"]?.stringValue?.trimmingCharacters(in: .whitespaces)
        self.key = key
        self.label = (label?.isEmpty == false ? label : nil) ?? key
        self.shortLabel = json["shortLabel"]?.stringValue ?? self.label
        let icon = json["icon"]?.stringValue ?? ""
        // Same icon upgrades as normalizeStatusRecord in js/shared-config.js.
        switch (key, icon) {
        case ("open", "●"), ("open", "＋"): self.icon = "📍"
        case ("attention", "◇"), ("attention", "👁️"): self.icon = "⚠️"
        default: self.icon = icon.isEmpty ? "●" : icon
        }
        self.hexColor = StatusCatalog.resolveColor(
            swipe: json["swipeColor"]?.stringValue,
            css: json["cssColor"]?.stringValue ?? json["color"]?.stringValue,
            fallbackKey: key
        )
        self.subs = (json["subs"]?.arrayValue ?? [])
            .compactMap { $0.stringValue?.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .sorted { $0.localizedStandardCompare($1) == .orderedAscending }
        self.order = json["order"]?.doubleValue ?? 999
    }
}

struct StatusCatalog {
    let statuses: [String: StatusDefinition]

    init(statuses: [String: StatusDefinition]?) {
        let given = statuses ?? [:]
        self.statuses = given.isEmpty ? StatusCatalog.defaults : given
    }

    /// Statuses in the order the web app shows them.
    var ordered: [StatusDefinition] {
        statuses.values.sorted { ($0.order, $0.label) < ($1.order, $1.label) }
    }

    func definition(for key: String?) -> StatusDefinition {
        let key = key?.isEmpty == false ? key! : "open"
        if let def = statuses[key] { return def }
        return StatusDefinition(key: key, label: key.capitalized, icon: "●", hexColor: "#8b949e", subs: [], order: 999)
    }

    /// Hex color for an issue: the plant config wins, then the color saved on the issue.
    func hexColor(for issue: Issue) -> String {
        if let def = statuses[issue.statusKey] { return def.hexColor }
        if let saved = issue.currentStatusColor, let hex = StatusCatalog.hex(from: saved) { return hex }
        return "#8b949e"
    }

    // Theme colors from css/styles.css, for statuses that store a CSS variable.
    static let cssVariables: [String: String] = [
        "red": "#ef4444", "color-danger": "#ef4444",
        "green": "#22c55e", "color-success": "#22c55e",
        "blue": "#3b82f6", "color-info": "#3b82f6",
        "yellow": "#eab308", "color-warning": "#eab308",
        "purple": "#a855f7", "color-purple": "#a855f7",
        "babyblue": "#38bdf8", "color-babyblue": "#38bdf8",
        "teal": "#14b8a6", "color-teal": "#14b8a6",
        "orange": "#f97316", "color-orange": "#f97316",
        "accent": "#f97316", "color-accent": "#f97316"
    ]

    static func hex(from value: String) -> String? {
        let trimmed = value.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("#") {
            let digits = trimmed.dropFirst()
            guard [3, 6, 8].contains(digits.count), digits.allSatisfy(\.isHexDigit) else { return nil }
            return trimmed.lowercased()
        }
        // var(--color-danger, var(--red)) -> first variable we know.
        var rest = Substring(trimmed)
        while let range = rest.range(of: "--") {
            let name = rest[range.upperBound...].prefix { $0.isLetter || $0.isNumber || $0 == "-" }
            if let hex = cssVariables[String(name)] { return hex }
            rest = rest[range.upperBound...]
        }
        return nil
    }

    static func resolveColor(swipe: String?, css: String?, fallbackKey: String) -> String {
        if let swipe, let hex = hex(from: swipe) { return hex }
        if let css, let hex = hex(from: css) { return hex }
        return defaults[fallbackKey]?.hexColor ?? "#8b949e"
    }

    /// DEFAULT_STATUSES from js/app.js, used when a plant has no status config yet.
    static let defaults: [String: StatusDefinition] = {
        let list: [StatusDefinition] = [
            .init(key: "open", label: "Open", icon: "📍", hexColor: "#ef4444", subs: ["New Fault / Issue", "Pending Triage", "Re-opened", "Scheduled Mold Change"], order: 0),
            .init(key: "attention", label: "Attention", icon: "⚠️", hexColor: "#0ea5e9", subs: ["Check Next Run", "E-Stop / Safety Hazard", "Housekeeping", "Major Oil / Fluid Leak", "Mold Protection Fault", "Needs Follow-up", "Operator Note", "PM Opportunity", "Press Down - Critical", "Watch Item"], order: 1),
            .init(key: "controlman", label: "Controlman", icon: "🎛️", hexColor: "#38bdf8", subs: ["Color Change", "Conveyor / Auxiliary Comm Loss", "Mold Change", "PLC / HMI Error", "Robot / EOAT (End of Arm Tooling) Fault", "Vision System / Camera Error"], order: 2),
            .init(key: "maintenance", label: "Maintenance", icon: "🔧", hexColor: "#eab308", subs: ["Barrel / Screw / Check Ring Issue", "Chiller / Thermolator Failure", "Heater Band / Thermocouple Failure", "Hydraulic Leak / Pressure Drop"], order: 3),
            .init(key: "materials", label: "Materials", icon: "📦", hexColor: "#8b5cf6", subs: ["Colorant / Masterbatch Ratio Error", "Resin Moisture / Drying Issue", "Vacuum / Material Loader Blockage", "Wrong Resin / Regrind Issue"], order: 4),
            .init(key: "processengineer", label: "Process Engineer", shortLabel: "Process Eng.", icon: "⚙️", hexColor: "#a855f7", subs: ["Cycle Time Optimization", "Fill / Pack Pressure Adjustment", "Process Drift / Instability", "Temperature Profile Tuning"], order: 5),
            .init(key: "quality", label: "Quality", icon: "✨", hexColor: "#06b6d4", subs: ["Burn Marks / Degradation", "Flash / Burrs", "Short Shot / Non-fill", "Sink Marks / Voids", "Splay / Silver Streaks", "Warp / Dimensional Out-of-Spec"], order: 6),
            .init(key: "startup", label: "Startup", icon: "🚀", hexColor: "#14b8a6", subs: ["First Article Inspection (FAI)", "Mold Heat-Up / Stabilization", "Purging / Color Change", "Robot Homing / Path Setup"], order: 7),
            .init(key: "tooldie", label: "Tool & Die", icon: "🔩", hexColor: "#f97316", subs: ["Broken / Bent Ejector Pin", "Hot Runner / Gate Issue", "Mold Greasing / PM", "Stuck Part / Sprue", "Water Leak in Mold"], order: 8),
            .init(key: "production", label: "Production", icon: "🏭", hexColor: "#2563eb", subs: ["Labeling / Paperwork Issue", "Operator Coverage Gap", "Packaging / Staging Issue", "Schedule / Priority Change", "Training / Setup Question", "Waiting on Supervisor Decision"], order: 9),
            .init(key: "safety", label: "Safety", icon: "🛡️", hexColor: "#dc2626", subs: ["Chemical / Spill Concern", "E-Stop / Safety Stop", "Guarding / Interlock Concern", "Lockout / Tagout Concern", "PPE / Ergonomics Concern", "Safety Hazard / Near Miss", "Slip / Trip / Housekeeping Hazard"], order: 10),
            .init(key: "resolved", label: "Resolved", icon: "✓", hexColor: "#22c55e", subs: ["Hardware Replaced", "Mold Cleaned / Repaired", "Process Parameter Adjusted", "Temporary Workaround"], order: 11)
        ]
        return Dictionary(uniqueKeysWithValues: list.map { ($0.key, $0) })
    }()
}
