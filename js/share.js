// Belief Light — sharing the canvas view or a belief as a high-quality PNG card.

import { getDoc, faNum, rankLabel, rankColor } from './store.js';
import { J_MONTHS, dateToJalaliParts } from './jalali.js';

const CARD_FONT = '"SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, "Geeza Pro", sans-serif';

function font(weight, size) { return `${weight} ${size}px ${CARD_FONT}`; }

function rgba(c, a) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function mixc(a, b, t) {
  const u = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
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

export function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  let truncated = false;
  const push = (s) => {
    if (!s) return;
    if (lines.length < maxLines) lines.push(s);
    else truncated = true;
  };
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width <= maxWidth) { line = test; continue; }
    if (line) push(line);
    line = '';
    if (ctx.measureText(word).width > maxWidth) {
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width <= maxWidth) {
          chunk += ch;
        } else {
          push(chunk);
          chunk = ch;
          if (truncated) break;
        }
      }
      line = chunk;
    } else {
      line = word;
    }
    if (truncated) break;
  }
  if (truncated) {
    if (line) {
      if (lines.length < maxLines) lines.push(line);
      else truncated = true;
    }
  } else if (line) {
    push(line);
  }
  if (truncated && lines.length) {
    let last = lines[lines.length - 1] || '';
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = last + '…';
  }
  return lines;
}

