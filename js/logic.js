// FoodSleigh - the shared rules.
// Plain functions that work on one "state" object. The browser (test mode)
// and AWS Lambda run exactly this same code, so they always agree.

const SAFE_HOURS = 4;        // cooked food older than this is never offered to anyone
const OFFER_MINUTES = 30;    // an NGO gets this long to say yes, then the next NGO is asked
const KEEP_DONATIONS = 300;  // older finished donations are dropped to keep the state small
const KEEP_WISHES = 200;

// Rough numbers per food type (change them if you measure better ones).
// kgPerLitre: how heavy one litre of this food is. plateGrams: one person's serving.
const FOODS = {
  rice:    { label: 'Plain rice / pulao',    kgPerLitre: 0.75, plateGrams: 200 },
  biryani: { label: 'Biryani',               kgPerLitre: 0.7,  plateGrams: 250 },
  curry:   { label: 'Dal / curry / gravy',   kgPerLitre: 1.0,  plateGrams: 150 },
  sabzi:   { label: 'Dry sabzi / fry',       kgPerLitre: 0.6,  plateGrams: 120 },
  sweet:   { label: 'Sweet / kheer / halwa', kgPerLitre: 0.9,  plateGrams: 100 },
  other:   { label: 'Other food',            kgPerLitre: 0.8,  plateGrams: 200 }
};

// Common vessels and roughly how many litres they hold when full.
const CONTAINERS = {
  'deg-large':    { label: 'Large deg / big cooking pot', litres: 40 },
  'deg-medium':   { label: 'Medium deg / handi',          litres: 20 },
  'bucket':       { label: 'Bucket / balti',              litres: 15 },
  'pot-small':    { label: 'Small pot / patila',          litres: 8 },
  'chafing-dish': { label: 'Buffet tray / chafing dish',  litres: 6 },
  'bowl':         { label: 'Serving bowl',                litres: 2 }
};

function emptyState() {
  return { wishes: [], donations: [], seq: 0 };
}

// An error whose message is safe and useful to show to the person.
function userError(msg) {
  const e = new Error(msg);
  e.userError = true;
  return e;
}

function newId(s, prefix) {
  s.seq = (s.seq || 0) + 1;
  return prefix + s.seq + '-' + Math.random().toString(36).slice(2, 6);
}

function round1(x) {
  return Math.round(x * 10) / 10;
}

// A number, or NaN when missing (careful: Number(null) and Number('') are 0).
function toNum(x) {
  if (x === null || x === undefined || x === '' || typeof x === 'boolean') return NaN;
  return Number(x);
}

function clampNum(x, lo, hi, dflt) {
  x = toNum(x);
  if (!isFinite(x)) return dflt;
  return Math.min(hi, Math.max(lo, x));
}

function cleanText(x, max) {
  return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, max);
}

// ---------- how much food is there? ----------

// Litres of food -> kilograms and plates, as a low-high range.
function portions(food, litresLow, litresHigh) {
  const f = FOODS[food] || FOODS.other;
  const lo = Math.max(0, Math.min(litresLow, litresHigh));
  const hi = Math.max(0, litresLow, litresHigh);
  return {
    kgLow: round1(lo * f.kgPerLitre),
    kgHigh: round1(hi * f.kgPerLitre),
    platesLow: Math.floor(lo * f.kgPerLitre * 1000 / f.plateGrams),
    platesHigh: Math.floor(hi * f.kgPerLitre * 1000 / f.plateGrams)
  };
}

// Estimate by hand: pick the vessel and how full it is (+/- 15%).
function manualEstimate(food, container, fillPercent) {
  const c = CONTAINERS[container] || CONTAINERS['pot-small'];
  const litres = c.litres * clampNum(fillPercent, 0, 100, 50) / 100;
  return portions(food, litres * 0.85, litres * 1.15);
}

// ---------- where and when ----------

