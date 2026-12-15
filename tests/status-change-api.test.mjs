import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleD1ApiRequest } from '../server/d1-api.js';
import { buildStatusChange, statusColor } from '../server/status-change.mjs';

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
    INSERT INTO users (uid, email, display_name) VALUES ('u1', 'tech@example.com', 'Tech One'), ('u2', 'viewer@example.com', 'Viewer'), ('u3', 'editor@example.com', 'Editor');
    INSERT INTO plant_members (plant_id, uid, role, is_active, permissions_json)
      VALUES ('ap4', 'u1', 'member', 1, '{"canViewPlant":true,"canCreateIssue":true,"canEditIssue":true,"canResolveIssue":true}'),
             ('ap4', 'u2', 'member', 1, '{"canViewPlant":true}'),
             ('ap4', 'u3', 'member', 1, '{"canViewPlant":true,"canEditIssue":true}');
    INSERT INTO plant_press_config (plant_id, presses_json) VALUES ('ap4', '{"Row 1":["1.05","1.06"],"Row 4":["4.11"]}');
    INSERT INTO plant_status_config (plant_id, statuses_json) VALUES ('ap4', '{"open":{"label":"Open","swipeColor":"#ef4444"},"maintenance":{"label":"Maintenance","cssColor":"var(--yellow)","swipeColor":"#eab308","subs":["Hydraulic Leak"]},"resolved":{"label":"Resolved","swipeColor":"#22c55e"}}');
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
  u2: { localId: 'u2', email: 'viewer@example.com', displayName: 'Viewer' },
  u3: { localId: 'u3', email: 'editor@example.com', displayName: 'Editor' }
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


async function seedIssue(db, issueId = 'issue_status_1') {
  const res = await call(db, 'u1', 'POST', '/api/plants/ap4/capture/issues', {
    issueId, machineCode: '4.11', note: 'Die leaking oil', dateTime: 'Dec 4, 2026 2:41 PM', dateKey: '2026-12-04', localMinutes: 881
  });
  assert.equal(res.status, 201);
  db.sql.prepare(`UPDATE issues SET solution_current_json = '{"summary":"keep me"}', quality_defect_json = '{"defect":"flash"}', timer_enabled = 1, timer_duration_minutes = 30 WHERE issue_id = ?`).run(issueId);
  return issueId;
}

test('buildStatusChange appends history and routes workflow state like the browser', () => {
  const row = {
    current_status_key: 'open', is_resolved: 0, reopened_count: 0, workflow_state: 'accepted', note: 'Leak',
    legacy_status_history_json: JSON.stringify([{ status: 'open', subStatus: '', note: '', dateTime: 'x', by: 'A', workflowId: 'wf_open_1' }]),
    workflow_state_by_entry_json: '{"wf_open_1":null}'
  };
  const { columns, events } = buildStatusChange(row, { statusKey: 'maintenance', subStatusKey: 'Hydraulic Leak', note: 'Called maint' }, {
    actor: { uid: 'u1', name: 'Tech One' },
    statuses: { maintenance: { label: 'Maintenance', swipeColor: '#eab308' } },
    now: new Date('2026-12-15T10:00:00Z'),
    random: () => 0.123456
  });
  const history = JSON.parse(columns.legacy_status_history_json);
  assert.equal(history.length, 2);
  assert.equal(history[1].status, 'maintenance');
  assert.equal(history[1].subStatus, 'Hydraulic Leak');
  assert.equal(history[1].by, 'Tech One');
  const byEntry = JSON.parse(columns.workflow_state_by_entry_json);
  assert.equal(byEntry.wf_open_1, 'accepted');
  assert.equal(byEntry[history[1].workflowId], null);
  assert.deepEqual(JSON.parse(columns.workflow_state_by_status_json), { open: 'accepted', maintenance: null });
  assert.equal(columns.workflow_state, null);
  assert.equal(columns.current_status_color, '#eab308');
  assert.equal(columns.is_open, 1);
  assert.deepEqual(events.map(e => e.type), ['status_changed']);
  assert.equal(events[0].payload.fromStatusKey, 'open');
});

