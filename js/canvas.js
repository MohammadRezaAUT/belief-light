// Belief Light — the infinite dark canvas: lights, branches, links and gestures

const BG = '#05060c';
const BELIEF_R = 30;
const MIN_K = 0.12;
const MAX_K = 4.5;
const WARM = [255, 204, 130];
const WARM_HI = [255, 232, 180];
const COOL = [126, 140, 172];
const COOL_HI = [198, 208, 230];
const CYAN = [140, 216, 255];
const FONT = '"SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function quadPoint(a, c, b, t) {
  const mt = 1 - t;
  return mt * mt * a + 2 * mt * t * c + t * t * b;
}

function hash2(ix, iy) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function rgba(c, a) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
}

function mixc(a, b, t) {
  const u = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
}

export function createCanvasView({ canvas, store, hooks }) {
  const ctx = canvas.getContext('2d');

  let cssW = 0, cssH = 0, dpr = 1;
  let lights = new Map();
  let view = { ...store.getView() };
  let selected = null;
  let linkSource = null;
  let pulses = new Map();
  let rafId = 0;
  let destroyed = false;
  let lastTap = null;

  const pointers = new Map();
  let pendingDown = null;
  let drag = null;
  let pan = null;
  let pinch = null;

  // ---------- camera ----------

  function worldToScreen(wx, wy) {
    return { x: (wx - view.x) * view.k + cssW / 2, y: (wy - view.y) * view.k + cssH / 2 };
  }

  function screenToWorld(sx, sy) {
    return { x: view.x + (sx - cssW / 2) / view.k, y: view.y + (sy - cssH / 2) / view.k };
  }

  function px(n) { return n / view.k; }

  function branchCurve(parent, child) {
    const dx = child.x - parent.x, dy = child.y - parent.y;
    const dist = Math.hypot(dx, dy) || 1;
    const sign = hashStr(child.id) > 0.5 ? 1 : -1;
    const bend = Math.min(60, dist * 0.16) * sign;
    return {
      ax: parent.x, ay: parent.y,
      cx: (parent.x + child.x) / 2 - (dy / dist) * bend,
      cy: (parent.y + child.y) / 2 + (dx / dist) * bend,
      bx: child.x, by: child.y,
    };
  }

  function linkCurve(ra, rb) {
    const ax = ra.x, ay = ra.y, bx = rb.x, by = rb.y;
    const dx = bx - ax, dy = by - ay;
    const dist = Math.hypot(dx, dy) || 1;
    const sign = hashStr(ra.id + '|' + rb.id) > 0.5 ? 1 : -1;
    const bend = Math.min(150, dist * 0.24) * sign;
    return {
      ax, ay,
      cx: (ax + bx) / 2 - (dy / dist) * bend,
      cy: (ay + by) / 2 + (dx / dist) * bend,
      bx, by,
    };
  }

  // ---------- text helpers ----------

  function fitText(text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    const ell = '…';
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(text.slice(0, mid) + ell).width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, Math.max(1, lo)) + ell;
  }

  function setPillFont(size, weight) {
    ctx.font = `${weight} ${size}px ${FONT}`;
  }

  function roundedRect(x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function pillContains(text, cx, cy, size, weight, maxWidth, sx, sy) {
    if (!text) return false;
    setPillFont(size, weight);
    const shown = fitText(text, maxWidth);
    const w = ctx.measureText(shown).width + size * 0.62 * 2;
    const h = size * 1.85;
    return Math.abs(sx - cx) <= w / 2 && Math.abs(sy - cy) <= h / 2;
  }

  function drawPillText(text, x, y, opt) {
    if (!text) return;
    setPillFont(opt.size, opt.weight);
    const shown = fitText(text, opt.maxWidth);
    const w = ctx.measureText(shown).width;
    const h = opt.size * 1.85;
    const padX = opt.size * 0.62;
    const bx = x - w / 2 - padX, by = y - h / 2;
    if (bx > cssW + 4 || bx + w + padX * 2 < -4) return;
    roundedRect(bx, by, w + padX * 2, h, h / 2);
    ctx.fillStyle = `rgba(5, 6, 12, ${opt.bgAlpha})`;
    ctx.fill();
    ctx.fillStyle = rgba(opt.color, opt.alpha);
    ctx.fillText(shown, x, y + 0.5);
  }

  // ---------- hit testing ----------

  function hitTest(sx, sy) {
    const doc = store.getDoc();
    const k = view.k;
    let best = null, bestD = Infinity;

    for (const r of Object.values(doc.reasons)) {
      if (r.deleted) continue;
      const p = worldToScreen(r.x, r.y);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d <= Math.max(16, 12 * k) && d < bestD) { bestD = d; best = { kind: 'reason', id: r.id }; }
    }
    if (best) return best;

    for (const b of Object.values(doc.beliefs)) {
      if (b.deleted) continue;
      const p = worldToScreen(b.x, b.y);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d <= Math.max(18, BELIEF_R * k) && d < bestD) { bestD = d; best = { kind: 'belief', id: b.id }; }
    }
    if (best) return best;

    for (const l of Object.values(doc.links)) {
      if (l.deleted) continue;
      const ra = doc.reasons[l.a], rb = doc.reasons[l.b];
      if (!ra || !rb || ra.deleted || rb.deleted) continue;
      if (!store.getBelief(ra.beliefId) || !store.getBelief(rb.beliefId)) continue;
      const c = linkCurve(ra, rb);
      for (let i = 2; i <= 12; i++) {
        const t = i / 14;
        const p = worldToScreen(quadPoint(c.ax, c.cx, c.bx, t), quadPoint(c.ay, c.cy, c.by, t));
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d <= 11 && d < bestD) { bestD = d; best = { kind: 'link', id: l.id }; }
      }
    }
    if (best) return best;

    // label pills
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    let hitLabel = null;
    for (const b of Object.values(doc.beliefs)) {
      if (b.deleted) continue;
      const p = worldToScreen(b.x, b.y);
      const y = p.y + Math.max(BELIEF_R * k, 10) + 19;
      if (pillContains(b.text, p.x, y, 15.5, 700, Math.min(cssW - 40, 260), sx, sy)) {
        hitLabel = { kind: 'belief', id: b.id };
        break;
      }
    }
    if (!hitLabel && k >= 0.42) {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const w = info.weights.get(r.id) || 0.35;
        const p = worldToScreen(r.x, r.y);
        const y = p.y + Math.max((5 + 7 * w) * k, 6) + 15;
        if (pillContains(r.text, p.x, y, 12.5, 500, Math.min(cssW - 40, 190), sx, sy)) {
          hitLabel = { kind: 'reason', id: r.id };
          break;
        }
      }
    }
    ctx.restore();
    return hitLabel;
  }

  // ---------- drawing ----------

  function drawStars(minX, maxX, minY, maxY) {
    const k = view.k;
    let cell = 260;
    let guard = 0;
    while (cell * k < 90 && guard++ < 12) cell *= 2;
    guard = 0;
    while (cell * k > 700 && guard++ < 12) cell /= 2;
    const gx0 = Math.floor(minX / cell), gx1 = Math.floor(maxX / cell);
    const gy0 = Math.floor(minY / cell), gy1 = Math.floor(maxY / cell);
    let drawn = 0;
    for (let gx = gx0; gx <= gx1 && drawn < 500; gx++) {
      for (let gy = gy0; gy <= gy1 && drawn < 500; gy++) {
        drawn++;
        const h1 = hash2(gx * 3 + 11, gy * 5 + 7);
        const h2 = hash2(gx * 7 - 53, gy * 3 + 97);
        const h3 = hash2(gx + 131, gy - 17);
        if (h3 < 0.22) continue;
        const p = worldToScreen((gx + h1) * cell, (gy + h2) * cell);
        const size = 0.8 + h1 * 1.4;
        ctx.fillStyle = `rgba(182, 202, 255, ${(0.07 + 0.2 * h2).toFixed(3)})`;
        ctx.fillRect(p.x, p.y, size, size);
      }
    }
  }

  function drawLights(doc, looks, B) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bid of looks.keys()) {
      const b = doc.beliefs[bid];
      if (!b || b.deleted) continue;
      const look = looks.get(bid);
      const eff = look.eff;
      const R = 110 + 1700 * eff;
      if (b.x + R < B.x0 || b.x - R > B.x1 || b.y + R < B.y0 || b.y - R > B.y1) continue;
      const a0 = 0.04 + 0.42 * eff + 0.1 * look.pulse;
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, R);
      g.addColorStop(0, rgba([255, 196, 112], a0));
      g.addColorStop(0.2, rgba([255, 176, 92], a0 * 0.55));
      g.addColorStop(0.5, rgba([255, 150, 72], a0 * 0.2));
      g.addColorStop(1, rgba([255, 140, 60], 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBranches(doc, looks, B) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const r of Object.values(doc.reasons)) {
      if (r.deleted) continue;
      const info = lights.get(r.beliefId);
      if (!info) continue;
      const w = info.weights.get(r.id);
      if (!w) continue;
      const parent = r.parentId ? doc.reasons[r.parentId] : doc.beliefs[r.beliefId];
      if (!parent || parent.deleted) continue;
      const c = branchCurve(parent, r);
      const minx = Math.min(c.ax, c.cx, c.bx), maxx = Math.max(c.ax, c.cx, c.bx);
      const miny = Math.min(c.ay, c.cy, c.by), maxy = Math.max(c.ay, c.cy, c.by);
      if (maxx < B.px0 || minx > B.px1 || maxy < B.py0 || miny > B.py1) continue;
      const look = looks.get(r.beliefId);
      const eff = look ? look.eff : 0;
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.quadraticCurveTo(c.cx, c.cy, c.bx, c.by);
      ctx.lineWidth = px(7 + 5 * w);
      ctx.strokeStyle = rgba(WARM, (0.04 + 0.07 * eff) * (0.4 + 0.6 * w));
      ctx.stroke();
      ctx.lineWidth = px(1.2 + 1.6 * w);
      ctx.strokeStyle = rgba(WARM_HI, (0.18 + 0.5 * eff) * (0.35 + 0.65 * w));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLinks(doc, looks, B) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const l of Object.values(doc.links)) {
      if (l.deleted) continue;
      const ra = doc.reasons[l.a], rb = doc.reasons[l.b];
      if (!ra || !rb || ra.deleted || rb.deleted) continue;
      if (!lights.has(ra.beliefId) || !lights.has(rb.beliefId)) continue;
      const c = linkCurve(ra, rb);
      const minx = Math.min(c.ax, c.cx, c.bx), maxx = Math.max(c.ax, c.cx, c.bx);
      const miny = Math.min(c.ay, c.cy, c.by), maxy = Math.max(c.ay, c.cy, c.by);
      if (maxx < B.px0 || minx > B.px1 || maxy < B.py0 || miny > B.py1) continue;
      const la = looks.get(ra.beliefId), lb = looks.get(rb.beliefId);
      const eff = ((la ? la.eff : 0) + (lb ? lb.eff : 0)) / 2;
      const isSel = selected && selected.kind === 'link' && selected.id === l.id;
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.quadraticCurveTo(c.cx, c.cy, c.bx, c.by);
      ctx.lineWidth = px(isSel ? 11 : 8);
      ctx.strokeStyle = rgba([112, 190, 255], 0.045 + 0.05 * eff + (isSel ? 0.06 : 0));
      ctx.stroke();
      ctx.lineWidth = px(isSel ? 2.4 : 1.5);
      ctx.strokeStyle = rgba([178, 228, 255], 0.3 + 0.36 * eff + (isSel ? 0.25 : 0));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNodes(doc, looks, ts, B) {
    ctx.save();

    // reasons
    for (const r of Object.values(doc.reasons)) {
      if (r.deleted) continue;
      const info = lights.get(r.beliefId);
      if (!info) continue;
      const w = info.weights.get(r.id);
      if (!w) continue;
      if (r.x + 20 < B.x0 || r.x - 20 > B.x1 || r.y + 20 < B.y0 || r.y - 20 > B.y1) continue;
      const look = looks.get(r.beliefId);
      const eff = look ? look.eff : 0;
      const rr = 5 + 7 * w;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = rgba(WARM, 0.22 + 0.78 * w * (0.3 + 0.7 * eff));
      ctx.fill();
      ctx.lineWidth = px(1.2);
      ctx.strokeStyle = rgba(WARM_HI, 0.12 + 0.55 * w * (0.3 + 0.7 * eff));
      ctx.stroke();

      if (selected && selected.kind === 'reason' && selected.id === r.id) {
        ctx.beginPath();
        ctx.arc(r.x, r.y, rr + px(7), 0, Math.PI * 2);
        ctx.lineWidth = px(2);
        ctx.strokeStyle = rgba(CYAN, 0.8);
        ctx.stroke();
      }
      if (linkSource === r.id) {
        const pulse = 0.55 + 0.35 * Math.sin(ts / 170);
        ctx.beginPath();
        ctx.arc(r.x, r.y, rr + px(9), 0, Math.PI * 2);
        ctx.lineWidth = px(2.2);
        ctx.strokeStyle = rgba(CYAN, pulse);
        ctx.stroke();
      }
    }

    // beliefs
    for (const bid of looks.keys()) {
      const b = doc.beliefs[bid];
      if (!b || b.deleted) continue;
      if (b.x + BELIEF_R + 10 < B.x0 || b.x - BELIEF_R - 10 > B.x1 ||
          b.y + BELIEF_R + 10 < B.y0 || b.y - BELIEF_R - 10 > B.y1) continue;
      const look = looks.get(bid);
      const eff = look.eff;
      const rim = mixc(COOL, WARM, eff);
      const core = mixc(COOL_HI, [255, 244, 214], eff);
      const g = ctx.createRadialGradient(
        b.x - BELIEF_R * 0.3, b.y - BELIEF_R * 0.35, BELIEF_R * 0.1,
        b.x, b.y, BELIEF_R
      );
      g.addColorStop(0, rgba(core, 0.78 + 0.22 * eff));
      g.addColorStop(0.62, rgba(rim, 0.72));
      g.addColorStop(1, rgba(mixc(rim, [40, 30, 20], 0.45), 0.82));
      ctx.beginPath();
      ctx.arc(b.x, b.y, BELIEF_R, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = px(1.4);
      ctx.strokeStyle = rgba(mixc(COOL_HI, WARM_HI, eff), 0.2 + 0.6 * eff);
      ctx.stroke();

      if (look.pulse > 0.01) {
        const rr = BELIEF_R + px(8) + px(70) * look.pulse;
        ctx.beginPath();
        ctx.arc(b.x, b.y, rr, 0, Math.PI * 2);
        ctx.lineWidth = px(1.6);
        ctx.strokeStyle = rgba(WARM_HI, 0.4 * look.pulse);
        ctx.stroke();
      }
      if (selected && selected.kind === 'belief' && selected.id === bid) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, BELIEF_R + px(7), 0, Math.PI * 2);
        ctx.lineWidth = px(2);
        ctx.strokeStyle = rgba(CYAN, 0.85);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawLabels(doc, looks) {
    const k = view.k;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (k >= 0.42) {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const w = info.weights.get(r.id) || 0.35;
        const p = worldToScreen(r.x, r.y);
        const y = p.y + Math.max((5 + 7 * w) * k, 6) + 15;
        if (p.x < -120 || p.x > cssW + 120 || y < -30 || y > cssH + 30) continue;
        const look = looks.get(r.beliefId);
        const eff = look ? look.eff : 0;
        drawPillText(r.text, p.x, y, {
          size: 12.5,
          weight: 500,
          color: [240, 233, 218],
          alpha: 0.5 + 0.45 * Math.min(1, 0.4 + w * 0.6 + eff * 0.3),
          maxWidth: Math.min(cssW - 40, 190),
          bgAlpha: 0.45,
        });
      }
    }

    for (const bid of looks.keys()) {
      const b = doc.beliefs[bid];
      if (!b || b.deleted) continue;
      const p = worldToScreen(b.x, b.y);
      const y = p.y + Math.max(BELIEF_R * k, 10) + 19;
      if (p.x < -160 || p.x > cssW + 160 || y < -40 || y > cssH + 40) continue;
      const look = looks.get(bid);
      const eff = look.eff;
      drawPillText(b.text, p.x, y, {
        size: 15.5,
        weight: 700,
        color: [255, 240, 214],
        alpha: 0.72 + 0.28 * eff,
        maxWidth: Math.min(cssW - 40, 260),
        bgAlpha: 0.6,
      });
    }
    ctx.restore();
  }

  // ---------- render loop ----------

  function scheduleFrame() {
    if (rafId || destroyed) return;
    rafId = requestAnimationFrame(frame);
  }

  function requestRender() { scheduleFrame(); }

  function frame(ts) {
    rafId = 0;
    if (destroyed) return;
    renderNow(ts);
    if (pulses.size > 0 || linkSource) scheduleFrame();
    if (hooks.onFrame) hooks.onFrame();
  }

  function renderNow(ts) {
    if (!cssW || !cssH) return;
    const k = view.k;
    const doc = store.getDoc();

    const looks = new Map();
    for (const [bid, info] of lights) {
      let pulse = 0;
      const p0 = pulses.get(bid);
      if (p0 !== undefined) {
        const t = (ts - p0) / 1300;
        if (t >= 1) pulses.delete(bid);
        else pulse = Math.sin(Math.PI * t) * (1 - t * 0.45);
      }
      const base = info.brightness;
      looks.set(bid, { base, pulse, eff: clamp(base + (1 - base) * 0.35 * pulse, 0, 1) });
    }

    const halfW = cssW / 2 / k, halfH = cssH / 2 / k;
    const B = {
      x0: view.x - halfW, x1: view.x + halfW,
      y0: view.y - halfH, y1: view.y + halfH,
    };
    const pad = 90 / k;
    B.px0 = B.x0 - pad; B.px1 = B.x1 + pad;
    B.py0 = B.y0 - pad; B.py1 = B.y1 + pad;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, cssW, cssH);

    drawStars(B.x0, B.x1, B.y0, B.y1);

    ctx.setTransform(
      dpr * k, 0, 0, dpr * k,
      dpr * (cssW / 2 - view.x * k),
      dpr * (cssH / 2 - view.y * k)
    );

    drawLights(doc, looks, B);
    drawBranches(doc, looks, B);
    drawLinks(doc, looks, B);
    drawNodes(doc, looks, ts, B);
    drawLabels(doc, looks);
  }

  // ---------- selection & public actions ----------

  function select(sel) {
    selected = sel ? { kind: sel.kind, id: sel.id } : null;
    if (hooks.onSelectionChange) hooks.onSelectionChange(selected);
    requestRender();
  }

  function selectById(kind, id) { select({ kind, id }); }

  function clearSelection() { if (selected) select(null); }

  function pulse(beliefId) {
    pulses.set(beliefId, performance.now());
    requestRender();
  }

  function setLights(next) {
    lights = next || new Map();
    requestRender();
  }

  function beginLink(reasonId) {
    linkSource = reasonId;
    canvas.style.cursor = 'crosshair';
    if (hooks.onLinkModeChange) hooks.onLinkModeChange(true);
    requestRender();
  }

  function cancelLink() {
    if (!linkSource) return;
    linkSource = null;
    canvas.style.cursor = '';
    if (hooks.onLinkModeChange) hooks.onLinkModeChange(false);
    requestRender();
  }

  function getAnchorScreen(kind, id) {
    const k = view.k;
    if (kind === 'belief' || kind === 'reason') {
      const e = store.getEntity(kind, id);
      if (!e) return null;
      const p = worldToScreen(e.x, e.y);
      const rWorld = kind === 'belief' ? BELIEF_R : 12;
      return { x: p.x, y: p.y - Math.max(rWorld * k, 12) - 12 };
    }
    if (kind === 'link') {
      const l = store.getLink(id);
      if (!l) return null;
      const ra = store.getReason(l.a), rb = store.getReason(l.b);
      if (!ra || !rb) return null;
      const c = linkCurve(ra, rb);
      const p = worldToScreen(quadPoint(c.ax, c.cx, c.bx, 0.5), quadPoint(c.ay, c.cy, c.by, 0.5));
      return { x: p.x, y: p.y - 12 };
    }
    return null;
  }

  // ---------- gestures ----------

  function startPan() {
    if (!pendingDown) return;
    pan = { sx: pendingDown.sx, sy: pendingDown.sy, vx: view.x, vy: view.y };
    canvas.style.cursor = 'grabbing';
  }

  function startPinch() {
    const pts = [...pointers.values()];
    if (pts.length < 2) return;
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    pinch = {
      d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
      k0: view.k,
      worldMid: screenToWorld(mid.x, mid.y),
    };
  }

  function startDrag(hit) {
    const entity = store.getEntity(hit.kind, hit.id);
    if (!entity) return;
    const world = screenToWorld(pendingDown.sx, pendingDown.sy);
    const list = [];

    if (hit.kind === 'belief') {
      list.push(entity);
      for (const r of store.listReasons(entity.id)) list.push(r);
    } else {
      const reasons = store.listReasons(entity.beliefId);
      const kids = new Map();
      for (const r of reasons) {
        const key = r.parentId || '';
        if (!kids.has(key)) kids.set(key, []);
        kids.get(key).push(r);
      }
      const stack = [entity];
      const seen = new Set();
      while (stack.length) {
        const cur = stack.pop();
        if (seen.has(cur.id)) continue;
        seen.add(cur.id);
        list.push(cur);
        const ch = kids.get(cur.id);
        if (ch) for (const c of ch) stack.push(c);
      }
    }

    drag = {
      items: list.map((en) => ({ entity: en, ox: en.x - world.x, oy: en.y - world.y })),
    };
    canvas.style.cursor = 'grabbing';
  }

  function finishDrag() {
    if (!drag) return;
    const entities = drag.items.map((it) => it.entity);
    drag = null;
    canvas.style.cursor = '';
    store.finishMove(entities);
    requestRender();
  }

  function zoomAt(sx, sy, factor) {
    const before = screenToWorld(sx, sy);
    const k = clamp(view.k * factor, MIN_K, MAX_K);
    if (k === view.k) return;
    view.k = k;
    view.x = before.x - (sx - cssW / 2) / k;
    view.y = before.y - (sy - cssH / 2) / k;
    store.setView(view);
    requestRender();
  }

  function onWheel(e) {
    e.preventDefault();
    const dy = clamp(e.deltaY, -240, 240);
    const speed = e.ctrlKey ? 0.012 : 0.0016;
    zoomAt(e.clientX, e.clientY, Math.exp(-dy * speed));
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      if (drag) finishDrag();
      drag = null; pan = null; pendingDown = null;
      startPinch();
      return;
    }
    if (pointers.size > 2) {
      pendingDown = null; drag = null; pan = null;
      return;
    }

    const hit = hitTest(e.clientX, e.clientY);
    pendingDown = {
      id: e.pointerId, sx: e.clientX, sy: e.clientY,
      t: performance.now(), hit, moved: false,
    };
    pan = null; drag = null; pinch = null;

    if (e.pointerType === 'mouse' && e.button === 1) {
      pendingDown.moved = true;
      startPan();
    }
  }

  function onPointerMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;

    if (pointers.size === 2 && pinch) {
      const pts = [...pointers.values()];
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const k = clamp(pinch.k0 * (d / pinch.d0), MIN_K, MAX_K);
      view.k = k;
      view.x = pinch.worldMid.x - (mid.x - cssW / 2) / k;
      view.y = pinch.worldMid.y - (mid.y - cssH / 2) / k;
      store.setView(view);
      requestRender();
      return;
    }
    if (!pendingDown) return;

    const sx = e.clientX, sy = e.clientY;
    const dx = sx - pendingDown.sx, dy = sy - pendingDown.sy;

    if (!pendingDown.moved && Math.hypot(dx, dy) > 5) {
      pendingDown.moved = true;
      if (pendingDown.hit && (pendingDown.hit.kind === 'belief' || pendingDown.hit.kind === 'reason')) {
        select(pendingDown.hit);
        startDrag(pendingDown.hit);
      } else {
        startPan();
      }
    }

    if (drag) {
      const world = screenToWorld(sx, sy);
      for (const it of drag.items) {
        it.entity.x = world.x + it.ox;
        it.entity.y = world.y + it.oy;
      }
      store.markMoved();
      requestRender();
    } else if (pan) {
      view.x = pan.vx - (sx - pan.sx) / view.k;
      view.y = pan.vy - (sy - pan.sy) / view.k;
      store.setView(view);
      requestRender();
    }
  }

  function onPointerUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);

    if (pointers.size > 0) {
      if (drag) finishDrag();
      drag = null; pan = null; pinch = null; pendingDown = null;
      return;
    }

    pinch = null;
    if (drag) {
      finishDrag();
      pendingDown = null;
      return;
    }
    if (pan) {
      const wasTap = pendingDown && !pendingDown.moved;
      pan = null;
      canvas.style.cursor = '';
      if (wasTap) handleTap(pendingDown);
      pendingDown = null;
      return;
    }
    if (pendingDown && !pendingDown.moved) handleTap(pendingDown);
    pendingDown = null;
  }

  function onPointerCancel(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (drag) finishDrag();
    drag = null; pan = null; pinch = null; pendingDown = null;
    canvas.style.cursor = '';
  }

  function handleTap(p) {
    const now = performance.now();
    const hit = p.hit;
    const key = hit ? hit.kind + ':' + hit.id : 'empty';

    if (linkSource) {
      const src = linkSource;
      if (hit && hit.kind === 'reason') {
        linkSource = null;
        canvas.style.cursor = '';
        if (hit.id !== src) {
          const l = store.addLink(src, hit.id);
          if (l) select({ kind: 'link', id: l.id });
          else select({ kind: 'reason', id: src });
        } else {
          select({ kind: 'reason', id: src });
        }
        if (hooks.onLinkModeChange) hooks.onLinkModeChange(false);
        lastTap = null;
        requestRender();
        return;
      }
      if (hit && hit.kind !== 'reason') {
        lastTap = null;
        return;
      }
      linkSource = null;
      canvas.style.cursor = '';
      if (hooks.onLinkModeChange) hooks.onLinkModeChange(false);
    }

    let isDouble = false;
    if (lastTap && now - lastTap.t <= 440 &&
        Math.hypot(p.sx - lastTap.x, p.sy - lastTap.y) <= 30 &&
        lastTap.key === key) {
      isDouble = true;
    }

    if (isDouble && hit && hit.kind === 'belief') {
      lastTap = null;
      if (hooks.onOpenBelief) hooks.onOpenBelief(hit.id);
      return;
    }
    if (isDouble && !hit) {
      lastTap = null;
      select(null);
      if (hooks.onCreateBelief) hooks.onCreateBelief(screenToWorld(p.sx, p.sy));
      return;
    }
    if (!hit) {
      select(null);
      if (isDouble) { lastTap = null; return; }
      lastTap = { t: now, x: p.sx, y: p.sy, key };
      return;
    }

    lastTap = { t: now, x: p.sx, y: p.sy, key };
    select(hit);
  }

  // ---------- resize & lifecycle ----------

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const tw = Math.max(1, Math.round(w * ratio));
    const th = Math.max(1, Math.round(h * ratio));
    if (w === cssW && h === cssH && ratio === dpr && canvas.width === tw && canvas.height === th) return;
    cssW = w; cssH = h; dpr = ratio;
    canvas.width = tw;
    canvas.height = th;
    requestRender();
    if (hooks.onFrame) hooks.onFrame();
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
  }

  resize();

  return {
    requestRender,
    pulse,
    setLights,
    getSelection: () => selected,
    clearSelection,
    selectById,
    beginLink,
    cancelLink,
    getAnchorScreen,
    worldToScreen,
    screenToWorld,
    resize,
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    },
  };
}
