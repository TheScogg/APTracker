/*
  AP Tracker D1 schema reference.

  The executable schema now lives in:
    /Users/chris/APTracker/migrations/0001_d1_core.sql

  Keep this file as the stable documentation entrypoint so existing notes and
  references do not break, but treat the migration file as the source of truth.
*/

-- See ../migrations/0001_d1_core.sql for the current Cloudflare D1 schema.


-- Tugger Studio draft, immutable publication, and run event storage.
-- Apply before releasing Tugger Studio. Idempotent; no existing tables are modified.
CREATE TABLE IF NOT EXISTS tugger_drafts (
  plant_id TEXT PRIMARY KEY REFERENCES plants(plant_id),
  version INTEGER NOT NULL CHECK(version > 0),
  plan_json TEXT NOT NULL,
  updated_by_uid TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tugger_revisions (
  plant_id TEXT NOT NULL REFERENCES plants(plant_id),
  revision INTEGER NOT NULL,
  plan_json TEXT NOT NULL,
  published_by_uid TEXT NOT NULL,
  published_at TEXT NOT NULL,
  PRIMARY KEY (plant_id, revision)
);
CREATE TABLE IF NOT EXISTS tugger_run_events (
  plant_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  route_id TEXT NOT NULL,
  stop_id TEXT,
  event_type TEXT NOT NULL CHECK(event_type IN ('start','complete','undo','obstruction','finish')),
  note TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  PRIMARY KEY (plant_id, uid, event_id),
  FOREIGN KEY (plant_id, revision) REFERENCES tugger_revisions(plant_id, revision)
);
CREATE INDEX IF NOT EXISTS tugger_events_by_run ON tugger_run_events(plant_id,uid,run_id,received_at);
