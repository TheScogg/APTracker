# Shared solution process changes

The Share Solution modal supports 28 common injection-molding variables and custom numeric variables. Users select variables by group or search, record a required after value and unit, and optionally record a before value and stage/zone/note. Additional stages/zones are separate rows. Selecting an already-added variable focuses it; the explicit remove button deletes a row. Values are operator-entered records, not recommended machine settings. Pressure basis (hydraulic/specific) can be recorded in the note.

## Storage and compatibility

No D1 migration or seed records are needed. Migration `0015_d1_issue_solutions.sql` already provides `issues.solution_current_json` with a JSON validity constraint. Its existing `{current: {...}}` document now includes `current.processChanges`. The catalog is shared client/server code in `js/process-variables.mjs`, with stable variable IDs.

```json
{
  "current": {
    "revisionId": "sol_example",
    "text": "Increased cooling time.",
    "processChanges": [
      {
        "variableId": "cooling_time",
        "name": "Cooling time",
        "before": "12.0",
        "after": "14.5",
        "unit": "s",
        "detail": "Zone 3"
      }
    ]
  }
}
```

Existing photo, author, and timestamp fields remain alongside these fields. `solution_shared` and `solution_updated` event payloads store the same process-change snapshot in `issue_events.payload_json`. Current solution and event writes use the existing D1 write bundle. No additional indexes are needed because process changes are read with their issue, not queried independently.

Older solutions omit `processChanges` and display normally. An empty array explicitly removes all process changes on edit. Values are strings to preserve operator-entered precision; numeric input is validated before storage. Blank before values mean “not recorded,” not zero. Custom variables use `variableId: "custom"`, an operator-supplied name, and a unit. Repeated IDs are permitted for multiple stages/zones.

## Validation and access

Client and D1 API share validation: maximum 40 rows, catalog IDs and units checked, custom names limited to 100 characters, units to 24, numeric values to 40, and detail to 240. After values are required, including valid zero values. Output is HTML-escaped. D1 authorization remains the existing plant membership and `canEditIssue` permission check; no ACL, Firestore rule, or index changes are required. The legacy Firestore write path stores the same structure under the existing solution field, with client validation.

## Finding solutions

The main app now includes a Solution Library entry in the header. It filters the loaded plant issues down to shared solutions and supports full text search, machine filtering, process-variable filtering, and photo-only filtering. Cards show the issue summary, solution text, variable before/after chips, author/date, and a direct link back to the original issue. Each issue card also exposes a lightbulb action that opens the library with that issue's machine preselected. This is a client-side view over the existing issue payload, so it remains plant-scoped and needs no additional D1 query or table.

## Verification

`node --test tests/*.test.mjs` covers catalog units, malformed inputs, precision, multiple stages, legacy data, escaped output, and the D1 issue/event serializer round trip. `wrangler deploy --dry-run` checks bundling. Browser checks use a local harness with the real modal, styles, and editor; its preview save never writes production records.