function hasPlace(p) {
  return !!p && isFinite(p.lat) && isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

// Straight-line distance between two {lat, lng} points.
function distanceKm(a, b) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// After this moment the food must not be given to anyone.
function safeUntil(d) {
  return d.cookedAt + SAFE_HOURS * 3600000;
}

// ---------- matching food to wishes ----------

function findWish(s, id) {
  return s.wishes.find(function (w) { return w.id === id; }) || null;
}

function findDonation(s, id) {
  return s.donations.find(function (d) { return d.id === id; }) || null;
}

function isWishOpen(w, now) {
  return !!w && w.status === 'open' && now < w.openUntil && w.peopleLeft > 0;
}

function canServe(w, d, now) {
  return isWishOpen(w, now) &&
    d.tried.indexOf(w.id) === -1 &&
    (d.veg || w.nonVegOk) &&
    distanceKm(w, d) <= w.maxKm;
}

// Lower is better: the distance in km, plus up to 10 "km" when the sizes don't fit
// (food for 55 should go to an NGO feeding about 55, not 500 or 5).
function matchScore(w, d) {
  const need = w.peopleLeft;
  const have = d.plates;
  const misfit = Math.abs(need - have) / Math.max(need, have);
  return distanceKm(w, d) + misfit * 10;
}

function bestWish(s, d, now) {
  let best = null;
  let bestScore = Infinity;
  s.wishes.forEach(function (w) {
    if (!canServe(w, d, now)) return;
    const score = matchScore(w, d);
    if (score < bestScore) { best = w; bestScore = score; }
  });
  return best;
}

// Take an offer back from an NGO and remember not to ask them again.
function withdrawOffer(d) {
  if (d.offeredTo) d.tried.push(d.offeredTo);
  d.offeredTo = null;
  d.offeredAt = null;
  d.km = null;
  d.status = 'waiting';
}

// Move everything on: close old wishes, take back unanswered offers,
// stop unsafe food, and offer waiting food to the best NGO.
// Returns true if anything changed.
function refresh(s, now) {
  let changed = false;
  s.wishes.forEach(function (w) {
    if (w.status === 'open' && now >= w.openUntil) { w.status = 'closed'; changed = true; }
  });
  s.donations.forEach(function (d) {
    if (d.status !== 'waiting' && d.status !== 'offered') return;
    if (now >= safeUntil(d)) {
      d.status = 'expired';
      d.offeredTo = null;
      changed = true;
      return;
    }
    if (d.status === 'offered') {
      const late = now - d.offeredAt > OFFER_MINUTES * 60000;
      if (late || !isWishOpen(findWish(s, d.offeredTo), now)) { withdrawOffer(d); changed = true; }
    }
    if (d.status === 'waiting') {
      const w = bestWish(s, d, now);
      if (w) {
        d.status = 'offered';
        d.offeredTo = w.id;
        d.offeredAt = now;
        d.km = round1(distanceKm(w, d));
        changed = true;
      }
    }
  });
  if (trim(s)) changed = true;
  return changed;
}

// Drop the oldest finished items so the state never grows too big.
function trim(s) {
  let changed = false;
  while (s.donations.length > KEEP_DONATIONS) {
    const i = s.donations.findIndex(function (d) { return d.status === 'delivered' || d.status === 'expired'; });
    if (i === -1) break;
    s.donations.splice(i, 1);
    changed = true;
  }
  while (s.wishes.length > KEEP_WISHES) {
    const i = s.wishes.findIndex(function (w) { return w.status !== 'open'; });
    if (i === -1) break;
    s.wishes.splice(i, 1);
    changed = true;
  }
  return changed;
}

// ---------- actions (what people can do) ----------

// An NGO raises its hand: "we can feed this many people tonight".
function addWish(s, d, now) {
  const w = {
    id: newId(s, 'w'),
    ngo: cleanText(d.ngo, 60),
    area: cleanText(d.area, 60),
    people: Math.round(clampNum(d.people, 0, 5000, 0)),
    lat: toNum(d.lat),
    lng: toNum(d.lng),
    maxKm: clampNum(d.maxKm, 1, 50, 5),
    nonVegOk: !!d.nonVegOk,
    openUntil: clampNum(d.openUntil, now + 15 * 60000, now + 24 * 3600000, now + 4 * 3600000),
    createdAt: now,
    status: 'open'
  };
  if (!w.ngo) throw userError('Please enter the NGO or shelter name.');
  if (w.people < 1) throw userError('Please enter how many people you can feed.');
  if (!hasPlace(w)) throw userError('Please choose where you are.');
  w.peopleLeft = w.people;
  s.wishes.push(w);
  return w;
}

function closeWish(s, d, now) {
  const w = findWish(s, d.wishId);
  if (!w) throw userError('This wish was not found.');
  if (w.status === 'open') w.status = 'closed';
  return w;
}

// A caterer loads the sleigh: leftover food is ready to go.
function addDonation(s, d, now) {
  const food = FOODS[d.food] ? d.food : 'other';
  const x = {
    id: newId(s, 'd'),
    event: cleanText(d.event, 60),
    food: food,
    foodName: cleanText(d.foodName, 60) || FOODS[food].label,
    veg: d.veg === true,
    plates: Math.round(clampNum(d.plates, 0, 5000, 0)),
    kgLow: clampNum(d.kgLow, 0, 1000, 0),
    kgHigh: clampNum(d.kgHigh, 0, 1000, 0),
    cookedAt: clampNum(d.cookedAt, now - 24 * 3600000, now, NaN),
    lat: toNum(d.lat),
    lng: toNum(d.lng),
    area: cleanText(d.area, 60),
    aiReason: cleanText(d.aiReason, 300),
    aiConfidence: cleanText(d.aiConfidence, 10),
    photoKey: cleanText(d.photoKey, 120),
    createdAt: now,
    status: 'waiting',
    tried: [],
    offeredTo: null,
    offeredAt: null,
    km: null
  };
  if (d.veg !== true && d.veg !== false) throw userError('Please choose veg or non-veg.');
  if (x.plates < 1) throw userError('Please enter how many plates there are.');
  if (!isFinite(x.cookedAt)) throw userError('Please enter when the food was cooked.');
  if (!d.safeConfirmed) throw userError('Please confirm the food is untouched by guests and kept covered.');
  if (now >= safeUntil(x)) {
    throw userError('This food was cooked more than ' + SAFE_HOURS + ' hours ago, so it is not safe to send.');
  }
  if (!hasPlace(x)) throw userError('Please choose where the food is.');
  s.donations.push(x);
  return x;
}

// The NGO says "yes, we will collect it".
function accept(s, d, now) {
  const x = findDonation(s, d.donationId);
  if (!x || x.status !== 'offered' || x.offeredTo !== d.wishId) {
    throw userError('Sorry, this food is no longer offered to you.');
  }
  const w = findWish(s, d.wishId);
  x.status = 'accepted';
  x.acceptedAt = now;
  w.peopleLeft = Math.max(0, w.peopleLeft - x.plates);
  if (w.peopleLeft === 0) w.status = 'granted';
  return x;
}

// The NGO can't collect this one: offer it to the next NGO.
function decline(s, d, now) {
  const x = findDonation(s, d.donationId);
  if (!x || x.status !== 'offered' || x.offeredTo !== d.wishId) {
    throw userError('This food is not offered to you.');
  }
  withdrawOffer(x);
  return x;
}

// The food reached the people.
function deliver(s, d, now) {
  const x = findDonation(s, d.donationId);
  if (!x || x.status !== 'accepted' || x.offeredTo !== d.wishId) {
    throw userError('Only the NGO collecting this food can mark it delivered.');
  }
  x.status = 'delivered';
  x.deliveredAt = now;
  x.peopleFed = Math.round(clampNum(d.peopleFed, 0, x.plates * 2, x.plates));
  return x;
}

const ACTIONS = {
  addWish: addWish,
  closeWish: closeWish,
  addDonation: addDonation,
  accept: accept,
  decline: decline,
  deliver: deliver
};

// Run one action, then move everything on. Returns what the action made or changed.
function runAction(s, action, data, now) {
  if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) throw userError('Unknown action.');
  const result = ACTIONS[action](s, data || {}, now);
  refresh(s, now);
  return result;
}

// Numbers for the home page.
function stats(s) {
  let meals = 0, delivered = 0, onTheWay = 0, kg = 0;
  s.donations.forEach(function (d) {
    if (d.status === 'delivered') {
      delivered++;
      meals += d.peopleFed || 0;
      kg += (d.kgLow + d.kgHigh) / 2;
    } else if (d.status === 'accepted') {
      onTheWay++;
    }
  });
  return { meals: meals, delivered: delivered, onTheWay: onTheWay, kg: Math.round(kg) };
}
