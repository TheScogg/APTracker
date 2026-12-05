import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleD1ApiRequest } from '../server/d1-api.js';
import { buildCaptureIssue, captureAttachmentId, isCaptureStoragePathForIssue, shiftForLocalMinutes, toRowId } from '../server/capture-payloads.mjs';

function makeDb() {
  const sql = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
    // Some migrations were applied by hand and are left commented out, and some
    // re-add columns an earlier one created, so run each statement on its own.
    const text = fs.readFileSync(new URL(file, dir), 'utf8').replace(/^--\s*(ALTER TABLE)/gim, '$1');
    for (const statement of text.split(/;\s*$/m).map(part => part.trim()).filter(Boolean)) {
      try {
        sql.exec(statement);
      } catch (error) {
        if (!/duplicate column|already exists|incomplete input/i.test(error.message)) throw error;
      }
    }
  }
  sql.exec(`
    INSERT INTO plants (plant_id, name, is_active) VALUES ('ap4', 'AP4', 1);
    INSERT INTO users (uid, email, display_name) VALUES ('u1', 'tech@example.com', 'Tech One'), ('u2', 'viewer@example.com', 'Viewer');
    INSERT INTO plant_members (plant_id, uid, role, is_active, permissions_json)
      VALUES ('ap4', 'u1', 'member', 1, '{"canViewPlant":true,"canCreateIssue":true,"canEditIssue":true}'),
             ('ap4', 'u2', 'member', 1, '{"canViewPlant":true}');
    INSERT INTO plant_press_config (plant_id, presses_json) VALUES ('ap4', '{"Row 1":["1.05","1.06"],"Row 4":["4.11"]}');
    INSERT INTO plant_status_config (plant_id, statuses_json) VALUES ('ap4', '{"open":{"label":"Open","color":"#ef4444"}}');
  `);
  const wrap = (query, args = []) => ({
    bind: (...next) => wrap(query, next),
    async first() { return sql.prepare(query).get(...args) || null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return sql.prepare(query).run(...args); }
  });
  return {
    sql,
    prepare: query => wrap(query),
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.run());
        sql.exec('COMMIT');
        return out;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

const USERS = {
  u1: { localId: 'u1', email: 'tech@example.com', displayName: 'Tech One' },
  u2: { localId: 'u2', email: 'viewer@example.com', displayName: 'Viewer' }
};

async function call(db, uid, method, path, body) {
  const request = new Request(`https://tracker.example${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const response = await handleD1ApiRequest(request, { APTRACKER_DB: db }, { authenticateRequest: async () => USERS[uid] });
  return { status: response.status, body: await response.json() };
}

function photo(issueId, name) {
  return {
    storagePath: `plants/ap4/issues/${issueId}/photos/1733400000000_abc_${name}`,
    storageBucket: 'r2',
    contentType: 'image/jpeg',
    fileName: name,
    downloadUrl: `https://tracker.example/api/storage/object?path=${name}`,
    takenAt: '2026-12-04T14:41:07.123Z',
    sizeBytes: 1234
  };
}

test('shift and row helpers match the web app', () => {
  assert.equal(shiftForLocalMinutes(6 * 60), 'first');
  assert.equal(shiftForLocalMinutes(14 * 60), 'second');
  assert.equal(shiftForLocalMinutes(2 * 60), 'third');
  assert.equal(shiftForLocalMinutes(undefined), '');
  assert.equal(toRowId('Row 4'), 'row_04');
  assert.equal(captureAttachmentId('plants/a/issues/b/photos/1_x_Press 4.jpg'), 'photo_wc_1_x_Press_4_jpg');
  assert.equal(isCaptureStoragePathForIssue('ap4', 'i1', 'plants/ap4/issues/i1/photos/x.jpg'), true);
  assert.equal(isCaptureStoragePathForIssue('ap4', 'i1', 'plants/other/issues/i1/photos/x.jpg'), false);
  assert.equal(isCaptureStoragePathForIssue('ap4', 'i1', 'plants/ap4/issues/i2/photos/x.jpg'), false);
  const issue = buildCaptureIssue({ plantId: 'ap4', machineCode: '4.11', rowName: 'Row 4', note: '', actor: { uid: 'u1', name: 'Tech' }, photoCount: 0 });
  assert.equal(issue.note, 'No Description Provided');
  assert.equal(issue.pressId, 'press_4_11');
  assert.equal(issue.currentStatus.statusKey, 'open');
});

test('creates an issue for a press with photos, and retries do not duplicate it', async () => {
  const db = makeDb();
  const issueId = 'wcTestIssue0001';
  const body = {
    issueId,
    machineCode: '1.06',
    note: 'Die leaking oil',
    dateTime: 'Dec 4, 2026 2:41 PM',
    dateKey: '2026-12-04',
    localMinutes: 14 * 60 + 41,
    photos: [photo(issueId, 'a.jpg'), photo(issueId, 'b.jpg'), photo('someOtherIssue', 'c.jpg')]
  };
  const created = await call(db, 'u1', 'POST', '/api/plants/ap4/capture/issues', body);
  assert.equal(created.status, 201);
  assert.equal(created.body.issue.machineCode, '1.06');
  assert.equal(created.body.issue.rowId, 'row_01');
  assert.equal(created.body.issue.note, 'Die leaking oil');
  assert.equal(created.body.issue.isOpen, true);
  assert.equal(created.body.issue.currentStatusLabel, 'Open');
  assert.equal(created.body.issue.reportingShiftKey, 'second');
  assert.equal(created.body.issue.reportingDateKey, '2026-12-04');
  assert.equal(created.body.issue.photoCount, 2);
  assert.equal(created.body.issue.createdByUid, 'u1');

  const again = await call(db, 'u1', 'POST', '/api/plants/ap4/capture/issues', body);
  assert.equal(again.status, 200);
  assert.equal(again.body.alreadyExisted, true);
  assert.equal(db.sql.prepare('SELECT COUNT(*) AS n FROM issues').get().n, 1);
  assert.equal(db.sql.prepare('SELECT COUNT(*) AS n FROM issue_attachments').get().n, 2);
  const events = db.sql.prepare('SELECT event_type FROM issue_events ORDER BY event_id').all().map(row => row.event_type);
  assert.deepEqual(events, ['issue_created', 'status_changed', 'photo_attached']);

  const listed = await call(db, 'u1', 'GET', '/api/plants/ap4/issues?machine=1.06');
  assert.equal(listed.body.issues.length, 1);
});

