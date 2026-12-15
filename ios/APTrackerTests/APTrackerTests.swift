import XCTest
@testable import APTracker

final class ModelDecodingTests: XCTestCase {
    func testIssueListDecodesServerShapeAndSkipsBrokenRows() throws {
        let json = """
        {
          "issues": [
            {
              "issueId": "abc",
              "plantId": "ap4",
              "machineCode": "4.11",
              "note": "Die leaking oil",
              "highPriority": false,
              "currentStatusKey": "maintenance",
              "currentSubStatusKey": "Hydraulic Leak",
              "currentStatusColor": "#eab308",
              "isOpen": true,
              "isResolved": false,
              "reportingShiftKey": "second",
              "photoCount": 2,
              "createdAt": "2026-12-04T14:41:07.123Z",
              "legacyStatusHistory": [
                { "status": "open", "subStatus": "", "note": "", "dateTime": "Dec 4, 2026 2:41 PM", "by": "Tech" },
                "not an object"
              ],
              "timer": null,
              "solution": { "anything": [1, 2, 3] }
            },
            { "issueId": 42 }
          ],
          "nextCursor": null,
          "exhausted": true
        }
        """
        let response = try JSONDecoder().decode(IssueListResponse.self, from: Data(json.utf8))
        XCTAssertEqual(response.issues.count, 1)
        let issue = try XCTUnwrap(response.issues.first)
        XCTAssertEqual(issue.machine, "4.11")
        XCTAssertEqual(issue.statusKey, "maintenance")
        XCTAssertEqual(issue.subStatusText, "Hydraulic Leak")
        XCTAssertFalse(issue.resolved)
        XCTAssertEqual(issue.statusHistory.count, 1)
        XCTAssertNotNil(issue.createdDate)
        XCTAssertEqual(issue.headline, "Die leaking oil")
    }

    func testBootstrapReadsStatusesAndPresses() throws {
        let json = """
        {
          "plant": { "plantId": "ap4", "name": "AP4" },
          "statusConfig": { "statuses": {
            "open": { "label": "Open", "icon": "●", "cssColor": "var(--color-danger, var(--red))", "subs": ["b", "a"], "order": 0 },
            "maintenance": { "label": "Maintenance", "icon": "🔧", "cssColor": "var(--yellow)", "swipeColor": "#eab308", "order": 3 },
            "__meta": "skip me"
          } },
          "pressConfig": { "presses": { "Row 10": ["10.01"], "Row 2": ["2.01", "2.02"], "Other": ["QC"] } }
        }
        """
        let bootstrap = try JSONDecoder().decode(PlantBootstrap.self, from: Data(json.utf8))
        let catalog = StatusCatalog(statuses: bootstrap.statusConfig?.statuses)
        XCTAssertEqual(catalog.statuses.count, 2)
        XCTAssertEqual(catalog.definition(for: "open").icon, "📍")
        XCTAssertEqual(catalog.definition(for: "open").hexColor, "#ef4444")
        XCTAssertEqual(catalog.definition(for: "open").subs, ["a", "b"])
        XCTAssertEqual(catalog.definition(for: "maintenance").hexColor, "#eab308")
        XCTAssertEqual(catalog.ordered.map(\.key), ["open", "maintenance"])

        let layout = PressLayout(presses: bootstrap.pressConfig?.presses ?? [:])
        XCTAssertEqual(layout.rows.map(\.name), ["Row 2", "Row 10", "Other"])
        XCTAssertEqual(layout.rows.first?.shortName, "R2")
        XCTAssertEqual(layout.row(for: "2.02")?.name, "Row 2")
    }

    func testEmptyStatusConfigFallsBackToDefaults() {
        let catalog = StatusCatalog(statuses: [:])
        XCTAssertEqual(catalog.ordered.first?.key, "open")
        XCTAssertEqual(catalog.ordered.last?.key, "resolved")
    }
}

final class HelperTests: XCTestCase {
    func testServerURLNormalization() {
        XCTAssertEqual(AppConfig.normalizedServerURL("ap-tracker.com/")?.absoluteString, "https://ap-tracker.com")
        XCTAssertEqual(AppConfig.normalizedServerURL(" https://staging.example.dev ")?.absoluteString, "https://staging.example.dev")
        XCTAssertNil(AppConfig.normalizedServerURL("ftp://example.com"))
        XCTAssertNil(AppConfig.normalizedServerURL(""))
    }

    func testCSSColorResolution() {
        XCTAssertEqual(StatusCatalog.hex(from: "var(--color-babyblue, var(--babyblue))"), "#38bdf8")
        XCTAssertEqual(StatusCatalog.hex(from: "#ABC"), "#abc")
        XCTAssertNil(StatusCatalog.hex(from: "#zzz"))
        XCTAssertNil(StatusCatalog.hex(from: "tomato"))
    }

    func testDateHelpers() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/New_York")!
        let date = try XCTUnwrap(Formatting.date(fromISO: "2026-12-04T19:41:07Z"))
        XCTAssertEqual(Formatting.dateKey(date, calendar: calendar), "2026-12-04")
        XCTAssertEqual(Formatting.minutesIntoDay(date, calendar: calendar), 14 * 60 + 41)
        XCTAssertNotNil(Formatting.date(fromISO: "2026-12-04T19:41:07.123Z"))
        XCTAssertEqual(Formatting.shiftLabel("third"), "3rd")
    }

    func testNewIssueIdMatchesServerRule() {
        let id = APIClient.newIssueId()
        XCTAssertNotNil(id.range(of: "^[A-Za-z0-9_-]{8,64}$", options: .regularExpression))
    }
}

final class WidgetSnapshotTests: XCTestCase {
    func testSnapshotKeepsOnlyOpenIssuesAndCountsToday() throws {
        let json = """
        {
          "issues": [
            { "issueId": "a", "machineCode": "4.11", "note": "Oil leak", "currentStatusKey": "maintenance", "highPriority": true,
              "createdAt": "2026-12-15T08:00:00.000Z", "reportingDateKey": "2026-12-15" },
            { "issueId": "b", "machineCode": "2.07", "note": "Short shots", "currentStatusKey": "resolved", "isResolved": true,
              "createdAt": "2026-12-15T09:00:00.000Z", "reportingDateKey": "2026-12-15" },
            { "issueId": "c", "machineCode": "1.02", "title": "Robot fault", "currentStatusKey": "controlman",
              "createdAt": "2026-12-14T09:00:00.000Z", "reportingDateKey": "2026-12-14" }
          ]
        }
        """
        let issues = try JSONDecoder().decode(IssueListResponse.self, from: Data(json.utf8)).issues
        let snapshot = AppModel.widgetSnapshot(plantId: "ap4", plantName: "Plant 4", issues: issues, catalog: StatusCatalog(statuses: nil))

        XCTAssertEqual(snapshot.issues.map(\.id), ["a", "c"])
        XCTAssertEqual(snapshot.issues.first?.statusLabel, "Maintenance")
        XCTAssertEqual(snapshot.issues.first?.hexColor, "#eab308")
        XCTAssertEqual(snapshot.sortedForDisplay.first?.id, "a")

        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let noon = try XCTUnwrap(ISO8601DateFormatter().date(from: "2026-12-15T12:00:00Z"))
        XCTAssertEqual(snapshot.reportedToday(now: noon, calendar: calendar).map(\.id), ["a"])

        let data = try JSONEncoder().encode(snapshot)
        XCTAssertEqual(try JSONDecoder().decode(OpenIssuesSnapshot.self, from: data), snapshot)
    }
}