test('statusColor prefers hex swipe colors over CSS variables', () => {
  assert.equal(statusColor({ cssColor: 'var(--yellow)', swipeColor: '#eab308' }), '#eab308');
  assert.equal(statusColor({ cssColor: 'var(--yellow)' }), '');
});

test('status endpoint changes status without touching the rest of the issue', async () => {
  const db = makeDb();
  const issueId = await seedIssue(db);
  const res = await call(db, 'u3', 'POST', `/api/plants/ap4/issues/${issueId}/status`, {
    statusKey: 'maintenance', subStatusKey: 'Hydraulic Leak', note: 'Called maint', dateTime: 'Dec 15, 2026 9:00 AM', requestId: 'req-1'
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.issue.currentStatusKey, 'maintenance');
  assert.equal(res.body.issue.currentSubStatusKey, 'Hydraulic Leak');
  assert.equal(res.body.issue.currentStatusLabel, 'Maintenance');
  assert.deepEqual(res.body.issue.solution, { summary: 'keep me' });
  assert.deepEqual(res.body.issue.qualityDefect, { defect: 'flash' });
  assert.equal(res.body.issue.timer.durationMinutes, 30);
  assert.equal(res.body.issue.note, 'Die leaking oil');
  assert.equal(res.body.issue.legacyStatusHistory.length, 2);

  const retry = await call(db, 'u3', 'POST', `/api/plants/ap4/issues/${issueId}/status`, {
    statusKey: 'maintenance', subStatusKey: 'Hydraulic Leak', note: 'Called maint', requestId: 'req-1'
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.alreadyApplied, true);
  assert.equal(retry.body.issue.legacyStatusHistory.length, 2);

  const events = await call(db, 'u3', 'GET', `/api/plants/ap4/issues/${issueId}/events`);
  const statusEvents = events.body.events.filter(e => e.eventType === 'status_changed');
  assert.equal(statusEvents.length, 2);
  assert.equal(statusEvents[1].payload.toStatusKey, 'maintenance');
  assert.equal(statusEvents[1].payload.source, 'ios');
});

test('resolving needs canResolveIssue and reopening counts the reopen', async () => {
  const db = makeDb();
  const issueId = await seedIssue(db, 'issue_status_2');
  const denied = await call(db, 'u3', 'POST', `/api/plants/ap4/issues/${issueId}/status`, { statusKey: 'resolved' });
  assert.equal(denied.status, 403);
  const viewer = await call(db, 'u2', 'POST', `/api/plants/ap4/issues/${issueId}/status`, { statusKey: 'maintenance' });
  assert.equal(viewer.status, 403);

  const resolved = await call(db, 'u1', 'POST', `/api/plants/ap4/issues/${issueId}/status`, { statusKey: 'resolved' });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.issue.isResolved, true);
  assert.equal(resolved.body.issue.workflowState, 'finished');
  assert.ok(resolved.body.issue.resolvedAt);
  assert.equal(resolved.body.issue.latestNotePreview, 'Resolved (no details provided)');

  const reopened = await call(db, 'u1', 'POST', `/api/plants/ap4/issues/${issueId}/status`, { statusKey: 'open', note: 'Came back' });
  assert.equal(reopened.status, 200);
  assert.equal(reopened.body.issue.isResolved, false);
  assert.equal(reopened.body.issue.isOpen, true);
  assert.equal(reopened.body.issue.reopenedCount, 1);
  assert.equal(reopened.body.issue.resolvedAt, null);

  const events = await call(db, 'u1', 'GET', `/api/plants/ap4/issues/${issueId}/events`);
  const types = events.body.events.map(e => e.eventType);
  assert.ok(types.includes('issue_resolved'));
  assert.ok(types.includes('issue_reopened'));
});

test('status endpoint rejects unknown statuses and missing issues', async () => {
  const db = makeDb();
  const issueId = await seedIssue(db, 'issue_status_3');
  const bad = await call(db, 'u1', 'POST', `/api/plants/ap4/issues/${issueId}/status`, { statusKey: 'nope' });
  assert.equal(bad.status, 400);
  const missing = await call(db, 'u1', 'POST', '/api/plants/ap4/issues/does_not_exist/status', { statusKey: 'open' });
  assert.equal(missing.status, 404);
});
