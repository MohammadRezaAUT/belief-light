// Belief Light — the «تقویم تمرین» image export: six recent Jalali months as a
// high-quality PNG card with coloured practice days, goal stars, streak stats
// and the Jalali date.

import { listPracticeLog, rankColor, faNum } from './store.js';
import { J_MONTHS, toJalali, fromJalali, dateToJalaliParts } from './jalali.js';

const W = 1200;
const H = 1680;
const P = 56;
const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const MONTHS_TO_SHOW = 6;
const LEVEL_RANKS = [2.4, 4.8, 7.2, 10];
const LEVEL_ALPHA = [0.28, 0.44, 0.6, 0.78];
const CARD_FONT = '"SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, "Geeza Pro", sans-serif';

function font(weight, size) { return `${weight} ${size}px ${CARD_FONT}`; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rgba(c, a) { return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`; }

function mixc(a, b, t) {
  const u = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
}

function dayKeyOf(d) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function parseDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (!y || !mo || !d) return null;
  return { y, mo, d };
}

function utcDayNum(y, mo, d) {
  return Math.round(Date.UTC(y, mo - 1, d) / 86400000);
}

function levelFor(count) {
  if (count >= 5) return 4;
  if (count >= 3) return 3;
  if (count >= 2) return 2;
  return 1;
}

function monthDays(jy, jm) {
  const out = [];
  for (let jd = 1; jd <= 31; jd++) {
    const g = fromJalali(jy, jm, jd);
    if (!g) break;
    const back = toJalali(g.gy, g.gm, g.gd);
    if (!back || back.jy !== jy || back.jm !== jm || back.jd !== jd) break;
    const date = new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0, 0);
    out.push({
      jd,
      dayKey: dayKeyOf(date),
      col: (date.getDay() + 1) % 7,
    });
  }
  return out;
}

function previousMonth(jy, jm) {
  return jm === 1 ? { jy: jy - 1, jm: 12 } : { jy, jm: jm - 1 };
}

function computeStreaks(dayNums) {
  const sorted = [...dayNums].sort((a, b) => a - b);
  const now = new Date();
  const todayNum = utcDayNum(now.getFullYear(), now.getMonth() + 1, now.getDate());
  let current = 0;
  let cursor = todayNum;
  if (!dayNums.has(cursor)) cursor -= 1;
  while (dayNums.has(cursor)) {
    current += 1;
    cursor -= 1;
  }
  let best = 0, run = 0, prev = null;
  for (const n of sorted) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = n;
  }
  return { current, best, total: sorted.length };
}

function roundedPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = rgba(color, 0.98);
  ctx.shadowColor = rgba(color, 0.7);
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.restore();
}

export function buildCalendarCardCanvas(theme, opts = {}) {
  const tc = (theme && theme.c) || {};
  const bg = tc.bg || [5, 6, 12];
  const panel = tc.panel || [14, 16, 28];
  const panel2 = tc.panel2 || [8, 10, 20];
  const ink = tc.ink || [244, 236, 221];
  const accent = tc.accent || [255, 198, 120];
  const accent2 = tc.accent2 || [255, 226, 166];
  const border = tc.border || [255, 255, 255];
  const light = !!(theme && theme.canvas && theme.canvas.light);

  const goal = Math.max(1, Math.min(20, Math.round(Number(opts.dailyGoal) || 3)));

  const byDay = new Map();
  const dayNums = new Set();
  for (const item of listPracticeLog()) {
    const p = parseDayKey(item.day);
    if (!p) continue;
    byDay.set(item.day, Math.max(0, Number(item.count) || 0));
    dayNums.add(utcDayNum(p.y, p.mo, p.d));
  }
  const streaks = computeStreaks(dayNums);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // background
  ctx.fillStyle = rgba(bg, 1);
  ctx.fillRect(0, 0, W, H);
  const bgGlow = ctx.createRadialGradient(W / 2, 120, 0, W / 2, 120, 900);
  bgGlow.addColorStop(0, rgba(accent, light ? 0.12 : 0.16));
  bgGlow.addColorStop(0.55, rgba(accent, light ? 0.04 : 0.05));
  bgGlow.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  const now = new Date();
  const jp = dateToJalaliParts(now);
  const dateText = jp ? faNum(jp.jd) + ' ' + (J_MONTHS[jp.jm - 1] || '') + ' ' + faNum(jp.jy) : '';

  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';

  // header
  ctx.textAlign = 'right';
  ctx.font = font(800, 34);
  ctx.fillStyle = rgba(accent2, 0.96);
  ctx.fillText('نور باورها', W - P, 74);
  ctx.textAlign = 'left';
  ctx.font = font(600, 26);
  ctx.fillStyle = rgba(ink, 0.55);
  ctx.fillText(dateText, P, 74);

  ctx.textAlign = 'center';
  ctx.font = font(800, 54);
  ctx.fillStyle = rgba(ink, 0.96);
  ctx.fillText('تقویم تمرین', W / 2, 148);

  ctx.beginPath();
  ctx.moveTo(P, 190);
  ctx.lineTo(W - P, 190);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = rgba(border, light ? 0.16 : 0.12);
  ctx.stroke();

  // calendar months layout
  const gridTop = 214;
  const colGap = 26;
  const rowGap = 22;
  const monthW = (W - 2 * P - colGap) / 2;
  const monthPad = 18;
  const titleH = 40;
  const weekH = 24;
  const cellGap = 6;
  const cellH = 44;
  const monthH = monthPad + titleH + weekH + 6 * cellH + 5 * cellGap + monthPad;
  const gridW = monthW - 2 * monthPad;
  const cellW = (gridW - 6 * cellGap) / 7;

  let cursorY = jp ? jp.jy : 1400;
  let cursorM = jp ? jp.jm : 1;
  const months = [];
  for (let i = 0; i < MONTHS_TO_SHOW; i++) {
    months.push({ jy: cursorY, jm: cursorM });
    const prev = previousMonth(cursorY, cursorM);
    cursorY = prev.jy;
    cursorM = prev.jm;
  }

  function drawCell(x, y, d) {
    const label = faNum(d.jd);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (byDay.has(d.dayKey)) {
      const count = byDay.get(d.dayKey) || 0;
      const level = levelFor(count);
      const col = rankColor(LEVEL_RANKS[level - 1]);
      roundedPath(ctx, x, y, cellW, cellH, 10);
      ctx.fillStyle = rgba(col, LEVEL_ALPHA[level - 1]);
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = rgba(col, 0.78);
      ctx.stroke();
      ctx.font = font(700, 18);
      ctx.fillStyle = rgba(mixc(ink, [255, 255, 255], 0.18), 0.98);
      ctx.fillText(label, x + cellW / 2, y + cellH / 2 + 0.5);
      if (count >= goal) drawStar(ctx, x + 12, y + 12, 5.5, accent2);
    } else {
      roundedPath(ctx, x, y, cellW, cellH, 10);
      ctx.fillStyle = rgba(panel2, light ? 0.7 : 0.55);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(border, light ? 0.14 : 0.08);
      ctx.stroke();
      ctx.font = font(600, 17);
      ctx.fillStyle = rgba(ink, 0.42);
      ctx.fillText(label, x + cellW / 2, y + cellH / 2 + 0.5);
    }
  }

  function drawMonth(cardX, cardY, jy, jm) {
    roundedPath(ctx, cardX, cardY, monthW, monthH, 22);
    ctx.fillStyle = rgba(panel, light ? 0.85 : 0.78);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(border, light ? 0.16 : 0.1);
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = font(700, 21);
    ctx.fillStyle = rgba(accent2, 0.94);
    ctx.fillText((J_MONTHS[jm - 1] || '') + ' ' + faNum(jy), cardX + monthW - monthPad, cardY + monthPad + 16);

    const gridRight = cardX + monthW - monthPad;
    const weekY = cardY + monthPad + titleH + 8;
    ctx.font = font(600, 12.5);
    ctx.fillStyle = rgba(ink, 0.45);
    ctx.textAlign = 'center';
    for (let col = 0; col < 7; col++) {
      const cx = gridRight - col * (cellW + cellGap) - cellW / 2;
      ctx.fillText(WEEKDAYS[col], cx, weekY);
    }

    const gridTopY = cardY + monthPad + titleH + weekH;
    const days = monthDays(jy, jm);
    const firstCol = days.length ? days[0].col : 0;
    for (let idx = 0; idx < days.length; idx++) {
      const slot = firstCol + idx;
      const row = Math.floor(slot / 7);
      const col = slot % 7;
      if (row >= 6) break;
      const x = gridRight - (col + 1) * cellW - col * cellGap;
      const y = gridTopY + row * (cellH + cellGap);
      drawCell(x, y, days[idx]);
    }
  }

  for (let i = 0; i < months.length; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const cardX = col === 0 ? W - P - monthW : P;
    const cardY = gridTop + row * (monthH + rowGap);
    drawMonth(cardX, cardY, months[i].jy, months[i].jm);
  }

  // summary stats
  const summaryY = gridTop + 3 * monthH + 2 * rowGap + 26;
  const summaryH = 108;
  const contentW = W - 2 * P;
  roundedPath(ctx, P, summaryY, contentW, summaryH, 24);
  ctx.fillStyle = rgba(panel, light ? 0.85 : 0.78);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = rgba(border, light ? 0.16 : 0.1);
  ctx.stroke();

  for (let i = 1; i <= 2; i++) {
    const sx = W - P - (contentW * i) / 3;
    ctx.beginPath();
    ctx.moveTo(sx, summaryY + 22);
    ctx.lineTo(sx, summaryY + summaryH - 22);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(border, light ? 0.14 : 0.1);
    ctx.stroke();
  }

  const stats = [
    { value: streaks.total, label: 'روزهای تمرین' },
    { value: streaks.current, label: 'روزهای پشت‌سرهم' },
    { value: streaks.best, label: 'بهترین دوره' },
  ];
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < stats.length; i++) {
    const cx = W - P - (contentW * (i * 2 + 1)) / 6;
    ctx.font = font(800, 44);
    ctx.fillStyle = rgba(accent2, 0.98);
    ctx.fillText(faNum(stats[i].value), cx, summaryY + 42);
    ctx.font = font(600, 19);
    ctx.fillStyle = rgba(ink, 0.62);
    ctx.fillText(stats[i].label, cx, summaryY + 82);
  }

  // footer
  ctx.textAlign = 'center';
  ctx.font = font(600, 21);
  ctx.fillStyle = rgba(ink, 0.45);
  ctx.fillText('نور باورها · ' + dateText, W / 2, H - 48);

  return canvas;
}
