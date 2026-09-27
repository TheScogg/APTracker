import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProcessChanges, PROCESS_VARIABLES, PROCESS_UNITS } from '../js/process-variables.mjs';
import { __testOnly } from '../server/d1-api.js';
import { serializeIssue, serializeIssueEvent } from '../api/src/serializers.js';
// app-utils initializes its browser canvas at import; this test only uses its esc helper.
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { renderProcessChanges } = await import('../js/process-variable-editor.js');
delete globalThis.document;
const change = { variableId: 'cooling_time', name: 'Cooling time', before: '12.0', after: '14.5', unit: 's', detail: 'Zone 3' };

test('all catalog variables accept supported units and missing before values', () => {
  for (const v of PROCESS_VARIABLES) for (const unit of PROCESS_UNITS[v.type]) {
    const result = validateProcessChanges([{ variableId: v.id, unit, after: '0', before: '' }]);
    assert.equal(result[0].name, v.name);
    assert.equal(result[0].after, '0');
  }
});
test('rejects malformed, oversized and nonnumeric changes before persistence', () => {
  for (const value of [null, {}, [null], Array(41).fill(change), [{ ...change, after: '' }], [{ ...change, after: 'Infinity' }], [{ ...change, before: '12s' }], [{ ...change, unit: 'psi' }], [{ ...change, detail: 'x'.repeat(241) }], [{ ...change, variableId: 'unknown' }]]) {
    assert.throws(() => validateProcessChanges(value), { status: 400 });
  }
});
test('preserves decimals, custom variables and separate stages', () => {
  const input = [change, { ...change, detail: 'Zone 4', after: '15.00' }, { variableId: 'custom', name: 'Water flow', before: '0', after: '2.5', unit: 'L/min', detail: '' }];
  assert.deepEqual(validateProcessChanges(input), input);
});
test('D1 issue and event serializers round-trip process changes and photos', () => {
  const current = { text: 'Raised cooling time.', revisionId: 'test', photos: [{ storagePath: 'plant/photo.jpg' }], processChanges: [change] };
  const row = __testOnly.buildIssueRowFromClient('plant-a', 'issue-a', { solution: { current } });
  assert.deepEqual(serializeIssue(row).solution, { current });
  const event = __testOnly.buildEventRowFromClient('plant-a', 'issue-a', { eventType: 'solution_updated', payload: current });
  assert.deepEqual(serializeIssueEvent(event).payload, current);
  assert.throws(() => __testOnly.buildIssueRowFromClient('plant-a', 'issue-a', { solution: { current: { processChanges: [{ ...change, after: 'oops' }] } } }), { status: 400 });
});
test('old text-only solutions and explicitly removed changes stay compatible', () => {
  for (const current of [{ text: 'Old fix' }, { text: 'Old fix', processChanges: [] }]) {
    assert.deepEqual(serializeIssue(__testOnly.buildIssueRowFromClient('p', 'i', { solution: { current } })).solution, { current });
  }
  assert.deepEqual(validateProcessChanges(undefined), []);
});
test('saved summary escapes user text and shows unknown before values', () => {
  const html = renderProcessChanges([{ ...change, name: '<img>', detail: '<script>', before: '' }]);
  assert.ok(!html.includes('<img>') && !html.includes('<script>'));
  assert.ok(html.includes('Not recorded') && html.includes('14.5 s'));
});
