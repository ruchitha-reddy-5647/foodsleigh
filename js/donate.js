// FoodSleigh - "Load the Sleigh": photo -> estimate -> details -> send -> track.

const MY_DONATIONS = 'foodsleigh-my-donations';
let photoB64 = null;      // the photo, made smaller, ready for the AI
let est = null;           // the current estimate
let lastState = null;     // the latest state, for the share button
let lastStatus = null;    // status of each of my sleighs, to celebrate changes

function setStep(n) {
  const track = $('track');
  if (Number(track.style.getPropertyValue('--step')) < n) track.style.setProperty('--step', n);
}

// ---------- photo ----------

// Make the photo smaller (max 1024 px) and turn it into JPEG base64 text.
function photoToJpeg(file, maxSide) {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
    };
    img.onerror = function () { reject(new Error('Could not open this photo. Try another one.')); };
    img.src = URL.createObjectURL(file);
  });
}

$('photo').onchange = async function () {
  const file = this.files && this.files[0];
  if (!file) return;
  $('preview').src = URL.createObjectURL(file);
  $('scanWrap').hidden = false;
  $('drop').hidden = true;
  $('aiStatus').textContent = '';
  $('btnAi').disabled = true;
  try {
    photoB64 = await photoToJpeg(file, 1024);
    $('btnAi').disabled = false;
    haptic(20);
    if (TEST_MODE) $('manual').open = true;
  } catch (e) {
    $('aiStatus').className = 'small error';
    $('aiStatus').textContent = e.message;
  }
};

$('retake').onclick = function () {
  $('photo').value = '';
  photoB64 = null;
  $('scanWrap').hidden = true;
  $('drop').hidden = false;
  $('btnAi').disabled = true;
  $('aiStatus').textContent = '';
};

// While the AI looks at the photo: a scanner line and changing messages.
const SCAN_STEPS = ['🔍 Finding the vessel…', '📏 Measuring with the spoon and plates…',
  '🌡️ Checking how full it is…', '🍛 Counting the plates…'];

function startScan() {
  let i = 0;
  $('scan').hidden = false;
  $('scanText').textContent = SCAN_STEPS[0];
  const t = setInterval(function () {
    i = (i + 1) % SCAN_STEPS.length;
    $('scanText').textContent = SCAN_STEPS[i];
  }, 1100);
  return function stop() { clearInterval(t); $('scan').hidden = true; };
}

$('btnAi').onclick = async function () {
  if (!photoB64) return;
  $('btnAi').disabled = true;
  $('aiStatus').className = 'small';
  $('aiStatus').textContent = '';
  const stopScan = startScan();
  try {
    const r = await estimatePhoto(photoB64);
    stopScan();
    if (!r.ai.isFood) {
      $('aiStatus').className = 'small error';
      $('aiStatus').textContent = "This doesn't look like food. Please take a photo of the leftover food.";
      return;
    }
    if (r.ai.plateWaste) {
      $('aiStatus').className = 'small error';
      $('aiStatus').textContent = "This looks like food from guests' plates. Only untouched food from the serving vessels can be donated.";
      return;
    }
    showEstimate({
      food: r.ai.food,
      foodName: r.ai.foodName,
      veg: r.ai.veg,
      kgLow: r.kgLow, kgHigh: r.kgHigh,
      platesLow: r.platesLow, platesHigh: r.platesHigh,
      ai: r.ai,
      photoKey: r.photoKey || ''
    });
  } catch (e) {
    stopScan();
    $('aiStatus').className = 'small error';
    $('aiStatus').textContent = e.message;
    $('manual').open = true;
  } finally {
    $('btnAi').disabled = false;
  }
};

// ---------- estimate by hand (live, with a pot that fills up) ----------

$('mFood').innerHTML = Object.keys(FOODS).map(function (k) {
  return '<option value="' + k + '">' + esc(FOODS[k].label) + '</option>';
}).join('');
$('mContainer').innerHTML = Object.keys(CONTAINERS).map(function (k) {
  return '<option value="' + k + '">' + esc(CONTAINERS[k].label) + '</option>';
}).join('');
$('mFood').value = 'biryani';
$('mContainer').value = 'deg-medium';

