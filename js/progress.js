// Belief Light — the «پیشرفت» page: a line chart of the beliefs' rank over time,
// weekly growth columns, totals and a small light celebration at 10 of 10.

import {
  getDoc, listBeliefs, listRankHistory, listPracticeDays, rankColor, faNum,
} from './store.js';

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

export function createProgress({ getWeeklyGoal } = {}) {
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

  let lightsMap = new Map();
  let active = false;
  let prevTen = null;
  let pendingCelebrate = false;
  let celebration = null;

  function currentWeeklyGoal() {
    const raw = getWeeklyGoal ? Number(getWeeklyGoal()) : 5;
    return Math.max(1, Math.min(7, Math.round(Number.isFinite(raw) ? raw : 5)));
  }

  function applyLights(map) {
    lightsMap = map || new Map();
    const ten = new Set();
    for (const [id, info] of lightsMap) {
      if (info && Math.round(info.rank) >= 10) ten.add(id);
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
    let reasons = 0, tasks = 0, done = 0;
    for (const r of Object.values(doc.reasons)) if (!r.deleted) reasons++;
    for (const t of Object.values(doc.tasks)) {
      if (t.deleted) continue;
      tasks++;
      if (t.done) done++;
    }
    if (statBeliefs) statBeliefs.textContent = faNum(listBeliefs().length);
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
      if (Math.abs(v) > 0.0001 && h > 0) {
        bar.style.height = Math.max(2, h) + 'px';
      } else {
        bar.style.height = '2px';
        bar.style.opacity = '0.3';
      }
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

  function render() {
    if (!active) return;
    updateStats();
    renderWeekly();
    renderGoalWeeks();
    drawChart();
    if (pendingCelebrate) {
      pendingCelebrate = false;
      startCelebration();
    }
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
