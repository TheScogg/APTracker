# Tugger Studio: Map and Route Editor

## Summary

Tugger Studio is an AP Tracker workspace for creating, maintaining, and publishing plant tugger routes.

It combines:

1. A visual map editor for presses, rows, supermarkets, docks, cross-aisles, and travel aisles.
2. A route editor for defining the order of stops and the legal path between them.
3. A driver preview that presents the published route as a simple, step-by-step floor workflow.

The system should support importing a plant map from SVG created in Affinity Designer or another vector editor. SVG provides the visual base layer; AP Tracker stores the operational meaning of map objects and route rules separately.

## Product Goals

- Make route creation understandable to supervisors without requiring code or database edits.
- Make driver instructions reflect how tuggers actually travel: between rows, through cross-aisles, and never diagonally through press rows.
- Avoid prescribing tote quantities. A stop should describe the exchange, not a fixed count.
- Preserve the clarity of the current route preview for new employees.
- Allow an imported SVG to be refined inside AP Tracker without losing the original artwork.
- Keep map layout, route order, and published driver instructions as separate but connected concepts.

## Proposed Workspace

### Tugger Studio home

Accessible from the AP Tracker Quick Tools menu as **Tugger Routes**.

The workspace has three tabs:

- **Routes**: choose a plant, route, revision, and route status.
- **Map**: position and configure map objects and aisles.
- **Publish**: validate a route, compare revisions, and publish the driver version.

The current route preview becomes the read-only driver view. Supervisors enter Studio from an **Edit route** or **Edit map** action.

### Map editor modes

#### Layout mode

- Drag presses, supermarkets, docks, baskets, and landmarks.
- Snap objects to a configurable grid.
- Assign an object to a row.
- Edit labels and optional machine metadata.
- Duplicate or delete objects.
- Toggle the imported SVG background on or off.

#### Granular service locations

Map locations are modeled as serviceable nodes rather than only as large visual boxes:

- A press can expose separate **Front** and **Back** connection nodes.
- A supermarket can contain child areas such as `AP5 · Row A`, `AP5 · Row B`, `4x4 · Bay A`, or an overflow area.
- A route stop references the specific node or area, so a driver can be sent to the correct side of a press or the correct supermarket storage area.
- The editor can search a plant-wide press catalog even when a press has not yet been placed on the current map; adding it to a route places it on the map for review.
- Supermarket areas inherit the parent supermarket for organization, but retain their own position, size, label, and entry node.

#### Network mode

- Define vertical aisles between rows.
- Define horizontal cross-aisles at the top, middle, bottom, or custom positions.
- Mark each aisle as two-way, one-way up, or one-way down.
- Mark restricted or unavailable segments.
- Connect aisle endpoints to create the routing graph.
- Show arrows only in Network mode or while previewing a route, keeping the everyday map visually quiet.

#### Import mode

- Upload an SVG file.
- Preview the SVG before applying it.
- Choose whether to replace the background only or attempt object recognition.
- Review recognized objects before accepting them.
- Keep the original SVG file attached to the map revision.

## Route Editor

### Route header

Each route has:

- Route name and color.
- Plant and area.
- Start location and end location.
- Assigned map revision.
- Draft, published, or archived status.
- Author, created date, and last published date.

### Stop list

Stops are edited as a reorderable list. Each stop contains:

- Stop number, generated automatically.
- Location reference, such as `Press 4-11/12 · Front` or `AP5 · Row B`.
- Connection node or area reference for the physical handoff point.
- Stop type: press exchange, supermarket delivery, baskets, dock, or custom landmark.
- Optional driver note.
- Optional route-specific label.

The default press instruction should remain operationally flexible:

> Exchange finished parts for empty totes at this press.

The product should not ask the route author to enter a fixed tote quantity unless a future plant configuration explicitly requires it.

### Editing interactions

- Add stop from a searchable map-object picker.
- Drag stops to reorder them.
- Remove a stop or move it to an Unassigned section.
- Click **Show path** to calculate the legal travel path between the selected stop and the next stop.
- Warn when a stop is unreachable under the current aisle rules.
- Warn when a route crosses a one-way aisle in the wrong direction.
- Allow route authors to insert a required cross-aisle transition without exposing graph details to drivers.

### Route map preview

The editor map displays:

- Numbered stop markers.
- A highlighted current leg.
- A muted full route option.
- Solid path segments in aisle space and cross-aisles.
- No diagonal segments through press rows.
- Direction arrows placed at turns and at longer aisle intervals instead of repeated arrows on every segment.

## SVG Import Strategy

### Principle

SVG is optional. The map editor must be fully useful without it.

AP Tracker remains the source of truth for operational meaning and routing. Affinity is an optional visual-design companion for improving the appearance of a map, preparing a print-ready floor map, or refining imported artwork.

The product should maintain two separate layers:

