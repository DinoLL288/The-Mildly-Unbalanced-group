// Calendar page wiring for "Add shifts from a screenshot" (group site).
// Copied from the Charlotte- site's roster scanner, adapted for this
// site's calendar API and accounts:
// - The screenshot is read entirely in this browser with Tesseract.js:
//   it is never uploaded, never sent to the server and never stored.
//   (Tesseract itself downloads its model files — worker, WASM core and
//   English data — from the CDN the first time it runs.)
// - Only the shift details the user ticks and confirms are saved,
//   as calendar events through this site's /api/calendar endpoint
//   ({ action: 'add', title, date, startTime, endTime, notes, addedBy }).
// - The shift belongs to whoever is signed in (localStorage 'mug-user'),
//   so addedBy is their account id and the title uses their name.
// - The parser itself (roster-scan.js) is shared unchanged with the
//   Charlotte- site and common-assets; only this UI layer is site-specific.
// The pure helpers (buildGroupShiftPayload, truncateNotes,
// isCrossMidnight) are exported for the node tests; the DOM handles below
// are guarded so the module can be imported without a document.
import { parseRosterText, formatShiftDetails } from './roster-scan.js?v=1';

// ---------------------------------------------------------------------------
// DOM handles and state
// ---------------------------------------------------------------------------

// Pinned exact version with an integrity hash, so the reader cannot
// silently change under us. jsDelivr serves this exact file.
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const TESSERACT_SRI = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F';
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const doc = typeof document !== 'undefined' ? document : null;
const fileInput = doc && doc.getElementById('rosterFile');
const statusEl = doc && doc.getElementById('rosterStatus');
const previewEl = doc && doc.getElementById('rosterPreview');
const saveButton = doc && doc.getElementById('saveRosterShifts');

let foundShifts = [];
let scanRun = 0;
let saving = false;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

// ---------------------------------------------------------------------------
// Group calendar payload — the one place the Charlotte- shape differs.
// Charlotte- posts { date, event: { title, startTime, endTime, time, author, for } };
// this site posts { action: 'add', title, date, startTime, endTime, notes, addedBy }.
// The break, location, role and hours all go in notes (max 200 chars on the
// server) so the shared calendar shows what the shift actually is.
// ---------------------------------------------------------------------------

// The server rejects endTime <= startTime, so a night shift that runs
// past midnight (22:00–06:00, or a close finishing at 00:00) cannot be
// saved with both times. Send it with no end time and keep the real end
// time in the notes instead. Same for a shift with an end but no start:
// an end time on its own is meaningless to the calendar.
export function isCrossMidnight(shift) {
  return Boolean(shift.startTime && shift.endTime && shift.endTime <= shift.startTime);
}

// Cut notes to the server's 200-char cap. The server caps with
// String.slice, which counts UTF-16 units, so cut the same way — but
// never leave a lone surrogate at the end (an emoji cut in half) — and,
// when cutting, prefer the last ' · ' boundary so a detail is dropped
// whole instead of mid-word.
export function truncateNotes(value) {
  const text = String(value || '');
  if (text.length <= 200) return text;
  let cut = text.slice(0, 200);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xD800 && last <= 0xDBFF) cut = cut.slice(0, -1);
  const boundary = cut.lastIndexOf(' · ');
  return (boundary > 80 ? cut.slice(0, boundary) : cut).trimEnd();
}

export function buildGroupShiftPayload(shift, userId, userName) {
  const name = String(userName || '').trim() || 'Someone';
  let endTime = shift.endTime || '';
  const endNotes = [];
  if (isCrossMidnight(shift)) {
    endNotes.push(`Ends ${formatClock(shift.endTime)} (next day)`);
    endTime = '';
  } else if (!shift.startTime && shift.endTime) {
    endNotes.push(`Ends ${formatClock(shift.endTime)}`);
    endTime = '';
  }
  const notes = truncateNotes([
    ...endNotes,
    formatShiftDetails(shift),
    shift.location,
    shift.role,
    shift.hours
  ].filter(Boolean).join(' · '));
  return {
    action: 'add',
    title: `${name}'s job shift`,
    date: shift.date,
    startTime: shift.startTime || '',
    endTime,
    notes,
    addedBy: userId || ''
  };
}

// ---------------------------------------------------------------------------
// OCR loader — one cached load, failed scripts removed, and a real check
// that Tesseract actually started (a blocked or partial load leaves
// window.Tesseract undefined even though the script tag "loaded").
// ---------------------------------------------------------------------------

let tesseractPromise = null;

