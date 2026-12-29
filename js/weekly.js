// Belief Light — the weekly review page: the past week's stats, a short chart
// of the light, and a review box that becomes the week's note.

import {
  getDoc, listRankHistory, listNotes, addNote, setNoteTitle, setNoteBody, setNoteCategory,
  faNum, rankColor,
} from './store.js';
import { J_MONTHS, dateToJalaliParts } from './jalali.js';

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

function computeWeek() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const end = new Date();
  return { startMs: start.getTime(), endMs: end.getTime() };
}

function formatRange(startMs, endMs) {
  const a = dateToJalaliParts(new Date(startMs));
  const b = dateToJalaliParts(new Date(endMs));
  if (!a || !b) return '';
  const ma = J_MONTHS[a.jm - 1] || '';
  const mb = J_MONTHS[b.jm - 1] || '';
  if (a.jy === b.jy && a.jm === b.jm) {
    return faNum(a.jd) + ' تا ' + faNum(b.jd) + ' ' + ma + ' ' + faNum(a.jy);
  }
  if (a.jy === b.jy) {
    return faNum(a.jd) + ' ' + ma + ' تا ' + faNum(b.jd) + ' ' + mb + ' ' + faNum(a.jy);
  }
  return faNum(a.jd) + ' ' + ma + ' ' + faNum(a.jy) + ' تا ' +
    faNum(b.jd) + ' ' + mb + ' ' + faNum(b.jy);
}

