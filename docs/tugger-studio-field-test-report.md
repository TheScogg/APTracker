# Tugger Studio field test report

**Test surface:** `https://ap-tracker.com/tugger-studio?plant=ap4_mnc7kecn`  
**Fixture:** `js/tugger/example-plan.json` imported into the AP4 draft  
**Reference:** attached floor photo, Route Red, created by B. Raymer, dated 2026-06-25  
**Run date:** 2026-09-23

## What was built

The existing example fixture is already a close operational transcription of the photo. I imported it through **Map → Import plan JSON** into the open AP4 Tugger Studio tab.

- **Map:** Automotive Press Shop & Assembly Floor Plan
- **Locations:** 25
- **Aisle segments:** 36
- **Routes:** 2
- **Active route:** Red Route – Press Shop Milk Run
- **Red route:** 23 stops in the same order as the photo
- **White route:** 7-stop AP5 conditional extension
- **Photo route time:** 40 minutes
- **Editor estimate:** 158 m / 19.6 minutes

The fixture includes the photo’s receiving area, supermarket and staging locations, Lines 1–6, Z8/Z1 areas, one-way Line 2 milk-run segments, duplicate visits to 4-2/3 and 3-15, the Baskets stop, and the supermarket reload stop. It also carries the photo’s operating notes in stop instructions, including one-tote handling and pushing totes to the front of the supermarket racks.

The draft was **not published**. Review found 22 problems, so the sample remains a safe local draft for inspection.

## Implementation follow-up

The editor and viewer now address the findings in this report: aisle segments can be selected and edited, panning uses incremental pointer deltas, row edits synchronize press stops, row deletion removes orphan graph nodes and route visits, free move bypasses grid quantization, floor resizing rejects clipped content, zone duplication remaps children, empty operations are normalized safely, IDs are globally checked, selection zoom includes object bounds, box selection uses object intersection, press ports are keyboard actionable, and mode switches preserve the chosen overlay.

The workflow also adds intentional-corridor validation overrides, duplicate-stop confirmation, grouped review errors, a photo reference layer, floor bookmarks, a command palette, route-color legend and posted cycle target comparison, plus shift-aware schedule lookup with numeric and combined press alias matching.

## Schedule import findings

The attached JPEG is a route map, not a daily production schedule. The current schedule importer accepts a two-page **PDF** and expects date, shift, press, part number, description, cavity, DOH, labels per shift, mold code, and notes. The photo supplies route order and physical map context, but none of those production fields.

The photo can therefore seed the map and route, but it cannot populate production schedule facts without a separate schedule PDF or a new image/OCR import path.

Two schedule/viewer issues should be addressed before relying on imported schedule data:

1. The viewer loads all shifts for a date when no shift is specified, then merges matching rows. A stop can show mixed part information when shifts 1, 2, and 3 all exist.
2. Combined press labels such as `4-11/12`, `2-3/4`, and `2-1/2` may not match imported schedule rows because the viewer expands node aliases while the importer indexes the combined string as one key.
3. Newly placed bays default to `P-row-bay` IDs, while imported schedule aliases expect numeric press codes such as `1-1`. Without an explicit mapping step, a visually correct new map can show no schedule match.

## Live review findings

### High priority

1. **Aisles are hard to edit after they exist.** Clicking an aisle in Select mode is treated as a pan gesture, even though the Inspector has direction, width, speed, and closed-state fields. This makes existing network rules effectively unreachable. See `js/tugger/editor.mjs` around the select/down handler.
2. **Panning drifts too far.** The map adds the distance from the original pointer-down point on every pointer-move rather than using the previous point. A long drag can overshoot substantially. See `js/tugger/map.mjs` in `FloorMap.move`.
3. **The imported fixture fails validation on its own network geometry.** Review reports 15 aisle segments crossing press footprints, including the entire Line 2 milk-run chain and Line 5 & 6 West Aisle. The editor does not explain whether these are true geometry errors, centerline clearance errors, or an intentional corridor convention.
4. **Rows can leave orphaned press stops.** Removing a press row does not remove its `press_stop` nodes and connected segments. The map can retain routable stops for equipment that no longer exists.

### Medium priority