test('adds photos to an existing issue without touching the rest of it', async () => {
  const db = makeDb();
  const issueId = 'wcTestIssue0002';
  await call(db, 'u1', 'POST', '/api/plants/ap4/capture/issues', { issueId, machineCode: '4.11', note: 'Original note', photos: [photo(issueId, 'a.jpg')] });
  const before = db.sql.prepare('SELECT * FROM issues WHERE issue_id = ?').get(issueId);

  const added = await call(db, 'u1', 'POST', `/api/plants/ap4/issues/${issueId}/attachments`, {
    attachments: [photo(issueId, 'b.jpg'), photo(issueId, 'c.jpg')],
    note: 'After cleaning',
    requestId: 'req-1'
  });
  assert.equal(added.status, 201);
  assert.equal(added.body.attachmentCount, 2);
  assert.equal(added.body.issue.photoCount, 3);
  assert.equal(added.body.issue.note, 'Original note');

  // Same request again (a retry after a dropped connection) changes nothing.
  await call(db, 'u1', 'POST', `/api/plants/ap4/issues/${issueId}/attachments`, {
    attachments: [photo(issueId, 'b.jpg'), photo(issueId, 'c.jpg')],
    requestId: 'req-1'
  });
  const after = db.sql.prepare('SELECT * FROM issues WHERE issue_id = ?').get(issueId);
  assert.equal(after.photo_count, 3);
  assert.equal(after.current_status_key, before.current_status_key);
  assert.equal(after.legacy_status_history_json, before.legacy_status_history_json);
  assert.equal(db.sql.prepare("SELECT COUNT(*) AS n FROM issue_events WHERE event_type = 'photo_attached'").get().n, 2);

  const listedAttachments = await call(db, 'u1', 'GET', `/api/plants/ap4/issues/${issueId}/attachments`);
  assert.equal(listedAttachments.status, 200);
});

test('rejects photos from another issue, missing issues, and members without permission', async () => {
  const db = makeDb();
  const issueId = 'wcTestIssue0003';
  await call(db, 'u1', 'POST', '/api/plants/ap4/capture/issues', { issueId, machineCode: '4.11' });
  const wrongPath = await call(db, 'u1', 'POST', `/api/plants/ap4/issues/${issueId}/attachments`, { attachments: [photo('elsewhere', 'x.jpg')] });
  assert.equal(wrongPath.status, 400);
  const missing = await call(db, 'u1', 'POST', '/api/plants/ap4/issues/nope/attachments', { attachments: [photo('nope', 'x.jpg')] });
  assert.equal(missing.status, 404);
  const viewer = await call(db, 'u2', 'POST', `/api/plants/ap4/issues/${issueId}/attachments`, { attachments: [photo(issueId, 'x.jpg')] });
  assert.equal(viewer.status, 403);
  const viewerCreate = await call(db, 'u2', 'POST', '/api/plants/ap4/capture/issues', { issueId: 'wcTestIssue0004', machineCode: '4.11' });
  assert.equal(viewerCreate.status, 403);
  const badId = await call(db, 'u1', 'POST', '/api/plants/ap4/capture/issues', { issueId: '../x', machineCode: '4.11' });
  assert.equal(badId.status, 400);
});

test('the iOS client is accepted on top of the web sign-in rule, never instead of it', async () => {
  const { googleAudienceAllowed } = await import('../server/google-audience.mjs');
  const web = '943200266003-web.apps.googleusercontent.com';
  const ios = '943200266003-ios.apps.googleusercontent.com';
  const otherProjectIos = '555-ios.apps.googleusercontent.com';
  // Nothing set: any client in the project, as before.
  assert.equal(googleAudienceAllowed(web, {}), true);
  assert.equal(googleAudienceAllowed('555-x.apps.googleusercontent.com', {}), false);
  // Only the iOS ID set: web still works, and an iOS client from another project is allowed.
  assert.equal(googleAudienceAllowed(web, { GOOGLE_IOS_CLIENT_ID: otherProjectIos }), true);
  assert.equal(googleAudienceAllowed(otherProjectIos, { GOOGLE_IOS_CLIENT_ID: otherProjectIos }), true);
  // Web ID pinned: only the listed clients.
  assert.equal(googleAudienceAllowed(web, { GOOGLE_CLIENT_ID: web }), true);
  assert.equal(googleAudienceAllowed(ios, { GOOGLE_CLIENT_ID: web }), false);
  assert.equal(googleAudienceAllowed(ios, { GOOGLE_CLIENT_ID: web, GOOGLE_IOS_CLIENT_ID: ios }), true);
  assert.equal(googleAudienceAllowed(ios, { GOOGLE_CLIENT_ID: `${web}, ${ios}` }), true);
});
