(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // ---------- Elements ----------
  const nameInput = $('goalName');
  const goalInput = $('goalValue');
  const dateInput = $('goalDate');
  const unitButtons = document.querySelectorAll('.unit-segmented .seg-btn');
  const currencyButtons = document.querySelectorAll('.currency-segmented .seg-btn');
  const symbolEls = document.querySelectorAll('.cur-symbol');
  const pourInput = $('pourAmount');
  const pourBtn = $('pourBtn');
  const pourStatus = $('pourStatus');

  const tankGoalTitleEl = $('tankGoalTitle');
  const tankHeadDateEl = $('tankHeadDate');
  const heroPouredEl = $('heroPoured');
  const heroCaptionEl = $('heroCaption');
  const countdownEl = $('tankCountdown');
  const countdownNumberEl = $('countdownNumber');
  const countdownLabelEl = $('countdownLabel');
  const countdownDateEl = $('countdownDate');
  const rowPouredEl = $('rowPoured');
  const rowTargetEl = $('rowTarget');
  const rowRemainingLabelEl = $('rowRemainingLabel');
  const rowRemainingEl = $('rowRemaining');
  const rowPerLabelEl = $('rowPerLabel');
  const rowPerEl = $('rowPer');
  const rowPercentEl = $('rowPercent');
  const tankMessageEl = $('tankMessage');
  const poursEmptyEl = $('poursEmpty');
  const poursWrapEl = $('poursWrap');
  const poursBodyEl = $('poursBody');

  const copyLinkBtn = $('copyLinkBtn');
  const shareLinkBtn = $('shareLinkBtn');
  const bookmarkBtn = $('bookmarkBtn');
  const shareStatus = $('shareStatus');

  // ---------- State ----------
  const CURRENCY_SYMBOLS = { GBP: '£', USD: '$', EUR: '€' };
  const UNITS = {
    months: { days: 30.4375, one: 'month', many: 'months' },
    weeks: { days: 7, one: 'week', many: 'weeks' },
    days: { days: 1, one: 'day', many: 'days' },
  };
  const MAX_POURS = 500;
  const MAX_AMOUNT = 1e12;
  const NAME_MAX = 40;

  // The whole tank lives in the page's link — there's no account or
  // storage behind it — so every field here round-trips through the URL.
  const state = {
    name: '',
    goal: 10000,
    date: '',
    unit: 'months',
    currency: 'GBP',
    pours: [], // [{ d: 'YYYY-MM-DD', a: amount }]
    focus: false, // tank-only view
  };

  // ---------- Dates ----------
  const pad = (n) => String(n).padStart(2, '0');
  const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function parseIso(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) return null;
    const y = +m[1], mo = +m[2], da = +m[3];
    if (y < 1900 || y > 2200) return null;
    const d = new Date(y, mo - 1, da);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }

  function startOfToday() {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }

  // Rounded, not floored, so an hour either side of a clock change can't
  // knock a whole day off.
  const daysBetween = (a, b) => Math.round((b - a) / 86400000);

  function defaultTargetDate() {
    const t = startOfToday();
    t.setFullYear(t.getFullYear() + 1);
    return toIso(t);
  }

  const fmtShortDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtLongDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- Formatting ----------
  const sym = () => CURRENCY_SYMBOLS[state.currency];
  const stripZeros = (s) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);

  function parseNumber(str) {
    const cleaned = String(str).replace(/[^0-9.]/g, '');
    const val = parseFloat(cleaned);
    return Number.isFinite(val) ? val : 0;
  }

  // Whole amounts show no decimals; anything with pence shows both digits.
  // No symbol, as used in the input boxes (where the symbol is the prefix).
  function fmtPlain(n) {
    const isWhole = Math.abs(n - Math.round(n)) < 0.005;
    return new Intl.NumberFormat('en-GB', {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    }).format(n);
  }

  const fmtMoney = (n) => (n < 0 ? '-' : '') + sym() + fmtPlain(Math.abs(n));

  // Short labels for the tank's scale — they have to fit beside the glass.
  // Every label copies the format of the top one (the target): same unit
  // and the same number of decimals, so the scale reads as one set, e.g.
  // £12.5m, £9.4m, £6.3m, £3.1m rather than £12.5m, £9.38m, £6.25m, £3.13m.
  function tickFormatter(goal) {
    const unit = goal >= 1e6 ? { div: 1e6, suffix: 'm', maxDec: 2 }
      : goal >= 1e5 ? { div: 1e3, suffix: 'k', maxDec: 1 }
        : null;
    if (unit) {
      const top = stripZeros((goal / unit.div).toFixed(unit.maxDec));
      let dec = top.includes('.') ? top.split('.')[1].length : 0;
      // Start from the top label's decimals, but add more if rounding would
      // misstate a quartile by over 0.5% of the goal (e.g. £1m's £0.75m).
      const quarters = [0.25, 0.5, 0.75].map((f) => (goal * f) / unit.div);
      const tol = (goal / unit.div) * 0.005;
      while (dec < 3 && quarters.some((q) => Math.abs(Number(q.toFixed(dec)) - q) > tol)) dec++;
      return (n) => (n === 0 ? sym() + '0' : sym() + (n / unit.div).toFixed(dec) + unit.suffix);
    }
    if (goal >= 1000) {
      return (n) => sym() + new Intl.NumberFormat('en-GB').format(Math.round(n));
    }
    return (n) => sym() + stripZeros(n.toFixed(2));
  }

  function fmtPercent(p) {
    if (p > 0 && p < 0.1) return '<0.1%';
    return `${p >= 100 ? Math.round(p) : Math.round(p * 10) / 10}%`;
  }

  const fmtOne = (v) => (Number.isInteger(v) ? String(v) : stripZeros(v.toFixed(1)));

  const sumPours = () => state.pours.reduce((s, p) => s + Math.round(p.a * 100), 0) / 100;

  // ---------- Shareable link ----------
  function parsePours(str) {
    const out = [];
    for (const part of String(str).split('_')) {
      if (out.length >= MAX_POURS) break;
      const m = /^(\d{8})-(\d+(?:\.\d{1,2})?)$/.exec(part);
      if (!m) continue;
      const d = `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)}`;
      const a = parseFloat(m[2]);
      if (!parseIso(d) || !(a > 0) || a > MAX_AMOUNT) continue;
      out.push({ d, a });
    }
    return out;
  }

  function readUrl() {
    const q = new URLSearchParams(location.search);
    if (q.has('n')) state.name = q.get('n').slice(0, NAME_MAX);
    if (q.has('goal')) {
      const g = parseNumber(q.get('goal'));
      if (g > 0 && g <= MAX_AMOUNT) state.goal = g;
    }
    if (q.has('date') && parseIso(q.get('date'))) state.date = q.get('date');
    if (UNITS[q.get('unit')]) state.unit = q.get('unit');
    if (CURRENCY_SYMBOLS[q.get('cur')]) state.currency = q.get('cur');
    state.focus = q.get('view') === 'focus';
    if (q.has('p')) state.pours = parsePours(q.get('p'));
  }

  // Order mirrors the form, top to bottom, with the pours last. Pours are
  // packed as YYYYMMDD-amount pairs joined by underscores (both unescaped
  // characters in a query string) so a long history stays a sensible length.
  function currentParams() {
    const p = new URLSearchParams();
    const name = state.name.trim();
    if (name) p.set('n', name);
    p.set('goal', state.goal);
    if (state.date) p.set('date', state.date);
    p.set('unit', state.unit);
    p.set('cur', state.currency);
    if (state.focus) p.set('view', 'focus');
    if (state.pours.length) {
      p.set('p', state.pours.map((x) => `${x.d.replace(/-/g, '')}-${x.a}`).join('_'));
    }
    return p;
  }

  function updateUrl() {
    history.replaceState(null, '', `${location.pathname}?${currentParams().toString()}`);
  }

  let urlTimer = null;
  function scheduleUrlUpdate() {
    if (urlTimer) return;
    urlTimer = setTimeout(() => {
      urlTimer = null;
      updateUrl();
    }, 200);
  }

  const shareUrl = () => `${location.origin}${location.pathname}?${currentParams().toString()}`;

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return Promise.reject(new Error('Clipboard API unavailable'));
  }

  let statusTimer = null;
  function setStatus(msg, duration = 3000) {
    shareStatus.textContent = msg;
    clearTimeout(statusTimer);
    if (duration) statusTimer = setTimeout(() => { shareStatus.textContent = ''; }, duration);
  }

  copyLinkBtn.addEventListener('click', () => {
    updateUrl();
    const url = shareUrl();
    copyToClipboard(url)
      .then(() => setStatus('Link copied to your clipboard'))
      .catch(() => window.prompt('Copy this link:', url));
  });

  shareLinkBtn.addEventListener('click', () => {
    updateUrl();
    const url = shareUrl();
    if (navigator.share) {
      navigator.share({ title: document.title, url }).catch((err) => {
        if (err && err.name !== 'AbortError') setStatus('Could not open the share sheet');
      });
    } else {
      copyToClipboard(url)
        .then(() => setStatus('Sharing isn’t supported here — link copied instead'))
        .catch(() => window.prompt('Copy this link to share:', url));
    }
  });

  bookmarkBtn.addEventListener('click', () => {
    updateUrl();
    const url = shareUrl();
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const shortcut = isMac ? '⌘D' : 'Ctrl+D';
    copyToClipboard(url)
      .then(() => setStatus(`Link copied — press ${shortcut} to bookmark this page`, 5000))
      .catch(() => window.prompt(`Copy this link, then press ${shortcut} to bookmark this page:`, url));
  });

  // ---------- The tank ----------
  // Geometry matches the SVG in index.html: the glass interior runs from
  // y0 (the brim) down to y1 (the floor), and the funnel's spout sits above
  // the brim at spoutY.
  const GEO = { x0: 76, x1: 196, y0: 84, y1: 424, cx: 136, spoutY: 58 };
  GEO.h = GEO.y1 - GEO.y0;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stageEl = $('tankStage');
  const liquidGroup = $('liquidGroup');
  const waveBack = $('waveBack');
  const waveFront = $('waveFront');
  const waveShade = $('waveShade');
  const waveDots = $('waveDots');
  const waveEdge = $('waveEdge');
  const bubbleGroup = $('bubbleGroup');
  const streamGroup = $('streamGroup');
  const streamShape = $('streamShape');
  const streamFlow = $('streamFlow');
  const levelTag = $('levelTag');
  const levelTagText = $('levelTagText');
  const tickGroup = $('tickGroup');

  // The liquid is driven by a tiny bit of physics rather than canned CSS:
  // the level follows the pour (or eases to its target after any other
  // change), a damped oscillator tilts the surface (idly forced so it never
  // quite sits still, and kicked by each pour or tap), and the wave heights
  // swell while liquid is landing.
  const sim = {
    t: 0,
    level: 0, // 0..1 fraction of the tank, as currently drawn
    target: 0,
    shown: 0, // poured amount as currently counted up on screen
    shownTarget: 0,
    tilt: 0,
    tiltV: 0,
    boost: 0,
    pour: null, // the pour in progress; the stream runs for as long as it does
    stream: 0,
    bubbleClock: 0,
    visible: true,
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Deterministic stipple on the ground, in the style of the site's
  // hand-drawn illustrations.
  (function buildGround() {
    const g = $('groundDots');
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    // Dense, and heaviest right under the tank: half the stones are spread
    // evenly, half cluster towards the middle, so the ground thins out
    // naturally towards the edges instead of ending in a hard line.
    for (let i = 0; i < 130; i++) {
      const c = document.createElementNS(SVG_NS, 'circle');
      const spread = i % 2 ? rnd() : (rnd() + rnd()) / 2;
      c.setAttribute('cx', (-14 + spread * 300).toFixed(1));
      c.setAttribute('cy', (457 + rnd() * 21).toFixed(1));
      c.setAttribute('r', (0.7 + rnd() * 0.9).toFixed(2));
      g.appendChild(c);
    }
  })();

  // The scale beside the glass: a labelled tick every 25%, minor ticks
  // every 5%, bottom = nothing poured, top = the target value.
  function renderTicks() {
    tickGroup.textContent = '';
    const fmtTick = tickFormatter(state.goal);
    for (let i = 0; i <= 20; i++) {
      const major = i % 5 === 0;
      const y = GEO.y1 - (i / 20) * GEO.h;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', '205');
      line.setAttribute('x2', major ? '219' : '212');
      line.setAttribute('y1', y.toFixed(1));
      line.setAttribute('y2', y.toFixed(1));
      line.setAttribute('class', major ? 'tick' : 'tick tick-minor');
      tickGroup.appendChild(line);
      if (major) {
        const text = document.createElementNS(SVG_NS, 'text');
        text.setAttribute('x', '225');
        text.setAttribute('y', (y + 4).toFixed(1));
        text.setAttribute('class', 'tick-label');
        text.textContent = fmtTick(state.goal * (i / 20));
        tickGroup.appendChild(text);
      }
    }
  }

  const bubbles = [];
  for (let i = 0; i < 12; i++) {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('class', 'bubble');
    c.setAttribute('visibility', 'hidden');
    bubbleGroup.appendChild(c);
    bubbles.push({ el: c, active: false, x: 0, y: 0, vy: 0, life: 0, max: 1, r: 2 });
  }

  function surfacePoints(base, ampA, kA, phaseA, ampB, kB, phaseB, rippleX) {
    const pts = [];
    const n = 30;
    const left = GEO.x0 - 6;
    const width = GEO.x1 - GEO.x0 + 12;
    for (let i = 0; i <= n; i++) {
      const x = left + (width * i) / n;
      let y = base + sim.tilt * (x - GEO.cx);
      y += ampA * Math.sin(kA * x + phaseA);
      y += ampB * Math.sin(kB * x + phaseB);
      if (sim.stream > 0.02) {
        const d = Math.abs(x - rippleX);
        y += sim.stream * 2.4 * Math.sin(0.5 * d - sim.t * 12) * Math.exp(-d / 26);
      }
      pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts;
  }

  let lastTagText = '';

  function draw() {
    const hasLiquid = sim.shownTarget > 0 || sim.level > 0.002;
    liquidGroup.setAttribute('visibility', hasLiquid ? 'visible' : 'hidden');

    // Never let a tiny amount vanish into a hairline.
    const heightPx = hasLiquid ? Math.max(sim.level * GEO.h, 5) : 0;
    const base = GEO.y1 - heightPx;
    const streamX = GEO.cx + Math.sin(sim.t * 5) * 1.2;

    if (hasLiquid) {
      const ampBoost = sim.boost;
      const back = surfacePoints(base - 2.5, 2 + ampBoost * 2.4, 0.09, sim.t * 1.6, 0.8, 0.21, -sim.t * 0.9, streamX);
      const front = surfacePoints(base, 1.5 + ampBoost * 1.9, 0.12, -sim.t * 1.15 + 1.2, 0.7, 0.27, sim.t * 1.4, streamX);
      const close = ` L ${GEO.x1 + 6} ${GEO.y1 + 4} L ${GEO.x0 - 6} ${GEO.y1 + 4} Z`;
      waveBack.setAttribute('d', `M ${back.join(' L ')}${close}`);
      const frontLine = `M ${front.join(' L ')}`;
      waveFront.setAttribute('d', frontLine + close);
      waveShade.setAttribute('d', frontLine + close);
      waveDots.setAttribute('d', frontLine + close);
      waveEdge.setAttribute('d', frontLine);
    }

    // Stream from the funnel into the surface
    if (sim.stream > 0.02) {
      const s = sim.stream;
      const bottom = hasLiquid ? base : GEO.y1;
      const wt = 3.8 * s;
      const wb = 2.6 * s;
      streamGroup.setAttribute('visibility', 'visible');
      streamShape.setAttribute(
        'd',
        `M ${streamX - wt} ${GEO.spoutY} L ${streamX + wt} ${GEO.spoutY} L ${streamX + wb} ${bottom} L ${streamX - wb} ${bottom} Z`
      );
      streamFlow.setAttribute('x1', streamX);
      streamFlow.setAttribute('x2', streamX);
      streamFlow.setAttribute('y1', GEO.spoutY);
      streamFlow.setAttribute('y2', bottom);
      streamFlow.style.opacity = s;
    } else {
      streamGroup.setAttribute('visibility', 'hidden');
    }

    // Bubbles rising from where the stream lands
    for (const b of bubbles) {
      if (!b.active) continue;
      const fade = 1 - b.life / b.max;
      b.el.setAttribute('cx', b.x.toFixed(1));
      b.el.setAttribute('cy', b.y.toFixed(1));
      b.el.setAttribute('r', b.r.toFixed(1));
      b.el.style.opacity = fade.toFixed(2);
    }

    // The level tag rides the surface and reads out the counted-up percentage
    const tagY = clamp(base, GEO.y0 + 6, GEO.y1 - 2);
    levelTag.setAttribute('transform', `translate(0 ${tagY.toFixed(1)})`);
    const pct = state.goal > 0 ? (sim.shown / state.goal) * 100 : 0;
    const text = pct > 0 && pct < 1 ? '<1%' : `${Math.round(pct)}%`;
    if (text !== lastTagText) {
      levelTagText.textContent = text;
      lastTagText = text;
    }

    stageEl.classList.toggle('is-full', state.goal > 0 && sim.shownTarget >= state.goal && sim.level > 0.985);
  }

  let lastHeroText = '';
  function drawHero() {
    const settled = Math.abs(sim.shown - sim.shownTarget) < 0.5;
    const text = fmtMoney(settled ? sim.shownTarget : Math.round(sim.shown));
    if (text !== lastHeroText) {
      heroPouredEl.textContent = text;
      lastHeroText = text;
    }
  }

  // Pouring speed, in pounds a second. One smooth curve from start to finish:
  // it builds up to a steady flow, then eases down as less is left to pour,
  // ending with single pounds, each a little slower than the one before.
  function pourSpeed(pr) {
    const x = clamp(pr.t / 0.35, 0, 1);
    const flow = pr.speed * x * x * (3 - 2 * x); // the run-up
    const r = pr.remaining;
    const brake = 2.2 + 1.6 * r + (3.4 * r * r) / (r + 150);
    // A soft "whichever is slower", so there's no corner in the curve
    return flow > 0 ? (flow * brake) / Math.hypot(flow, brake) : 0;
  }

  function stepPour(dt) {
    const pr = sim.pour;
    let speed = 0;
    for (let rem = dt; rem > 1e-6 && pr.remaining > 0; ) {
      const h = Math.min(rem, 1 / 240);
      rem -= h;
      pr.t += h;
      speed = pourSpeed(pr);
      pr.remaining -= speed * h;
    }
    if (pr.remaining <= 0) {
      sim.level = sim.target;
      sim.shown = sim.shownTarget;
      sim.pour = null;
      return;
    }
    // Whole pounds on the counter; the liquid moves continuously with it
    sim.shown = sim.shownTarget - Math.min(pr.added, Math.ceil(pr.remaining));
    sim.level = pr.level + (sim.target - pr.level) * (1 - pr.remaining / pr.added);
    // The stream thins as the pour slows
    pr.stream = 0.35 + 0.65 * clamp(Math.log1p(speed / 10) / Math.log1p(pr.speed / 10), 0, 1);
  }

  function step(dt) {
    sim.t += dt;

    if (sim.pour) {
      stepPour(dt);
    } else {
      // Everything else (removing a pour, changing the goal) eases towards
      // the new figures.
      const k = 1 - Math.exp(-dt * 2.2);
      sim.level += (sim.target - sim.level) * k;
      if (Math.abs(sim.target - sim.level) < 0.0004) sim.level = sim.target;
      sim.shown += (sim.shownTarget - sim.shown) * k;
      // Snap the counter once it's within a hair of its target, rather than
      // crawling through the last few pounds.
      if (Math.abs(sim.shownTarget - sim.shown) < Math.max(0.5, sim.shownTarget * 0.0005)) sim.shown = sim.shownTarget;
    }

    // Damped oscillator with a gentle idle forcing so the surface keeps
    // moving a little even when nothing is happening. Integrated in small
    // fixed sub-steps so it stays stable (and the same speed) however long
    // a frame took.
    for (let rem = dt, tt = sim.t - dt; rem > 1e-6; ) {
      const h = Math.min(rem, 0.025);
      tt += h;
      rem -= h;
      const force = 0.3 * Math.sin(tt * 1.1) + 0.18 * Math.sin(tt * 0.47 + 1.3);
      sim.tiltV += (-18 * sim.tilt - 1.7 * sim.tiltV + force) * h;
      sim.tilt = clamp(sim.tilt + sim.tiltV * h, -0.16, 0.16);
    }

    sim.boost *= Math.exp(-dt * 1.4);
    if (sim.pour) sim.boost = Math.max(sim.boost, 0.5);
    const streamGoal = sim.pour ? sim.pour.stream : 0;
    sim.stream += (streamGoal - sim.stream) * (1 - Math.exp(-dt * 9));
    if (sim.stream < 0.01 && streamGoal === 0) sim.stream = 0;

    // Bubbles
    const streamX = GEO.cx;
    const surfaceY = GEO.y1 - Math.max(sim.level * GEO.h, 5);
    if (sim.stream > 0.5) {
      sim.bubbleClock += dt;
      if (sim.bubbleClock > 0.07) {
        sim.bubbleClock = 0;
        const b = bubbles.find((x) => !x.active);
        if (b) {
          b.active = true;
          b.x = streamX + (Math.random() - 0.5) * 18;
          b.y = surfaceY + 6;
          b.vy = -(18 + Math.random() * 28);
          b.life = 0;
          b.max = 0.9 + Math.random() * 0.8;
          b.r = 1.2 + Math.random() * 2;
          b.el.setAttribute('visibility', 'visible');
        }
      }
    }
    for (const b of bubbles) {
      if (!b.active) continue;
      b.life += dt;
      b.y += b.vy * dt;
      b.x += Math.sin(sim.t * 6 + b.max * 9) * 6 * dt;
      if (b.life > b.max || b.y < surfaceY + 2) {
        b.active = false;
        b.el.setAttribute('visibility', 'hidden');
      }
    }

    drawHero();
  }

  let lastFrame = 0;
  function frame(now) {
    // Capped at half a second so coming back to a long-idle tab doesn't
    // run one enormous step — but no tighter, so a slow device still plays
    // the animation at the right speed (just less smoothly).
    const dt = Math.min(0.5, (now - lastFrame) / 1000 || 0.016);
    lastFrame = now;
    step(dt);
    if (sim.visible) draw();
    requestAnimationFrame(frame);
  }

  // Tap or click the tank to slosh it.
  stageEl.addEventListener('pointerdown', () => {
    if (reducedMotion) return;
    sim.tiltV += (Math.random() < 0.5 ? -1 : 1) * 0.35;
    sim.boost = Math.max(sim.boost, 0.7);
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      sim.visible = entries.some((e) => e.isIntersecting);
    }).observe(stageEl);
  }

  function applyTarget(pourAmount) {
    const total = sumPours();
    const target = state.goal > 0 ? clamp(total / state.goal, 0, 1) : 0;
    // A change that isn't a pour (say a removal) ends any pour in progress
    if (!pourAmount && (target !== sim.target || total !== sim.shownTarget)) sim.pour = null;
    sim.target = target;
    sim.shownTarget = total;
    if (reducedMotion) {
      sim.level = sim.target;
      sim.shown = total;
      sim.tilt = 0;
      sim.stream = 0;
      drawHero();
      draw();
    } else if (pourAmount > 0) {
      // Bigger pours flow for longer. It starts a beat late, as the stream
      // reaches the tank.
      const from = sim.shown < total ? sim.shown : total - pourAmount;
      const added = total - from;
      sim.pour = {
        level: sim.level,
        added,
        remaining: added,
        speed: added / (0.9 + Math.min(1.3, (pourAmount / Math.max(state.goal, 1)) * 3)),
        t: -0.15,
        stream: 1,
      };
      sim.tiltV += (Math.random() < 0.5 ? -1 : 1) * 0.4;
      sim.boost = 1;
    }
  }

  // ---------- Readout ----------
  function renderReadout() {
    const total = sumPours();
    const goal = state.goal;
    const pct = goal > 0 ? (total / goal) * 100 : 0;
    const remaining = goal - total;
    const unit = UNITS[state.unit];
    const target = parseIso(state.date);
    const days = target ? daysBetween(startOfToday(), target) : null;

    tankGoalTitleEl.textContent = state.name.trim() || 'My goal';
    tankHeadDateEl.textContent = target ? `Target: ${fmtShortDate(target)}` : '';
    heroCaptionEl.textContent = goal > 0 ? `poured of ${fmtMoney(goal)}` : 'poured';

    // Countdown
    countdownEl.classList.toggle('is-overdue', days !== null && days < 0);
    if (days === null) {
      countdownNumberEl.textContent = '—';
      countdownLabelEl.textContent = 'pick a target date';
      countdownDateEl.textContent = '';
    } else if (days === 0) {
      countdownNumberEl.textContent = 'Today';
      countdownLabelEl.textContent = 'is your target date';
      countdownDateEl.textContent = fmtLongDate(target);
    } else {
      const n = Math.abs(days);
      const text = state.unit === 'days' ? String(n) : fmtOne(n / unit.days);
      const name = text === '1' ? unit.one : unit.many;
      countdownNumberEl.textContent = text;
      countdownLabelEl.textContent = days > 0 ? `${name} to go` : `${name} past your target date`;
      countdownDateEl.textContent = days > 0 ? `until ${fmtLongDate(target)}` : fmtLongDate(target);
    }

    // Ledger
    rowPouredEl.textContent = fmtMoney(total);
    rowTargetEl.textContent = fmtMoney(goal);
    rowRemainingLabelEl.textContent = remaining >= 0 ? 'Still to go' : 'Over target by';
    rowRemainingEl.textContent = fmtMoney(Math.abs(remaining));
    rowPerLabelEl.textContent = `Needed each ${unit.one}`;
    if (remaining > 0 && days !== null && days > 0) {
      const per = remaining / (days / unit.days);
      rowPerEl.textContent = fmtMoney(per >= 1 ? Math.ceil(per) : Math.ceil(per * 100) / 100);
    } else {
      rowPerEl.textContent = '—';
    }
    rowPercentEl.textContent = fmtPercent(pct);

    // Message under the tank
    if (goal <= 0) {
      tankMessageEl.textContent = 'Set a target value to see how full your tank is.';
    } else if (total <= 0) {
      tankMessageEl.textContent = 'The tank is empty. Pour in your first amount below.';
    } else if (total >= goal) {
      tankMessageEl.textContent = total > goal
        ? `Tank full — you’ve reached your goal, with ${fmtMoney(total - goal)} to spare!`
        : 'Tank full — you’ve reached your goal!';
    } else {
      tankMessageEl.textContent = `${fmtPercent(pct)} full, ${fmtMoney(remaining)} still to go.`;
    }

    document.title = state.name.trim() ? `${state.name.trim()} – Fill the Tank` : 'Fill the Tank';
  }

  function renderPours() {
    poursBodyEl.textContent = '';
    const items = state.pours
      .map((p, i) => ({ d: p.d, a: p.a, i }))
      .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : x.i - y.i));
    let running = 0;
    const rows = items.map((it) => {
      running = Math.round((running + it.a) * 100) / 100;
      return { ...it, running };
    });
    rows.reverse().forEach((r) => {
      const tr = document.createElement('tr');
      const date = document.createElement('td');
      date.textContent = fmtShortDate(parseIso(r.d));
      const amount = document.createElement('td');
      amount.textContent = `+${fmtMoney(r.a)}`;
      const total = document.createElement('td');
      total.textContent = fmtMoney(r.running);
      const action = document.createElement('td');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pour-remove';
      btn.dataset.index = String(r.i);
      btn.setAttribute('aria-label', `Remove the ${fmtMoney(r.a)} pour from ${fmtShortDate(parseIso(r.d))}`);
      btn.textContent = '×';
      action.appendChild(btn);
      tr.append(date, amount, total, action);
      poursBodyEl.appendChild(tr);
    });
    poursEmptyEl.hidden = rows.length > 0;
    poursWrapEl.hidden = rows.length === 0;
  }

  poursBodyEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.pour-remove');
    if (!btn) return;
    const i = Number(btn.dataset.index);
    if (!Number.isInteger(i) || i < 0 || i >= state.pours.length) return;
    state.pours.splice(i, 1);
    update();
    setPourStatus('Pour removed.');
  });

  function update({ pour = 0 } = {}) {
    symbolEls.forEach((el) => { el.textContent = sym(); });
    renderTicks();
    renderReadout();
    renderPours();
    applyTarget(pour);
    scheduleUrlUpdate();
  }

  // ---------- Pouring ----------
  let pourStatusTimer = null;
  function setPourStatus(msg, { error = false, duration = 6000 } = {}) {
    pourStatus.textContent = msg;
    pourStatus.classList.toggle('is-error', error);
    clearTimeout(pourStatusTimer);
    if (duration) pourStatusTimer = setTimeout(() => { pourStatus.textContent = ''; }, duration);
  }

  function pour() {
    const amount = Math.round(parseNumber(pourInput.value) * 100) / 100;
    if (!(amount > 0)) {
      setPourStatus('Enter an amount above zero to pour in.', { error: true });
      pourInput.focus();
      return;
    }
    if (amount > MAX_AMOUNT) {
      setPourStatus('That amount is too large to pour in.', { error: true });
      return;
    }
    if (state.pours.length >= MAX_POURS) {
      setPourStatus('This tank has reached its limit of 500 pours — start a new tank.', { error: true });
      return;
    }
    state.pours.push({ d: toIso(startOfToday()), a: amount });
    pourInput.value = '';
    update({ pour: amount });
    setPourStatus(`Poured ${fmtMoney(amount)} into the tank. Copy your link to save it.`);
  }

  pourBtn.addEventListener('click', pour);
  pourInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      pour();
    }
  });
  pourInput.addEventListener('blur', () => {
    const v = parseNumber(pourInput.value);
    if (v > 0) pourInput.value = fmtPlain(v);
  });

  // ---------- Goal fields ----------
  nameInput.addEventListener('input', () => {
    state.name = nameInput.value.slice(0, NAME_MAX);
    renderReadout();
    scheduleUrlUpdate();
  });

  goalInput.addEventListener('input', () => {
    state.goal = clamp(parseNumber(goalInput.value), 0, MAX_AMOUNT);
    update();
  });
  goalInput.addEventListener('blur', () => {
    goalInput.value = fmtPlain(state.goal);
  });

  // A half-typed year (e.g. 0002) yields a date outside the valid range,
  // so it's ignored rather than wiping the countdown mid-edit; only an
  // actually-cleared field empties it.
  dateInput.addEventListener('input', () => {
    if (dateInput.value === '') state.date = '';
    else if (parseIso(dateInput.value)) state.date = dateInput.value;
    else return;
    update();
  });

  unitButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      unitButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.unit = btn.dataset.unit;
      update();
    });
  });

  currencyButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currencyButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.currency = btn.dataset.currency;
      update();
    });
  });

  // ---------- Focus view ----------
  // Hides the key, the goal fields and the save card so the tank has the
  // page to itself. Kept in the link, so a bookmark reopens the same view.
  const focusToggle = $('focusToggle');
  const tankCard = focusToggle.closest('.tank-card');

  function applyView() {
    document.body.classList.toggle('is-focus', state.focus);
    focusToggle.setAttribute('aria-checked', String(state.focus));
  }

  focusToggle.addEventListener('click', () => {
    state.focus = !state.focus;
    applyView();
    updateUrl();
    // Content above the tank has just appeared or gone, so bring the card
    // (and the switch with it) back to the top of the screen.
    tankCard.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
  });

  // ---------- Init ----------
  readUrl();
  applyView();
  if (!state.date) state.date = defaultTargetDate();

  nameInput.value = state.name;
  goalInput.value = fmtPlain(state.goal);
  dateInput.value = state.date;
  unitButtons.forEach((b) => b.classList.toggle('active', b.dataset.unit === state.unit));
  currencyButtons.forEach((b) => b.classList.toggle('active', b.dataset.currency === state.currency));

  update();

  // A saved tank arrives already filled: the stream and the counting are kept
  // for money being added. One slosh on arrival shows that it's liquid.
  sim.level = sim.target;
  sim.shown = sim.shownTarget;
  if (!reducedMotion && sim.level > 0) {
    sim.tiltV = 0.5;
    sim.boost = 0.9;
  }
  drawHero();
  draw();
  if (!reducedMotion) requestAnimationFrame((now) => {
    lastFrame = now;
    requestAnimationFrame(frame);
  });
})();
