// Belief Light — the «پیشرفت» page: overall and per-belief progress, donut
// analysis, daily mood chart with carry-forward, weekly growth and goals.

import {
  getDoc, listBeliefs, listRankHistory, listPracticeDays, listBeliefs as listActiveBeliefs,
  listBeliefHistoryFor, rankColor, rankLabel, faNum,
} from './store.js';
import {
  createDonut, createLegend, createSvgEl, animateNumber, faDecimal, prefersReducedMotion,
} from './charts.js';
import {
  createMoodCard, buildMoodSeries, moodStats, todayDayKey, addDaysToKey, jalaliDayLabel, moodScoreLabel,
} from './mood.js';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function rgbaCss(c, a) {
  if (!c) return `rgba(255, 255, 255, ${a})`;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function themeRgb(name, fallback) {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const parts = raw.split(',').map((x) => Number(x.trim()));
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) return parts.slice(0, 3);
  } catch (err) { /* ignore */ }
  return fallback;
}

function formatDelta(v) {
  if (Math.abs(v) < 0.05) return '۰';
  const sign = v > 0 ? '+' : '−';
  const s = (Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return sign + faNum(s).replace('.', '٫');
}

function formatSigned(v, digits = 1) {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 0.05) return '۰';
  const sign = v > 0 ? '+' : '−';
  return sign + faDecimal(Math.abs(v), digits);
}