function loadTesseract() {
  if (typeof window !== 'undefined' && window.Tesseract) {
    return Promise.resolve(window.Tesseract);
  }
  if (tesseractPromise) return tesseractPromise;
  tesseractPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TESSERACT_CDN;
    script.integrity = TESSERACT_SRI;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      if (window.Tesseract) {
        resolve(window.Tesseract);
      } else {
        script.remove();
        tesseractPromise = null;
        reject(new Error('The text reader loaded but did not start. Check your connection and try again.'));
      }
    };
    script.onerror = () => {
      script.remove();
      tesseractPromise = null;
      reject(new Error('Could not load the text reader. Check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return tesseractPromise;
}

// ---------------------------------------------------------------------------
// Preview formatting
// ---------------------------------------------------------------------------

function formatDayLabel(isoDate) {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
}

function formatClock(value) {
  // 12-hour with AM/PM for the scanned shift preview — the stored
  // start/end times stay 24-hour "HH:MM", only the display changes.
  if (!value) return '';
  if (typeof formatTime12h === 'function') return formatTime12h(value);
  const parts = value.split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value;
  const date = new Date(2000, 0, 1, hours, minutes);
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function renderPreview() {
  if (!previewEl) return;
  previewEl.innerHTML = '';
  foundShifts.forEach((shift, index) => {
    const label = document.createElement('label');
    label.className = 'roster-shift';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.dataset.index = String(index);
    // No aria-label: the wrapping label's text (date, times, details)
    // is what a screen reader should hear.

    const text = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = formatDayLabel(shift.date);
    const details = document.createElement('small');
    const times = [formatClock(shift.startTime), formatClock(shift.endTime)]
      .filter(Boolean)
      .join(' – ');
    const timeNote = isCrossMidnight(shift)
      ? 'Ends next day'
      : (!shift.startTime && shift.endTime ? 'No start time found' : '');
    details.textContent = [
      times,
      timeNote,
      shift.location,
      shift.role,
      shift.breakText ? `Break ${shift.breakText}` : '',
      shift.hours
    ].filter(Boolean).join(' · ');
    text.append(title, details);

    label.append(checkbox, text);
    previewEl.appendChild(label);
  });
  previewEl.hidden = foundShifts.length === 0;
  if (saveButton) saveButton.hidden = foundShifts.length === 0;
}

// ---------------------------------------------------------------------------
// File input — read the screenshot and parse it locally.
// A run token stops a slow earlier scan overwriting a newer one, and the
// file input stays disabled while a scan or a save is in flight.
// ---------------------------------------------------------------------------

if (fileInput) {
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      setStatus('That file doesn’t look like an image. Pick a screenshot of your roster.');
      fileInput.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setStatus('That image is too big (over 15 MB). Try a smaller screenshot.');
      fileInput.value = '';
      return;
    }
    const run = ++scanRun;
    foundShifts = [];
    renderPreview();
    setStatus('Reading your screenshot…');
    fileInput.disabled = true;
    if (saveButton) saveButton.disabled = true;
    // The file is only ever read locally for OCR; the object URL is
    // released as soon as the read finishes.
    const objectUrl = URL.createObjectURL(file);
    try {
      const Tesseract = await loadTesseract();
      if (run !== scanRun) return;
      const result = await Tesseract.recognize(objectUrl, 'eng', {
        logger: (m) => {
          if (run !== scanRun) return;
          if (m && m.status === 'recognizing text' && typeof m.progress === 'number') {
            setStatus(`Reading your screenshot… ${Math.round(m.progress * 100)}%`);
          }
        }
      });
      if (run !== scanRun) return;
      const text = (result && result.data && result.data.text) || '';
      foundShifts = parseRosterText(text);
      if (!foundShifts.length) {
        setStatus(
          'No shifts found in that image. Try a clearer screenshot of the roster.'
        );
        return;
      }
      renderPreview();
      setStatus(
        `Found ${foundShifts.length} shift${foundShifts.length === 1 ? '' : 's'} — tick the ones to add, then tap “Add to calendar”.`
      );
    } catch (error) {
      if (run !== scanRun) return;
      setStatus(error && error.message
        ? error.message
        : 'Could not read that image. Check your connection and try again.');
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (run === scanRun) {
        fileInput.disabled = false;
        fileInput.value = '';
        if (saveButton) saveButton.disabled = saving;
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Save — post each ticked shift to the calendar API, one at a time.
// A failed shift does not block the rest, and a saved shift is taken out
// of the preview straight away, so tapping the button again can never
// add the same shift twice.
// ---------------------------------------------------------------------------

if (saveButton) {
  saveButton.addEventListener('click', async () => {
    // Same keys app.js uses for the signed-in account ('mug-user' is the
    // account id, 'mug-user-name' the display name).
    let userId = '';
    let userName = '';
    try {
      userId = localStorage.getItem('mug-user') || '';
      userName = localStorage.getItem('mug-user-name') || '';
    } catch {}
    if (!userId) {
      setStatus('Pick your account first, then add your shifts.');
      return;
    }
    const checked = [...previewEl.querySelectorAll('input[type="checkbox"]:checked')]
      .map(box => foundShifts[Number(box.dataset.index)])
      .filter(Boolean);
    if (!checked.length) {
      setStatus('Tick at least one shift to add.');
      return;
    }
    saving = true;
    saveButton.disabled = true;
    if (fileInput) fileInput.disabled = true;
    let added = 0;
    const failures = [];
    const saved = new Set();
    try {
      // One at a time: each save reads the latest calendar before writing.
      for (let i = 0; i < checked.length; i++) {
        const shift = checked[i];
        setStatus(`Adding ${i + 1} of ${checked.length}…`);
        try {
          const payload = buildGroupShiftPayload(shift, userId, userName);
          const res = await fetch('/api/calendar', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error || 'Could not save a shift');
          added += 1;
          saved.add(shift);
        } catch (error) {
          failures.push(`${formatDayLabel(shift.date)}: ${error.message}`);
        }
      }
      if (added > 0) {
        foundShifts = foundShifts.filter(shift => !saved.has(shift));
        renderPreview();
        // app.js exposes this on the calendar page so new events show
        // without reloading; fall back to a reload if it is not there.
        if (typeof window.mugReloadCalendar === 'function') {
          await window.mugReloadCalendar();
        } else {
          window.location.reload();
        }
      }
      if (failures.length === 0) {
        setStatus(
          `Added ${added} shift${added === 1 ? '' : 's'} to our calendar.`
        );
      } else {
        setStatus(
          `Added ${added} of ${checked.length} shifts. Couldn’t add: ${failures.join('; ')}`
        );
      }
    } finally {
      saving = false;
      saveButton.disabled = false;
      if (fileInput) fileInput.disabled = false;
    }
  });
}
