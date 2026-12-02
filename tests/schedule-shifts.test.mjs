import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ascertainScheduleShift,
  findScheduleShifts,
  normalizeScheduleShift,
  requireScheduleShift,
  scheduleShiftIssueKey
} from '../js/schedule-shifts.mjs';

test('normalizes supported schedule shift labels', () => {
  assert.equal(normalizeScheduleShift('1'), '1');
  assert.equal(normalizeScheduleShift('Shift #2'), '2');
  assert.equal(normalizeScheduleShift('3rd Shift'), '3');
  assert.equal(normalizeScheduleShift('second'), '2');
});

test('detects a shift from common schedule headers', () => {
  assert.deepEqual(findScheduleShifts('Daily Production Schedule\nSHIFT: 2\nJuly 30, 2026'), ['2']);
  assert.deepEqual(findScheduleShifts('3rd Shift Production Schedule'), ['3']);
  assert.equal(ascertainScheduleShift({ text: 'Schedule - Shift No. 1' }), '1');
});

test('uses converted JSON only when the OCR text has no shift', () => {
  assert.equal(ascertainScheduleShift({ text: 'Daily production schedule', reportedShift: 'third' }), '3');
});

test('prefers the table header over shift references in notes', () => {
  const text = [
    'Shift 1 Date 10/12/2026 Daily Production Schedule',
    'Press 5.01 ...',
    'Set Mold/Prep for 2nd Shift Production'
  ].join('\n');
  assert.equal(ascertainScheduleShift({ text, reportedShift: '1' }), '1');
  assert.equal(ascertainScheduleShift({ text: '| Shift | 1 | Date | 10/12/2026 |\n| Notes | Prep for 2nd Shift Production |', reportedShift: '1' }), '1');
  assert.equal(ascertainScheduleShift({ text: 'Set Mold/Prep for 2nd Shift Production', reportedShift: '1' }), '1');
});

test('rejects missing and ambiguous shifts', () => {
  assert.throws(() => requireScheduleShift(''), /must identify Shift 1, 2, or 3/);
  assert.equal(ascertainScheduleShift({ text: 'SHIFT: 2', reportedShift: '1' }), '2');
  assert.throws(
    () => ascertainScheduleShift({ text: 'Shift 1 schedule copied from Shift 2 schedule' }),
    /Multiple shifts/
  );
});

test('maps production schedule shifts to issue filter keys', () => {
  assert.equal(scheduleShiftIssueKey('1'), 'first');
  assert.equal(scheduleShiftIssueKey('2'), 'second');
  assert.equal(scheduleShiftIssueKey('3'), 'third');
});