function rgbText(col) {
  return `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
}

export function createProgress({ getWeeklyGoal, onOpenBelief } = {}) {
  const root = document.getElementById('progress');
  const chartCanvas = document.getElementById('progress-chart');
  const chartCard = document.getElementById('progress-chart-card');
  const emptyEl = document.getElementById('progress-empty');
  const weeklyEl = document.getElementById('progress-weekly');
  const goalBarsEl = document.getElementById('progress-goal-bars');
  const goalHintEl = document.getElementById('progress-goal-hint');
  const statBeliefs = document.getElementById('pr-stat-beliefs');
  const statReasons = document.getElementById('pr-stat-reasons');
  const statTasks = document.getElementById('pr-stat-tasks');
  const statDone = document.getElementById('pr-stat-done');
  const moodHost = document.getElementById('pr-mood');
  const viewOverall = document.getElementById('pr-view-overall');
  const viewBelief = document.getElementById('pr-view-belief');
  const analysisEl = document.getElementById('pr-analysis');
  const beliefSelect = document.getElementById('pr-belief-select');
  const beliefBody = document.getElementById('pr-belief-body');
  const viewBtns = [...document.querySelectorAll('[data-pr-view]')];

  let lightsMap = new Map();
  let active = false;
  let prevTen = null;
  let pendingCelebrate = false;
  let celebration = null;
  let currentView = 'overall';
  let selectedBeliefId = '';

  function currentWeeklyGoal() {
    const raw = getWeeklyGoal ? Number(getWeeklyGoal()) : 5;
    return Math.max(1, Math.min(7, Math.round(Number.isFinite(raw) ? raw : 5)));
  }

  function applyLights(map) {
    lightsMap = map || new Map();
    const activeIds = new Set(listActiveBeliefs().map((b) => b.id));
    const ten = new Set();
    for (const [id, info] of lightsMap) {
      if (activeIds.has(id) && info && Math.round(info.rank) >= 10) ten.add(id);
    }
    if (prevTen) {
      for (const id of ten) {
        if (!prevTen.has(id)) { pendingCelebrate = true; break; }
      }
    }
    prevTen = ten;
    if (active) render();
  }

  function updateStats() {
    const doc = getDoc();
    const active = listActiveBeliefs();
    const activeIds = new Set(active.map((b) => b.id));
    let reasons = 0, tasks = 0, done = 0;
    for (const r of Object.values(doc.reasons)) {
      if (!r.deleted && activeIds.has(r.beliefId)) reasons++;
    }
    for (const t of Object.values(doc.tasks)) {
      if (t.deleted || !activeIds.has(t.beliefId)) continue;
      tasks++;
      if (t.done) done++;
    }
    if (statBeliefs) statBeliefs.textContent = faNum(active.length);
    if (statReasons) statReasons.textContent = faNum(reasons);
    if (statTasks) statTasks.textContent = faNum(tasks);
    if (statDone) statDone.textContent = faNum(done);
  }

  function weeklyBuckets(points) {
    const weekMs = 7 * 24 * 3600 * 1000;
    const now = Date.now();
    const buckets = new Array(8).fill(0);
    let prev = null;
    for (const p of points) {
      const avg = Number(p.avg) || 0;
      if (prev !== null) {
        const delta = avg - prev;
        const weeksAgo = Math.floor((now - Number(p.t)) / weekMs);
        if (weeksAgo >= 0 && weeksAgo < buckets.length) buckets[weeksAgo] += delta;
      }
      prev = avg;
    }
    return buckets;
  }

  function renderWeekly() {
    if (!weeklyEl) return;
    weeklyEl.textContent = '';
    const buckets = weeklyBuckets(listRankHistory());
    let maxAbs = 0.1;
    for (const v of buckets) maxAbs = Math.max(maxAbs, Math.abs(v));
    for (let i = buckets.length - 1; i >= 0; i--) {
      const v = buckets[i];
      const col = document.createElement('div');
      col.className = 'pr-week-col';
      col.title = i === 0 ? 'این هفته' : faNum(i) + ' هفتهٔ پیش';
      const val = document.createElement('span');
      val.className = 'pr-week-val';
      val.textContent = formatDelta(v);
      const track = document.createElement('div');
      track.className = 'pr-week-track';
      const zero = document.createElement('span');
      zero.className = 'pr-week-zero';
      track.append(zero);
      const bar = document.createElement('span');
      bar.className = 'pr-week-bar ' + (v < -0.0001 ? 'down' : 'up');
      const h = Math.round((Math.abs(v) / maxAbs) * 40);
      if (Math.abs(v) > 0.0001 && h > 0) bar.style.height = Math.max(2, h) + 'px';
      else { bar.style.height = '2px'; bar.style.opacity = '0.3'; }
      track.append(bar);
      const lab = document.createElement('span');
      lab.className = 'pr-week-lab';
      lab.textContent = faNum(i);
      col.append(val, track, lab);
      weeklyEl.append(col);
    }
  }

  function weeklyGoalBuckets() {
    const days = new Set(listPracticeDays());
    const now = new Date();
    const todayNum = Math.round(Date.UTC(now.getFullYear(), now.getMonth() + 1, now.getDate()) / 86400000);
    const col = (now.getDay() + 1) % 7;
    const currentWeekStart = todayNum - col;
    const counts = new Array(8).fill(0);
    for (const key of days) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
      if (!m) continue;
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      const num = Math.round(Date.UTC(y, mo - 1, d) / 86400000);
      const wcol = (new Date(num * 86400000).getUTCDay() + 1) % 7;
      const weekStart = num - wcol;
      const weeksAgo = Math.round((currentWeekStart - weekStart) / 7);
      if (weeksAgo >= 0 && weeksAgo < counts.length) counts[weeksAgo] += 1;
    }
    return counts;
  }

  function renderGoalWeeks() {
    if (!goalBarsEl) return;
    const goal = currentWeeklyGoal();
    const counts = weeklyGoalBuckets();
    goalBarsEl.textContent = '';
    for (let weeksAgo = counts.length - 1; weeksAgo >= 0; weeksAgo--) {
      const count = Math.max(0, counts[weeksAgo] || 0);
      const met = count >= goal;
      const col = document.createElement('div');
      col.className = 'pr-goal-col';
      col.title = (weeksAgo === 0 ? 'این هفته' : faNum(weeksAgo) + ' هفتهٔ پیش') +
        ': ' + faNum(count) + ' روز تمرین';
      const val = document.createElement('span');
      val.className = 'pr-goal-val' + (met ? ' met' : '');
      val.textContent = faNum(count);
      const track = document.createElement('div');
      track.className = 'pr-goal-track';
      const bar = document.createElement('span');
      bar.className = 'pr-goal-bar' + (met ? ' met' : '') + (count === 0 ? ' empty' : '');
      if (count > 0) bar.style.height = Math.min(100, Math.round((Math.min(7, count) / 7) * 100)) + '%';
      else bar.style.height = '2px';
      const line = document.createElement('span');
      line.className = 'pr-goal-line';
      line.style.bottom = ((goal / 7) * 100) + '%';
      track.append(bar, line);
      const lab = document.createElement('span');
      lab.className = 'pr-goal-lab';
      lab.textContent = faNum(weeksAgo);
      col.append(val, track, lab);
      goalBarsEl.append(col);
    }
    if (goalHintEl) {
      goalHintEl.textContent = 'خط هدف: ' + faNum(goal) + ' روز در هفته · ۰ یعنی این هفته';
    }
  }

  function drawCelebration(ctx, w, h, t, accent, gold) {
    const grow = 1 - Math.pow(1 - clamp(t * 1.15, 0, 1), 3);
    const fade = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85);
    const cx = w / 2;
    const cy = h * 0.42;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.5);
    g.addColorStop(0, rgbaCss(gold, 0.32 * fade));
    g.addColorStop(0.5, rgbaCss(accent, 0.14 * fade));
    g.addColorStop(1, rgbaCss(accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(w, h) * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 16 + 78 * grow, 0, Math.PI * 2);
    ctx.lineWidth = 0.5 + 2 * fade;
    ctx.strokeStyle = rgbaCss(gold, 0.75 * fade);
    ctx.stroke();
    const rays = 12;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + t * 1.4;
      const r0 = 22 + 28 * grow;
      const r1 = r0 + (10 + 14 * (i % 3)) * fade;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgbaCss(i % 2 ? gold : accent, 0.7 * fade);
      ctx.stroke();
    }
    for (let i = 0; i < 18; i++) {
      const a = i * 2.399963229728653 + t * 0.7;
      const rad = 18 + ((i * 7.3) % 60) + 70 * grow;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad * 0.7;
      const size = 1.2 + (i % 3) * 0.8;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fillStyle = rgbaCss(i % 2 ? gold : accent, (0.55 + 0.35 * fade) * fade);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawChart(celebT) {
    if (!chartCanvas) return;
    const cw = chartCanvas.clientWidth;
    const ch = chartCanvas.clientHeight;
    if (!cw || !ch) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const tw = Math.max(1, Math.round(cw * ratio));
    const th = Math.max(1, Math.round(ch * ratio));
    if (chartCanvas.width !== tw || chartCanvas.height !== th) {
      chartCanvas.width = tw;
      chartCanvas.height = th;
    }
    const ctx = chartCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const points = listRankHistory();
    if (emptyEl) emptyEl.classList.toggle('hidden', points.length > 0);
    const accent = themeRgb('--th-accent', [255, 198, 120]);
    const ink = themeRgb('--th-ink', [244, 236, 221]);
    const padL = 30, padR = 12, padT = 14, padB = 16;
    const plotW = Math.max(10, cw - padL - padR);
    const plotH = Math.max(10, ch - padT - padB);
    const yFor = (r) => padT + plotH * (1 - clamp(Number(r) || 0, 0, 10) / 10);

    ctx.font = '600 10px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const gv of [0, 5, 10]) {
      const y = yFor(gv);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cw - padR, y);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgbaCss(ink, gv === 0 ? 0.22 : 0.1);
      ctx.stroke();
      ctx.fillStyle = rgbaCss(ink, 0.48);
      ctx.fillText(faNum(gv), padL - 5, y);
    }
    if (!points.length) return;

    const t0 = Number(points[0].t) || 0;
    const t1 = Number(points[points.length - 1].t) || t0;
    const xFor = (t) => {
      if (t1 === t0) return padL + plotW / 2;
      return padL + ((Number(t) - t0) / (t1 - t0)) * plotW;
    };

    if (points.length > 1) {
      const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
      grad.addColorStop(0, rgbaCss(accent, 0.28));
      grad.addColorStop(1, rgbaCss(accent, 0));
      ctx.beginPath();
      ctx.moveTo(xFor(points[0].t), yFor(points[0].avg));
      for (const p of points) ctx.lineTo(xFor(p.t), yFor(p.avg));
      ctx.lineTo(xFor(points[points.length - 1].t), padT + plotH);
      ctx.lineTo(xFor(points[0].t), padT + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(xFor(points[0].t), yFor(points[0].avg));
      for (let i = 1; i < points.length; i++) ctx.lineTo(xFor(points[i].t), yFor(points[i].avg));
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgbaCss(accent, 0.95);
      ctx.stroke();
    }

    const step = Math.max(1, Math.ceil(points.length / 80));
    for (let i = 0; i < points.length; i++) {
      if (i !== points.length - 1 && i % step !== 0) continue;
      const p = points[i];
      const col = rankColor(Number(p.avg) || 0);
      ctx.beginPath();
      ctx.arc(xFor(p.t), yFor(p.avg), i === points.length - 1 ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = rgbaCss(col, 0.95);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = rgbaCss(ink, 0.4);
      ctx.stroke();
    }

    if (celebT !== undefined) drawCelebration(ctx, cw, ch, celebT, accent, rankColor(10));
  }

  function stopCelebration() {
    if (celebration) cancelAnimationFrame(celebration.raf);
    celebration = null;
    if (chartCard) chartCard.classList.remove('celebrating');
  }

  function startCelebration() {
    if (!active || !chartCanvas) return;
    stopCelebration();
    const t0 = performance.now();
    if (chartCard) chartCard.classList.add('celebrating');
    const step = (ts) => {
      const t = (ts - t0) / 2300;
      if (t >= 1) {
        celebration = null;
        if (chartCard) chartCard.classList.remove('celebrating');
        drawChart();
        return;
      }
      drawChart(t);
      celebration = { raf: requestAnimationFrame(step) };
    };
    celebration = { raf: requestAnimationFrame(step) };
  }

  // ---------- shared card / SVG helpers ----------

  function analysisCard(title, opts = {}) {
    const card = document.createElement('section');
    card.className = 'pr-analysis-card' + (opts.wide ? ' pr-card-wide' : '') + (opts.className ? ' ' + opts.className : '');
    const head = document.createElement('div');
    head.className = 'pr-card-head';
    head.textContent = title;
    card.append(head);
    return card;
  }

  function emptyNote(text) {
    const p = document.createElement('p');
    p.className = 'pr-soft-empty';
    p.textContent = text;
    return p;
  }

  function chartBlock(donut, legend, extra) {
    const wrap = document.createElement('div');
    wrap.className = 'pr-chart-block';
    wrap.append(donut);
    const side = document.createElement('div');
    side.className = 'pr-chart-side';
    if (legend) side.append(legend);
    if (extra) side.append(extra);
    wrap.append(side);
    return wrap;
  }

  // ---------- overall analysis ----------

  function buildMoodAnalysisCard() {
    const card = analysisCard('روند حال روز', { wide: true, className: 'pr-mood-analysis' });
    const series = buildMoodSeries(30);
    const stats = moodStats(series);
    const hasAny = series.some((p) => p.value != null);

    if (hasAny) {
      const svg = createSvgEl('svg', {
        viewBox: '0 0 640 220',
        class: 'pr-mood-svg',
        role: 'img',
        'aria-label': 'نمودار حال روز سی روز اخیر',
      });
      const W = 640, H = 220;
      const padL = 38, padR = 14, padT = 14, padB = 30;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const n = series.length;
      const xFor = (i) => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
      const yFor = (v) => padT + plotH * (1 - clamp((Number(v) - 1) / 9, 0, 1));
      for (const gv of [1, 5, 10]) {
        const y = yFor(gv);
        svg.append(createSvgEl('line', {
          x1: padL, y1: y, x2: W - padR, y2: y, class: 'pr-svg-grid',
        }));
        const lab = createSvgEl('text', { x: padL - 8, y: y + 3, class: 'pr-svg-axis', 'text-anchor': 'end' });
        lab.textContent = faNum(gv);
        svg.append(lab);
      }
      let prev = null;
      for (let i = 0; i < series.length; i++) {
        const p = series[i];
        if (p.value == null) { prev = null; continue; }
        const x = xFor(i);
        const y = yFor(p.value);
        if (prev) {
          const cls = (p.carried || prev.carried) ? 'pr-mood-line carried' : 'pr-mood-line recorded';
          svg.append(createSvgEl('line', {
            x1: prev.x, y1: prev.y, x2: x, y2: y, class: cls,
          }));
        }
        const dotCls = 'pr-mood-dot ' + (p.carried ? 'carried' : 'recorded');
        const dot = createSvgEl('circle', { cx: x, cy: y, r: p.carried ? 3 : 3.6, class: dotCls });
        const title = createSvgEl('title');
        title.textContent = jalaliDayLabel(p.day) + ': ' +
          (p.recorded ? 'نمرهٔ ' + moodScoreLabel(p.score) : 'بدون ثبت؛ ادامهٔ نمرهٔ ' + moodScoreLabel(p.value));
        dot.append(title);
        svg.append(dot);
        prev = { x, y, carried: p.carried };
      }
      const labelIdx = [0, Math.floor((n - 1) / 2), n - 1];
      labelIdx.forEach((i, order) => {
        const p = series[i];
        if (!p) return;
        const isFirst = order === 0;
        const isLast = order === labelIdx.length - 1 && n > 1;
        const anchor = n === 1 ? 'middle' : (isFirst ? 'start' : (isLast ? 'end' : 'middle'));
        const lab = createSvgEl('text', { x: xFor(i), y: H - 8, class: 'pr-svg-axis', 'text-anchor': anchor });
        lab.textContent = jalaliDayLabel(p.day);
        svg.append(lab);
      });
      const chartWrap = document.createElement('div');
      chartWrap.className = 'pr-mood-chart-wrap';
      chartWrap.append(svg);
      card.append(chartWrap);
    } else {
      card.append(emptyNote('هنوز حال روزی ثبت نشده؛ عدد ۱ تا ۱۰ بالای همین صفحه را بزن تا نمودار شکل بگیرد.'));
    }

    const statsRow = document.createElement('div');
    statsRow.className = 'pr-mood-stats';
    const stat = (label, value, cls) => {
      const box = document.createElement('div');
      box.className = 'pr-mood-stat' + (cls ? ' ' + cls : '');
      const v = document.createElement('span');
      v.className = 'pr-mood-stat-val';
      v.textContent = value;
      const l = document.createElement('span');
      l.className = 'pr-mood-stat-label';
      l.textContent = label;
      box.append(v, l);
      return box;
    };
    statsRow.append(
      stat('میانگین ۳۰ روز', stats.avg == null ? '—' : faDecimal(stats.avg, 1) + ' از ۱۰'),
      stat('میانگین ۷ روز اخیر', stats.avgLast == null ? '—' : faDecimal(stats.avgLast, 1) + ' از ۱۰')
    );
    let trendText = 'برای مقایسهٔ روند به دادهٔ بیشتری نیاز است';
    let trendCls = '';
    if (stats.trend === 'up') { trendText = 'بالاتر از هفتهٔ قبل ' + formatSigned(stats.delta, 1); trendCls = ' up'; }
    else if (stats.trend === 'down') { trendText = 'پایین‌تر از هفتهٔ قبل ' + formatSigned(stats.delta, 1); trendCls = ' down'; }
    else if (stats.trend === 'flat') { trendText = 'همانند هفتهٔ قبل'; trendCls = ' flat'; }
    statsRow.append(stat('روند هفتگی', trendText, 'trend' + trendCls));
    card.append(statsRow);

    const note = document.createElement('p');
    note.className = 'pr-soft-note';
    note.textContent = 'خط‌چین و نقطهٔ توخالی یعنی آن روز نمره ثبت نشده و نمرهٔ روز قبل ادامه داده شده؛ نمره‌های ذخیره‌شده تغییری نمی‌کنند.';
    card.append(note);
    return card;
  }

  function strongestAndNeedsAttention(activeBeliefs) {
    if (!activeBeliefs.length) return { strongest: null, weakest: null };
    let strongest = null, weakest = null;
    for (const b of activeBeliefs) {
      const info = lightsMap.get(b.id);
      const rank = info ? info.rank : 0;
      if (!strongest || rank > strongest.rank) strongest = { belief: b, rank };
      if (!weakest || rank < weakest.rank) weakest = { belief: b, rank };
    }
    return { strongest, weakest };
  }

  function bestGrowthThisWeek(activeBeliefs) {
    const today = todayDayKey();
    const start = addDaysToKey(today, -7);
    let best = null;
    for (const b of activeBeliefs) {
      const pts = listBeliefHistoryFor(b.id).filter((p) => p.day >= start && p.day <= today);
      if (pts.length < 2) continue;
      const delta = pts[pts.length - 1].rank - pts[0].rank;
      if (!best || delta > best.delta) best = { belief: b, delta, from: pts[0].rank, to: pts[pts.length - 1].rank };
    }
    return best;
  }

  function insightCard(kicker, valueText, detailText, belief, accentClass) {
    const card = document.createElement('div');
    card.className = 'pr-insight' + (accentClass ? ' ' + accentClass : '');
    const k = document.createElement('div');
    k.className = 'pr-insight-kicker';
    k.textContent = kicker;
    const v = document.createElement('div');
    v.className = 'pr-insight-title';
    v.textContent = valueText;
    const d = document.createElement('div');
    d.className = 'pr-insight-detail';
    d.textContent = detailText;
    card.append(k, v, d);
    if (belief && onOpenBelief) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn small pr-insight-btn';
      btn.textContent = 'رفتن به دنیای عمل';
      btn.addEventListener('click', () => onOpenBelief(belief.id));
      card.append(btn);
    }
    return card;
  }

  function renderOverallAnalysis() {
    if (!analysisEl) return;
    analysisEl.textContent = '';
    analysisEl.append(buildMoodAnalysisCard());

    const activeBeliefs = listActiveBeliefs();
    let sumReasons = 0, sumActions = 0, sumRank = 0;
    let doneTasks = 0, totalTasks = 0;
    for (const b of activeBeliefs) {
      const info = lightsMap.get(b.id) || {};
      const rr = clamp(Number(info.reasonsRank) || 0, 0, 8);
      const ap = clamp(Number(info.actionPart) || 0, 0, 2);
      sumReasons += rr;
      sumActions += ap;
      sumRank += clamp(Number(info.rank) || 0, 0, 10);
      doneTasks += Math.max(0, Number(info.done) || 0);
      totalTasks += Math.max(0, Number(info.total) || 0);
    }
    const n = activeBeliefs.length;
    const avgReasons = n ? sumReasons / n : 0;
    const avgActions = n ? sumActions / n : 0;
    const avgRank = n ? sumRank / n : 0;

    const donutGrid = document.createElement('div');
    donutGrid.className = 'pr-donut-grid';

    // 1) composition of light
    const compCard = analysisCard('ترکیب نور');
    if (!n) compCard.append(emptyNote('هنوز باور فعالی نداری؛ با ساختن باور و افزودن دلیل، این نمودار پر می‌شود.'));
    else {
      const donut = createDonut({
        segments: [
          { value: avgReasons, color: 'rgb(var(--th-reason))' },
          { value: avgActions, color: 'rgb(var(--th-task))' },
          { value: Math.max(0, 10 - avgRank), color: 'rgba(var(--th-ink), 0.14)' },
        ],
        size: 138,
        thickness: 13,
        centerTitle: faDecimal(avgRank, 1),
        centerSub: 'میانگین نور از ۱۰',
        ariaLabel: 'میانگین ترکیب نور باورها',
      });
      const legend = createLegend([
        { label: 'دلایل (تا ۸)', value: faDecimal(avgReasons, 1), color: 'rgb(var(--th-reason))' },
        { label: 'دنیای عمل (تا ۲)', value: faDecimal(avgActions, 1), color: 'rgb(var(--th-task))' },
        { label: 'ظرفیت باقی‌مانده', value: faDecimal(Math.max(0, 10 - avgRank), 1), color: 'rgba(var(--th-ink), 0.2)' },
      ]);
      compCard.append(chartBlock(donut, legend));
    }
    donutGrid.append(compCard);

    // 2) beliefs by light band
    const bandCard = analysisCard('وضعیت باورها');
    if (!n) bandCard.append(emptyNote('هنوز باور فعالی نداری.'));
    else {
      const bands = [
        { label: 'کم‌نور (۰ تا زیر ۴)', test: (r) => r < 4, color: rankColor(1) },
        { label: 'متوسط (۴ تا زیر ۷)', test: (r) => r >= 4 && r < 7, color: rankColor(5) },
        { label: 'روشن (۷ تا زیر ۹)', test: (r) => r >= 7 && r < 9, color: rankColor(8) },
        { label: 'کامل (۹ تا ۱۰)', test: (r) => r >= 9, color: rankColor(10) },
      ];
      const counts = bands.map((band) => {
        const c = activeBeliefs.filter((b) => {
          const info = lightsMap.get(b.id);
          return band.test(info ? info.rank : 0);
        }).length;
        return c;
      });
      const donut = createDonut({
        segments: bands.map((band, i) => ({ value: counts[i], color: rgbText(band.color) })),
        size: 138,
        thickness: 13,
        centerTitle: faNum(n),
        centerSub: 'باور فعال',
        ariaLabel: 'وضعیت باورها بر اساس نور',
      });
      const legend = createLegend(bands.map((band, i) => ({
        label: band.label,
        value: faNum(counts[i]) + ' باور',
        color: rgbText(band.color),
      })));
      bandCard.append(chartBlock(donut, legend));
    }
    donutGrid.append(bandCard);

    // 3) action tasks
    const taskCard = analysisCard('دنیای عمل');
    if (!totalTasks) taskCard.append(emptyNote('هنوز کاری برای باورهای فعالت نساخته‌ای.'));
    else {
      const pct = (doneTasks / totalTasks) * 100;
      const donut = createDonut({
        segments: [
          { value: doneTasks, color: 'rgb(var(--th-task))' },
          { value: Math.max(0, totalTasks - doneTasks), color: 'rgba(var(--th-ink), 0.14)' },
        ],
        size: 138,
        thickness: 13,
        centerTitle: faDecimal(pct, 0) + '٪',
        centerSub: 'انجام‌شده',
        ariaLabel: 'درصد کارهای انجام‌شده',
      });
      const legend = createLegend([
        { label: 'انجام‌شده', value: faNum(doneTasks) + ' کار', color: 'rgb(var(--th-task))' },
        { label: 'باقی‌مانده', value: faNum(Math.max(0, totalTasks - doneTasks)) + ' کار', color: 'rgba(var(--th-ink), 0.2)' },
      ]);
      taskCard.append(chartBlock(donut, legend));
    }
    donutGrid.append(taskCard);
    analysisEl.append(donutGrid);

    // insights
    const insightGrid = document.createElement('div');
    insightGrid.className = 'pr-insight-grid';
    const { strongest, weakest } = strongestAndNeedsAttention(activeBeliefs);
    if (strongest) {
      insightGrid.append(insightCard(
        'پرنورترین باور',
        strongest.belief.text || 'بی‌نام',
        rankLabel(strongest.rank),
        strongest.belief,
        'strong'
      ));
    } else {
      insightGrid.append(insightCard('پرنورترین باور', 'هنوز باوری نیست', 'اولین باورت را بساز.', null, 'strong'));
    }
    if (weakest) {
      insightGrid.append(insightCard(
        'باور نیازمند توجه',
        weakest.belief.text || 'بی‌نام',
        rankLabel(weakest.rank) + ' — یک دلیل تازه یا یک کار کوچک نورش را بیشتر می‌کند.',
        weakest.belief,
        'attention'
      ));
    } else {
      insightGrid.append(insightCard('باور نیازمند توجه', 'هنوز باوری نیست', 'با ساختن باور، اینجا پیشنهاد می‌شود.', null, 'attention'));
    }
    const growth = bestGrowthThisWeek(activeBeliefs);
    if (growth && growth.delta > 0.05) {
      insightGrid.append(insightCard(
        'بیشترین رشد هفتهٔ اخیر',
        growth.belief.text || 'بی‌نام',
        formatSigned(growth.delta, 1) + ' نمره در این هفته (' + faDecimal(growth.from, 1) + ' به ' + faDecimal(growth.to, 1) + ')',
        growth.belief,
        'growth'
      ));
    } else {
      insightGrid.append(insightCard(
        'بیشترین رشد هفتهٔ اخیر',
        'هنوز رشدی ثبت نشده',
        'از امروز تاریخچهٔ روزانهٔ باورها ثبت می‌شود؛ با چند روز تمرین، رشد این هفته اینجا دیده می‌شود.',
        null,
        'growth'
      ));
    }
    analysisEl.append(insightGrid);
  }

  // ---------- per-belief view ----------

  function fillBeliefSelect(activeBeliefs) {
    if (!beliefSelect) return null;
    const prev = selectedBeliefId;
    beliefSelect.textContent = '';
    for (const b of activeBeliefs) {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.text || 'بی‌نام';
      if (b.id === prev) opt.selected = true;
      beliefSelect.append(opt);
    }
    if (prev && activeBeliefs.some((b) => b.id === prev)) {
      selectedBeliefId = prev;
      beliefSelect.value = prev;
    } else if (activeBeliefs.length) {
      selectedBeliefId = activeBeliefs[0].id;
      beliefSelect.value = selectedBeliefId;
    } else {
      selectedBeliefId = '';
    }
    beliefSelect.disabled = !activeBeliefs.length;
    return activeBeliefs.find((b) => b.id === selectedBeliefId) || null;
  }

  function buildBeliefHistorySvg(points) {
    const W = 640, H = 200;
    const padL = 34, padR = 14, padT = 14, padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'pr-belief-svg',
      role: 'img',
      'aria-label': 'نمودار روند روزانهٔ نور این باور',
    });
    const n = points.length;
    const dayNumber = (day) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
      if (!m) return null;
      return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
    };
    const dayNums = points.map((p) => dayNumber(p.day));
    const validDays = dayNums.filter((x) => x != null);
    const minDay = validDays.length ? Math.min(...validDays) : 0;
    const maxDay = validDays.length ? Math.max(...validDays) : 0;
    const spanDays = maxDay - minDay;
    const xFor = (i) => {
      const dn = dayNums[i];
      if (dn == null || spanDays <= 0) return padL + plotW / 2;
      return padL + ((dn - minDay) / spanDays) * plotW;
    };
    const yFor = (v) => padT + plotH * (1 - clamp(Number(v) / 10, 0, 1));
    for (const gv of [0, 5, 10]) {
      const y = yFor(gv);
      svg.append(createSvgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, class: 'pr-svg-grid' }));
      const lab = createSvgEl('text', { x: padL - 8, y: y + 3, class: 'pr-svg-axis', 'text-anchor': 'end' });
      lab.textContent = faNum(gv);
      svg.append(lab);
    }
    if (n > 1) {
      const d = points.map((p, i) => (i ? 'L' : 'M') + xFor(i).toFixed(1) + ' ' + yFor(p.rank).toFixed(1)).join(' ');
      svg.append(createSvgEl('path', { d, class: 'pr-belief-line' }));
    }
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const col = rankColor(p.rank);
      const dot = createSvgEl('circle', {
        cx: xFor(i), cy: yFor(p.rank), r: i === n - 1 ? 4 : 2.8,
        fill: rgbText(col), class: 'pr-belief-dot',
      });
      const title = createSvgEl('title');
      title.textContent = jalaliDayLabel(p.day) + ': ' + rankLabel(p.rank);
      dot.append(title);
      svg.append(dot);
    }
    const labels = n === 1 ? [0] : [0, n - 1];
    labels.forEach((i, order) => {
      const anchor = n === 1 ? 'middle' : (order === 0 ? 'start' : 'end');
      const lab = createSvgEl('text', {
        x: xFor(i), y: H - 8, class: 'pr-svg-axis',
        'text-anchor': anchor,
      });
      lab.textContent = jalaliDayLabel(points[i].day);
      svg.append(lab);
    });
    return svg;
  }

  function renderBeliefView() {
    if (!beliefBody) return;
    const activeBeliefs = listActiveBeliefs();
    const belief = fillBeliefSelect(activeBeliefs);
    beliefBody.textContent = '';
    if (!belief) {
      beliefBody.append(emptyNote('هنوز باور فعالی نداری؛ بعد از ساختن باور، پیشرفت همان باور را اینجا می‌بینی.'));
      return;
    }
    const info = lightsMap.get(belief.id) || {
      rank: 0, reasonsRank: 0, actionPart: 0, done: 0, total: 0, weights: new Map(),
    };
    const rank = clamp(Number(info.rank) || 0, 0, 10);
    const reasonsRank = clamp(Number(info.reasonsRank) || 0, 0, 8);
    const actionPart = clamp(Number(info.actionPart) || 0, 0, 2);
    const done = Math.max(0, Number(info.done) || 0);
    const total = Math.max(0, Number(info.total) || 0);
    const col = rankColor(rank);

    const headCard = analysisCard('نور این باور', { wide: true, className: 'pr-belief-hero' });
    const headText = document.createElement('div');
    headText.className = 'pr-belief-name';
    headText.textContent = belief.text || 'بی‌نام';
    headCard.append(headText);
    const heroWrap = document.createElement('div');
    heroWrap.className = 'pr-chart-block';
    const rankDonut = createDonut({
      segments: [{ value: rank, color: rgbText(col) }],
      size: 168,
      thickness: 15,
      centerTitle: faDecimal(rank, 1),
      centerSub: 'از ۱۰',
      ariaLabel: 'نمرهٔ نور این باور ' + rankLabel(rank),
      max: 10,
    });
    const titleEl = rankDonut.querySelector('.donut-title');
    if (titleEl) animateNumber(titleEl, 0, rank, { digits: 1, duration: 750 });
    const heroSide = document.createElement('div');
    heroSide.className = 'pr-chart-side';
    const rankP = document.createElement('div');
    rankP.className = 'pr-belief-rankline';
    rankP.textContent = rankLabel(rank);
    rankP.style.color = rgbText(col);
    const counts = document.createElement('div');
    counts.className = 'pr-belief-counts';
    const reasonCount = info.weights instanceof Map ? info.weights.size : 0;
    counts.textContent = faNum(reasonCount) + ' دلیل · ' +
      (total ? faNum(done) + ' از ' + faNum(total) + ' کار انجام‌شده' : 'بدون کار در دنیای عمل');
    const heroHint = document.createElement('p');
    heroHint.className = 'pr-soft-note';
    heroHint.textContent = 'نمرهٔ هر باور از دلایل (تا ۸) و کارهای انجام‌شده (تا ۲) ساخته می‌شود.';
    heroSide.append(rankP, counts, heroHint);
    heroWrap.append(rankDonut, heroSide);
    headCard.append(heroWrap);
    beliefBody.append(headCard);

    const grid = document.createElement('div');
    grid.className = 'pr-donut-grid';

    const compCard = analysisCard('ترکیب نور این باور');
    const compDonut = createDonut({
      segments: [
        { value: reasonsRank, color: 'rgb(var(--th-reason))' },
        { value: actionPart, color: 'rgb(var(--th-task))' },
        { value: Math.max(0, 10 - rank), color: 'rgba(var(--th-ink), 0.14)' },
      ],
      size: 132,
      thickness: 12,
      centerTitle: faDecimal(rank, 1),
      centerSub: 'از ۱۰',
      ariaLabel: 'ترکیب نور این باور از دلایل و عمل',
    });
    compCard.append(chartBlock(compDonut, createLegend([
      { label: 'دلایل (تا ۸)', value: faDecimal(reasonsRank, 1), color: 'rgb(var(--th-reason))' },
      { label: 'دنیای عمل (تا ۲)', value: faDecimal(actionPart, 1), color: 'rgb(var(--th-task))' },
      { label: 'ظرفیت باقی‌مانده', value: faDecimal(Math.max(0, 10 - rank), 1), color: 'rgba(var(--th-ink), 0.2)' },
    ])));
    grid.append(compCard);

    const taskCard = analysisCard('کارهای این باور');
    if (!total) taskCard.append(emptyNote('برای این باور هنوز کاری در دنیای عمل نساخته‌ای.'));
    else {
      const pct = (done / total) * 100;
      const taskDonut = createDonut({
        segments: [
          { value: done, color: 'rgb(var(--th-task))' },
          { value: Math.max(0, total - done), color: 'rgba(var(--th-ink), 0.14)' },
        ],
        size: 132,
        thickness: 12,
        centerTitle: faDecimal(pct, 0) + '٪',
        centerSub: 'انجام‌شده',
        ariaLabel: 'درصد کارهای انجام‌شدهٔ این باور',
      });
      taskCard.append(chartBlock(taskDonut, createLegend([
        { label: 'انجام‌شده', value: faNum(done) + ' کار', color: 'rgb(var(--th-task))' },
        { label: 'باقی‌مانده', value: faNum(Math.max(0, total - done)) + ' کار', color: 'rgba(var(--th-ink), 0.2)' },
      ])));
    }
    grid.append(taskCard);
    beliefBody.append(grid);

    const historyCard = analysisCard('روند روزانهٔ این باور', { wide: true });
    const points = listBeliefHistoryFor(belief.id);
    if (!points.length) {
      historyCard.append(emptyNote('هنوز نقطه‌ای برای این باور ثبت نشده؛ از امروز به بعد روزانه ثبت می‌شود.'));
    } else {
      const chartWrap = document.createElement('div');
      chartWrap.className = 'pr-belief-chart-wrap';
      chartWrap.append(buildBeliefHistorySvg(points));
      historyCard.append(chartWrap);
      const first = points[0];
      const last = points[points.length - 1];
      const delta = last.rank - first.rank;
      const deltaRow = document.createElement('div');
      deltaRow.className = 'pr-belief-history-stats';
      const fromP = document.createElement('span');
      fromP.textContent = 'از ' + jalaliDayLabel(first.day) + ' تا امروز';
      const deltaP = document.createElement('span');
      deltaP.className = 'pr-history-delta' + (delta > 0.05 ? ' up' : delta < -0.05 ? ' down' : '');
      deltaP.textContent = 'تغییر: ' + formatSigned(delta, 1);
      deltaRow.append(fromP, deltaP);
      historyCard.append(deltaRow);
      if (points.length === 1) {
        const msg = document.createElement('p');
        msg.className = 'pr-soft-note';
        msg.textContent = 'از امروز ثبت می‌شود؛ فردا روند دیده می‌شود.';
        historyCard.append(msg);
      }
    }
    beliefBody.append(historyCard);
    void prefersReducedMotion;
  }

  // ---------- views & render ----------

  function renderMood() {
    if (!moodHost) return;
    moodHost.textContent = '';
    moodHost.append(createMoodCard({ onChange: () => { if (active) render(); } }));
  }

  function renderViewSwitch() {
    for (const b of viewBtns) {
      const on = b.dataset.prView === currentView;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function render() {
    if (!active) return;
    renderViewSwitch();
    renderMood();
    if (currentView === 'belief') {
      if (viewOverall) viewOverall.classList.add('hidden');
      if (viewBelief) viewBelief.classList.remove('hidden');
      renderBeliefView();
      return;
    }
    if (viewOverall) viewOverall.classList.remove('hidden');
    if (viewBelief) viewBelief.classList.add('hidden');
    updateStats();
    renderWeekly();
    renderGoalWeeks();
    drawChart();
    renderOverallAnalysis();
    if (pendingCelebrate) {
      pendingCelebrate = false;
      startCelebration();
    }
  }

  for (const b of viewBtns) {
    b.addEventListener('click', () => {
      const v = b.dataset.prView === 'belief' ? 'belief' : 'overall';
      if (v === currentView) return;
      currentView = v;
      render();
    });
  }
  if (beliefSelect) {
    beliefSelect.addEventListener('change', () => {
      selectedBeliefId = beliefSelect.value;
      renderBeliefView();
    });
  }

  window.addEventListener('resize', () => { if (active) render(); });

  return {
    setLights(map) {
      applyLights(map);
    },
    activate() {
      active = true;
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      render();
    },
    deactivate() {
      active = false;
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
      stopCelebration();
    },
    refresh() {
      if (active) render();
    },
  };
}
