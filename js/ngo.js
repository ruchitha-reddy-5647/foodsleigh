// FoodSleigh - "Make a Wish": NGOs ask for food, accept sleighs, mark them delivered.

const MY_WISHES = 'foodsleigh-my-wishes';
let state = null;
let seenOffers = null;   // offers already shown, so we only ring for new ones
let audioCtx = null;

// ---------- alerts ----------

function jingle() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  [[659, 0], [659, .18], [659, .36], [659, .66], [659, .84], [659, 1.02], [659, 1.32], [784, 1.5], [523, 1.68], [587, 1.86], [659, 2.04]]
    .forEach(function (n) {                     // "jingle bells, jingle bells, jingle all the way"
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'triangle';
      o.frequency.value = n[0];
      o.connect(g);
      g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t + n[1]);
      g.gain.exponentialRampToValueAtTime(0.3, t + n[1] + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.16);
      o.start(t + n[1]);
      o.stop(t + n[1] + 0.18);
    });
}

$('btnSound').onclick = function () {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  audioCtx.resume();
  jingle();
  this.textContent = '🔔 Sound alerts are on';
  this.classList.add('on');
  this.disabled = true;
};

function newOfferAlert(count) {
  jingle();
  haptic([200, 100, 200, 100, 300]);
  document.title = '🎁 (' + count + ') Food for you! – FoodSleigh';
  toast('🎁 A wedding has food for you!', 'good');
}

// ---------- drawing ----------

function render(s) {
  state = s;
  const ids = myIds(MY_WISHES);
  const mine = function (d) { return d.offeredTo && ids.indexOf(d.offeredTo) !== -1; };
  const offers = s.donations.filter(function (d) { return d.status === 'offered' && mine(d); });
  const collecting = s.donations.filter(function (d) { return d.status === 'accepted' && mine(d); });
  const delivered = s.donations.filter(function (d) { return d.status === 'delivered' && mine(d); }).reverse();
  const wishes = s.wishes.filter(function (w) { return ids.indexOf(w.id) !== -1; }).reverse();
  const openWish = wishes.some(function (w) { return w.status === 'open'; });

  // New food offered to us: ring.
  const offerIds = offers.map(function (d) { return d.id; });
  if (seenOffers && offerIds.some(function (id) { return seenOffers.indexOf(id) === -1; })) {
    newOfferAlert(offers.length);
  }
  if (!offers.length) document.title = 'FoodSleigh – Make a Wish';
  seenOffers = offerIds;

  setHtml($('offers'), offers.map(function (d) {
    const w = findWish(s, d.offeredTo);
    return '<div class="offer">' +
      '<div class="offer-head"><span class="e">' + (FOOD_EMOJI[d.food] || '🍽️') + '</span><div>' +
      '<div class="gift">🎁 A sleigh for ' + esc(w.ngo) + '!</div>' +
      '<div class="big-text">' + esc(d.foodName) + '</div>' +
      '<div class="amount" style="margin:2px 0">' + d.plates + ' plates</div></div>' +
      '<div class="answer" title="Time left to answer">' + ringSvg(d.offeredAt, d.offeredAt + OFFER_MINUTES * 60000) +
      '<span class="ring-text"></span></div></div>' +
      '<div><span class="pill">' + (d.veg ? '🟢 veg' : '🔴 non-veg') + '</span>' +
      '<span class="pill">📍 ' + d.km + ' km · ' + esc(d.area || 'nearby') + '</span>' +
      '<span class="pill">⏳ safe for <span data-until="' + safeUntil(d) + '"></span></span></div>' +
      '<p class="small">' + (d.event ? esc(d.event) + ' · ' : '') + 'cooked ' + fmtTime(d.cookedAt) +
      ' · collect before <b>' + fmtTime(safeUntil(d)) + '</b></p>' +
      (d.aiReason ? '<p class="bubble">' + esc(d.aiReason) + '</p>' : '') +
      '<div class="actions">' +
      '<button class="go big" style="margin:0" data-act="accept" data-d="' + esc(d.id) + '" data-w="' + esc(d.offeredTo) + '">✅ Yes, we\'ll collect</button>' +
      '<button class="ghost" data-act="decline" data-d="' + esc(d.id) + '" data-w="' + esc(d.offeredTo) + '">Can\'t collect</button>' +
      '</div></div>';
  }).join(''));

  $('waitingCard').hidden = !(openWish && !offers.length && !collecting.length);

  $('collectCard').hidden = !collecting.length;
  setHtml($('collect'), collecting.map(function (d) {
    return '<li class="item"><span class="e">' + (FOOD_EMOJI[d.food] || '🍽️') + '</span><div class="body">' +
      '<div class="title">' + esc(d.foodName) + ' · ' + d.plates + ' plates</div>' +
      '<span class="pill">📍 ' + esc(d.area || '') + ' · ' + d.km + ' km</span>' +
      '<span class="pill">⏳ <span data-until="' + safeUntil(d) + '"></span></span>' +
      '<label for="fed-' + esc(d.id) + '">How many people did it feed?</label>' +
      '<div class="stepper"><button type="button" data-step="-5">−5</button><button type="button" data-step="-1">−</button>' +
      '<input type="number" id="fed-' + esc(d.id) + '" value="' + d.plates + '" min="0" max="' + d.plates * 2 + '" inputmode="numeric">' +
      '<button type="button" data-step="1">+</button><button type="button" data-step="5">+5</button></div>' +
      '<div class="actions"><button class="red big" style="margin:0" data-act="deliver" data-d="' + esc(d.id) + '" data-w="' + esc(d.offeredTo) + '">❤️ Delivered!</button></div>' +
      '</div></li>';
  }).join(''));

  $('myWishesCard').hidden = !wishes.length;
  setHtml($('myWishes'), wishes.map(function (w) {
    const fedPct = Math.round((w.people - w.peopleLeft) / w.people * 100);
    const label = w.status === 'open' ? '<span class="badge offered">Open until ' + fmtTime(w.openUntil) + '</span>'
      : w.status === 'granted' ? '<span class="badge delivered">🎉 Wish granted</span>' : '<span class="badge expired">Closed</span>';
    return '<li><div class="title">' + esc(w.ngo) + '</div>' +
      '<div class="small">' + w.peopleLeft + ' of ' + w.people + ' people still to feed · within ' + w.maxKm + ' km · ' +
      (w.nonVegOk ? 'veg + non-veg' : 'veg only') + '</div>' +
      '<div class="bar" title="' + fedPct + '% of your wish granted"><i style="width:' + fedPct + '%"></i></div>' +
      label +
      (w.status === 'open' ? '<div class="actions"><button class="ghost" data-act="close" data-w="' + esc(w.id) + '">Close this wish</button></div>' : '') +
      '</li>';
  }).join(''));
  if (openWish) $('wishBox').open = false;

  $('historyCard').hidden = !delivered.length;
  setHtml($('history'), delivered.map(function (d) {
    return '<li class="item"><span class="e">❤️</span><div class="body"><div class="title">' + esc(d.foodName) + '</div>' +
      '<div class="small">' + d.peopleFed + ' people fed · ' + fmtTime(d.deliveredAt) + (d.event ? ' · from ' + esc(d.event) : '') + '</div></div></li>';
  }).join(''));
  tickCountdowns();
}

