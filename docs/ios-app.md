# AP Tracker for iOS

A native SwiftUI app for the floor, in `ios/`. It talks to the same Cloudflare
Worker API as the web app's SQL mode, so there is no separate backend.

## What v1 does

- Google sign-in, then the same 12-hour app session the web app uses
  (`/api/session/exchange`). The app keeps the Google refresh token in the
  Keychain and renews the session on its own, so a phone stays signed in
  across shifts.
- Plant picker (remembers the last plant; skipped when you belong to one).
- Floor map: row filter chips, one card per row, a chip per press tinted with
  the status of its newest unresolved issue. Tap a press to filter the log;
  long-press it to log a new issue.
- Issue log with the web card layout: Open / Today / Week / All, My issues,
  search. Swipe right to resolve (or reopen), swipe left to change status or
  add a photo. Pull to refresh; it also polls every 20 seconds while open.
- Issue detail: status, photos (tap for full screen), and the event timeline.
- Change status with an optional reason (the status's sub-list) and note.
- New issue on a press with a note and up to 5 photos (camera or library).
- iPad shows the map and the log side by side.
- **Open Press Issues widget** (Home Screen small/medium/large, Lock Screen
  circular/rectangular/inline): the open plant's unresolved issues, how many
  were reported today, and the newest ones (high priority first). See below.

Not in v1: push notifications, offline queueing, timers, quality defects,
solutions, gamification XP, role-feed alerts, admin tools.

## Server changes that ship with it

- `POST /api/plants/:plantId/issues/:issueId/status` (`server/status-change.mjs`)
  applies a status change server-side, the same way `addStatusEntry`,
  `confirmResolve` and `confirmReopen` do in `js/app.js`, and updates only the
  status columns. The browser's full-issue `PATCH` would make the phone resend
  every field of the issue. Body:

  ```json
  { "statusKey": "maintenance", "subStatusKey": "Hydraulic Leak",
    "note": "optional", "dateTime": "Dec 15, 2026 9:00 AM",
    "requestId": "retry-safe id", "source": "ios" }
  ```

  Resolving or reopening needs `canResolveIssue`; other moves need
  `canEditIssue`. Sending the same `requestId` again changes nothing.
- `POST /api/plants/:plantId/capture/issues` accepts `"source": "ios"` so
  phone-logged issues aren't labelled as WorkCam.

Photos use the existing `attachments/upload` and `issues/:id/attachments`
endpoints (see `docs/workcam-integration.md`).

## One-time setup

1. **Google OAuth client.** In Google Cloud Console, open the Firebase project
   that holds AP Tracker's web client (project number `943200266003`). Go to
   APIs & Services > Credentials > Create credentials > OAuth client ID,
   choose **iOS**, and enter the bundle ID from step 2. Copy the client ID and
   the "iOS URL scheme" (the reversed client ID).

   Because the client is in that project, the Worker already accepts it as long
   as `GOOGLE_CLIENT_ID` is unset. If `GOOGLE_CLIENT_ID` is set, add the new ID
   to `GOOGLE_IOS_CLIENT_ID` (comma-separated if WorkCam's ID is already there):

   ```sh
   npx wrangler secret put GOOGLE_IOS_CLIENT_ID
   ```

2. **Fill in `ios/Config/APTracker.xcconfig`:**
   - `DEVELOPMENT_TEAM`: your Apple Developer team ID.
   - `PRODUCT_BUNDLE_IDENTIFIER`: for example `com.yourcompany.aptracker`.
     The widget's bundle ID is this plus `.widget`.
   - `APTRACKER_APP_GROUP`: `group.` + the bundle ID. Automatic signing registers
     it with your team; the app and the widget both need it.
   - `APTRACKER_API_BASE_URL`: the Worker address (default `https://ap-tracker.com`;
     write `https:/$()/` because `//` starts a comment in xcconfig files).
   - `APTRACKER_GOOGLE_CLIENT_ID` and `APTRACKER_GOOGLE_REVERSED_CLIENT_ID` from step 1.

3. **Deploy the Worker** (`npm run deploy`) so the status endpoint exists.

4. Open `ios/APTracker.xcodeproj` in Xcode 16 or later and run on a device or
   simulator (iOS 17+).

## Open Press Issues widget

The `APTrackerWidget` extension shows the unresolved issues of the plant open in
the app. Whenever the app loads or changes issues it saves a snapshot into the
App Group container and lends the widget its current app session through the
shared keychain group. The widget then fetches `GET /api/plants/:plantId/issues`
itself about every 15 minutes (WidgetKit decides the exact times) while that
session is valid, and shows the last snapshot otherwise, with its "Updated" time.
The widget can't renew a session, so after 12 hours without opening the app it
keeps showing the last snapshot until the app is opened again. Signing out
empties it.

"New today" counts issues whose reporting day (or creation day) is today on the
phone's clock. It refreshes just after midnight as well.

## TestFlight

1. In App Store Connect, create the app with the same bundle ID.
2. In Xcode: Product > Archive, then Distribute App > TestFlight & App Store.
3. Add your plant testers under TestFlight > Internal (or External) Testing.

Raise `CURRENT_PROJECT_VERSION` in the xcconfig for each upload.

## Project layout

```
ios/
  APTracker.xcodeproj      Xcode 16 project (folders are synced, so new files are picked up)
  Config/                  xcconfig, Info.plists and entitlements (URL scheme, server address, App Group)
  APTracker/
    App/                   App entry and root view
    Auth/                  Google sign-in (PKCE, no SDK) and the session manager
    API/                   Worker API client and response models
    Model/                 AppModel (state, polling, filters), status catalog, press layout
    Views/                 SwiftUI screens
  APTrackerWidget/         Open Press Issues widget (WidgetKit extension)
  Shared/                  Snapshot and session hand-off, compiled into the app and the widget
  APTrackerTests/          Unit tests for decoding and helpers
```

CI: `.github/workflows/ios.yml` builds the app and runs the unit tests on a
macOS runner for pull requests that touch `ios/`.
