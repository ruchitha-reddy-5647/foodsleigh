// FoodSleigh - home page: the impact ring and tonight's live sleighs.

const STATUS_TEXT = {
  waiting: 'Looking for an NGO',
  offered: 'Offered to an NGO',
  accepted: 'On its way',
  delivered: 'Delivered',
  expired: 'Not collected in time'
};
const GOALS = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

function renderHome(s) {
  const st = stats(s);
  countUp($('meals'), st.meals);
  const goal = GOALS.find(function (g) { return g > st.meals; }) || st.meals;
  $('goalRing').style.strokeDashoffset = String(100 - Math.min(100, st.meals / goal * 100));
  $('goalText').textContent = st.meals >= GOALS[GOALS.length - 1]
    ? '🎉 What a winter!'
    : 'Next goal: ' + goal.toLocaleString() + ' meals · ' + (goal - st.meals).toLocaleString() + ' to go';
  $('statDelivered').textContent = '❤️ ' + st.delivered + (st.delivered === 1 ? ' sleigh' : ' sleighs') + ' delivered';
  $('statKg').textContent = '♻️ ' + st.kg + ' kg saved';
  $('statWay').textContent = '🛷 ' + st.onTheWay + ' on the way';

  const recent = s.donations.slice(-10).reverse();
  setHtml($('recent'), recent.length ? recent.map(function (d) {
    const w = d.offeredTo ? findWish(s, d.offeredTo) : null;
    const to = w && (d.status === 'accepted' || d.status === 'delivered') ? ' → ' + esc(w.ngo) : '';
    const fed = d.status === 'delivered' ? ' · fed ' + d.peopleFed : '';
    return '<li class="item"><span class="e">' + (FOOD_EMOJI[d.food] || '🍽️') + '</span><div class="body">' +
      '<div class="title">' + esc(d.foodName) + ' · ' + d.plates + ' plates</div>' +
      '<div class="small">' + esc(d.area || d.event || '') + to + ' · ' + fmtTime(d.createdAt) + '</div>' +
      '<span class="badge ' + d.status + '">' + STATUS_TEXT[d.status] + fed + '</span></div></li>';
  }).join('') : '<li class="small center">No sleighs yet tonight. Be the first Santa 🎅</li>');
}

showMode();
keepFresh(async function () {
  try {
    renderHome(await getState());
  } catch (e) {
    setHtml($('recent'), '<li class="error">' + esc(e.message) + '</li>');
  }
}, 10);
