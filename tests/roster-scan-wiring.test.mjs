import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (name) => readFileSync(path.join(root, name), 'utf8');

test('calendar page has the roster scan section and loads its script', () => {
  const html = read('calendar.html');
  for (const id of ['rosterFile', 'rosterStatus', 'rosterPreview', 'saveRosterShifts']) {
    assert.ok(html.includes(`id="${id}"`), `calendar should have #${id}`);
  }
  assert.ok(
    html.includes('<script type="module" src="roster-scan-ui.js?v=2"></script>'),
    'calendar should load roster-scan-ui.js as a module'
  );
});

test('roster scan UI posts to the group calendar API, not the Charlotte- one', () => {
  const ui = read('roster-scan-ui.js');
  assert.ok(ui.includes("from './roster-scan.js"), 'UI should import the shared parser');
  assert.ok(ui.includes("action: 'add'"), 'UI should post action add');
  assert.ok(ui.includes("addedBy: userId"), 'UI should send the signed-in account id as addedBy');
  assert.ok(ui.includes("localStorage.getItem('mug-user')"), 'UI should read the group account id');
  assert.ok(ui.includes("localStorage.getItem('mug-user-name')"), 'UI should read the group account name');
  assert.ok(ui.includes('/api/calendar'), 'UI should post to /api/calendar');
  assert.ok(!ui.includes("body.event"), 'UI must not use the Charlotte- { date, event } shape');
  assert.ok(!ui.includes('charlotte-user'), 'UI must not read the Charlotte- login key');
  assert.ok(ui.includes('window.mugReloadCalendar'), 'UI should refresh through the app.js hook');
  assert.ok(ui.includes('tesseract.js@5.1.1'), 'UI should pin an exact Tesseract version');
  assert.ok(ui.includes('TESSERACT_SRI'), 'UI should load Tesseract with an integrity hash');
});

test('app.js exposes a calendar reload for the roster scanner', () => {
  const app = read('app.js');
  assert.ok(app.includes('window.mugReloadCalendar'), 'app.js should expose mugReloadCalendar');
  assert.ok(
    app.includes("api('/api/calendar')"),
    'the reload should re-fetch the calendar'
  );
});

test('opening an event shows who added it', () => {
  const app = read('app.js');
  assert.ok(app.includes('Added by ${userName(ev.addedBy)}'), 'edit modal should name who added the event');
  assert.ok(app.includes("added by ${esc(userName(ev.addedBy))}"), 'agenda should name who added each event');
  assert.ok(app.includes('avatarBadge(ev.addedBy'), 'calendar days should show the adder’s picture');
});

test('roster styles exist in the group theme', () => {
  const css = read('style.css');
  for (const cls of ['.roster-status', '.roster-preview', '.roster-shift']) {
    assert.ok(css.includes(cls), `style.css should define ${cls}`);
  }
});

test('the shared parser is present and exports its helpers', () => {
  const parser = read('roster-scan.js');
  assert.ok(parser.includes('export function parseRosterText'), 'parser should export parseRosterText');
  assert.ok(parser.includes('export function formatShiftDetails'), 'parser should export formatShiftDetails');
  assert.ok(parser.includes('export function to24Hour'), 'parser should export to24Hour');
  assert.ok(parser.includes('export function buildShiftEvent'), 'parser should keep the Charlotte- helper for reuse');
});
