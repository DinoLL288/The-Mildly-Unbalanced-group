import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroupShiftPayload,
  truncateNotes,
  isCrossMidnight
} from '../roster-scan-ui.js';

const SHIFT = {
  date: '2026-12-24',
  startTime: '16:00',
  endTime: '20:30',
  location: 'EAST VICTORIA PARK WA',
  role: 'PI: Production Intermediate',
  breakText: '6:00 PM - 6:30 PM',
  hours: '4:30hrs + 0:30hrs Break'
};

test('builds the group calendar payload for the signed-in user', () => {
  const payload = buildGroupShiftPayload(SHIFT, 'u1', 'Luke');
  assert.equal(payload.action, 'add');
  assert.equal(payload.title, "Luke's job shift");
  assert.equal(payload.date, '2026-12-24');
  assert.equal(payload.startTime, '16:00');
  assert.equal(payload.endTime, '20:30');
  assert.equal(payload.addedBy, 'u1');
  assert.ok(payload.notes.includes('Break 6:00 PM - 6:30 PM'), 'notes should keep the break');
  assert.ok(payload.notes.includes('EAST VICTORIA PARK WA'), 'notes should keep the location');
  assert.ok(payload.notes.includes('PI: Production Intermediate'), 'notes should keep the role');
});

test('another member scanning their own roster is attributed to them', () => {
  const payload = buildGroupShiftPayload(SHIFT, 'u9', 'Austin');
  assert.equal(payload.title, "Austin's job shift");
  assert.equal(payload.addedBy, 'u9');
});

test('a night shift past midnight keeps the end time in the notes, not the payload', () => {
  // The server rejects endTime <= startTime, so 22:00–06:00 cannot be
  // saved with both times — and a failed row must not block the rest.
  assert.equal(isCrossMidnight({ ...SHIFT, startTime: '22:00', endTime: '06:00' }), true);
  assert.equal(isCrossMidnight({ ...SHIFT, startTime: '18:00', endTime: '00:00' }), true);
  assert.equal(isCrossMidnight(SHIFT), false);
  const payload = buildGroupShiftPayload(
    { ...SHIFT, startTime: '22:00', endTime: '06:00' }, 'u1', 'Luke'
  );
  assert.equal(payload.startTime, '22:00');
  assert.equal(payload.endTime, '');
  assert.ok(payload.notes.includes('Ends 6:00 AM (next day)'), 'notes should keep the real end time');
});

test('a shift with an end but no start keeps the end time in the notes only', () => {
  const payload = buildGroupShiftPayload(
    { ...SHIFT, startTime: '', endTime: '17:00' }, 'u1', 'Luke'
  );
  assert.equal(payload.startTime, '');
  assert.equal(payload.endTime, '');
  assert.ok(payload.notes.includes('Ends 5:00 PM'));
});

test('a start-only shift saves with no end time and no end note', () => {
  const payload = buildGroupShiftPayload(
    { ...SHIFT, endTime: '' }, 'u1', 'Luke'
  );
  assert.equal(payload.endTime, '');
  assert.ok(!payload.notes.includes('Ends'), 'no end time means no end note');
});

test('notes never pass the 200-char server cap, even with emoji in them', () => {
  // The server caps with String.slice (UTF-16 units), so the cap here
  // counts the same way — a 200-code-point cut could still be over 200
  // units once emoji are in it.
  const long = '🎄'.repeat(150) + ' · ' + 'x'.repeat(100);
  const cut = truncateNotes(long);
  assert.ok(cut.length <= 200, 'cut notes must fit the cap');
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cut), 'no lone high surrogate');
  assert.ok(!/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cut), 'no lone low surrogate');
  // Cutting prefers the last ' · ' boundary over cutting mid-word:
  // 100 chars, then a boundary, then 'word ' repeats — a raw 200-char
  // cut would end in 'wo', the boundary cut ends at the 100-char mark.
  const withBoundary = 'A'.repeat(100) + ' · ' + 'word '.repeat(50);
  const cutBoundary = truncateNotes(withBoundary);
  assert.equal(cutBoundary, 'A'.repeat(100));
  assert.equal(truncateNotes('short'), 'short');
});
