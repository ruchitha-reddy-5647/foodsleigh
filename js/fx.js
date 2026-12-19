// FoodSleigh - the fun bits: snow, confetti, count-ups, toasts, chips,
// steppers, countdown timers and the flying sleigh.
// Everything respects "reduce motion" in the phone's settings.

const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const FOOD_EMOJI = { rice: '🍚', biryani: '🍛', curry: '🍲', sabzi: '🥗', sweet: '🍮', other: '🍽️' };
const FOOD_COLOR = { rice: '#f6f1e3', biryani: '#e9a23b', curry: '#d9822b', sabzi: '#86b04a', sweet: '#f3d27a', other: '#d9b38c' };
const VESSEL_EMOJI = { 'deg-large': '🍲', 'deg-medium': '🥘', 'bucket': '🪣', 'pot-small': '🫕', 'chafing-dish': '🍱', 'bowl': '🥣' };

function haptic(ms) {
  if (navigator.vibrate) { try { navigator.vibrate(ms || 12); } catch (e) { /* not allowed: fine */ } }
}

// ---------- snow falling inside an element (the night-sky header) ----------

function startSnow(host) {
  if (REDUCED || !host) return;
  const c = document.createElement('canvas');
  c.className = 'snow';
  c.setAttribute('aria-hidden', 'true');
  host.prepend(c);
  const ctx = c.getContext('2d');
  let w = 0, h = 0;
  const flakes = [];
  function size() {
    w = c.width = host.clientWidth;
    h = c.height = host.clientHeight;
  }
  size();
  window.addEventListener('resize', size);
  const n = Math.min(60, Math.round(w / 9));
  for (let i = 0; i < n; i++) {
    flakes.push({ x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 2.2,
      s: 0.25 + Math.random() * 0.8, d: Math.random() * 6.28 });
  }
  function frame() {
    if (!document.hidden) {
      ctx.clearRect(0, 0, w, h);
      flakes.forEach(function (f) {
        f.y += f.s;
        f.d += 0.012;
        f.x += Math.sin(f.d) * 0.35;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.globalAlpha = 0.5 + f.r / 5;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.28);
        ctx.fill();
      });
    }
    requestAnimationFrame(frame);
  }
  frame();
}

// ---------- confetti + snowflakes burst ----------

function confetti() {
  if (REDUCED) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  c.width = innerWidth;
  c.height = innerHeight;
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  const colors = ['#c62828', '#1d6b46', '#e0a526', '#3b5bdb', '#ff8fab'];
  const parts = [];
  for (let i = 0; i < 150; i++) {
    const a = Math.random() * 6.28;
    const v = 4 + Math.random() * 8;
    parts.push({ x: innerWidth / 2, y: innerHeight / 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5,
      s: 5 + Math.random() * 5, c: colors[i % colors.length], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
      flake: i % 5 === 0 });
  }
  let t = 0;
  (function frame() {
    t++;
    ctx.clearRect(0, 0, c.width, c.height);
    parts.forEach(function (p) {
      p.vy += 0.2;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.globalAlpha = Math.max(0, 1 - t / 150);
      if (p.flake) {
        ctx.fillStyle = '#7fb2ff';
        ctx.font = (p.s * 3) + 'px sans-serif';
        ctx.fillText('❄', 0, 0);
      } else {
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 1.6);
      }
      ctx.restore();
    });
    if (t < 150) requestAnimationFrame(frame); else c.remove();
  })();
}

// ---------- numbers that count up ----------