// ---------- buttons ----------

document.querySelector('main').addEventListener('click', async function (e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const kind = btn.getAttribute('data-act');
  const donationId = btn.getAttribute('data-d');
  const wishId = btn.getAttribute('data-w');
  btn.disabled = true;
  try {
    let r;
    if (kind === 'accept') {
      r = await act('accept', { donationId: donationId, wishId: wishId });
      confetti();
      toast('🛷 Wonderful! Go collect it before it\'s too late.', 'good');
    } else if (kind === 'decline') {
      r = await act('decline', { donationId: donationId, wishId: wishId });
      toast('No problem. We\'ll offer it to someone else.');
    } else if (kind === 'close') {
      r = await act('closeWish', { wishId: wishId });
    } else if (kind === 'deliver') {
      r = await act('deliver', { donationId: donationId, wishId: wishId, peopleFed: $('fed-' + donationId).value });
      confetti();
      toast('❤️ Thank you! ' + r.result.peopleFed + ' people fed tonight.', 'good');
    }
    haptic(30);
    render(r.state);
  } catch (err) {
    toast('⚠️ ' + err.message);
    btn.disabled = false;
  }
});

fillPlaceSelect($('place'));
placeChips($('placeChips'), $('place'));
chipGroup($('peopleChips'), $('people'));
chipGroup($('kmChips'), $('maxKm'));

function setUntil(hours) {
  $('openUntil').value = fmtHHMM(Date.now() + hours * 3600000);
  document.querySelectorAll('#untilChips button').forEach(function (b) {
    b.classList.toggle('on', Number(b.getAttribute('data-hours')) === hours);
  });
}
$('untilChips').onclick = function (e) {
  const b = e.target.closest('[data-hours]');
  if (!b) return;
  haptic();
  setUntil(Number(b.getAttribute('data-hours')));
};
$('openUntil').oninput = function () {
  document.querySelectorAll('#untilChips button').forEach(function (b) { b.classList.remove('on'); });
};
setUntil(4);

$('btnWish').onclick = async function () {
  $('btnWish').disabled = true;
  $('wishStatus').className = 'small';
  $('wishStatus').textContent = 'Sending…';
  try {
    const place = await readPlace($('place'), $('area'));
    const r = await act('addWish', {
      ngo: $('ngo').value,
      people: $('people').value,
      maxKm: $('maxKm').value,
      openUntil: timeFromInput($('openUntil').value, 'future'),
      nonVegOk: $('nonVegOk').checked,
      lat: place.lat,
      lng: place.lng,
      area: place.area
    });
    addMyId(MY_WISHES, r.result.id);
    $('wishStatus').textContent = '';
    toast('✋ Your hand is raised! We\'ll ring when food is coming.', 'good');
    haptic(40);
    render(r.state);
    window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
  } catch (e) {
    $('wishStatus').className = 'small error';
    $('wishStatus').textContent = e.message;
    haptic([30, 40, 30]);
  } finally {
    $('btnWish').disabled = false;
  }
};

showMode();
keepFresh(async function () {
  try { render(await getState()); } catch (e) { /* try again next time */ }
}, 5);
