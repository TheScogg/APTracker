# Tugger Studio and driver viewer

## Entry points

- `tugger-studio.html`: plant admins build and publish factory maps and routes.
- `tugger-routes.html`: plant members view published routes and optionally track a run.
- Add `?plant=<plantId>` to select a plant. Both pages reuse AP Tracker's signed app session. Sign in through `index.html` first.
- Add `?demo=1` to explore the preserved example without a session. Example drafts, publications, and runs stay on this device and never use a real plant API.
- Studio's draft preview opens the viewer with `preview=1`; this requires an admin and is visibly labeled unpublished. Run tracking is disabled in preview.
- AP Tracker's Tugger Routes links open the viewer. The admin portal links to Studio.
- Old prototype URLs lead to Studio. `tugger-routes-legacy.html` preserves the original bundled editor for reference and exporting existing plans.

## Editor workflow

Choose a build tool, then click the floor. Presses, rows, zones, and shelves show a placement preview, snap to a ten-unit grid, and support drag, bottom-right resize handles, duplication, and multi-selection. Custom zones are drawn as independent rectangles, so overlapping zones remain additive; each zone has an editable name and translucent color. Shift-drag selects a rectangle; empty-floor drag pans. All changes can be undone/redone. Press rows have editable individual press codes and front/rear service locations. Shelves can be drawn inside dock, supermarket, or custom zones and move with their parent zone. Barriers use solid non-traversable footprints.

The aisle tool draws orthogonal sections through clicked points. Endpoints snap to existing nodes or aisle centerlines. Crossings and endpoints inside existing aisles split the graph at a shared junction. Press port connections use an orthogonal service spur to the port-aligned point on the adjacent aisle, creating a new T-junction instead of borrowing a nearby junction from another press. During a connection drag, the candidate aisle is highlighted and the projected attachment point is marked; invalid targets explain whether the aisle is diagonal or the path crosses a press footprint. Service spurs use a distinct map style and legend entry. Diagonal press connectors are rejected during validation. Direction, closure, width, and assumed speed are editable in the inspector. Press overlap and out-of-bounds placements are blocked; publication additionally rejects aisle centerlines crossing footprints. Review & publish can repair all safe legacy diagonal press connectors in one undoable batch, and the server repeats the same validation before publication.

Field-test follow-up adds direct aisle selection, incremental pan deltas, free-move support, globally unique ID checks, floor-bound resizing, remapped zone duplication, press-stop synchronization during row edits, keyboard-usable press ports, intersection-based box selection, intentional corridor overrides, grouped validation review, duplicate-stop confirmation, route target comparison, and safe removal of row-owned graph nodes.

The Map panel supports an optional locked photo reference layer, bookmarks for common floor areas, and a command palette (`/`). The driver viewer exposes schedule date and shift selectors, normalizes combined press aliases, and reports matched stop counts with the schedule load time.

In Route mode, click service locations in visiting order. Every visit has its own ID, so revisiting a press is supported. Edit the operation, driver instructions, and dwell time; drag the stop list or use its accessible up/down buttons. Loop routes include the final-to-first leg. Routing uses permitted aisle directions and excludes closed segments. Simulation follows that route with dwell at each stop; speed and a seek slider are available. Cycle time derives from drawing scale, aisle speed, and dwell. It does not include congestion or vehicle turning clearance.

Import accepts Studio JSON or the original bundled editor's JSON plan. Structure is validated before replacing the draft and imports are undoable. Export JSON preserves the operational map. SVG/background import and true 3D editing are not part of this implementation.

## Drafts and publication

`js/tugger/model.mjs` is the authoritative shared geometry and route validator used by editor, viewer, and server. `map.mjs` renders the map without scraping DOM content for business data. Separate editor/viewer controllers use `store.mjs` for persistence.

Device caches are scoped by authenticated user and plant. Draft changes are saved locally immediately and debounced to the API. Failed requests remain unsynced. Saves use an optimistic integer version; a 409 retains the local work and original base version. Export local changes and reload the server draft to resolve conflicts. Draft publication validates the saved server document, then inserts an immutable revision from that exact draft version. Repeating a publication is idempotent.

A run stores its full starting revision. A new publication can be loaded after the run ends. Viewer use alone does not create run events. Starting a run enables completion with undo and an obstruction report form. Run events use stable IDs and remain queued until the server acknowledges that exact ID. The backend deduplicates event retries and validates route/stop membership against the referenced published revision. Reports are recorded in `tugger_run_events`; a supervisor report inbox is not included.

Offline shell assets are cached by an extension to the existing Firebase messaging service worker registration; no competing root worker is installed. The viewer only reports offline availability after every required shell asset has been cached. APIs are not intercepted by the service worker. Cached context and route data belong to the current account/plant; offline use requires a prior authenticated visit. Revocation takes effect when the device next reaches the server. Expired sessions require signing in through AP Tracker again for synchronization.

## API and access rules

The existing D1 API dispatcher authenticates the request and passes the verified user to `server/tugger-api.mjs`. Every handler checks active plant membership. Plant admins alone can read/save drafts and publish. Active members can read published routes and append their own run events. There are no client write endpoints for published revisions and no event update/delete endpoints.

| Method | `/api/plants/:plantId/tugger/…` | Access |
| --- | --- | --- |
| GET / PUT | `draft` | Active plant admin |
| POST | `publish` | Active plant admin |
| GET | `published` | Active plant member |
| POST | `events` | Active plant member, authenticated UID applied by server |

Requests are bounded to 750 KB. Map size, IDs, numeric fields, direction values, stop counts, and reference structure are validated before saving. Publication validates route connectivity, instructions, footprint intersections, and floor boundaries. A deleted service location leaves a visible invalid route reference instead of silently deleting its work instructions.

## Database migration and release

Before deploying this code, apply `docs/migrations/2026-09-21-tugger.sql` to the target D1 database. The migration is additive and idempotent:

- `tugger_drafts`: one current draft and optimistic version per plant.
- `tugger_revisions`: immutable plan snapshots, primary key `(plant_id, revision)`; that index supports latest-publication lookup.
- `tugger_run_events`: append-only events, primary key `(plant_id, uid, event_id)` and `tugger_events_by_run` index.

The canonical SQL schema and existing `api/scripts/repair-d1-schema.mjs` workflow include these additions. Firestore paths/rules/indexes are unchanged because this feature uses the existing D1 session API exclusively. No live database migration or deployment was performed as part of the local implementation.

Real plants start with an empty draft and no published route. The example is never silently published into a real plant. Its original layout is preserved, including existing aisle/footprint conflicts and missing alternate-route instructions; validation identifies those issues for an admin to resolve before publication.

## Verification

Run `npm run test:tugger` with a Node version that supports `node:sqlite` (Node 22.13+). Tests exercise real SQLite constraints/statements through a D1 adapter, role and plant isolation, stale saves, immutable publication, idempotent events, graph crossings and one-way routing, press spur bends and footprint rejection, nearby-junction and service-spur target selection, batch repair of legacy diagonals, import validation, dwell timing, local cache isolation, failed event retries, and concurrent edits during a save.

Browser checks cover desktop Studio, phone viewer, press placement/selection, route reordering and undo, publication validation, simulation, run completion/undo, and run restoration after reload. The local static preview does not exercise the deployed signed-session service or actual offline service-worker installation; those require the deployed Worker and migration.