- **Operational layer:** presses, rows, supermarkets, docks, aisles, connections, direction rules, and route references.
- **Visual layer:** walls, labels, floor markings, equipment outlines, colors, logos, and other artwork.

The route engine reads only the operational layer. It never depends on the SVG being present.

### Import tiers

#### Tier 1: Optional visual background

The safest first version treats an imported SVG, PNG, or PDF-derived image as a locked or semi-transparent background. A supervisor places AP Tracker press and aisle objects over it.

Benefits:

- Works with maps created in Affinity or any other design tool.
- Avoids brittle assumptions about layer names or metadata.
- Preserves the original artwork exactly.
- Keeps the editor useful for plants that never use Affinity.
- Provides the fastest path to a reliable editor.

#### Tier 2: AP Tracker template export

AP Tracker should be able to export a starter SVG template from the operational map. The template is designed to be opened and visually refined in Affinity.

The template should include:

- A calibrated artboard and viewBox.
- Visible press markers with readable labels.
- Row labels and supermarket markers.
- Distinct aisle and cross-aisle guides.
- Receiving dock and other landmarks.
- Separate visual layers for background, objects, labels, and network guides.
- Stable AP Tracker object identifiers where the SVG format and Affinity workflow preserve them.

The export should offer two related files:

```text
AP4-Press-Room.svg
AP4-Press-Room.tugger.json
```

The SVG is the visual artifact. The sidecar JSON is the authoritative operational manifest. This makes the workflow resilient if Affinity changes, flattens, or renames SVG groups during editing.

#### Tier 3: Convention-based recognition

When an edited SVG is re-imported, AP Tracker can recognize objects from stable IDs, labels, layer names, or template marker shapes.

Suggested conventions:

```text
press-row4-11-12
supermarket-ap5
aisle-row4-row5
cross-aisle-top
dock-receiving
```

Recognized objects appear in a review queue. Nothing is automatically committed without confirmation. The review should show:

- New objects found in the artwork.
- Existing objects that moved.
- Objects whose labels changed.
- Objects missing from the new artwork.
- Conflicts between the SVG and the `.tugger.json` manifest.

#### Tier 4: Assisted alignment

If the SVG no longer contains recognizable identifiers, AP Tracker should offer assisted alignment rather than failing the import. The user can match a detected label or marker to an existing operational object, then AP Tracker stores the relationship for the next revision.

Example:

```xml
<g id="press-row4-11-12" data-ap-type="press" data-row="4">
  ...visual artwork...
</g>
```

This provides a graceful path from a free-form Affinity drawing to a routable AP Tracker map without requiring the user to understand SVG internals.

### Affinity workflow

The recommended round trip is:

1. Create or correct the operational map in AP Tracker.
2. Export an AP Tracker SVG template and operational sidecar.
3. Open the SVG in Affinity and improve the visual design.
4. Export the revised SVG from Affinity.
5. Re-import it into AP Tracker as a visual update.
6. Review recognized or changed objects.
7. Keep the AP Tracker operational layer and route network as the publishable source of truth.

Affinity is never required for steps 1, 5, 6, or 7. A supervisor can also draw and arrange everything directly in AP Tracker.

### SVG safety and normalization

On import, the client should:

- Parse SVG as XML rather than using string replacement.
- Strip scripts, external references, event handlers, and unsafe URLs.
- Normalize the viewBox and preserve aspect ratio.
- Store the original file separately from the normalized display version.
- Preserve the original SVG and the AP Tracker sidecar as separate revision assets.
- Reject oversized or malformed files with a useful error message.
- Convert unsupported filters or effects to a flattened preview when necessary.

## Operational Data Model

All data is plant-scoped.

### Map revisions

```text
plants/{plantId}/tuggerMaps/{mapId}
plants/{plantId}/tuggerMaps/{mapId}/objects/{objectId}
plants/{plantId}/tuggerMaps/{mapId}/network/{segmentId}
plants/{plantId}/tuggerMaps/{mapId}/revisions/{revisionId}
```

Map metadata:

```js
{
  name: "AP4 Press Room",
  area: "AP4",
  status: "draft|published|archived",
  gridSize: 16,
  svgAssetPath: "...",
  operationalManifestPath: "...tugger.json",
  svgViewBox: "0 0 1600 1000",
  revision: 3,
  createdBy: "uid",
  updatedAt: "timestamp"
}
```

Map objects:

```js
{
  type: "press|zone|supermarket|dock|shelf|basket|landmark",
  label: "4-11/12",
  row: "4",
  x: 0.42,
  y: 0.58,
  width: 92,
  height: 38,
  sourceSvgId: "press-row4-11-12",
  metadata: { machineId: "..." }
}
```

Zones are independent rectangular overlays with editable names and colors. Their translucent fills can overlap so each operational area remains visible. Shelves are rectangular child objects inside custom, dock, or supermarket zones. They are map fixtures rather than route stops and retain `parentZoneId` so moving or removing a zone keeps its contents together.