5. **Free move is only partially free.** Dragging and resizing honor the toggle, but `snapPoint`, aisle connections, and press connections still quantize endpoints.
6. **Zone bounds are not fully checked.** Inspector edits validate positive width and height but do not consistently reject `x + width` or `y + height` beyond the floor.
7. **Duplicating a zone is unsafe.** A duplicate keeps the original parent IDs and does not clone/remap connection points and shelves.
8. **Missing operation text can crash rendering.** Normalization allows an empty operation, while route rendering calls `.replaceAll()` directly on the field.
9. **Selection zoom ignores object size.** Focusing a large row or zone on its origin can leave most of the selection outside the viewport.
10. **Edge connections can create invalid outside-floor nodes.** Press ports intentionally render just outside a row, but saving a connection there can create coordinates that publication validation rejects.
11. **Mode switches overwrite the user’s overlay.** Network mode forces directions and Layout forces the normal overlay, which can silently discard a validation or coverage view.
12. **The tool hint says “click” for drag tools.** Zones, shelves, and some placement tools require click-drag, but the first instruction is easy to misread on a tablet.
13. **Row geometry can disconnect route stops.** Resize, rotate, or reorder a row without recomputing its attached stop coordinates and the route line can remain at the old position.
14. **Renaming a single bay is inconsistent.** The bay label changes, but associated stop names and instructions can retain the old code.
15. **Place-at-point can overwrite an existing node.** Clicking an existing service point can silently reuse it for another type, risking lost press or zone metadata.
16. **Keyboard users cannot activate unconnected press ports.** Ports expose focus semantics but lack the `data-id` used by the keyboard handler.
17. **Box selection only checks the object origin.** A large row or zone can be visibly inside a selection rectangle while its top-left anchor remains outside it.
18. **Map resizing can clip existing content.** Grid width and height can be reduced below existing rows or nodes without a reframe warning; the draft then fails later validation with geometry that is already off-canvas.

### Data and presentation issues

19. The poster’s Red route contains blue supermarket arrows and blue markers 20/23. The editor needs explicit route-color semantics so users know whether those are a second route, a service layer, or a color mismatch.
20. Stops 4 and 21 both point to 4-2/3, and stops 6 and 22 both point to 3-15. The route list preserves this correctly, but imports should ask for confirmation when duplicate locations are intentional.
21. The review dialog counts every problem equally. It needs grouped fixes such as “15 network clearance errors” and “7 missing instruction fields,” with a suggested action for each group.

## Improvement ideas

### Make the sample import safer

- Add a **Photo / PDF route-map import** step that extracts labels, arrows, and sequence markers into a review queue.
- Require a calibration step: map two known points from the image to floor coordinates before creating operational objects.
- Preserve the original image as a locked visual layer; keep routing truth in the operational layer.
- Add an explicit duplicate-stop review for repeated presses and a route/color legend editor.

### Make network editing direct

- Select an aisle in any mode, then show its Inspector inline.
- Offer “explain this error” from each validation row, focusing the map on the exact segment and clearance polygon.
- Treat a corridor centerline as a first-class object with width and clearance, instead of using a generic press-footprint intersection rule for every case.
- Add a one-click “route around this row” action that creates the required cross-aisle transition.

### Make schedule data trustworthy

- Add a shift selector to the viewer and always pass `?shift=1|2|3` when a shift is known.
- Normalize combined press labels into component aliases at import and lookup time.
- Show schedule freshness, source date, shift, and matched/unmatched press counts in the route inspector.
- Keep schedule facts separate from route instructions so a map revision can be reused across shifts.

### Make the editor feel more like a city builder

- Add rack and row templates such as “Line 4, bays 1–16” with bulk labels.
- Show a ghost aisle, snap target, and expected route direction before committing a connection.
- Add a compact mini-map and bookmarks for Receiving, Z8, 4x4 SM, Line 2, and the south return.
- Add a command palette for “focus Line 2,” “show validation,” “duplicate row,” and “preview route.”
- Let users compare modeled cycle time with the posted standard (40 minutes here), with explicit assumptions for dwell, turning clearance, and congestion.
- Make stop badges large enough for floor tablets and expose the red/blue/green legend next to the route list.

## Recommended next fixes

1. Fix aisle selection and pan drift.
2. Replace the press-footprint error flood with grouped, explainable network validation.
3. Clean up row deletion and zone duplication so the graph cannot retain hidden orphan objects.
4. Add shift-aware schedule lookup and combined-press alias normalization.
5. Add numeric press-code mapping for new bays and prevent map resizing from clipping existing content.
6. Add a photo-map review workflow rather than treating a route poster as a production schedule.
