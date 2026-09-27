# AP Tracker map editor design

**Status:** concept document + interactive prototype  
**Audience:** supervisors, route authors, plant admins, and the team implementing Tugger Studio  
**Prototype:** [`map-editor-design.html`](../map-editor-design.html)

## Product intent

Make the map editor feel playable without making plant operations feel abstract. A user should be able to place a row, connect it to the aisle network, preview the route, and understand the result without opening a sequence of forms.

The design borrows interaction patterns from SimCity, Cities: Skylines, Mini Metro, Mini Motorways, and modern CAD tools:

- direct manipulation instead of form-first editing;
- visible previews before a change commits;
- layers and modes that reveal complexity only when needed;
- a deep, trusted undo history;
- immediate validation at the exact object or segment that needs attention.

## North-star principles

1. **Design for the next action.** Every tool answers “what can I do now?” with a cursor, ghost preview, or contextual hint.
2. **Make mistakes cheap.** Undo, redo, cancel, and restore revision are always close. Destructive actions confirm inline.
3. **Keep the map alive.** Route previews, validation pulses, and network states make the operational model legible at a glance.
4. **Keep one spatial context.** Layout, network, and route preview are modes on one map, not separate pages.
5. **Optimize for touch first, then reward shortcuts.** Tablet users get large targets and predictable gestures. Keyboard users get `V`, `A`, `L`, `⌘ K`, and standard undo/redo.

## Proposed editor shell

### Integrated slice

The first interaction slice is now wired into the existing Tugger Studio editor:

- **Layout / Network / Route** mode buttons sit above the live floor map.
- **Grid** toggles the operational grid without changing the plan.
- **Snap 10 / Free move** switches placement, resize, and drag quantization.
- `V`, `A`, `P`, and `L` move between the primary modes and tools.
- Network mode turns on direction cues; route mode opens the active route panel.

The existing plan schema, route engine, publication validation, and undo stack remain the source of truth. This keeps the new controls reversible and low-risk while leaving room for richer ghost previews and command search in the next slice.

### Header

- Plant and map revision selector.
- Draft / autosave state.
- Undo and redo.
- Preview driver view.
- Review and publish.

### Left tool rail

Keep six primary tools visible: Select, Aisle, Press row, Service zone, Route, Remove. Show labels on hover or focus; expose the full catalog through a command palette and a “more tools” tray.

### Map canvas

- Pan with Space + drag, middle mouse, or two-finger drag.
- Zoom with wheel, pinch, or the compact zoom control.
- Snap to a 24-unit grid by default; provide a one-click free-move escape hatch.
- Show a ghost object or path before placement.
- Preserve the map position when switching modes.

### Right inspector

The inspector is selection-aware and short. Show the object name, type, snap state, route state, and the next useful action. Advanced fields can open in a sheet; they should not cover the map for routine edits.

## Three modes

### Layout mode

Place, move, resize, duplicate, align, and delete presses, rows, supermarkets, docks, and landmarks. Multi-select and align/distribute should be available from a context bar.

### Network mode

Draw aisles and cross-aisles. Endpoint handles snap to rows and existing network nodes. Direction arrows, restricted segments, and connection points are visible only in this mode or during route preview.

### Route preview

Click a stop to see the next legal leg. Reorder stops in the right panel and update the highlighted path in place. The route engine generates the legal path; the author only chooses stops and exceptions.

## Core interaction patterns

| Pattern | Behavior |
| --- | --- |
| Place | Click a tool, move over the map for a ghost, click to commit. |
| Move | Drag selected object. Show snap guides and the resulting coordinate. |
| Connect | Click one endpoint, then another. Show valid / invalid state while hovering. |
| Route | Click stop A, click stop B, preview the generated path, accept or adjust. |
| Recover | `Esc` cancels the current action; undo restores the previous committed state. |
| Inspect | Click any object or route segment; inspector updates without navigation. |

## Validation behavior

Validation should be local, fast, and actionable:

- unreachable route leg: highlight the specific leg in red and offer “show missing connection”;
- one-way conflict: show the wrong-direction segment and offer “reverse segment” or “insert cross-aisle”;
- overlapping service zones: show the overlap and offer align / separate;
- unassigned press row: show an amber badge in the row and in the inspector;
- stale route revision: show a compact review banner before publish.

Do not require a separate validation page to discover these issues.

## Information architecture

Keep the operational layer separate from imported artwork:

- **Operational:** presses, rows, zones, aisles, connections, direction rules, route references.
- **Visual:** walls, floor markings, labels, colors, logos, imported SVG or image background.

The route engine reads the operational layer only. An SVG is an optional visual background or a calibrated template export; it is never the source of routing truth.

## Delivery plan

### Phase 1 — Feel fast

- Pointer and touch drag with snap preview.
- Multi-select and align / distribute.
- Deep undo / redo with revision label.
- Contextual tooltips and keyboard hints.

### Phase 2 — See the network

- Network mode with aisle endpoints.
- One-way and restricted segment states.
- Route preview with legal path generation.
- Inline validation at the failing segment.

### Phase 3 — Make it joyful

- Command palette and recent tools.
- Mini-map with focus and bookmarks.
- Map templates and duplicate revision.
- Guided first-route tour.

## Success measures

- Median time from opening a map to selecting the right object: **under 10 seconds**.
- Fewer “where do I start?” support questions during route setup: **40% reduction**.
- Unreachable route legs after validation completes: **zero hidden errors**.
- Supervisor confidence that the published map matches the floor: **4.5 / 5 or better**.

## Recommendation

Ship direct manipulation, a deep history stack, and the three-mode shell first. They improve every map task and establish the foundation for smarter validation, templates, and route simulation.