function formatDelta(v) {
  const abs = Math.abs(v);
  if (abs < 0.05) return '۰';
  const s = (Math.round(abs * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return (v > 0 ? '+' : '−') + faNum(s).replace('.', '٫');
}

function findReviewNote(title) {
  if (!title) return null;
  const notes = listNotes();
  for (const n of notes) {
    if ((n.title || '') === title) return n;
  }
  return null;
}

export function createWeekly({ onToast } = {}) {
  const root = document.getElementById('weekly');
  const rangeEl = document.getElementById('weekly-range');
  const statTasks = document.getElementById('wk-stat-tasks');
  const statReasons = document.getElementById('wk-stat-reasons');
  const statNotes = document.getElementById('wk-stat-notes');
  const statRank = document.getElementById('wk-stat-rank');
  const chartCanvas = document.getElementById('weekly-chart');
  const chartEmpty = document.getElementById('weekly-chart-empty');
  const reviewInput = document.getElementById('weekly-review-input');
  const saveBtn = document.getElementById('weekly-review-save');

  let active = false;
  let currentWeek = null;
  let draftText = '';
  let loadedTitle = '';

  function weekPoints(week) {
    const all = listRankHistory();
    const inWeek = all.filter((p) => {
      const t = Number(p.t) || 0;
      return t >= week.startMs && t <= week.endMs;
    });
    let baseline = null;
    for (const p of all) {
      if ((Number(p.t) || 0) < week.startMs) baseline = p;
    }
    return baseline ? [baseline, ...inWeek] : inWeek;
  }

  function computeStats(week) {
    const doc = getDoc();
    let ticked = 0, reasons = 0, notes = 0;
    for (const t of Object.values(doc.tasks)) {
      if (t.deleted || !t.done) continue;
      const ts = Number(t.updatedAt) || Number(t.createdAt) || 0;
      if (ts >= week.startMs && ts <= week.endMs + 1000) ticked++;
    }
    for (const r of Object.values(doc.reasons)) {
      if (r.deleted) continue;
      const ts = Number(r.createdAt) || 0;
      if (ts >= week.startMs && ts <= week.endMs + 1000) reasons++;
    }
    for (const n of Object.values(doc.notes)) {
      if (n.deleted) continue;
      const ts = Number(n.createdAt) || 0;
      if (ts >= week.startMs && ts <= week.endMs + 1000) notes++;
    }
    const points = listRankHistory();
    let baseline = null;
    let latest = null;
    for (const p of points) {
      const t = Number(p.t) || 0;
      if (t <= week.startMs) baseline = p;
      if (t >= week.startMs && t <= week.endMs) latest = p;
    }
    if (!latest) {
      latest = points.length ? points[points.length - 1] : null;
    }
    if (latest && !baseline) baseline = points.find((p) => (Number(p.t) || 0) >= week.startMs) || latest;
    const delta = baseline && latest ? (Number(latest.avg) || 0) - (Number(baseline.avg) || 0) : 0;
    return { ticked, reasons, notes, delta };
  }

  function drawChart(week) {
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

    const points = weekPoints(week);
    if (chartEmpty) chartEmpty.classList.toggle('hidden', points.length > 0);
    const accent = themeRgb('--th-accent', [255, 198, 120]);
    const ink = themeRgb('--th-ink', [244, 236, 221]);
    const padL = 30, padR = 12, padT = 12, padB = 14;
    const plotW = Math.max(10, cw - padL - padR);
    const plotH = Math.max(10, ch - padT - padB);
    const yFor = (r) => padT + plotH * (1 - clamp(Number(r) || 0, 0, 10) / 10);
    const xFor = (t) => {
      const span = Math.max(1, week.endMs - week.startMs);
      const f = clamp(((Number(t) || 0) - week.startMs) / span, 0, 1);
      return padL + f * plotW;
    };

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
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgbaCss(accent, 0.95);
      ctx.stroke();
    }

    const step = Math.max(1, Math.ceil(points.length / 40));
    for (let i = 0; i < points.length; i++) {
      if (i !== points.length - 1 && i % step !== 0) continue;
      const p = points[i];
      const col = rankColor(Number(p.avg) || 0);
      ctx.beginPath();
      ctx.arc(xFor(p.t), yFor(p.avg), i === points.length - 1 ? 3.8 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = rgbaCss(col, 0.95);
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = rgbaCss(ink, 0.4);
      ctx.stroke();
    }
  }

  function render() {
    if (!active) return;
    const week = computeWeek();
    currentWeek = week;
    const rangeText = formatRange(week.startMs, week.endMs);
    const title = 'بازبینی هفتهٔ ' + rangeText;
    if (rangeEl) rangeEl.textContent = rangeText;
    if (loadedTitle !== title) {
      loadedTitle = title;
      const existing = findReviewNote(title);
      draftText = existing && existing.body ? existing.body : '';
    }
    if (reviewInput && reviewInput.value !== draftText) reviewInput.value = draftText;

    const stats = computeStats(week);
    if (statTasks) statTasks.textContent = faNum(stats.ticked);
    if (statReasons) statReasons.textContent = faNum(stats.reasons);
    if (statNotes) statNotes.textContent = faNum(stats.notes);
    if (statRank) {
      statRank.textContent = formatDelta(stats.delta);
      statRank.classList.toggle('down', stats.delta < -0.01);
    }
    drawChart(week);
  }

  if (reviewInput) {
    reviewInput.addEventListener('input', () => {
      draftText = reviewInput.value;
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      const text = reviewInput ? reviewInput.value : draftText;
      if (!text.trim()) {
        if (onToast) onToast('اول بازبینیت را بنویس');
        try { if (reviewInput) reviewInput.focus(); } catch (err) { /* ignore */ }
        return;
      }
      const week = currentWeek || computeWeek();
      const title = 'بازبینی هفتهٔ ' + formatRange(week.startMs, week.endMs);
      let note = findReviewNote(title);
      if (note) {
        if ((note.body || '') !== text) setNoteBody(note.id, text);
      } else {
        note = addNote();
        if (!note) {
          if (onToast) onToast('ذخیره نشد');
          return;
        }
        setNoteTitle(note.id, title);
        setNoteBody(note.id, text);
        setNoteCategory(note.id, 'روزانه');
      }
      draftText = text;
      if (onToast) onToast('بازبینی در یادداشت هفته ذخیره شد');
      render();
    });
  }

  window.addEventListener('resize', () => {
    if (active && currentWeek) drawChart(currentWeek);
  });

  return {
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
    },
    refresh() {
      if (active) render();
    },
  };
}
