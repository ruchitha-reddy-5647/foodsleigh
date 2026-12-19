// FoodSleigh - talking to AWS, or to this browser in test mode.

const CONFIG = window.FOODSLEIGH_CONFIG || {};
const API_URL = (CONFIG.apiUrl || '').trim();
const TEST_MODE = !API_URL;
const LOCAL_KEY = 'foodsleigh-test-state';

function localLoad() {
  try {
    return Object.assign(emptyState(), JSON.parse(localStorage.getItem(LOCAL_KEY)) || {});
  } catch (e) {
    return emptyState();
  }
}

function localSave(s) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
}

async function callApi(body) {
  const options = body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { cache: 'no-store' };
  let res;
  try {
    res = await fetch(API_URL, options);
  } catch (e) {
    throw new Error('No connection to the FoodSleigh server. Check your internet.');
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty reply */ }
  if (!res.ok) throw new Error(data.error || ('Server error ' + res.status));
  return data;
}

// The latest state (wishes and donations).
async function getState() {
  if (!TEST_MODE) return (await callApi(null)).state;
  const s = localLoad();
  if (refresh(s, Date.now())) localSave(s);
  return s;
}

// Do something (see ACTIONS in logic.js). Returns { state, result }.
async function act(action, data) {
  if (!TEST_MODE) return callApi({ action: action, data: data });
  const s = localLoad();
  const result = runAction(s, action, data, Date.now());
  localSave(s);
  return { state: s, result: result };
}

// Ask the AI how much food is in the photo.
async function estimatePhoto(imageBase64) {
  if (TEST_MODE) {
    throw new Error('Test mode: the AI photo check needs AWS (see README). Estimate by hand below.');
  }
  return callApi({ action: 'estimate', image: imageBase64 });
}

// In test mode, other tabs change the state: tell the page.
function onLocalChange(cb) {
  if (!TEST_MODE) return;
  window.addEventListener('storage', function (e) {
    if (e.key === LOCAL_KEY) cb();
  });
}