$('foodChips').innerHTML = Object.keys(FOODS).map(function (k) {
  return '<button type="button" data-value="' + k + '">' + FOOD_EMOJI[k] + ' ' + esc(FOODS[k].label.split(' / ')[0]) + '</button>';
}).join('');
$('vesselChips').innerHTML = Object.keys(CONTAINERS).map(function (k) {
  const c = CONTAINERS[k];
  return '<button type="button" data-value="' + k + '"><span class="e">' + VESSEL_EMOJI[k] + '</span>' +
    esc(c.label.split(' / ')[0]) + '<br><span class="small">~' + c.litres + ' L</span></button>';
}).join('');
chipGroup($('foodChips'), $('mFood'), updateLive);
chipGroup($('vesselChips'), $('mContainer'), updateLive);
$('mFill').oninput = updateLive;

function updateLive() {
  const food = $('mFood').value;
  const fill = Number($('mFill').value);
  const p = manualEstimate(food, $('mContainer').value, fill);
  $('mFillVal').textContent = fill + '%';
  $('potFill').style.transform = 'translateY(' + ((1 - fill / 100) * 66) + 'px)';
  $('potFill').style.fill = FOOD_COLOR[food];
  $('mLive').textContent = '≈ ' + p.platesLow + '–' + p.platesHigh + ' plates · ' + p.kgLow + '–' + p.kgHigh + ' kg';
}
updateLive();

$('btnManual').onclick = function () {
  const food = $('mFood').value;
  const p = manualEstimate(food, $('mContainer').value, $('mFill').value);
  showEstimate({
    food: food,
    foodName: FOODS[food].label,
    veg: null,
    kgLow: p.kgLow, kgHigh: p.kgHigh,
    platesLow: p.platesLow, platesHigh: p.platesHigh,
    ai: null,
    photoKey: ''
  });
};

// ---------- the result ----------

function confidenceHtml(ai) {
  if (!ai) return '<div class="bars"><span style="font-size:1.4rem">✋</span></div>by hand';
  const n = { low: 1, medium: 2, high: 3 }[ai.confidence] || 1;
  return '<div class="bars">' + [1, 2, 3].map(function (i) { return '<i class="' + (i <= n ? 'on' : '') + '"></i>'; }).join('') +
    '</div>AI: ' + esc(ai.confidence);
}

function platesHtml(low, high, emoji) {
  const sure = Math.max(1, Math.round(low / 5));
  const all = Math.max(sure, Math.round(high / 5));
  const shown = Math.min(all, 30);
  let html = '';
  for (let i = 0; i < shown; i++) {
    html += '<span class="' + (i >= sure ? 'maybe' : '') + '" style="animation-delay:' + (i * 45) + 'ms">' + emoji + '</span>';
  }
  if (all > shown) html += '<span class="small" style="align-self:center">+' + ((all - shown) * 5) + ' more</span>';
  return html;
}

function showEstimate(e) {
  est = e;
  $('resFood').textContent = (FOOD_EMOJI[e.food] || '🍽️') + ' ' + e.foodName;
  $('resAmount').innerHTML = e.platesLow === e.platesHigh
    ? 'Feeds about <span id="nLow">0</span> people'
    : 'Feeds about <span id="nLow">0</span>–<span id="nHigh">0</span> people';
  countUp($('nLow'), e.platesLow, 800);
  if ($('nHigh')) countUp($('nHigh'), e.platesHigh, 1000);
  $('resMeta').textContent = 'About ' + e.kgLow + '–' + e.kgHigh + ' kg' +
    (e.ai ? ' · ' + e.ai.container + ', ~' + e.ai.fillPercent + '% full' : '');
  $('resConf').innerHTML = confidenceHtml(e.ai);
  $('platesViz').innerHTML = platesHtml(e.platesLow, e.platesHigh, FOOD_EMOJI[e.food] || '🍛');
  $('resWhy').hidden = !e.ai;
  $('resWhy').textContent = e.ai ? e.ai.reasoning : '';
  $('resWarn').innerHTML = (e.ai ? e.ai.warnings : []).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
  $('plates').value = Math.max(1, e.platesLow);
  if (e.veg === true || e.veg === false) {
    document.querySelector('input[name="veg"][value="' + (e.veg ? 'yes' : 'no') + '"]').checked = true;
  }
  if (!$('cookedAt').value) setCooked(2);
  $('stepResult').hidden = false;
  $('stepDetails').hidden = false;
  setStep(1);
  haptic(30);
  $('stepResult').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
}

