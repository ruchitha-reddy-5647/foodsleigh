// FoodSleigh - small helpers used by every page.

const $ = function (id) { return document.getElementById(id); };

function esc(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function fmtTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtHHMM(ms) {
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

// "21:30" from a time box -> a moment in time.
// dir 'past': the latest such moment not in the future (cooked at).
// dir 'future': the next such moment from now (open until).
function timeFromInput(value, dir) {
  if (!/^\d{2}:\d{2}/.test(value || '')) return null;
  const parts = value.split(':');
  const d = new Date();
  d.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
  let t = d.getTime();
  const now = Date.now();
  if (dir === 'past' && t > now + 60000) t -= 86400000;
  if (dir === 'future' && t <= now) t += 86400000;
  return t;
}

// Saved on this phone: which donations / wishes are mine.
function myIds(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; }
}

function addMyId(key, id) {
  const ids = myIds(key);
  if (ids.indexOf(id) === -1) ids.push(id);
  localStorage.setItem(key, JSON.stringify(ids.slice(-50)));
}

// ---------- choosing a place ----------

// Ready-made places for demos (Hyderabad). "Use my location" uses the phone's GPS.
const PLACES = [
  { name: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
  { name: 'Jubilee Hills', lat: 17.4326, lng: 78.4071 },
  { name: 'Ameerpet', lat: 17.4375, lng: 78.4482 },
  { name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
  { name: 'Gachibowli', lat: 17.4401, lng: 78.3489 },
  { name: 'Kukatpally', lat: 17.4849, lng: 78.4138 },
  { name: 'Charminar', lat: 17.3616, lng: 78.4747 },
  { name: 'LB Nagar', lat: 17.3457, lng: 78.5522 }
];

function fillPlaceSelect(select) {
  select.innerHTML = '<option value="gps">📍 Use my location</option>' +
    PLACES.map(function (p, i) {
      return '<option value="' + i + '">' + esc(p.name) + ' (demo)</option>';
    }).join('');
}

// Returns { lat, lng, area } for the chosen option.
function readPlace(select, areaInput) {
  const area = areaInput.value.trim();
  if (select.value !== 'gps') {
    const p = PLACES[Number(select.value)];
    return Promise.resolve({ lat: p.lat, lng: p.lng, area: area || p.name });
  }
  return new Promise(function (resolve, reject) {
    if (!navigator.geolocation) {
      reject(new Error('This phone cannot share its location. Choose a place from the list.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) { resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, area: area }); },
      function () { reject(new Error('Location is blocked or unavailable. Allow it, or choose a place from the list.')); },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });
}

// ---------- page bits ----------

function showMode() {
  const el = $('modeNote');
  if (!el) return;
  el.hidden = !TEST_MODE;
  el.textContent = '🧪 Test mode: data stays in this browser. Open the NGO page in another tab to try both sides.';
}

// Keep the page fresh: run fn now, every few seconds, and when test-mode data changes.
function keepFresh(fn, seconds) {
  fn();
  setInterval(fn, seconds * 1000);
  onLocalChange(fn);
}

// Replace an element's HTML only when it really changed
// (so typing in a box is not wiped out by the regular refresh).
function setHtml(el, html) {
  if (el._html === html) return;
  el.innerHTML = html;
  el._html = html;
}
