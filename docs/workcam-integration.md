# WorkCam integration

WorkCam is the iOS work camera. It can send photos to AP Tracker: onto an open
issue for a press, or as a new issue for a press that doesn't have one.

## One-time setup

1. In Google Cloud Console, open the project that holds AP Tracker's web OAuth
   client (the Firebase project). Go to **APIs & Services › Credentials ›
   Create credentials › OAuth client ID**, choose **iOS**, and enter WorkCam's
   bundle identifier (for example `com.chris.workcam`). Copy the client ID.
2. Tell the Worker to accept that client:

   ```sh
   npx wrangler secret put GOOGLE_IOS_CLIENT_ID   # paste the iOS client ID
   ```

   `GOOGLE_IOS_CLIENT_ID` is accepted on top of the existing web rule, so web
   sign-in keeps working: if `GOOGLE_CLIENT_ID` isn't set, any client in project
   `943200266003` is still accepted, as before. `GOOGLE_CLIENT_ID` may also
   hold several IDs separated by commas.
3. In WorkCam, open **Settings › APTracker**, paste the same iOS client ID,
   check the server address, and tap **Sign in with Google**.

Signing in uses the existing `/api/session/exchange` flow: the Google ID token
is matched to a plant member by email, and WorkCam gets the same 12-hour app
session the web app uses.

## Flow

1. `GET /api/me` lists the plants the user belongs to.
2. `GET /api/plants/:plantId/bootstrap` gives `pressConfig.presses` for the
   press picker.
3. `GET /api/plants/:plantId/issues?machine=4.11` lists that press's issues;
   WorkCam shows the open ones.
4. For each photo, `POST /api/plants/:plantId/attachments/upload` with
   `scope: "issue"` and the target `issueId` (a new issue's ID is chosen by
   WorkCam before uploading).
5. Then one of:

### Add photos to an existing issue

`POST /api/plants/:plantId/issues/:issueId/attachments` (needs `canEditIssue`)

```json
{
  "attachments": [{ "storagePath": "plants/ap4/issues/abc/photos/…", "storageBucket": "r2",
                    "contentType": "image/jpeg", "fileName": "Press 4.11 ….jpg",
                    "downloadUrl": "…", "takenAt": "2026-12-04T14:41:07Z", "sizeBytes": 812345 }],
  "note": "optional note, kept on the photo_attached event",
  "requestId": "optional id that makes retries safe",
  "source": "workcam"
}
```

Adds attachment rows, recounts `photo_count`, and logs a `photo_attached`
event. The rest of the issue row is left alone. Only files uploaded under
`plants/:plantId/issues/:issueId/photos/` are accepted.

### Create an issue from photos

`POST /api/plants/:plantId/capture/issues` (needs `canCreateIssue`)

```json
{
  "issueId": "client-chosen id, 8-64 of A-Z a-z 0-9 _ -",
  "machineCode": "4.11",
  "note": "Die leaking oil",
  "dateTime": "Dec 4, 2026 2:41 PM",
  "dateKey": "2026-12-04",
  "localMinutes": 881,
  "photos": [ /* same shape as attachments above */ ]
}
```

The server builds the issue the same way `submitIssue` in `js/app.js` does for
a plain **Open** issue (row from the press config, shift from `localMinutes`
using the default shift schedule) and logs `issue_created`, `status_changed`
and `photo_attached`. Sending the same `issueId` again returns the existing
issue instead of making a second one.

Not done from the phone yet: role-feed alerts and gamification XP, which the
browser triggers on its own after logging an issue.
