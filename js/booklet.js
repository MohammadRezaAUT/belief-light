// Belief Light — the multi-page belief booklet PDF: a cover with the name and
// Jalali date, one page per belief (text, rank, spectrum and reasons) and the
// list of completed tasks at the end.

import { getDoc, listBeliefs, rankLabel, rankColor, faNum } from './store.js';
import { J_MONTHS, dateToJalaliParts } from './jalali.js';
import { wrapLines } from './share.js';

const W = 1240;
const H = 1754;
const PAGE_W_PT = 595.2;
const PAGE_H_PT = 841.92;
const M = 100;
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

function todayJalali() {
  const jp = dateToJalaliParts(new Date());
  if (!jp) return '';
  return faNum(jp.jd) + ' ' + (J_MONTHS[jp.jm - 1] || '') + ' ' + faNum(jp.jy);
}

function assemblePdf(jpegs) {
  const enc = new TextEncoder();
  const chunks = [];
  let len = 0;
  const offsets = [];
  const add = (part) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part;
    chunks.push(bytes);
    len += bytes.length;
  };
  const addObj = (num, parts) => {
    offsets[num] = len;
    add(`${num} 0 obj\n`);
    for (const p of parts) add(p);
    add('\nendobj\n');
  };

  add('%PDF-1.4\n');
  add(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

  const N = jpegs.length;
  const totalObjs = 2 + N * 3;
  const kids = [];
  for (let i = 0; i < N; i++) kids.push(`${3 + i * 3} 0 R`);
  addObj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  addObj(2, [`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${N} >>`]);

  const wStr = PAGE_W_PT.toFixed(2);
  const hStr = PAGE_H_PT.toFixed(2);
  const contentBytes = enc.encode(`q\n${wStr} 0 0 ${hStr} 0 0 cm\n/Im0 Do\nQ\n`);
  for (let i = 0; i < N; i++) {
    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imageObj = 5 + i * 3;
    addObj(pageObj, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wStr} ${hStr}] /Resources << /XObject << /Im0 ${imageObj} 0 R >> >> /Contents ${contentObj} 0 R >>`]);
    addObj(contentObj, [`<< /Length ${contentBytes.length} >>\nstream\n`, contentBytes, `\nendstream`]);
    const img = jpegs[i];
    addObj(imageObj, [`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`, img, `\nendstream`]);
  }

  const xrefStart = len;
  let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= totalObjs; n++) {
    xref += String(offsets[n] || 0).padStart(10, '0') + ' 00000 n \n';
  }
  xref += `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  add(xref);
  return new Blob(chunks, { type: 'application/pdf' });
}