function countUp(el, to, ms) {
  const from = Number(el.dataset.val || 0);
  el.dataset.val = to;
  const done = function () { el.textContent = Number(to).toLocaleString(); };
  if (REDUCED || from === to) { done(); return; }
  ms = ms || 900;
  const start = performance.now();
  (function step(now) {
    const k = Math.min(1, (now - start) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(from + (to - from) * e).toLocaleString();
    if (k < 1) requestAnimationFrame(step);
  })(start);
  setTimeout(done, ms + 60);   // make sure it ends on the right number
}

// ---------- toasts ----------

function toast(msg, kind) {
  let box = document.querySelector('.toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + (kind || '');
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(function () { t.classList.add('out'); }, 3200);
  setTimeout(function () { t.remove(); }, 3700);
}

// ---------- the sleigh flying across the screen ----------

function sleighFly(text) {
  if (REDUCED) { toast(text, 'good'); return; }
  const o = document.createElement('div');
  o.className = 'fly';
  o.setAttribute('aria-hidden', 'true');
  o.innerHTML = '<div class="fly-stars"></div><div class="fly-sleigh">🦌🦌🛷<span class="fly-trail">✨✨✨</span></div><p class="fly-text"></p>';
  o.querySelector('.fly-text').textContent = text;
  document.body.appendChild(o);
  setTimeout(function () { o.classList.add('out'); }, 2300);
  setTimeout(function () { o.remove(); }, 2800);
}

// ---------- chips: tap-to-choose buttons that set a hidden input ----------

function chipGroup(group, target, onPick) {
  function sync() {
    group.querySelectorAll('[data-value]').forEach(function (b) {
      const on = b.getAttribute('data-value') === String(target.value);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  group.addEventListener('click', function (e) {
    const b = e.target.closest('[data-value]');
    if (!b) return;
    target.value = b.getAttribute('data-value');
    haptic();
    sync();
    target.dispatchEvent(new Event('change'));
    if (onPick) onPick(b.getAttribute('data-value'));
  });
  target.addEventListener('change', sync);
  target.addEventListener('input', sync);
  sync();
  return sync;
}

// ---------- − / + steppers around a number box ----------

function bindSteppers(root) {
  root.addEventListener('click', function (e) {
    const b = e.target.closest('.stepper [data-step]');
    if (!b) return;
    const input = b.closest('.stepper').querySelector('input');
    const min = Number(input.min || 0);
    const max = Number(input.max || 99999);
    const v = Math.min(max, Math.max(min, (Number(input.value) || 0) + Number(b.getAttribute('data-step'))));
    input.value = v;
    haptic();
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    input.classList.remove('bump');
    void input.offsetWidth;            // restart the little bump animation
    input.classList.add('bump');
  });
}

// ---------- live countdowns ----------
// <span data-until="ms">          -> "1h 20m left"
// <svg class="ring" data-ring-from="ms" data-ring-to="ms"> -> shrinking ring

function fmtLeft(ms) {
  if (ms <= 0) return 'time up';
  const m = Math.ceil(ms / 60000);
  const h = Math.floor(m / 60);
  return (h ? h + 'h ' : '') + (m % 60) + 'm left';
}

function tickCountdowns() {
  const now = Date.now();
  document.querySelectorAll('[data-until]').forEach(function (el) {
    const left = Number(el.getAttribute('data-until')) - now;
    el.textContent = fmtLeft(left);
    el.classList.toggle('urgent', left < 30 * 60000);
  });
  document.querySelectorAll('[data-ring-to]').forEach(function (svg) {
    const a = Number(svg.getAttribute('data-ring-from'));
    const b = Number(svg.getAttribute('data-ring-to'));
    const k = Math.max(0, Math.min(1, (b - now) / (b - a)));
    const fg = svg.querySelector('.ring-fg');
    if (fg) fg.style.strokeDashoffset = String(100 - k * 100);
    const label = svg.parentNode.querySelector('.ring-text');
    if (label) label.textContent = Math.max(0, Math.ceil((b - now) / 60000)) + 'm';
  });
}
setInterval(tickCountdowns, 1000);

function ringSvg(from, to, cls) {
  return '<svg class="ring ' + (cls || '') + '" viewBox="0 0 44 44" data-ring-from="' + from + '" data-ring-to="' + to + '" aria-hidden="true">' +
    '<circle class="ring-bg" cx="22" cy="22" r="18" pathLength="100"/>' +
    '<circle class="ring-fg" cx="22" cy="22" r="18" pathLength="100"/></svg>';
}

// ---------- reveal cards as they scroll into view ----------

function revealOnScroll() {
  const els = document.querySelectorAll('.reveal');
  if (REDUCED || !('IntersectionObserver' in window)) {
    els.forEach(function (el) { el.classList.add('in'); });
    return;
  }
  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    });
  }, { threshold: 0.15 });
  els.forEach(function (el) { io.observe(el); });
}

// ---------- place chips (demo places + GPS) ----------

function placeChips(group, select) {
  group.innerHTML = '<button type="button" class="chip" data-value="gps">📍 My location</button>' +
    PLACES.map(function (p, i) {
      return '<button type="button" class="chip" data-value="' + i + '">' + esc(p.name) + '</button>';
    }).join('');
  return chipGroup(group, select);
}

// ---------- every page ----------

document.addEventListener('DOMContentLoaded', function () {
  startSnow(document.querySelector('header.sky'));
  revealOnScroll();
  bindSteppers(document.body);
  document.body.addEventListener('pointerdown', function (e) {
    const b = e.target.closest('button, .chip, .role, .choice');
    if (b) b.classList.add('pressed');
  });
  document.body.addEventListener('pointerup', function () {
    document.querySelectorAll('.pressed').forEach(function (b) { b.classList.remove('pressed'); });
  });
});