// ---------- details ----------

$('stepDetails').addEventListener('focusin', function () { setStep(2); });
$('stepDetails').addEventListener('click', function () { setStep(2); });

function setCooked(hoursAgo) {
  $('cookedAt').value = fmtHHMM(Date.now() - hoursAgo * 3600000);
  document.querySelectorAll('#cookChips button').forEach(function (b) {
    b.classList.toggle('on', Number(b.getAttribute('data-ago')) === hoursAgo);
  });
  updateSafeHint();
}

$('cookChips').onclick = function (e) {
  const b = e.target.closest('[data-ago]');
  if (!b) return;
  haptic();
  setCooked(Number(b.getAttribute('data-ago')));
};
$('cookedAt').oninput = function () {
  document.querySelectorAll('#cookChips button').forEach(function (b) { b.classList.remove('on'); });
  updateSafeHint();
};

function updateSafeHint() {
  const t = timeFromInput($('cookedAt').value, 'past');
  if (t === null) { $('safeHint').textContent = ''; return; }
  const until = t + SAFE_HOURS * 3600000;
  if (until <= Date.now()) {
    $('safeHint').className = 'hint bad';
    $('safeHint').textContent = '⚠️ Cooked more than ' + SAFE_HOURS + ' hours ago: not safe to share.';
  } else {
    $('safeHint').className = 'hint';
    $('safeHint').innerHTML = '✅ Safe to share until ' + fmtTime(until) + ' · <span data-until="' + until + '"></span>';
    tickCountdowns();
  }
}

fillPlaceSelect($('place'));
placeChips($('placeChips'), $('place'));

// ---------- send ----------

$('btnSend').onclick = async function () {
  const vegBox = document.querySelector('input[name="veg"]:checked');
  if (!est) return;
  $('btnSend').disabled = true;
  $('sendStatus').className = 'small';
  $('sendStatus').textContent = 'Sending…';
  try {
    const place = await readPlace($('place'), $('area'));
    const r = await act('addDonation', {
      event: $('event').value,
      food: est.food,
      foodName: est.foodName,
      veg: vegBox ? vegBox.value === 'yes' : null,
      plates: $('plates').value,
      kgLow: est.kgLow,
      kgHigh: est.kgHigh,
      cookedAt: timeFromInput($('cookedAt').value, 'past'),
      lat: place.lat,
      lng: place.lng,
      area: place.area,
      safeConfirmed: $('safe').checked,
      aiReason: est.ai ? est.ai.reasoning : '',
      aiConfidence: est.ai ? est.ai.confidence : '',
      photoKey: est.photoKey
    });
    addMyId(MY_DONATIONS, r.result.id);
    $('sendStatus').textContent = '';
    setStep(3);
    sleighFly('Your sleigh is on its way to find a wish!');
    renderMine(r.state);
    setTimeout(function () {
      $('mine').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
    }, REDUCED ? 0 : 2400);
  } catch (e) {
    $('sendStatus').className = 'small error';
    $('sendStatus').textContent = e.message;
    haptic([30, 40, 30]);
  } finally {
    $('btnSend').disabled = false;
  }
};

// ---------- my sleighs ----------

const STAGES = ['Loaded', 'Offered', 'Accepted', 'Delivered'];
const STAGE_OF = { waiting: 0, offered: 1, accepted: 2, delivered: 3 };

function trackerHtml(d) {
  const expired = d.status === 'expired';
  const p = expired ? 0 : STAGE_OF[d.status];
  return '<div class="tracker' + (expired ? ' expired' : '') + '" style="--p:' + p + '">' +
    '<div class="tracker-line"><i></i><span class="tsleigh">🛷</span></div><ol>' +
    STAGES.map(function (name, i) {
      const done = !expired && i <= p;
      const now = !expired && i === p && p < 3;
      return '<li class="' + (done ? 'done' : '') + (now ? ' now' : '') + '"><b>' +
        (done && !now ? '✓' : i + 1) + '</b>' + name + '</li>';
    }).join('') + '</ol></div>';
}

