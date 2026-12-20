import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('a job shift is recognised by its roster-scanner title and its owner', () => {
  const app = read('app.js');
  assert.ok(app.includes('isJobShift'), 'app should have a job-shift check');
  assert.ok(app.includes("endsWith(\"'s job shift\")"), 'app should match the roster scanner shift title');
  // The check needs an owner to mark unavailable — a title alone is not enough.
  assert.match(app, /isJobShift[\s\S]{0,200}ev\.addedBy/, 'job-shift check should require addedBy');
});

test('calendar day cells show a shift as unavailability for its time', () => {
  const app = read('app.js');
  assert.ok(app.includes('dayShiftUnavail'), 'day cells should derive unavailability from shifts');
  assert.ok(app.includes('dayEvents.filter(isJobShift)'), 'derived rows should come from the day’s expanded events');
  assert.ok(app.includes('(job shift)'), 'derived rows should say they come from a job shift');
  assert.ok(app.includes('evTimeLabel(ev)'), 'derived rows should show the shift times');
});

test('a stored unavailability entry is not doubled by the same person’s shift', () => {
  const app = read('app.js');
  assert.ok(app.includes('!dayUnavail.some(entry => entry.user === ev.addedBy)'), 'a shift should be skipped when its owner already has a stored entry that day');
});

test('the My unavailability panel lists my job shifts with no Remove button', () => {
  const app = read('app.js');
  const panel = app.slice(app.indexOf('function renderUnavailPanel'), app.indexOf('async function initCalendar'));
  assert.ok(panel.includes('myShifts'), 'panel should include my shifts');
  assert.ok(panel.includes('mine.length + myShifts.length'), 'panel should hide the empty message when I have shifts');
  assert.ok(panel.includes('Job shift'), 'panel should label rows that come from a shift');
  const shiftRows = panel.slice(panel.indexOf('const shiftRows'), panel.indexOf('list.innerHTML'));
  assert.ok(!shiftRows.includes('data-remove-unavail'), 'shift rows in the panel should have no Remove button');
  assert.ok(!shiftRows.includes('btn-danger'), 'shift rows in the panel should have no Remove button');
});