function topReasonsFor(belief, info) {
  const doc = getDoc();
  const weights = info && info.weights instanceof Map ? info.weights : new Map();
  const kids = info && info.reasonKids instanceof Map ? info.reasonKids : new Map();
  const links = info && info.reasonLinks instanceof Map ? info.reasonLinks : new Map();
  const list = Object.values(doc.reasons).filter((r) => !r.deleted && r.beliefId === belief.id);
  const score = (r) => (weights.get(r.id) || 0.35) +
    0.08 * (kids.get(r.id) || 0) + 0.06 * (links.get(r.id) || 0);
  list.sort((a, b) => {
    const diff = score(b) - score(a);
    if (Math.abs(diff) > 1e-6) return diff;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
  return list.slice(0, 3);
}

export function buildBeliefCardCanvas(belief, info, theme) {
  if (!belief) return null;
  const W = 1080, H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const tc = (theme && theme.c) || {};
  const cvTheme = (theme && theme.canvas) || {};
  const bg = tc.bg || [5, 6, 12];
  const panel = tc.panel || [14, 16, 28];
  const panel2 = tc.panel2 || [8, 10, 20];
  const ink = tc.ink || [244, 236, 221];
  const accent = tc.accent || [255, 198, 120];
  const accent2 = tc.accent2 || [255, 226, 166];
  const light = !!cvTheme.light;
  const rank = info ? Number(info.rank) || 0 : 0;
  const col = rankColor(rank);

  ctx.fillStyle = rgba(bg, 1);
  ctx.fillRect(0, 0, W, H);

  let g = ctx.createRadialGradient(W / 2, 420, 0, W / 2, 420, 760);
  g.addColorStop(0, rgba(col, light ? 0.26 : 0.36));
  g.addColorStop(0.5, rgba(col, light ? 0.08 : 0.12));
  g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W * 0.82, H * 0.9, 0, W * 0.82, H * 0.9, 520);
  g.addColorStop(0, rgba(accent, light ? 0.12 : 0.1));
  g.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  roundedPath(ctx, 34, 34, W - 68, H - 68, 46);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = rgba(col, light ? 0.35 : 0.42);
  ctx.stroke();

  // header: the brand on the right and today's Jalali date on the left
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.font = font(800, 30);
  ctx.fillStyle = rgba(accent2, 0.96);
  ctx.fillText('نور باورها', W - 84, 100);
  const jp = dateToJalaliParts(new Date());
  const dateText = jp ? faNum(jp.jd) + ' ' + (J_MONTHS[jp.jm - 1] || '') + ' ' + faNum(jp.jy) : '';
  ctx.textAlign = 'left';
  ctx.font = font(600, 24);
  ctx.fillStyle = rgba(ink, 0.56);
  ctx.fillText(dateText, 84, 100);

  // the belief orb with its glow
  const cx = W / 2;
  const cy = 420;
  const R = 196;
  ctx.save();
  ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
  g = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * 2.1);
  g.addColorStop(0, rgba(col, light ? 0.16 : 0.24));
  g.addColorStop(0.55, rgba(col, light ? 0.05 : 0.08));
  g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 18, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = rgba(col, 0.22);
  ctx.stroke();

  const bodyA = mixc(cvTheme.beliefBody || panel, col, 0.22);
  const bodyB = mixc(cvTheme.beliefMid || panel, col, 0.34);
  const bodyC = mixc(cvTheme.beliefEdge || panel2, col, 0.66);
  g = ctx.createRadialGradient(cx - R * 0.2, cy - R * 0.24, R * 0.08, cx, cy, R);
  g.addColorStop(0, rgba(bodyA, 0.95));
  g.addColorStop(0.7, rgba(bodyB, 0.96));
  g.addColorStop(1, rgba(bodyC, 0.98));
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = rgba(mixc(col, cvTheme.rimMix || [255, 255, 255], 0.24), 0.85);
  ctx.stroke();

  let fontSize = 44;
  let lines = [];
  let lineH = 0;
  for (; fontSize >= 24; fontSize -= 2) {
    ctx.font = font(700, fontSize);
    const maxW = R * 1.5;
    const tryLines = wrapLines(ctx, belief.text || '', maxW, 8);
    const lh = fontSize * 1.72;
    if (tryLines.length && tryLines.length * lh <= R * 1.58) {
      lines = tryLines;
      lineH = lh;
      break;
    }
  }
  if (!lines.length) {
    fontSize = 24;
    ctx.font = font(700, fontSize);
    lines = wrapLines(ctx, belief.text || '', R * 1.5, 5);
    lineH = fontSize * 1.72;
  }
  const textCol = mixc(cvTheme.beliefText || ink, col, 0.15);
  ctx.fillStyle = rgba(textCol, 0.97);
  ctx.textAlign = 'center';
  ctx.font = font(700, fontSize);
  const topY = cy - ((lines.length - 1) * lineH) / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], cx, topY + i * lineH);
  }

  // the rank chip
  const rankText = rankLabel(rank);
  ctx.font = font(700, 30);
  ctx.direction = 'rtl';
  const chipW = ctx.measureText(rankText).width + 68;
  const chipX = cx - chipW / 2;
  const chipY = 654;
  roundedPath(ctx, chipX, chipY, chipW, 58, 29);
  ctx.fillStyle = rgba(col, light ? 0.14 : 0.16);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(col, 0.6);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = rgba(mixc(col, light ? [20, 16, 12] : [255, 255, 255], 0.22), 0.98);
  ctx.fillText(rankText, cx, chipY + 30);

  // the colour spectrum with a marker at the belief's rank
  const barX = 96;
  const barW = W - 192;
  const barY = 764;
  const barH = 20;
  ctx.textAlign = 'right';
  ctx.font = font(700, 25);
  ctx.fillStyle = rgba(ink, 0.64);
  ctx.fillText('طیف رنگی', W - 96, 728);
  ctx.save();
  roundedPath(ctx, barX, barY, barW, barH, barH / 2);
  ctx.clip();
  const segW = barW / 10;
  for (let i = 0; i < 10; i++) {
    const c = rankColor(i);
    ctx.fillStyle = rgba(c, 0.95);
    ctx.fillRect(barX + i * segW, barY, segW + 1, barH);
  }
  ctx.restore();
  const markerX = barX + barW - (clamp(rank, 0, 10) / 10) * barW;
  ctx.beginPath();
  ctx.arc(markerX, barY + barH / 2, 13, 0, Math.PI * 2);
  ctx.fillStyle = rgba(bg, 0.95);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = rgba(col, 1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(markerX, barY + barH / 2, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = rgba(col, 1);
  ctx.fill();
  ctx.font = font(600, 21);
  ctx.fillStyle = rgba(ink, 0.52);
  ctx.textAlign = 'right';
  ctx.fillText('۰', barX + barW, barY + 54);
  ctx.textAlign = 'left';
  ctx.fillText('۱۰', barX, barY + 54);

  // the most important reasons
  const reasons = topReasonsFor(belief, info);
  ctx.textAlign = 'right';
  ctx.font = font(700, 28);
  ctx.fillStyle = rgba(accent2, 0.95);
  ctx.fillText('مهم‌ترین دلیل‌ها', W - 96, 858);
  const cardX = 96;
  const cardW = W - 192;
  let y = 892;
  if (!reasons.length) {
    roundedPath(ctx, cardX, y, cardW, 108, 26);
    ctx.fillStyle = rgba(panel, light ? 0.78 : 0.64);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = rgba(ink, 0.14);
    ctx.stroke();
    ctx.font = font(500, 25);
    ctx.fillStyle = rgba(ink, 0.6);
    ctx.textAlign = 'center';
    ctx.fillText('هنوز دلیلی برای این باور نوشته نشده.', W / 2, y + 54);
  } else {
    for (const r of reasons) {
      ctx.font = font(500, 26);
      const rLines = wrapLines(ctx, r.text || '', cardW - 100, 2);
      const lh = 44;
      const cardH = Math.max(96, rLines.length * lh + 50);
      if (y + cardH > H - 86) break;
      roundedPath(ctx, cardX, y, cardW, cardH, 26);
      ctx.fillStyle = rgba(panel, light ? 0.82 : 0.68);
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = rgba(col, 0.24);
      ctx.stroke();
      roundedPath(ctx, cardX + cardW - 15, y + 22, 5, cardH - 44, 3);
      ctx.fillStyle = rgba(col, 0.88);
      ctx.fill();
      ctx.textAlign = 'right';
      ctx.fillStyle = rgba(ink, 0.92);
      ctx.font = font(500, 26);
      const startY = y + cardH / 2 - ((rLines.length - 1) * lh) / 2;
      for (let i = 0; i < rLines.length; i++) {
        ctx.fillText(rLines[i], cardX + cardW - 40, startY + i * lh);
      }
      y += cardH + 16;
    }
  }
  return canvas;
}

export function isTouchDevice() {
  try {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return !!coarse && (navigator.maxTouchPoints || 0) > 0;
  } catch (err) {
    return false;
  }
}

export async function shareOrDownloadImage(blob, filename, meta = {}) {
  if (!blob) return 'failed';
  const mime = meta.mime || blob.type || 'image/png';
  const touch = isTouchDevice();
  if (touch && typeof File === 'function' && navigator.share) {
    let canShareFiles = false;
    let file = null;
    try {
      file = new File([blob], filename, { type: mime });
      canShareFiles = !navigator.canShare || navigator.canShare({ files: [file] });
    } catch (err) {
      canShareFiles = false;
    }
    if (file && canShareFiles) {
      try {
        await navigator.share({ files: [file], title: meta.title || 'نور باورها' });
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
        // otherwise download as a fallback
      }
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
  } catch (err) {
    return 'failed';
  }
}