function statusLine(s, d) {
  const w = d.offeredTo ? findWish(s, d.offeredTo) : null;
  const ngo = w ? esc(w.ngo) : 'an NGO';
  switch (d.status) {
    case 'waiting': return '🔎 Looking for an NGO nearby that needs this food…';
    case 'offered': return '🎁 Offered to <b>' + ngo + '</b> (' + d.km + ' km away). Waiting for them to say yes.';
    case 'accepted': return '🛷 <b>Wish granted!</b> ' + ngo + ' is coming to collect it. Please keep it covered.';
    case 'delivered': return '❤️ Delivered by ' + ngo + '. <b>' + d.peopleFed + ' people fed.</b>';
    case 'expired': return '⏰ Not collected within ' + SAFE_HOURS + ' hours of cooking. Please don\'t send this food now.';
  }
  return '';
}

function certificate(d) {
  if (d.status !== 'delivered') return '';
  return '<div class="certificate"><span class="big-e">🎅</span><b>' + esc(d.event || 'Our wedding') + ' was a Santa!</b><br>' +
    'Our leftover food fed ' + d.peopleFed + ' people tonight. 🛷 FoodSleigh' +
    '<div class="actions"><button class="go" data-share="' + esc(d.id) + '">📤 Share our Santa card</button></div></div>';
}

function renderMine(s) {
  lastState = s;
  const ids = myIds(MY_DONATIONS);
  const mine = s.donations.filter(function (d) { return ids.indexOf(d.id) !== -1; }).reverse();
  $('mine').hidden = !mine.length;

  // celebrate when a sleigh moves on
  const now = {};
  mine.forEach(function (d) {
    now[d.id] = d.status;
    if (!lastStatus || !lastStatus[d.id] || lastStatus[d.id] === d.status) return;
    if (d.status === 'accepted') { confetti(); toast('🎁 Wish granted! An NGO is coming for your food.', 'good'); haptic([40, 60, 40]); }
    if (d.status === 'delivered') { confetti(); toast('❤️ Delivered! ' + d.peopleFed + ' people fed tonight.', 'good'); haptic([40, 60, 40]); }
    if (d.status === 'offered') toast('🎁 Your food was offered to an NGO nearby');
  });
  lastStatus = now;

  setHtml($('myList'), mine.map(function (d) {
    const live = d.status === 'waiting' || d.status === 'offered' || d.status === 'accepted';
    return '<li class="item"><span class="e">' + (FOOD_EMOJI[d.food] || '🍽️') + '</span><div class="body">' +
      '<div class="title">' + esc(d.foodName) + ' · ' + d.plates + ' plates</div>' +
      '<span class="pill">' + (d.veg ? '🟢 veg' : '🔴 non-veg') + '</span>' +
      (live ? '<span class="pill">⏳ <span data-until="' + safeUntil(d) + '"></span></span>' : '') +
      trackerHtml(d) +
      '<p class="status">' + statusLine(s, d) + '</p>' + certificate(d) + '</div></li>';
  }).join(''));
  tickCountdowns();
}

$('myList').onclick = function (e) {
  const id = e.target.getAttribute('data-share');
  if (!id || !lastState) return;
  const d = findDonation(lastState, id);
  const text = (d.event || 'Our wedding') + ' was a Santa! 🎅 Our leftover food fed ' + d.peopleFed +
    ' people tonight, thanks to FoodSleigh 🛷';
  if (navigator.share) {
    navigator.share({ text: text }).catch(function () { /* closed */ });
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text);
    toast('✅ Copied. Paste it on WhatsApp or Instagram!', 'good');
  }
};

showMode();
keepFresh(async function () {
  if (!myIds(MY_DONATIONS).length) return;
  try { renderMine(await getState()); } catch (e) { /* try again next time */ }
}, 5);
