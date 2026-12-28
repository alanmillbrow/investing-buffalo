(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const STEP = 100000; // a milestone at every one of these
  const MAX_MONTHS = 1200; // give up after 100 years
  const SYMBOLS = { GBP: '£', USD: '$', EUR: '€' };

  // Each field: its text box, slider, link parameter and upper limit
  const FIELDS = {
    goal: { param: 't', max: 1e7 },
    saved: { param: 's', max: 1e8 },
    monthly: { param: 'm', max: 1e6 },
    growth: { param: 'g', max: 30 },
  };

  const state = { goal: 1e6, saved: 0, monthly: 1000, growth: 7, currency: 'GBP', focus: false };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const currencyButtons = document.querySelectorAll('.currency-segmented .seg-btn');
  const chartEl = $('chart');

  // ---------- Formatting ----------
  const sym = () => SYMBOLS[state.currency];
  const fmtNumber = (n) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(n);
  const fmtMoney = (n) => sym() + new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(n);
  // Short form for tight spaces: £50k, £900k, £1.25m
  const fmtShort = (n) => {
    const trim = (v, dp) => String(Number(v.toFixed(dp)));
    if (n >= 1e6) return `${sym()}${trim(n / 1e6, 3)}m`;
    if (n >= 1e3) return `${sym()}${trim(n / 1e3, 1)}k`;
    return `${sym()}${trim(n, 0)}`;
  };
  const fmtTime = (months) => {
    if (months === 0) return '<1 mth';
    if (months < 12) return `${months} mth${months === 1 ? '' : 's'}`;
    return `${(months / 12).toFixed(1)} yrs`;
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const parseNumber = (str) => {
    const v = parseFloat(String(str).replace(/[^0-9.]/g, ''));
    return Number.isFinite(v) ? v : 0;
  };

  // The calendar month that falls this many months from now
  const dateAfter = (months, monthStyle) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    // (en-GB shortens September to four letters, unlike every other month)
    return d.toLocaleDateString('en-GB', { month: monthStyle, year: 'numeric' }).replace('Sept ', 'Sep ');
  };

  // ---------- The sums ----------
  // Growth compounds annually, as on the site's other calculators: this is
  // the monthly rate that adds up to exactly the yearly figure
  const monthlyRate = () => Math.pow(1 + state.growth / 100, 1 / 12) - 1;

  // The amounts to be reached: every £100k above what's already saved, then
  // the target itself. So the first and last steps can be smaller.
  function targets() {
    const list = [];
    if (state.goal <= state.saved) return list;
    for (let v = (Math.floor(state.saved / STEP) + 1) * STEP; v < state.goal; v += STEP) list.push(v);
    list.push(state.goal);
    return list;
  }

  // Month by month: growth on the pot, then that month's saving.
  function project() {
    const rate = monthlyRate();
    const balances = [state.saved];
    const milestones = [];
    let balance = state.saved;
    let month = 0;
    let previousTime = 0;
    let previousValue = state.saved;
    for (const value of targets()) {
      // (a penny of slack, so rounding can't cost a month)
      while (balance < value - 0.005 && month < MAX_MONTHS) {
        balance = balance * (1 + rate) + state.monthly;
        balances.push(balance);
        month++;
      }
      if (balance < value - 0.005) {
        // Nothing beyond this is reachable either, so stop here
        milestones.push({ value, amount: value - previousValue, never: true });
        break;
      }
      // Step times count part months. In whole months, two steps that are
      // really 8.4 and 8.3 months long could read as 8 then 9.
      const before = balances[month - 1];
      const time = month - 1 + Math.min(1, (value - before) / (balances[month] - before));
      milestones.push({ value, amount: value - previousValue, month, step: time - previousTime });
      previousTime = time;
      previousValue = value;
    }
    return { balances, milestones };
  }

  // ---------- Headline ----------
  function renderHero({ milestones }) {
    const last = milestones[milestones.length - 1];
    const goal = fmtMoney(state.goal);
    let caption = `You reach ${goal} in`;
    let number;
    let when = '';
    if (state.goal <= 0) {
      caption = 'Set a target value';
      number = '\u2014';
    } else if (!last) {
      caption = `You have already reached ${goal}`;
      number = 'Done';
      when = 'Try a bigger target';
    } else if (last.never) {
      caption = `At this rate, ${goal} is`;
      number = '100+ yrs';
      when = 'Try saving a little more each month';
    } else {
      number = fmtTime(last.month).replace('yrs', 'years').replace('mth', 'month');
      when = `around ${dateAfter(last.month, 'long')}`;
    }
    $('heroCaption').textContent = caption;
    $('heroNumber').textContent = number;
    $('heroWhen').textContent = when;
  }

  // ---------- The trail ----------
  let bars = []; // [{ bar, buffalo, width, months }]

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderTrail({ milestones }) {
    stopRun();
    const rows = $('trailRows');
    rows.textContent = '';
    rows.classList.toggle('is-long', milestones.length > 20);
    bars = [];
    // A part step is also drawn at the length a full £100k would take at
    // that pace, so the bars always compare like with like
    const fullPace = (m) => (m.never ? 0 : m.step * (STEP / m.amount));
    const longest = Math.max(1, ...milestones.map(fullPace));
    const isPart = (m) => !m.never && m.amount < STEP - 0.5;
    $('partNote').hidden = !milestones.some(isPart);
    $('partNote').textContent = `Faded: how long a full ${fmtShort(STEP)} would take at that pace.`;
    milestones.forEach((m, i) => {
      const row = el('div', 'trail-row');
      const label = el('span', 'trail-label', fmtShort(m.value));
      // A step smaller than usual says how much it covers
      if (m.amount < STEP - 0.5) label.appendChild(el('small', '', `+${fmtShort(m.amount)}`));
      row.appendChild(label);
      if (m.never) {
        row.appendChild(el('span', 'trail-note', 'More than 100 years away'));
      } else {
        const track = el('span', 'trail-track');
        const ghost = el('span', 'trail-bar trail-ghost');
        const bar = el('span', 'trail-bar');
        const buffalo = el('span', 'trail-buffalo');
        track.append(ghost, bar, buffalo);
        const entry = {
          ghost, bar, buffalo, months: m.step,
          width: (m.step / longest) * 100,
          full: (fullPace(m) / longest) * 100,
        };
        placeBar(entry, 1);
        bars.push(entry);
        // The first step is the total so far, so the two must read the same
        const stepMonths = i === 0 ? m.month : Math.round(m.step);
        row.append(track, el('span', '', fmtTime(stepMonths)), el('span', '', fmtTime(m.month)),
          el('span', '', dateAfter(m.month, 'short')));
      }
      rows.appendChild(row);
    });
    $('runBtn').hidden = reducedMotion || bars.length === 0;
    document.querySelector('.trail-head').hidden = milestones.length === 0;
  }

  function placeBar({ ghost, bar, buffalo, width, full }, share) {
    bar.style.width = `${width * share}%`;
    ghost.style.width = `${full * share}%`;
    buffalo.style.left = `${full * share}%`;
  }

  // "Run the stampede": the bars fill one after another while the buffalo
  // climbs the chart, both on the same clock. Equal time on screen is equal
  // time in life, so you watch the milestones arrive faster.
  const RUN_MS = 7000;
  let runFrame = 0;
  let runMonth = null; // how far the run has got; null when not running

  function stopRun() {
    cancelAnimationFrame(runFrame);
    runFrame = 0;
    runMonth = null;
  }

  function showBars() {
    let months = runMonth === null ? Infinity : runMonth;
    for (const b of bars) {
      placeBar(b, b.months ? clamp(months / b.months, 0, 1) : Number(months > 0));
      months -= b.months;
    }
  }

  function run() {
    stopRun();
    endExplore();
    const end = latest.balances.length - 1;
    let start = null;
    const show = () => {
      showBars();
      showProgress();
    };
    const tick = (now) => {
      if (start === null) start = now;
      const share = Math.min(1, (now - start) / RUN_MS);
      runMonth = share < 1 ? share * end : null;
      show();
      runFrame = share < 1 ? requestAnimationFrame(tick) : 0;
    };
    runMonth = 0;
    show();
    // Bring the chart on screen, moving as little as possible
    document.querySelector('.stampede-chart').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    runFrame = requestAnimationFrame(tick);
  }
  $('runBtn').addEventListener('click', run);

  // ---------- Chart ----------
  function svg(tag, attrs, text, parent = chartEl) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  let latest = null;
  let plot = null; // what the run needs from the chart as drawn
  const buffaloEl = $('chartBuffalo');

  // Drawn at the element's real pixel size, so text stays crisp
  function drawChart() {
    endExplore();
    chartEl.textContent = '';
    plot = null;
    drawPlot();
    showProgress();
  }

  function drawPlot() {
    const { width, height } = chartEl.getBoundingClientRect();
    if (!latest || width < 60 || height < 60) return;
    const { balances, milestones } = latest;
    const months = balances.length - 1;
    // Room above and to the right for the buffalo at the front of the line
    const left = 46, right = 18, top = 40, bottom = 26;
    const ceiling = Math.max(state.goal, balances[months], 1);
    const x = (m) => left + (m / Math.max(months, 1)) * (width - left - right);
    const y = (v) => height - bottom - (v / ceiling) * (height - top - bottom);

    // Round-numbered gridlines, about five of them
    const unit = 10 ** Math.floor(Math.log10(ceiling / 5));
    const interval = unit * [1, 2, 2.5, 5, 10].find((n) => n * unit >= ceiling / 5);
    for (let v = 0; v <= ceiling * 1.001; v += interval) {
      svg('line', { class: 'chart-grid', x1: left, x2: width - right, y1: y(v), y2: y(v) });
      svg('text', { class: 'chart-label', x: left - 8, y: y(v) + 4, 'text-anchor': 'end' }, fmtShort(v));
    }
    if (months === 0) return;

    const years = months / 12;
    const gap = years > 60 ? 20 : years > 30 ? 10 : years > 12 ? 5 : years > 5 ? 2 : 1;
    for (let yr = 0; yr <= years; yr += gap) {
      svg('text', {
        class: 'chart-label', x: x(yr * 12), y: height - 6,
        'text-anchor': yr === 0 ? 'start' : 'middle',
      }, yr === 0 ? 'Now' : `${yr} yrs`);
    }

    // The run uncovers the shading and line from left to right
    const clip = svg('clipPath', { id: 'runClip' });
    const window_ = svg('rect', { x: 0, y: 0, width, height }, undefined, clip);
    const drawn = svg('g', { 'clip-path': 'url(#runClip)' });

    const at = (m, v) => `${x(m).toFixed(1)},${y(v).toFixed(1)}`;
    const points = balances.map((b, m) => at(m, b)).join(' L ');
    const paidIn = state.saved + state.monthly * months;
    // Below: the money you put in. Above it: what growth added.
    svg('path', {
      class: 'chart-money',
      d: `M ${at(0, 0)} L ${at(0, state.saved)} L ${at(months, paidIn)} L ${at(months, 0)} Z`,
    }, undefined, drawn);
    svg('path', {
      class: 'chart-growth',
      d: `M ${points} L ${at(months, paidIn)} L ${at(0, state.saved)} Z`,
    }, undefined, drawn);
    svg('path', { class: 'chart-line', d: `M ${points}` }, undefined, drawn);

    const dots = [];
    milestones.forEach((m) => {
      if (m.month === undefined) return;
      const dot = svg('circle', {
        class: 'chart-dot', cx: x(m.month), cy: y(balances[m.month]), r: milestones.length > 25 ? 2.5 : 4.5,
      });
      dots.push({ dot, month: m.month, value: m.value });
    });

    // Name each milestone where there's room, biggest moments first; the
    // rest can be read by pointing at them. Up and to the left of a dot is
    // always clear of a line that only gets steeper.
    const placed = [];
    const rank = (d) => (d.value === state.goal ? 3 : d.value % 1e6 === 0 ? 2 : d.value % 5e5 === 0 ? 1 : 0);
    [...dots].sort((a, b) => rank(b) - rank(a) || b.value - a.value).forEach((d) => {
      const isGoal = d.value === state.goal; // the buffalo stands over this one
      const label = svg('text', {
        class: 'chart-point-label',
        x: x(d.month) - (isGoal ? 20 : 4),
        y: y(balances[d.month]) - (isGoal ? 4 : 7),
        'text-anchor': 'end',
      }, fmtShort(d.value));
      const box = label.getBBox();
      const clash = box.x < left + 2 || placed.some((p) => box.x < p.x + p.width + 3
        && p.x < box.x + box.width + 3 && box.y < p.y + p.height && p.y < box.y + box.height);
      if (clash) {
        label.remove();
        return;
      }
      placed.push(box);
      d.label = label;
    });
    // Shown while exploring: a line down to the axis, and the point on it
    const guide = svg('line', { class: 'chart-guide', y1: top, y2: height - bottom, visibility: 'hidden' });
    const marker = svg('circle', { class: 'chart-marker', r: 6, visibility: 'hidden' });

    plot = {
      x, y, width, dots, months, left, inner: width - left - right,
      window: window_, guide, marker,
    };
  }

  // The totals, buffalo and uncovered part of the chart at this point in the
  // run (or at the end, when nothing is running)
  function showProgress() {
    if (!latest) return;
    const { balances } = latest;
    const end = balances.length - 1;
    const month = runMonth === null ? end : runMonth;
    const whole = Math.floor(month);
    const paidIn = state.saved + state.monthly * whole;
    $('legendMoney').textContent = fmtMoney(paidIn);
    $('legendGrowth').textContent = fmtMoney(Math.max(0, balances[whole] - paidIn));

    buffaloEl.hidden = !plot;
    if (!plot) return;
    const value = whole < end
      ? balances[whole] + (balances[whole + 1] - balances[whole]) * (month - whole)
      : balances[end];
    plot.window.setAttribute('width', runMonth === null ? plot.width : plot.x(month));
    plot.dots.forEach((d) => {
      d.dot.classList.toggle('is-waiting', d.month > month);
      if (d.label) d.label.classList.toggle('is-waiting', d.month > month);
    });
    buffaloEl.style.left = `${plot.x(month)}px`;
    buffaloEl.style.top = `${plot.y(value)}px`;
  }

  if ('ResizeObserver' in window) new ResizeObserver(drawChart).observe(chartEl);
  else window.addEventListener('resize', drawChart);

  // Labels are fitted by their width, so fit them again once the font is in
  if (document.fonts) document.fonts.ready.then(drawChart);

  // ---------- Exploring the chart ----------
  // Point at it, touch it or use the arrow keys to read off any month
  const wrap = $('chartWrap');
  const tip = $('chartTip');
  let exploreMonth = null;

  function explore(month) {
    if (!plot || runMonth !== null) return;
    const m = clamp(Math.round(month), 0, plot.months);
    exploreMonth = m;
    const pot = latest.balances[m];
    const paidIn = state.saved + state.monthly * m;

    tip.textContent = '';
    tip.appendChild(el('strong', 'chart-tip-date',
      m === 0 ? 'Now' : `${dateAfter(m, 'short')} \u00b7 ${fmtTime(m)}`));
    const reached = plot.dots.filter((d) => d.month === m).map((d) => fmtShort(d.value));
    if (reached.length) {
      const names = reached.length > 1 ? `${reached[0]} to ${reached[reached.length - 1]}` : reached[0];
      tip.appendChild(el('em', 'chart-tip-mark', `${names} reached`));
    }
    [['Pot', pot], ['Your money', paidIn], ['Growth', Math.max(0, pot - paidIn)]].forEach(([label, v]) => {
      tip.append(el('span', '', label), el('b', '', fmtMoney(v)));
    });
    tip.hidden = false;
    // Top left is normally clear of the rising line. If the line runs through
    // there (a large starting pot), read along the bottom instead.
    const under = Math.round(((tip.offsetLeft + tip.offsetWidth - plot.left) / plot.inner) * plot.months);
    const covered = plot.y(latest.balances[clamp(under, 0, plot.months)]) < 4 + tip.offsetHeight + 6;
    tip.classList.toggle('is-low', covered);

    const px = plot.x(m);
    plot.guide.setAttribute('x1', px);
    plot.guide.setAttribute('x2', px);
    plot.marker.setAttribute('cx', px);
    plot.marker.setAttribute('cy', plot.y(pot));
    plot.guide.setAttribute('visibility', 'visible');
    plot.marker.setAttribute('visibility', 'visible');
  }

  function endExplore() {
    exploreMonth = null;
    $('chartTip').hidden = true;
    if (!plot) return;
    plot.guide.setAttribute('visibility', 'hidden');
    plot.marker.setAttribute('visibility', 'hidden');
  }

  const exploreAt = (e) => {
    if (!plot) return;
    const px = e.clientX - wrap.getBoundingClientRect().left;
    // Close to a milestone, settle on it
    const gap = (d) => Math.abs(plot.x(d.month) - px);
    const near = plot.dots.filter((d) => gap(d) <= 8).sort((a, b) => gap(a) - gap(b))[0];
    explore(near ? near.month : ((px - plot.left) / plot.inner) * plot.months);
  };
  wrap.addEventListener('pointerdown', exploreAt);
  wrap.addEventListener('pointermove', exploreAt);
  // A finger lifting leaves the reading up; a tap elsewhere clears it
  wrap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') endExplore(); });
  wrap.addEventListener('pointercancel', endExplore);
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) endExplore(); });

  wrap.addEventListener('focus', () => { if (exploreMonth === null && plot) explore(plot.months); });
  wrap.addEventListener('blur', endExplore);
  wrap.addEventListener('keydown', (e) => {
    if (!plot) return;
    const from = exploreMonth === null ? plot.months : exploreMonth;
    const jump = e.shiftKey ? 12 : 1;
    const to = {
      ArrowLeft: from - jump, ArrowRight: from + jump,
      PageDown: from - 12, PageUp: from + 12,
      Home: 0, End: plot.months,
    }[e.key];
    if (e.key === 'Escape') endExplore();
    if (to === undefined) return;
    e.preventDefault();
    explore(to);
  });

  // The point where a month's growth beats a month's saving
  function renderTippingPoint() {
    const rate = monthlyRate();
    let text = '';
    if (rate > 0 && state.monthly > 0) {
      const balance = state.monthly / rate;
      text = state.saved >= balance
        ? 'Your growth already adds more each month than you do.'
        : `From about ${fmtMoney(Math.round(balance / 1000) * 1000)}, growth adds more each month than you do.`;
    }
    $('tippingNote').textContent = text;
  }

  // ---------- Shareable link ----------
  function currentParams() {
    const p = new URLSearchParams();
    for (const [key, f] of Object.entries(FIELDS)) p.set(f.param, state[key]);
    p.set('cur', state.currency);
    if (state.focus) p.set('view', 'focus');
    return p;
  }

  function readUrl() {
    const q = new URLSearchParams(location.search);
    for (const [key, f] of Object.entries(FIELDS)) {
      if (q.has(f.param)) state[key] = clamp(parseNumber(q.get(f.param)), 0, f.max);
    }
    if (SYMBOLS[q.get('cur')]) state.currency = q.get('cur');
    state.focus = q.get('view') === 'focus';
  }

  const updateUrl = () => history.replaceState(null, '', `${location.pathname}?${currentParams()}`);
  const shareUrl = () => `${location.origin}${location.pathname}?${currentParams()}`;

  let urlTimer = null;
  function scheduleUrlUpdate() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(updateUrl, 200);
  }

  let statusTimer = null;
  function setStatus(msg, duration = 3000) {
    $('shareStatus').textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { $('shareStatus').textContent = ''; }, duration);
  }

  const copy = (text) => (navigator.clipboard && navigator.clipboard.writeText
    ? navigator.clipboard.writeText(text)
    : Promise.reject(new Error('Clipboard API unavailable')));

  $('copyLinkBtn').addEventListener('click', () => {
    updateUrl();
    const url = shareUrl();
    copy(url)
      .then(() => setStatus('Link copied to your clipboard'))
      .catch(() => window.prompt('Copy this link:', url));
  });

  $('shareLinkBtn').addEventListener('click', () => {
    updateUrl();
    const url = shareUrl();
    if (navigator.share) {
      navigator.share({ title: document.title, url }).catch((err) => {
        if (err && err.name !== 'AbortError') setStatus('Could not open the share sheet');
      });
    } else {
      copy(url)
        .then(() => setStatus('Sharing isn’t supported here — link copied instead'))
        .catch(() => window.prompt('Copy this link to share:', url));
    }
  });

  $('bookmarkBtn').addEventListener('click', () => {
    updateUrl();
    const url = shareUrl();
    const shortcut = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘D' : 'Ctrl+D';
    copy(url)
      .then(() => setStatus(`Link copied — press ${shortcut} to bookmark this page`, 5000))
      .catch(() => window.prompt(`Copy this link, then press ${shortcut} to bookmark this page:`, url));
  });

  // ---------- Inputs ----------
  function fillSlider(range) {
    const pct = ((range.value - range.min) / (range.max - range.min)) * 100;
    range.style.setProperty('--fill', `${pct}%`);
  }

  function render() {
    document.querySelectorAll('.cur-symbol').forEach((s) => { s.textContent = sym(); });
    latest = project();
    renderHero(latest);
    renderTrail(latest);
    renderTippingPoint();
    drawChart();
  }

  function syncField(key, { text = true, range = true } = {}) {
    if (text) $(key).value = fmtNumber(state[key]);
    if (range) $(`${key}Range`).value = state[key];
    fillSlider($(`${key}Range`));
  }

  for (const [key, f] of Object.entries(FIELDS)) {
    $(key).addEventListener('input', () => {
      state[key] = clamp(parseNumber($(key).value), 0, f.max);
      syncField(key, { text: false });
      render();
      scheduleUrlUpdate();
    });
    $(key).addEventListener('blur', () => syncField(key));
    $(`${key}Range`).addEventListener('input', () => {
      state[key] = Number($(`${key}Range`).value);
      syncField(key, { range: false });
      render();
      scheduleUrlUpdate();
    });
  }

  function markCurrency() {
    currencyButtons.forEach((b) => b.classList.toggle('active', b.dataset.currency === state.currency));
  }
  currencyButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.currency = btn.dataset.currency;
      markCurrency();
      render();
      scheduleUrlUpdate();
    });
  });

  // ---------- Focus view ----------
  // Hides the key, the inputs and the save card. Kept in the link, so a
  // bookmark reopens the same view.
  const focusToggle = $('focusToggle');

  function applyView() {
    document.body.classList.toggle('is-focus', state.focus);
    focusToggle.setAttribute('aria-checked', String(state.focus));
  }

  focusToggle.addEventListener('click', () => {
    state.focus = !state.focus;
    applyView();
    updateUrl();
    focusToggle.closest('.stampede-card')
      .scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
  });

  // ---------- Init ----------
  readUrl();
  applyView();
  markCurrency();
  Object.keys(FIELDS).forEach((key) => syncField(key));
  render();
})();