Network segments:

```js
{
  type: "aisle|cross-aisle",
  points: [[x1, y1], [x2, y2]],
  direction: "two-way|forward|reverse",
  status: "open|restricted|closed",
  connects: ["node-a", "node-b"]
}
```

### Routes

```text
plants/{plantId}/tuggerRoutes/{routeId}
plants/{plantId}/tuggerRoutes/{routeId}/stops/{stopId}
plants/{plantId}/tuggerRoutes/{routeId}/revisions/{revisionId}
```

Route metadata:

```js
{
  name: "Red Route",
  color: "red",
  mapId: "ap4-press-room",
  mapRevision: 3,
  startObjectId: "receiving-dock",
  status: "draft|published|archived",
  publishedRevision: 2
}
```

Route stops:

```js
{
  order: 1,
  objectId: "press-row4-11-12",
  type: "press-exchange",
  note: "",
  driverInstructionKey: "exchange-finished-for-empty"
}
```

## Routing Engine

The route engine should operate on the map network graph, not on straight-line geometry.

1. Resolve each route stop to its nearest connected aisle endpoint.
2. Calculate a legal path through open segments.
3. Respect one-way direction and closed segments.
4. Use cross-aisles for row-to-row transitions.
5. Return a path made only of vertical aisle travel and horizontal cross-aisle travel.
6. Surface an editor warning when no legal path exists.

The first implementation can use a grid graph and breadth-first search. A weighted shortest-path algorithm can follow once travel preferences, congestion, or preferred cross-aisles matter.

## Publishing and Permissions

- Editors can create drafts.
- Supervisors or plant admins can publish a map revision or route revision.
- Drivers see only published revisions.
- Publishing a route records the map revision it depends on.
- Editing a map creates a new revision rather than silently changing a published driver route.
- A route must be revalidated when its map revision changes.
- Published revisions remain readable for audit and shift handoff history.

## Validation Rules

Block publishing when:

- A stop references a deleted or unresolved map object.
- A stop is unreachable.
- A one-way aisle is used in the wrong direction.
- The route contains duplicate stops without an explicit confirmation.
- The map has unconnected aisle endpoints needed by the route.
- The SVG background is present but the map scale or viewBox is invalid.

Warnings, but not necessarily blockers:

- A route backtracks through the same aisle.
- A stop is unusually far from the network.
- A route has no supermarket or end location.
- A map object has no row assignment.

## Driver View Changes

The driver view should remain intentionally simpler than Studio:

- Published route only.
- One current stop and one next travel cue.
- Clear exchange language with no fixed tote quantities.
- Map path rendered in aisle space.
- Optional full-route overview.
- No editing controls or draft data.

## Delivery Plan

### Phase 1: Integrated prototype

- Add Quick Tools entry.
- Add route preview to Studio navigation.
- Add map editor and route editor tabs.
- Use local state with import/export JSON.
- Keep the current Red Route as seed data.

### Phase 2: SVG background and route editing

- Upload SVG background.
- Pan, zoom, opacity, and lock controls.
- Add/reposition map objects.
- Add/reorder route stops.
- Save draft JSON locally.

### Phase 3: Graph routing and validation

- Add aisle and cross-aisle network editing.
- Add one-way/two-way validation.
- Calculate legal route paths.
- Add unreachable-stop and invalid-direction warnings.

### Phase 4: Firestore and publishing

- Persist plant-scoped maps and routes.
- Add revision history and permissions.
- Publish route/map pairs.
- Connect driver view to published data.

### Phase 5: Affinity round trip

- Export AP Tracker SVG templates with calibrated layers, labels, and markers.
- Export a matching `.tugger.json` operational sidecar.
- Re-import edited SVG as an optional visual update.
- Recognize stable IDs, labels, layer names, and template markers where available.
- Add import review, assisted alignment, and conflict resolution.

## Recommended First Build

Start with the integrated prototype using a tabbed Studio shell and local draft state. Build the operational map and route editor first. Add optional SVG/background support next, followed by AP Tracker template export and the `.tugger.json` sidecar. This gives Affinity a strong workflow without making SVG parsing responsible for the correctness of the route network.

The key architectural boundary is:

> Affinity can define what the room looks like. AP Tracker defines what objects are, where tuggers may travel, and what drivers must do.

## Open Decisions

- Should route editing be available to all plant members or only supervisors/admins?
- Should the editor support multiple floors or only one plant area per map?
- Do presses need a stable machine ID tied to the existing AP Tracker press configuration?
- Should a route be allowed to reference a map revision different from the current published map?
- Which Affinity-preserved identifiers, layer names, or marker shapes are reliable enough for recognition?
- Should the sidecar JSON travel beside the SVG as a separate file or be packaged together as a downloadable bundle?
- Should route timing be displayed as an estimate, a configured target, or omitted entirely?
