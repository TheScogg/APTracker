# Tugger Route Editor Mobile UX Report

## Review scope

The committee reviewed the open tugger route editor from the perspective of a mobile tugger driver and a mobile route editor. The review covered the map, editor tools, driver mode, sidebar behavior, touch interaction, accessibility, and responsive layout.

## Executive summary

The current mobile experience is usable as a prototype, but the map is competing with too many fixed overlays and the driver workflow does not yet behave like a dedicated mobile tool. The highest value improvements are to make the map touch-native, simplify the mobile tool chrome, reserve space for the active route, and make driver actions safer and more prominent.

## Priority findings

### P0 — Remove interaction blockers

1. **Make the map touch-native.** The canvas relies on mouse wheel and mouse drag handlers. Add pointer events with pointer capture, two-finger pinch zoom, one-finger pan, and `touch-action` rules that prevent browser gestures from fighting the map.
2. **Give driver mode a true full-screen route view.** The current driver mode dims and disables the underlying app. Keep the route map readable, highlight the current stop, show the next direction, and provide a persistent recenter control.
3. **Stop overlays from covering the map.** On 360–600px screens, the build palette and press inspector can overlap each other and important map controls. Use one collapsible bottom sheet or a compact horizontal tool strip, with the inspector opening contextually above it.
4. **Make the bottom drawer scrollable and controllable.** Add a drawer handle, peek/half/full snap points, a close/back action, `overflow-y: auto`, and safe-area padding. The map should remain usable when the drawer is minimized.

### P1 — Improve the main mobile workflows

1. **Simplify the editor header.** Keep Select, Undo, and Redo visible. Move Connect Aisle, direction toggling, Junction, Stop, simulation, and export into a Tools menu.
2. **Increase every touch target to at least 44px.** The palette buttons and press inspector controls currently fall below the global touch target size. Use at least 8px spacing between controls.
3. **Make driver actions hierarchical.** Make “Mark arrived” the full-width primary action. Keep “Next stop” visible as a secondary action. Move obstruction reporting behind a confirmation or overflow action to reduce accidental taps.
4. **Add a compact driver status bar.** Show current stop, next stop, route progress, direction, and sync state without consuming the full map. The driver panel should collapse while preserving the primary action.
5. **Add visible offline and sync feedback.** Show offline state, queued updates, last successful sync, retry, and sync failure details. “Queued · sync when online” needs a visible status indicator and recovery action.
6. **Make the route list mobile-friendly.** Use a searchable stop list with operation, dwell time, completion state, and a map focus action. Keep the list in a scrollable drawer instead of a permanently tall sidebar.

### P2 — Improve clarity, safety, and accessibility

1. Add large driver labels, active-stop zoom, and route recentering because the current plant-wide view makes labels unreadable.
2. Add role, keyboard focus, Enter/Space behavior, and `aria-label` values to map nodes, press bays, and aisle hit areas.
3. Add long-press selection and guardrails that prevent accidental map edits while driving.
4. Show closed aisles, one-way direction, speed limits, and route violations with text and patterns in addition to color.
5. Add an acknowledgement state with undo after “Mark arrived.”
6. Consolidate the save status and mode switcher into one mobile header and respect safe-area insets.
7. Support reduced-motion preferences for simulation and route animation.

## Recommended mobile information architecture

### Editor mode

- **Top bar:** Back, plan name, Save state, Tools.
- **Map:** Full-height canvas with floating Zoom In, Zoom Out, Recenter, and Fit Route controls.
- **Bottom sheet:** Selected object details; peek state shows only the object name and primary action.
- **Tools sheet:** Select, Press, Aisle, Drop-off, Pickup, Copy, Paste, Delete.

### Drive route mode

- **Top status:** Current stop, progress, online/offline state, and exit mode.
- **Map:** Full-screen route with current-stop highlight, direction arrow, and recenter button.
- **Bottom action area:** Mark arrived as the primary action, Next stop as secondary, and Report obstruction behind confirmation.

## Suggested delivery sequence

1. Touch-native map gestures, full-screen driver map, drawer scrolling, and overlay collision fixes.
2. Mobile header/tool menu, 44px controls, driver action hierarchy, and offline/sync status.
3. Route list redesign, active-stop focus, map accessibility semantics, and safety states.
4. Reduced motion, haptics/acknowledgement, route versioning, and deeper offline queue recovery.

## Success measures

- A driver can identify the current and next stop without zooming or opening a sidebar.
- A driver can mark a stop arrived with one deliberate tap and undo it.
- A mobile editor can add or edit an object without the palette or inspector covering the selected map area.
- Pinch zoom and pan work without browser page scrolling.
- Every primary mobile action is reachable, readable, and at least 44px tall.
- Offline changes show their queue and eventually confirm synchronization.