export function buildBookletPdf(theme, lightsMap) {
  const tc = (theme && theme.c) || {};
  const cvTheme = (theme && theme.canvas) || {};
  const bg = tc.bg || [5, 6, 12];
  const panel = tc.panel || [14, 16, 28];
  const panel2 = tc.panel2 || [8, 10, 20];
  const ink = tc.ink || [244, 236, 221];
  const accent = tc.accent || [255, 198, 120];
  const accent2 = tc.accent2 || [255, 226, 166];
  const light = !!cvTheme.light;
  const dateText = todayJalali();
  const jpegs = [];

  function newCanvas() {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return { canvas: c, ctx: c.getContext('2d') };
  }

  function paintBg(ctx, strong) {
    ctx.fillStyle = rgba(bg, 1);
    ctx.fillRect(0, 0, W, H);
    const cy = strong ? H * 0.34 : 0;
    const g = ctx.createRadialGradient(W / 2, cy, 0, W / 2, cy, strong ? 900 : 760);
    g.addColorStop(0, rgba(accent, light ? 0.12 : 0.14));
    g.addColorStop(0.55, rgba(accent, light ? 0.04 : 0.05));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function pushPage(canvas) {
    try {
      const url = canvas.toDataURL('image/jpeg', 0.9);
      const b64 = url.split(',')[1] || '';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      jpegs.push(bytes);
    } catch (err) { /* skip this page */ }
  }

  function drawHeader(ctx) {
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = font(800, 26);
    ctx.fillStyle = rgba(accent2, 0.86);
    ctx.fillText('نور باورها', W - M, 74);
    ctx.textAlign = 'left';
    ctx.font = font(600, 22);
    ctx.fillStyle = rgba(ink, 0.5);
    ctx.fillText(dateText, M, 74);
    ctx.beginPath();
    ctx.moveTo(M, 104);
    ctx.lineTo(W - M, 104);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(ink, 0.13);
    ctx.stroke();
  }

  function startContentPage() {
    const p = newCanvas();
    paintBg(p.ctx, false);
    drawHeader(p.ctx);
    return p;
  }

  function renderCover() {
    const p = newCanvas();
    const ctx = p.ctx;
    paintBg(ctx, true);
    roundedPath(ctx, 46, 46, W - 92, H - 92, 48);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = rgba(accent, light ? 0.35 : 0.4);
    ctx.stroke();

    const cx = W / 2;
    const cy = H * 0.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, 190 + i * 55, 0, Math.PI * 2);
      ctx.lineWidth = i === 0 ? 16 : 2;
      ctx.strokeStyle = rgba(accent, i === 0 ? 0.08 : 0.14 - i * 0.03);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 140, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(cx - 40, cy - 50, 10, cx, cy, 150);
    g.addColorStop(0, rgba(mixc(panel, accent, 0.3), 0.95));
    g.addColorStop(1, rgba(mixc(panel2, accent, 0.55), 0.96));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = rgba(accent, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    const rg = ctx.createRadialGradient(cx - 10, cy - 12, 4, cx, cy, 40);
    rg.addColorStop(0, rgba(accent2, 0.95));
    rg.addColorStop(1, rgba(accent, 0.25));
    ctx.fillStyle = rg;
    ctx.fill();

    const titleY = H * 0.65;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(800, 112);
    ctx.fillStyle = rgba(accent2, 0.98);
    ctx.fillText('نور باورها', cx, titleY);
    ctx.font = font(700, 44);
    ctx.fillStyle = rgba(ink, 0.72);
    ctx.fillText('دفترچهٔ باورها', cx, titleY + 112);
    ctx.beginPath();
    ctx.moveTo(cx - 130, titleY + 170);
    ctx.lineTo(cx + 130, titleY + 170);
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(accent, 0.4);
    ctx.stroke();
    ctx.font = font(600, 36);
    ctx.fillStyle = rgba(accent, 0.92);
    ctx.fillText(dateText, cx, titleY + 224);
    pushPage(p.canvas);
  }

  function beliefReasons(beliefId) {
    const doc = getDoc();
    const all = Object.values(doc.reasons).filter((r) => !r.deleted && r.beliefId === beliefId);
    const byParent = new Map();
    for (const r of all) {
      const key = r.parentId || '';
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(r);
    }
    for (const arr of byParent.values()) {
      arr.sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
    }
    const out = [];
    const seen = new Set();
    const walk = (parentId, depth) => {
      for (const r of byParent.get(parentId) || []) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        out.push({ r, depth: Math.min(depth, 4) });
        walk(r.id, depth + 1);
      }
    };
    walk('', 0);
    for (const r of all) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ r, depth: 0 });
    }
    return out;
  }

  function renderBelief(belief) {
    const info = lightsMap instanceof Map ? lightsMap.get(belief.id) : null;
    const rank = info ? Number(info.rank) || 0 : 0;
    const col = rankColor(rank);
    let page = startContentPage();
    let ctx = page.ctx;
    let y = 156;

    // belief text
    let titleSize = 50;
    let titleLines = [];
    for (const size of [50, 46, 42, 38, 34, 30, 26]) {
      ctx.font = font(800, size);
      const lns = wrapLines(ctx, belief.text || '', W - 2 * M, 5);
      const lh = size * 1.55;
      titleSize = size;
      titleLines = lns;
      if (lns.length * lh <= 330 && lns.length <= 5) break;
    }
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = font(800, titleSize);
    ctx.fillStyle = rgba(ink, 0.96);
    const titleLh = titleSize * 1.55;
    if (!titleLines.length) titleLines = [''];
    for (const ln of titleLines) {
      ctx.fillText(ln, W - M, y + titleLh / 2);
      y += titleLh;
    }
    y += 18;

    // rank chip
    const rankText = rankLabel(rank);
    ctx.font = font(700, 26);
    const chipW = ctx.measureText(rankText).width + 56;
    const chipH = 52;
    const chipX = W - M - chipW;
    roundedPath(ctx, chipX, y, chipW, chipH, 26);
    ctx.fillStyle = rgba(col, light ? 0.14 : 0.16);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(col, 0.6);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = rgba(mixc(col, light ? [20, 16, 12] : [255, 255, 255], 0.2), 0.98);
    ctx.fillText(rankText, chipX + chipW / 2, y + chipH / 2);
    y += chipH + 24;

    // colour spectrum
    ctx.textAlign = 'right';
    ctx.font = font(700, 24);
    ctx.fillStyle = rgba(accent2, 0.9);
    ctx.fillText('طیف رنگی', W - M, y + 10);
    y += 28;
    const barX = M;
    const barW = W - 2 * M;
    const barY = y;
    const barH = 18;
    ctx.save();
    roundedPath(ctx, barX, barY, barW, barH, barH / 2);
    ctx.clip();
    const segW = barW / 10;
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = rgba(rankColor(i), 0.95);
      ctx.fillRect(barX + i * segW, barY, segW + 1, barH);
    }
    ctx.restore();
    const markerX = barX + barW - (clamp(rank, 0, 10) / 10) * barW;
    ctx.beginPath();
    ctx.arc(markerX, barY + barH / 2, 12, 0, Math.PI * 2);
    ctx.fillStyle = rgba(bg, 0.95);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = rgba(col, 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(markerX, barY + barH / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = rgba(col, 1);
    ctx.fill();
    ctx.font = font(600, 19);
    ctx.fillStyle = rgba(ink, 0.5);
    ctx.textAlign = 'right';
    ctx.fillText('۰', barX + barW, barY + 44);
    ctx.textAlign = 'left';
    ctx.fillText('۱۰', barX, barY + 44);
    y += 44 + 34;

    // reasons
    ctx.textAlign = 'right';
    ctx.font = font(800, 30);
    ctx.fillStyle = rgba(accent2, 0.95);
    ctx.fillText('دلیل‌های این باور', W - M, y);
    y += 42;
    const reasons = beliefReasons(belief.id);
    if (!reasons.length) {
      ctx.font = font(500, 26);
      ctx.fillStyle = rgba(ink, 0.56);
      ctx.fillText('هنوز دلیلی برای این باور نوشته نشده.', W - M, y + 14);
    } else {
      const rSize = 26;
      const rLh = 44;
      const bottomLimit = H - M - 10;
      const continuePage = () => {
        pushPage(page.canvas);
        page = startContentPage();
        ctx = page.ctx;
        y = 160;
        ctx.direction = 'rtl';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'right';
        ctx.font = font(700, 26);
        ctx.fillStyle = rgba(accent2, 0.85);
        ctx.fillText('ادامهٔ دلیل‌های این باور', W - M, y);
        y += 46;
      };
      for (const item of reasons) {
        const indent = item.depth * 30;
        const maxW = W - 2 * M - indent - 28;
        ctx.font = font(500, rSize);
        const lines = wrapLines(ctx, item.r.text || '', maxW, 200);
        if (!lines.length) lines.push('');
        if (y + rLh > bottomLimit) {
          continuePage();
        }
        let firstLine = true;
        for (const ln of lines) {
          if (y + rLh > bottomLimit) {
            continuePage();
          }
          if (firstLine) {
            ctx.beginPath();
            ctx.arc(W - M - indent - 8, y + rLh / 2, item.depth === 0 ? 5 : 4, 0, Math.PI * 2);
            ctx.fillStyle = item.depth === 0 ? rgba(col, 0.9) : rgba(ink, 0.35);
            ctx.fill();
            firstLine = false;
          }
          ctx.font = font(500, rSize);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.direction = 'rtl';
          ctx.fillStyle = rgba(ink, 0.9);
          ctx.fillText(ln, W - M - indent - 26, y + rLh / 2);
          y += rLh;
        }
        y += 14;
      }
    }
    pushPage(page.canvas);
  }

  function renderCompletedTasks() {
    const doc = getDoc();
    const beliefs = new Map();
    for (const b of listBeliefs()) beliefs.set(b.id, b);
    const doneTasks = Object.values(doc.tasks)
      .filter((t) => !t.deleted && t.done && beliefs.has(t.beliefId))
      .sort((a, b) => {
        const ba = beliefs.get(a.beliefId);
        const bb = beliefs.get(b.beliefId);
        const na = ba ? ba.createdAt || 0 : 0;
        const nb = bb ? bb.createdAt || 0 : 0;
        return (na - nb) || ((a.createdAt || 0) - (b.createdAt || 0));
      });
    let page = startContentPage();
    let ctx = page.ctx;
    let y = 160;

    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = font(800, 42);
    ctx.fillStyle = rgba(accent2, 0.95);
    ctx.fillText('کارهای انجام‌شده', W - M, y);
    y += 70;

    if (!doneTasks.length) {
      ctx.font = font(500, 26);
      ctx.fillStyle = rgba(ink, 0.56);
      ctx.fillText('هنوز کاری انجام نشده.', W - M, y + 10);
      pushPage(page.canvas);
      return;
    }

    const tSize = 26;
    const tLh = 44;
    const bottomLimit = H - M - 10;
    const continuePage = () => {
      pushPage(page.canvas);
      page = startContentPage();
      ctx = page.ctx;
      y = 160;
      ctx.direction = 'rtl';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.font = font(800, 32);
      ctx.fillStyle = rgba(accent2, 0.9);
      ctx.fillText('کارهای انجام‌شده (ادامه)', W - M, y);
      y += 60;
    };

    for (const t of doneTasks) {
      ctx.font = font(500, tSize);
      const lines = wrapLines(ctx, t.text || '', W - 2 * M - 48, 200);
      if (!lines.length) lines.push('');
      const b = beliefs.get(t.beliefId);
      let beliefLines = [];
      if (b) {
        ctx.font = font(500, 21);
        beliefLines = wrapLines(ctx, 'برای باور: ' + (b.text || ''), W - 2 * M - 48, 1);
      }
      if (y + tLh > bottomLimit) continuePage();

      ctx.beginPath();
      ctx.arc(W - M - 14, y + tLh / 2, 11, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = rgba(accent, 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W - M - 19, y + tLh / 2 + 1);
      ctx.lineTo(W - M - 15, y + tLh / 2 + 5);
      ctx.lineTo(W - M - 8, y + tLh / 2 - 4);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(accent, 0.95);
      ctx.stroke();

      for (const ln of lines) {
        if (y + tLh > bottomLimit) continuePage();
        ctx.font = font(500, tSize);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.fillStyle = rgba(ink, 0.92);
        ctx.fillText(ln, W - M - 42, y + tLh / 2);
        y += tLh;
      }
      if (beliefLines.length) {
        if (y + 30 > bottomLimit) continuePage();
        ctx.font = font(500, 21);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.fillStyle = rgba(ink, 0.5);
        ctx.fillText(beliefLines[0], W - M - 42, y + 14);
        y += 34;
      }
      y += 12;
    }
    pushPage(page.canvas);
  }

  renderCover();
  const beliefs = listBeliefs().slice().sort((a, b) =>
    ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  for (const b of beliefs) renderBelief(b);
  renderCompletedTasks();

  if (!jpegs.length) return null;
  return assemblePdf(jpegs);
}
