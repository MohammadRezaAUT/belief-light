// Belief Light — the «سفر نور» replay: plays the rank history from the first
// point to today on a full-screen dark stage, with a short celebration
// whenever a belief reaches 10 of 10.

import { listRankHistory, rankColor, faNum } from './store.js';
import { J_MONTHS, msToJalaliParts } from './jalali.js';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function rgbaCss(c, a) {
  if (!c) return `rgba(255, 255, 255, ${a})`;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
}

function fmtRank(v) {
  const s = (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return faNum(s).replace('.', '٫');
}

function dateOfPoint(ms) {
  const p = msToJalaliParts(Number(ms) || 0);
  if (!p) return '';
  return faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '') + ' ' + faNum(p.jy);
}

function pointTen(p) {
  if (Number.isFinite(Number(p.ten))) return Number(p.ten);
  return (Number(p.avg) || 0) >= 9.5 ? 1 : 0;
}

const ACCENT = [255, 200, 130];
const INK = [244, 236, 221];

export function createJourney() {
  const root = document.getElementById('journey');
  const chartCanvas = document.getElementById('journey-chart');
  const emptyEl = document.getElementById('journey-empty');
  const dateEl = document.getElementById('journey-date');
  const rankEl = document.getElementById('journey-rank');
  const playBtn = document.getElementById('journey-play');
  const timeline = document.getElementById('journey-timeline');
  const closeBtn = document.getElementById('journey-close');

  let active = false;
  let points = [];
  let progress = 0;
  let playing = false;
  let rafId = 0;
  let lastTs = 0;
  let lastStepIdx = -1;
  let celebration = null;

  function loadPoints() {
    return listRankHistory().filter((p) => Number.isFinite(Number(p.avg)));
  }

  function updateHeadline() {
    if (!points.length) {
      if (dateEl) dateEl.textContent = '—';
      if (rankEl) {
        rankEl.textContent = '—';
        rankEl.style.borderColor = 'rgba(255,255,255,0.18)';
        rankEl.style.background = 'rgba(255,255,255,0.06)';
      }
      return;
    }
    const idx = Math.min(points.length - 1, Math.max(0, Math.floor(progress + 1e-6)));
    const p = points[idx];
    if (dateEl) dateEl.textContent = dateOfPoint(p.t) || '—';
    const avg = Number(p.avg) || 0;
    if (rankEl) {
      rankEl.textContent = 'رتبهٔ ' + fmtRank(avg) + ' از ۱۰';
      const col = rankColor(avg);
      rankEl.style.borderColor = rgbaCss(col, 0.7);
      rankEl.style.background = rgbaCss(col, 0.16);
    }
  }

  function updateSlider() {
    if (!timeline) return;
    if (!points.length) {
      timeline.value = '0';
      timeline.disabled = true;
      return;
    }
    timeline.disabled = false;
    const maxP = points.length - 1;
    const v = maxP > 0 ? Math.round((clamp(progress, 0, maxP) / maxP) * 1000) : 0;
    timeline.value = String(v);
  }

  function updatePlayBtn() {
    if (!playBtn) return;
    playBtn.textContent = playing ? 'توقف' : 'پخش';
    playBtn.disabled = points.length === 0;
    playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
  }

  function startCelebration() {
    celebration = { t0: performance.now() };
    schedule();
  }

  function checkTen(i) {
    const p = points[i];
    if (!p) return;
    const cur = pointTen(p);
    const prev = i > 0 ? pointTen(points[i - 1]) : 0;
    if (cur > prev) startCelebration();
  }

  function drawBurst(ctx, cx, cy, t) {
    const grow = 1 - Math.pow(1 - clamp(t * 1.15, 0, 1), 3);
    const fade = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85);
    const gold = rankColor(10);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 200);
    g.addColorStop(0, rgbaCss(gold, 0.35 * fade));
    g.addColorStop(0.5, rgbaCss(ACCENT, 0.16 * fade));
    g.addColorStop(1, rgbaCss(ACCENT, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 200, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 16 + 120 * grow, 0, Math.PI * 2);
    ctx.lineWidth = 0.5 + 2.5 * fade;
    ctx.strokeStyle = rgbaCss(gold, 0.8 * fade);
    ctx.stroke();
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + t * 1.2;
      const r0 = 20 + 42 * grow;
      const r1 = r0 + (16 + 22 * (i % 3)) * fade;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgbaCss(i % 2 ? gold : ACCENT, 0.75 * fade);
      ctx.stroke();
    }
    for (let i = 0; i < 22; i++) {
      const a = i * 2.399963229728653 + t * 0.6;
      const rad = 26 + ((i * 11.7) % 110) + 80 * grow;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad * 0.78;
      const size = 1.3 + (i % 3) * 0.9;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fillStyle = rgbaCss(i % 2 ? gold : ACCENT, (0.55 + 0.35 * fade) * fade);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawChart() {
    if (!active || !chartCanvas) return;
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

    if (emptyEl) emptyEl.classList.toggle('hidden', points.length > 0);
    const padL = 48, padR = 22, padT = 22, padB = 30;
    const plotW = Math.max(10, cw - padL - padR);
    const plotH = Math.max(10, ch - padT - padB);
    const yFor = (r) => padT + plotH * (1 - clamp(Number(r) || 0, 0, 10) / 10);

    ctx.font = '600 11px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const gv of [0, 2.5, 5, 7.5, 10]) {
      const y = yFor(gv);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cw - padR, y);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgbaCss(INK, gv === 0 ? 0.24 : gv === 5 ? 0.16 : 0.08);
      ctx.stroke();
      if (gv === 0 || gv === 5 || gv === 10) {
        ctx.fillStyle = rgbaCss(INK, 0.45);
        ctx.fillText(faNum(gv), padL - 6, y);
      }
    }
    if (!points.length) return;

    const t0 = Number(points[0].t) || 0;
    const t1 = Number(points[points.length - 1].t) || t0;
    const xFor = (t) => {
      if (t1 === t0) return padL + plotW / 2;
      return padL + clamp(((Number(t) || 0) - t0) / (t1 - t0), 0, 1) * plotW;
    };

    const maxP = points.length - 1;
    const prog = clamp(progress, 0, maxP);
    const idx = Math.min(maxP, Math.floor(prog + 1e-6));
    const frac = maxP > 0 ? prog - idx : 0;
    const drawn = [];
    for (let i = 0; i <= idx && i < points.length; i++) {
      drawn.push({ x: xFor(points[i].t), y: yFor(points[i].avg), avg: Number(points[i].avg) || 0 });
    }
    let curPos = drawn[drawn.length - 1] || null;
    if (maxP > 0 && frac > 0 && idx < maxP) {
      const a = points[idx];
      const b = points[idx + 1];
      const avg = (Number(a.avg) || 0) + ((Number(b.avg) || 0) - (Number(a.avg) || 0)) * frac;
      const tt = (Number(a.t) || 0) + ((Number(b.t) || 0) - (Number(a.t) || 0)) * frac;
      curPos = { x: xFor(tt), y: yFor(avg), avg };
      drawn.push(curPos);
    }

    if (drawn.length > 1) {
      const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
      grad.addColorStop(0, rgbaCss(ACCENT, 0.26));
      grad.addColorStop(1, rgbaCss(ACCENT, 0));
      ctx.beginPath();
      ctx.moveTo(drawn[0].x, yFor(0));
      for (const p of drawn) ctx.lineTo(p.x, p.y);
      ctx.lineTo(drawn[drawn.length - 1].x, yFor(0));
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(drawn[0].x, drawn[0].y);
      for (let i = 1; i < drawn.length; i++) ctx.lineTo(drawn[i].x, drawn[i].y);
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgbaCss(ACCENT, 0.95);
      ctx.shadowColor = rgbaCss(ACCENT, 0.7);
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.restore();
    }

    const step = Math.max(1, Math.ceil(drawn.length / 90));
    for (let i = 0; i < drawn.length; i++) {
      const p = drawn[i];
      const isLast = i === drawn.length - 1;
      if (!isLast && i % step !== 0) continue;
      const col = rankColor(p.avg);
      ctx.beginPath();
      ctx.arc(p.x, p.y, isLast ? 5.5 : 3, 0, Math.PI * 2);
      ctx.fillStyle = rgbaCss(col, 0.96);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = rgbaCss(INK, 0.45);
      ctx.stroke();
    }
    if (curPos) {
      const now = performance.now();
      const pulse = playing ? (Math.sin(now / 170) * 0.5 + 0.5) : 0.5;
      ctx.beginPath();
      ctx.arc(curPos.x, curPos.y, 12 + pulse * 5, 0, Math.PI * 2);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = rgbaCss(ACCENT, 0.25 + pulse * 0.35);
      ctx.stroke();
    }

    if (celebration) {
      const t = (performance.now() - celebration.t0) / 1800;
      if (t < 1 && curPos) drawBurst(ctx, curPos.x, curPos.y, t);
    }
  }

  function schedule() {
    if (rafId || !active) return;
    rafId = requestAnimationFrame(step);
  }

  function step(ts) {
    rafId = 0;
    if (!active) return;
    if (!lastTs) lastTs = ts;
    let dt = ts - lastTs;
    if (dt > 100) dt = 16;
    lastTs = ts;

    if (playing && points.length > 1) {
      const span = points.length - 1;
      const totalDur = Math.max(3500, Math.min(22000, span * 900));
      const speed = span / (totalDur / 1000);
      progress += speed * (dt / 1000);
      if (progress >= span) {
        progress = span;
        playing = false;
        updatePlayBtn();
      }
      const idx = Math.min(points.length - 1, Math.floor(progress + 1e-6));
      if (idx > lastStepIdx) {
        for (let i = Math.max(0, lastStepIdx + 1); i <= idx && i < points.length; i++) checkTen(i);
        lastStepIdx = idx;
      }
      updateHeadline();
      updateSlider();
    }

    if (celebration && (performance.now() - celebration.t0) >= 1800) celebration = null;
    drawChart();
    if (playing || celebration) schedule();
  }

  function setPlaying(on) {
    if (!points.length) on = false;
    if (on) {
      if (points.length <= 1) {
        progress = 0;
        updateHeadline();
        updateSlider();
        if (points.length === 1 && pointTen(points[0]) > 0) startCelebration();
        on = false;
      } else if (progress >= points.length - 1 - 1e-6) {
        progress = 0;
        lastStepIdx = -1;
        celebration = null;
        updateHeadline();
        updateSlider();
      } else {
        lastStepIdx = Math.floor(progress + 1e-6);
      }
    }
    playing = on;
    updatePlayBtn();
    if (playing) {
      lastTs = 0;
      schedule();
    } else if (rafId && !celebration) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    drawChart();
  }

  function open() {
    points = loadPoints();
    active = true;
    playing = false;
    progress = 0;
    lastStepIdx = -1;
    celebration = null;
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    lastTs = 0;
    updateHeadline();
    updateSlider();
    updatePlayBtn();
    drawChart();
  }

  function close() {
    if (!active) return;
    active = false;
    playing = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    celebration = null;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
  }

  if (closeBtn) closeBtn.addEventListener('click', close);
  if (playBtn) playBtn.addEventListener('click', () => setPlaying(!playing));
  if (timeline) {
    timeline.addEventListener('input', () => {
      if (!points.length) return;
      if (playing) {
        playing = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        updatePlayBtn();
      }
      const maxP = points.length - 1;
      progress = maxP > 0 ? (Number(timeline.value) / 1000) * maxP : 0;
      lastStepIdx = Math.floor(progress + 1e-6);
      updateHeadline();
      drawChart();
    });
  }

  window.addEventListener('resize', () => {
    if (active) drawChart();
  });

  return {
    open,
    close,
    isOpen: () => active,
    refresh() {
      if (!active) return;
      if (!playing) {
        points = loadPoints();
        const maxP = Math.max(0, points.length - 1);
        if (progress > maxP) progress = maxP;
        updateHeadline();
        updateSlider();
        updatePlayBtn();
        drawChart();
      }
    },
  };
}
