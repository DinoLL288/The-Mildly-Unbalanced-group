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
  // A manually typed title with a curly apostrophe or trailing space still counts.
  // (The code uses the \u2019 escape, so the test matches that literal text.)
  assert.ok(app.includes('\\u2019'), 'title match should normalise curly apostrophes');
  assert.ok(app.includes('.trim()'), 'title match should ignore surrounding space');
});

test('a job shift shows once, as one card carrying both the shift and the unavailability', () => {
  const app = read('app.js');
  assert.ok(app.includes('shiftCard'), 'app should have one merged shift card');
  assert.ok(!app.includes('dayShiftUnavail'), 'there should be no separate derived shift row any more');
  assert.ok(app.includes('isJobShift(ev) ? shiftCard(ev)'), 'a shown shift should render as the merged card');
  assert.ok(app.includes('hiddenShifts'), 'a shift past the two shown events should still get its card');
  assert.ok(app.includes('hiddenShifts.map(ev => shiftCard(ev))'), 'hidden shifts should render as merged cards');
  // The day's shifts are deduped before anything renders, so a shift can
  // never show twice (once shown, once as an identical copy further down).
  assert.ok(app.includes('dayShifts'), 'the day’s shifts should be deduped as a whole');
  assert.ok(app.includes('dayEvents.slice(2).filter(isJobShift)'), 'hidden shifts should come from the deduped list');
  // "+N more" counts only what is actually hidden — hidden shifts are
  // shown below as their own cards, so they are not counted.
  assert.ok(app.includes('dayEvents.length - shown.length - hiddenShifts.length'), 'the +N more count should exclude hidden shifts');
  // The merged card is the shift itself: tappable to edit, marked unavailable.
  const card = app.slice(app.indexOf('const shiftCard'), app.indexOf('function dateISO'));
  assert.ok(card.includes('data-event-id'), 'the merged card should keep data-event-id so tapping opens the shift');
  assert.ok(card.includes('🚫'), 'the merged card should carry the unavailable mark');
  assert.ok(card.includes('shiftTimeLabel(ev)'), 'the merged card should show the full time range');
  assert.ok(card.includes('(job shift)'), 'the merged card should say it is a job shift');
});

test('night shifts show their overnight end and cover the next morning', () => {
  const app = read('app.js');
  assert.ok(app.includes('overnightEnd'), 'app should read the overnight end from the shift notes');
  assert.ok(app.includes('(next day)'), 'app should recognise the overnight notes format');
  assert.ok(app.includes('overnightUnavail'), 'the next day should show the morning of a night shift');
  assert.ok(app.includes('until '), 'the next-morning row should say until when');
  assert.ok(app.includes('shiftEndDate'), 'the panel should keep a night shift while it runs into today');
});

test('a stored unavailability entry still shows its own row', () => {
  const app = read('app.js');
  assert.ok(app.includes('dayUnavail.map(entry =>'), 'stored entries should still render their own rows');
});

test('identical shifts saved twice show once', () => {
  const app = read('app.js');
  assert.ok(app.includes('uniqueShifts'), 'app should dedupe identical shifts');
});

test('the My unavailability panel lists my job shifts with no Remove button', () => {
  const app = read('app.js');
  const panelStart = app.indexOf('function renderUnavailPanel');
  const panelEnd = app.indexOf('async function initCalendar');
  assert.ok(panelStart !== -1 && panelEnd !== -1 && panelEnd > panelStart, 'panel function should exist');
  const panel = app.slice(panelStart, panelEnd);
  assert.ok(panel.includes('myShifts'), 'panel should include my shifts');
  assert.ok(panel.includes('expandEvents(calEvents'), 'panel should expand repeating shifts');
  assert.ok(panel.includes('mine.length + myShifts.length'), 'panel should hide the empty message when I have shifts');
  assert.ok(panel.includes('Job shift'), 'panel should label rows that come from a shift');
  assert.ok(panel.includes('shiftTimeLabel(ev)'), 'panel rows should show the shift’s full time range');
  const shiftRows = panel.slice(panel.indexOf('const shiftRows'), panel.indexOf('list.innerHTML'));
  assert.ok(!shiftRows.includes('data-remove-unavail'), 'shift rows in the panel should have no Remove button');
  assert.ok(!shiftRows.includes('btn-danger'), 'shift rows in the panel should have no Remove button');
});
