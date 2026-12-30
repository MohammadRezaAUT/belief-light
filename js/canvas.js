// Belief Light — the infinite dark canvases: «باورها» and «عمل»
// lights, branches, links, tags, spectrum rank and gestures

import { buildTheme } from './themes.js';

const BELIEF_R = 30;
const TASK_R = 7;
const BELIEF_MIN_EFF = 0.56;
const MIN_K = 0.0005;
const MAX_K = 8;

const TAG_COLOR = {
  agahi: [204, 168, 255],
  bavar: [255, 164, 150],
  shohud: [150, 240, 205],
};

function rgbCss(c) { return `rgb(${c[0]}, ${c[1]}, ${c[2]})`; }

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function mix(a, b, t) { return a + (b - a) * t; }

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
  let ctx = canvas.getContext('2d');

  let cssW = 0, cssH = 0, dpr = 1;
  let lights = new Map();
  let view = { ...store.getView() };
  let mode = 'beliefs';
  let ct = buildTheme('amber').canvas;
  let selected = null;
  let linkSource = null;
  let pulses = new Map();
  let rafId = 0;
  let destroyed = false;
  let lastTap = null;

  const colorState = new Map();     // beliefId → { cur, from, to, t0, dur }
  const taskColorState = new Map(); // taskId → { cur, from, to, t0, dur }
  const beliefLayoutCache = new Map();
  let showFull = false;
  const pointers = new Map();
  let pendingDown = null;
  let drag = null;
  let pan = null;
  let pinch = null;
  let bendDrag = null;

  // pro camera: smooth tweens, wheel easing, touch inertia and curve settings
  let curveScale = 1;
  let smooth = true;
  let camTween = null;
  let wheelGoal = null;
  let inertia = null;
  let lastPinch = null;
  let spacePan = false;
  let lastStepTs = 0;
  let hoverCursor = '';
  let lastHoverT = 0;
  let flash = null;

  // ---------- camera ----------

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function cancelCameraMotion() {
    camTween = null;
    wheelGoal = null;
    inertia = null;
  }

  function cameraBusy() {
    return !!(camTween || wheelGoal || inertia);
  }

  function applyView(v) {
    view.x = v.x;
    view.y = v.y;
    view.k = clamp(v.k, MIN_K, MAX_K);
    store.setView(view);
    requestRender();
  }

  function zoomViewAt(base, sx, sy, factor) {
    const k = clamp(base.k * factor, MIN_K, MAX_K);
    if (k === base.k) return { x: base.x, y: base.y, k };
    const wx = base.x + (sx - cssW / 2) / base.k;
    const wy = base.y + (sy - cssH / 2) / base.k;
    return {
      x: wx - (sx - cssW / 2) / k,
      y: wy - (sy - cssH / 2) / k,
      k,
    };
  }

  function viewFromWheelGoal() {
    const g = wheelGoal;
    if (!g) return { x: view.x, y: view.y, k: view.k };
    return {
      k: g.k,
      x: g.wx - (g.sx - cssW / 2) / g.k,
      y: g.wy - (g.sy - cssH / 2) / g.k,
    };
  }

  function flyTo(target, dur = 240) {
    const k = clamp(target.k, MIN_K, MAX_K);
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || !Number.isFinite(k)) return;
    wheelGoal = null;
    inertia = null;
    const to = { x: target.x, y: target.y, k };
    if (!smooth || reduceMotion() || !cssW) {
      camTween = null;
      applyView(to);
      return;
    }
    camTween = {
      from: { x: view.x, y: view.y, k: view.k },
      to,
      t0: performance.now(),
      dur: Math.max(1, dur),
    };
    scheduleFrame();
  }

  function zoomStepBy(factor, sx, sy) {
    if (!cssW) return;
    const cx = sx === undefined ? cssW / 2 : sx;
    const cy = sy === undefined ? cssH / 2 : sy;
    const base = camTween ? camTween.to : (wheelGoal ? viewFromWheelGoal() : view);
    const target = zoomViewAt(base, cx, cy, factor);
    flyTo(target, 190);
  }

  function zoomTo(k) {
    flyTo({ x: view.x, y: view.y, k: clamp(k, MIN_K, MAX_K) }, 240);
  }

  function stepCamera(ts) {
    if (!cssW) return;
    let dt = ts - lastStepTs;
    if (!(dt > 0) || dt > 100) dt = 16;
    dt = Math.min(dt, 64);
    lastStepTs = ts;
    if (camTween) {
      const t = camTween.dur > 0 ? clamp((ts - camTween.t0) / camTween.dur, 0, 1) : 1;
      const e = easeOutCubic(t);
      const a = camTween.from, b = camTween.to;
      view.k = Math.exp(mix(Math.log(a.k), Math.log(b.k), e));
      view.x = mix(a.x, b.x, e);
      view.y = mix(a.y, b.y, e);
      if (t >= 1) {
        view.x = b.x; view.y = b.y; view.k = b.k;
        camTween = null;
      }
      store.setView(view);
      return;
    }
    if (wheelGoal) {
      const g = wheelGoal;
      const a = 1 - Math.exp(-dt / 38);
      const nk = Math.exp(mix(Math.log(view.k), Math.log(g.k), a));
      view.k = nk;
      view.x = g.wx - (g.sx - cssW / 2) / nk;
      view.y = g.wy - (g.sy - cssH / 2) / nk;
      if (Math.abs(Math.log(g.k / nk)) < 0.0015) {
        const target = viewFromWheelGoal();
        view.x = target.x; view.y = target.y; view.k = target.k;
        wheelGoal = null;
      }
      store.setView(view);
      return;
    }
    if (inertia) {
      const it = inertia;
      it.vlog *= Math.exp(-dt / 190);
      const nk = clamp(view.k * Math.exp((it.vlog * dt) / 1000), MIN_K, MAX_K);
      view.k = nk;
      view.x = it.wx - (it.sx - cssW / 2) / nk;
      view.y = it.wy - (it.sy - cssH / 2) / nk;
      it.age += dt;
      if (Math.abs(it.vlog) < 0.2 || it.age > 820 || nk === MIN_K || nk === MAX_K) inertia = null;
      store.setView(view);
    }
  }

  function zoomImmediateAt(sx, sy, factor) {
    const target = zoomViewAt(view, sx, sy, factor);
    if (target.k === view.k) return;
    applyView(target);
  }

  function worldToScreen(wx, wy) {
    return { x: (wx - view.x) * view.k + cssW / 2, y: (wy - view.y) * view.k + cssH / 2 };
  }

  function screenToWorld(sx, sy) {
    return { x: view.x + (sx - cssW / 2) / view.k, y: view.y + (sy - cssH / 2) / view.k };
  }

  function px(n) { return n / view.k; }

  function beliefEff() { return Math.max(view.k, BELIEF_MIN_EFF); }

  // ---------- mode helpers ----------

  function isKindInMode(kind) {
    if (kind === 'belief') return true;
    if (mode === 'beliefs') return kind === 'reason';
    return kind === 'task';
  }

  function isArchivedBeliefId(id) {
    const doc = store.getDoc();
    const b = doc.beliefs[id];
    return !!(b && b.archived);
  }

  function nodeArchived(kind, entity) {
    if (!entity) return false;
    if (kind === 'belief') return !!entity.archived;
    return isArchivedBeliefId(entity.beliefId);
  }

  function linkEnds(l) {
    const ka = store.nodeKind(l.a), kb = store.nodeKind(l.b);
    if (!ka || !kb) return null;
    if (!isKindInMode(ka) || !isKindInMode(kb)) return null;
    const ea = store.getEntity(ka, l.a), eb = store.getEntity(kb, l.b);
    if (!ea || !eb) return null;
    if (nodeArchived(ka, ea) || nodeArchived(kb, eb)) return null;
    return { ea, eb, ka, kb };
  }

  function beliefRadius(info) {
    const touches = info ? info.touches || 0 : 0;
    const linkFactor = 1 + 0.2 * Math.min(touches, 5);
    if (mode === 'action') {
      const done = info ? info.done : 0;
      const actFactor = 1 + 0.55 * (done / (done + 5));
      return BELIEF_R * linkFactor * actFactor;
    }
    return BELIEF_R * linkFactor;
  }

  function taskBreadth(info, t) {
    if (!info || !info.taskBreadth) return 1;
    return Math.max(1, info.taskBreadth.get(t.id) || 1);
  }

  function taskRadiusFor(info, t) {
    return TASK_R * (1 + 0.5 * Math.min(taskBreadth(info, t) - 1, 5));
  }

  function taskMetrics(info, t, look, T, done) {
    const breadth = taskBreadth(info, t);
    const pri = Math.min((breadth - 1) / 3, 1);
    const base = done ? mixc(look.color, [170, 186, 186], 0.6) : mixc(look.color, T.taskHi, 0.34);
    const target = mixc(base, T.priority, 0.72 * pri);
    return { breadth, pri, target, r: taskRadiusFor(info, t) };
  }

  function reasonLook(info, r) {
    const w = info.weights.get(r.id) || 0.35;
    const kids = info.reasonKids.get(r.id) || 0;
    const links = info.reasonLinks.get(r.id) || 0;
    const growCount = kids + links;
    const grow = 1 + 0.3 * Math.min(growCount, 5) + 0.18 * Math.min(Math.max(growCount - 5, 0), 8);
    return { w, kids, links, growCount, grow, rr: (5 + 7 * w) * grow };
  }

  function beliefLayout(info, b) {
    const baseR = beliefRadius(info);
    const text = b.text || '';
    const sig = text + '|' + Math.round(baseR * 10);
    const cached = beliefLayoutCache.get(b.id);
    if (cached && cached.sig === sig) return cached;

    const font = 16;
    const weight = 700;
    const lineH = font * 1.72;
    let R = baseR;
    let lines = [];
    for (let i = 0; i < 12; i++) {
      const wrapW = Math.max(40, R * 1.62);
      setPillFont(font, weight);
      lines = wrapLines(text, wrapW);
      let maxW = 0;
      for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln).width);
      const needH = lines.length * lineH;
      if (maxW <= wrapW && needH <= R * 1.66) break;
      R *= 1.2;
      if (R >= 230) {
        R = 230;
        setPillFont(font, weight);
        lines = wrapLines(text, R * 1.62);
        break;
      }
    }
    const res = { sig, R, lines, font, weight, lineH, baseR };
    beliefLayoutCache.set(b.id, res);
    return res;
  }

  function nodeRadiusByKind(kind, e) {
    if (!e) return 0;
    if (kind === 'belief') return (beliefLayout(lights.get(e.id), e).R * beliefEff()) / view.k;
    if (kind === 'reason') {
      const info = lights.get(e.beliefId);
      return info ? reasonLook(info, e).rr : 8;
    }
    if (kind === 'task') {
      const info = lights.get(e.beliefId);
      return taskRadiusFor(info, e);
    }
    return 0;
  }

  function tagColor(tag) {
    return TAG_COLOR[tag] || null;
  }

  function hexColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return [255, 200, 130];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function voiceButtonGeom(p, R) {
    const r = clamp(R * 0.24, 8, 15);
    return { x: p.x - R * 0.74, y: p.y + R * 0.74, r };
  }

  function drawVoiceButton(p, R, col, playing) {
    const T = ct;
    const vb = voiceButtonGeom(p, R);
    ctx.save();
    ctx.beginPath();
    ctx.arc(vb.x, vb.y, vb.r, 0, Math.PI * 2);
    ctx.fillStyle = rgba(mixc(T.beliefBody, col, 0.3), 0.96);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = rgba(mixc(col, T.rimMix, 0.2), 0.92);
    ctx.stroke();
    ctx.fillStyle = rgba(mixc(T.beliefText, col, 0.15), 0.96);
    if (playing) {
      const bw = Math.max(1.8, vb.r * 0.22);
      const bh = vb.r * 0.78;
      const off = vb.r * 0.24;
      ctx.fillRect(vb.x - off - bw / 2, vb.y - bh / 2, bw, bh);
      ctx.fillRect(vb.x + off - bw / 2, vb.y - bh / 2, bw, bh);
    } else {
      const s = vb.r * 0.54;
      ctx.beginPath();
      ctx.moveTo(vb.x - s * 0.5, vb.y - s);
      ctx.lineTo(vb.x + s * 0.85, vb.y);
      ctx.lineTo(vb.x - s * 0.5, vb.y + s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBeliefTags(tags, p, R) {
    const list = Array.isArray(tags) ? tags.filter((t) => t && t.name) : [];
    if (!list.length) return;
    const T = ct;
    ctx.save();
    ctx.font = '600 10.5px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = Math.min(cssW - 24, 280);
    const h = 20;
    const gap = 6;
    const rows = [];
    let row = [];
    let rowW = 0;
    for (const tag of list) {
      const raw = String(tag.name);
      const name = raw.length > 14 ? raw.slice(0, 13) + '…' : raw;
      const w = Math.min(maxW, ctx.measureText(name).width + 16);
      if (row.length && rowW + gap + w > maxW) {
        rows.push({ items: row, w: rowW });
        row = [];
        rowW = 0;
      }
      row.push({ name, w, color: hexColor(tag.color) });
      rowW += (row.length > 1 ? gap : 0) + w;
    }
    if (row.length) rows.push({ items: row, w: rowW });
    let ty = p.y + R + 16;
    for (const r of rows) {
      let x = p.x + r.w / 2;
      for (const it of r.items) {
        const cx = x - it.w / 2;
        roundedRect(cx, ty, it.w, h, h / 2);
        ctx.fillStyle = rgba(it.color, 0.2);
        ctx.fill();
        roundedRect(cx, ty, it.w, h, h / 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(it.color, 0.78);
        ctx.stroke();
        ctx.fillStyle = rgba(T.light ? mixc(it.color, [20, 16, 12], 0.35) : mixc(it.color, [255, 255, 255], 0.55), 0.98);
        ctx.fillText(it.name, cx + it.w / 2, ty + h / 2 + 0.5);
        x -= it.w + gap;
      }
      ty += h + 5;
    }
    ctx.restore();
  }

  // ---------- curves ----------

  function branchCurve(parent, pr, child, cr, bendOverride) {
    const dx = child.x - parent.x, dy = child.y - parent.y;
    const dist = Math.hypot(dx, dy) || 1;
    const tA = Math.min(pr, dist * 0.42);
    const tB = Math.min(cr, dist * 0.42);
    const ax = parent.x + (dx / dist) * tA, ay = parent.y + (dy / dist) * tA;
    const bx = child.x - (dx / dist) * tB, by = child.y - (dy / dist) * tB;
    const ndx = bx - ax, ndy = by - ay;
    const span = Math.hypot(ndx, ndy) || 1;
    const sign = hashStr(child.id) > 0.5 ? 1 : -1;
    const manualLimit = Math.max(500, span * 2.2);
    const bend = Number.isFinite(bendOverride)
      ? clamp(bendOverride, -manualLimit, manualLimit)
      : Math.min(60, span * 0.16) * sign * curveScale;
    return {
      ax, ay,
      cx: (ax + bx) / 2 - (ndy / span) * bend,
      cy: (ay + by) / 2 + (ndx / span) * bend,
      bx, by,
    };
  }

  function curveBetween(ea, eb, ra, rb, bendOverride) {
    const dx0 = eb.x - ea.x, dy0 = eb.y - ea.y;
    const dist0 = Math.hypot(dx0, dy0) || 1;
    const tA = Math.min(ra, dist0 * 0.45);
    const tB = Math.min(rb, dist0 * 0.45);
    const ax = ea.x + (dx0 / dist0) * tA, ay = ea.y + (dy0 / dist0) * tA;
    const bx = eb.x - (dx0 / dist0) * tB, by = eb.y - (dy0 / dist0) * tB;
    const dx = bx - ax, dy = by - ay;
    const span = Math.hypot(dx, dy) || 1;
    const sign = hashStr(ea.id + '|' + eb.id) > 0.5 ? 1 : -1;
    const manualLimit = Math.max(1200, span * 2.6);
    const bend = Number.isFinite(bendOverride)
      ? clamp(bendOverride, -manualLimit, manualLimit)
      : Math.min(150, span * 0.24) * sign * curveScale;
    return {
      ax, ay,
      cx: (ax + bx) / 2 - (dy / span) * bend,
      cy: (ay + by) / 2 + (dx / span) * bend,
      bx, by,
    };
  }

  function linkCurveFor(l) {
    const ends = linkEnds(l);
    if (!ends) return null;
    const ra = nodeRadiusByKind(ends.ka, ends.ea);
    const rb = nodeRadiusByKind(ends.kb, ends.eb);
    const c = curveBetween(ends.ea, ends.eb, ra, rb, l.bend);
    return { c, ea: ends.ea, eb: ends.eb, ka: ends.ka, kb: ends.kb };
  }

  function lineGeometry() {
    if (!selected) return null;
    if (selected.kind === 'link') {
      const l = store.getLink(selected.id);
      if (!l) return null;
      const g = linkCurveFor(l);
      if (!g) return null;
      return { kind: 'link', id: l.id, c: g.c, entity: l };
    }
    if (selected.kind === 'reason' && mode === 'beliefs') {
      const r = store.getReason(selected.id);
      if (!r) return null;
      const info = lights.get(r.beliefId);
      if (!info) return null;
      const parent = r.parentId ? store.getReason(r.parentId) : store.getBelief(r.beliefId);
      if (!parent) return null;
      const pr = r.parentId ? reasonLook(info, parent).rr : beliefLayout(info, parent).R;
      const c = branchCurve(parent, pr, r, reasonLook(info, r).rr, r.bend);
      return { kind: 'reason', id: r.id, c, entity: r };
    }
    if (selected.kind === 'task' && mode === 'action') {
      const t = store.getTask(selected.id);
      if (!t) return null;
      const b = store.getBelief(t.beliefId);
      const info = lights.get(t.beliefId);
      if (!b || !info) return null;
      const layout = beliefLayout(info, b);
      const c = branchCurve(b, layout.R, t, taskRadiusFor(info, t), t.bend);
      return { kind: 'task', id: t.id, c, entity: t };
    }
    return null;
  }

  function lineMidScreen(c) {
    const wx = quadPoint(c.ax, c.cx, c.bx, 0.5);
    const wy = quadPoint(c.ay, c.cy, c.by, 0.5);
    return worldToScreen(wx, wy);
  }

  function findLineHandle(sx, sy) {
    const g = lineGeometry();
    if (!g) return null;
    const p = lineMidScreen(g.c);
    if (Math.hypot(p.x - sx, p.y - sy) <= 20) return g;
    return null;
  }

  function startBendDrag(g) {
    const c = g.c;
    const dx = c.bx - c.ax, dy = c.by - c.ay;
    const span = Math.hypot(dx, dy) || 1;
    bendDrag = {
      entity: g.entity,
      kind: g.kind,
      id: g.id,
      mid: { x: (c.ax + c.bx) / 2, y: (c.ay + c.by) / 2 },
      perp: { x: -dy / span, y: dx / span },
      limit: g.kind === 'link' ? Math.max(1200, span * 2.6) : Math.max(500, span * 2.2),
    };
    refreshCursor();
  }

  function updateBendDrag(sx, sy) {
    if (!bendDrag) return;
    const w = screenToWorld(sx, sy);
    const d = (w.x - bendDrag.mid.x) * bendDrag.perp.x + (w.y - bendDrag.mid.y) * bendDrag.perp.y;
    bendDrag.entity.bend = clamp(2 * d, -bendDrag.limit, bendDrag.limit);
    store.markMoved();
    requestRender();
  }

  function finishBendDrag() {
    if (!bendDrag) return;
    const e = bendDrag.entity;
    bendDrag = null;
    hoverCursor = '';
    refreshCursor();
    store.finishMove([e]);
    requestRender();
  }

  // ---------- cursor ----------

  function refreshCursor() {
    let c = '';
    if (linkSource) c = 'crosshair';
    else if (drag || pan || bendDrag) c = 'grabbing';
    else if (spacePan) c = 'grab';
    else if (hoverCursor) c = hoverCursor;
    canvas.style.cursor = c;
  }

  function setHoverCursor(c) {
    if (hoverCursor === c) return;
    hoverCursor = c;
    refreshCursor();
  }

  function updateHover(sx, sy) {
    if (linkSource || drag || pan || bendDrag || pendingDown) return;
    if (spacePan) { setHoverCursor(''); return; }
    const now = performance.now();
    if (now - lastHoverT < 55) return;
    lastHoverT = now;
    if (findLineHandle(sx, sy)) { setHoverCursor('pointer'); return; }
    const hit = hitTest(sx, sy);
    setHoverCursor(hit ? 'pointer' : '');
  }

  // ---------- colour transitions ----------

  function animInto(map, key, target, ts, dur = 950) {
    let st = map.get(key);
    if (!st) {
      st = { cur: target.slice(), from: target.slice(), to: target.slice(), t0: ts, dur: 0 };
      map.set(key, st);
      return st.cur;
    }
    if (st.to[0] !== target[0] || st.to[1] !== target[1] || st.to[2] !== target[2]) {
      st.from = st.cur.slice();
      st.to = target.slice();
      st.t0 = ts;
      st.dur = dur;
    }
    if (st.dur > 0) {
      const t = clamp((ts - st.t0) / st.dur, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      st.cur = [
        Math.round(mix(st.from[0], st.to[0], e)),
        Math.round(mix(st.from[1], st.to[1], e)),
        Math.round(mix(st.from[2], st.to[2], e)),
      ];
      if (t >= 1) { st.cur = st.to.slice(); st.dur = 0; }
    } else {
      st.cur = target.slice();
    }
    return st.cur;
  }

  function colorAnimating() {
    for (const st of colorState.values()) if (st.dur > 0) return true;
    for (const st of taskColorState.values()) if (st.dur > 0) return true;
    return false;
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
    ctx.font = `${weight} ${size}px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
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
    ctx.fillStyle = rgba(ct.pillBg, opt.bgAlpha);
    ctx.fill();
    ctx.fillStyle = rgba(opt.color, opt.alpha);
    ctx.fillText(shown, x, y + 0.5);
    if (opt.strike) {
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 2, y + 0.5);
      ctx.lineTo(x + w / 2 + 2, y + 0.5);
      ctx.lineWidth = Math.max(1.2, opt.size * 0.09);
      ctx.strokeStyle = rgba(opt.color, opt.alpha * 0.9);
      ctx.stroke();
    }
  }

  // ---------- wrapped glass cards & link labels ----------

  function wrapLines(text, maxWidth) {
    const out = [];
    const paras = String(text || '').split('\n');
    for (const para of paras) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); continue; }
      let line = '';
      for (let word of words) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width <= maxWidth) { line = test; continue; }
        if (line) { out.push(line); line = ''; }
        while (ctx.measureText(word).width > maxWidth && word.length > 1) {
          let lo = 1, hi = word.length - 1;
          while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (ctx.measureText(word.slice(0, mid)).width <= maxWidth) lo = mid;
            else hi = mid - 1;
          }
          out.push(word.slice(0, lo));
          word = word.slice(lo);
        }
        line = word;
      }
      if (line) out.push(line);
    }
    while (out.length && out[0] === '') out.shift();
    while (out.length && out[out.length - 1] === '') out.pop();
    return out;
  }

  function fullCardLayout(text, cx, nodeTop, nodeBottom, maxWidth, size, weight) {
    if (!text) return null;
    setPillFont(size, weight);
    const lines = wrapLines(text, maxWidth);
    if (!lines.length) return null;
    let maxW = 0;
    for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln).width);
    const lineH = size * 1.78;
    const padX = 13, padY = 10;
    const w = Math.min(maxWidth, Math.max(maxW, 28)) + padX * 2;
    const h = lines.length * lineH + padY * 2;
    const x0 = clamp(cx - w / 2, 8, Math.max(8, cssW - w - 8));
    let y0 = nodeBottom + 10;
    if (y0 + h > cssH - 8) y0 = Math.max(8, nodeTop - 10 - h);
    return { x: x0, y: y0, w, h, lines, lineH, padX, padY, size, weight };
  }

  function drawFullCard(lay, color, strike) {
    if (!lay) return;
    const { x, y, w, h, lines, lineH, padX, padY, size } = lay;
    const T = ct;
    ctx.save();
    roundedRect(x, y, w, h, 14);
    ctx.shadowColor = T.light ? 'rgba(30, 22, 16, 0.2)' : rgba(color, 0.32);
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, rgba(T.cardBg, T.light ? 0.94 : 0.72));
    g.addColorStop(0.5, rgba(T.cardMid, T.light ? 0.94 : 0.66));
    g.addColorStop(1, rgba(T.cardBot, T.light ? 0.95 : 0.7));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowColor = 'rgba(0, 0, 0, 0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    roundedRect(x, y, w, h, 14);
    const tint = ctx.createLinearGradient(x, y, x + w, y + h);
    tint.addColorStop(0, rgba(color, T.light ? 0.1 : 0.16));
    tint.addColorStop(0.55, rgba(color, T.light ? 0.03 : 0.05));
    tint.addColorStop(1, rgba(color, T.light ? 0.08 : 0.12));
    ctx.fillStyle = tint;
    ctx.fill();

    roundedRect(x, y, w, h, 14);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = rgba(color, 0.52);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 12, y + 1.2);
    ctx.lineTo(x + w - 12, y + 1.2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = T.light ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    ctx.font = `${lay.weight} ${size}px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textColor = strike ? mixc(color, [170, 186, 190], 0.45) : mixc(T.cardText, color, 0.28);
    ctx.fillStyle = rgba(textColor, strike ? 0.55 : 0.96);
    for (let i = 0; i < lines.length; i++) {
      const ly = y + padY + lineH * (i + 0.5);
      ctx.fillText(lines[i], x + w / 2, ly);
      if (strike) {
        const lw = ctx.measureText(lines[i]).width;
        ctx.beginPath();
        ctx.moveTo(x + w / 2 - lw / 2 - 2, ly);
        ctx.lineTo(x + w / 2 + lw / 2 + 2, ly);
        ctx.lineWidth = Math.max(1.2, size * 0.09);
        ctx.strokeStyle = rgba(textColor, 0.6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function linkLabelLayout(l) {
    const txt = (l.text || '').trim();
    if (!txt) return null;
    const g = linkCurveFor(l);
    if (!g) return null;
    const c = g.c;
    const mxw = quadPoint(c.ax, c.cx, c.bx, 0.5);
    const myw = quadPoint(c.ay, c.cy, c.by, 0.5);
    const p = worldToScreen(mxw, myw);
    let angle = Math.atan2(c.by - c.ay, c.bx - c.ax);
    if (Math.cos(angle) < 0) angle += Math.PI;
    const chordPx = Math.hypot(c.bx - c.ax, c.by - c.ay) * view.k;
    if (chordPx < 44) return null;
    const maxW = Math.max(50, Math.min(230, cssW - 60, chordPx * 0.82));
    setPillFont(12.5, 600);
    const shown = fitText(txt, maxW);
    const w = ctx.measureText(shown).width + 12.5 * 0.62 * 2;
    const h = 12.5 * 1.85;
    return { x: p.x, y: p.y, angle, shown, w, h, size: 12.5, weight: 600 };
  }

  function drawLinkLabel(l, T) {
    const lay = linkLabelLayout(l);
    if (!lay) return;
    const hiCol = mode === 'beliefs' ? T.reasonHi : T.taskHi;
    const txtCol = ct.light ? T.reason : hiCol;
    ctx.save();
    ctx.translate(lay.x, lay.y);
    ctx.rotate(lay.angle);
    roundedRect(-lay.w / 2, -lay.h / 2, lay.w, lay.h, lay.h / 2);
    ctx.fillStyle = rgba(ct.pillBg, 0.76);
    ctx.fill();
    roundedRect(-lay.w / 2, -lay.h / 2, lay.w, lay.h, lay.h / 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(txtCol, 0.5);
    ctx.stroke();
    ctx.font = `${lay.weight} ${lay.size}px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(txtCol, 0.96);
    ctx.fillText(lay.shown, 0, 0.5);
    ctx.restore();
  }

  function linkLabelHit(l, sx, sy) {
    const lay = linkLabelLayout(l);
    if (!lay) return false;
    const dx = sx - lay.x, dy = sy - lay.y;
    const cos = Math.cos(lay.angle), sin = Math.sin(lay.angle);
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    return Math.abs(lx) <= lay.w / 2 + 3 && Math.abs(ly) <= lay.h / 2 + 3;
  }

  // ---------- hit testing ----------

  function hitTest(sx, sy) {
    const doc = store.getDoc();
    const k = view.k;
    let best = null, bestD = Infinity;

    if (!linkSource) {
      for (const b of Object.values(doc.beliefs)) {
        if (b.deleted || b.archived) continue;
        if (!hooks.hasVoice || !hooks.hasVoice(b.id)) continue;
        const info = lights.get(b.id);
        const R = beliefLayout(info, b).R * beliefEff();
        const p = worldToScreen(b.x, b.y);
        const vb = voiceButtonGeom(p, R);
        if (Math.hypot(vb.x - sx, vb.y - sy) <= Math.max(vb.r + 5, 14)) {
          return { kind: 'voice', id: b.id };
        }
      }
    }

    if (mode === 'beliefs') {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        if (isArchivedBeliefId(r.beliefId)) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const look = reasonLook(info, r);
        const p = worldToScreen(r.x, r.y);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d <= Math.max(16, look.rr * k + 2) && d < bestD) { bestD = d; best = { kind: 'reason', id: r.id }; }
      }
      if (best) return best;
    } else {
      for (const t of Object.values(doc.tasks)) {
        if (t.deleted) continue;
        if (isArchivedBeliefId(t.beliefId)) continue;
        const info = lights.get(t.beliefId);
        if (!info) continue;
        const rw = taskRadiusFor(info, t);
        const p = worldToScreen(t.x, t.y);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d <= Math.max(16, rw * k + 3) && d < bestD) { bestD = d; best = { kind: 'task', id: t.id }; }
      }
      if (best) return best;
    }

    for (const b of Object.values(doc.beliefs)) {
      if (b.deleted || b.archived) continue;
      const info = lights.get(b.id);
      const rr = beliefLayout(info, b).R * beliefEff();
      const p = worldToScreen(b.x, b.y);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d <= Math.max(18, rr) && d < bestD) { bestD = d; best = { kind: 'belief', id: b.id }; }
    }
    if (best) return best;

    for (const l of Object.values(doc.links)) {
      if (l.deleted) continue;
      const g = linkCurveFor(l);
      if (!g) continue;
      const c = g.c;
      for (let i = 2; i <= 12; i++) {
        const t = i / 14;
        const p = worldToScreen(quadPoint(c.ax, c.cx, c.bx, t), quadPoint(c.ay, c.cy, c.by, t));
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d <= 11 && d < bestD) { bestD = d; best = { kind: 'link', id: l.id }; }
      }
      if (linkLabelHit(l, sx, sy)) { best = { kind: 'link', id: l.id }; bestD = 0; }
    }
    if (best) return best;

    // labels
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    let hitLabel = null;

    if (mode === 'beliefs') {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        if (isArchivedBeliefId(r.beliefId)) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const look = reasonLook(info, r);
        const p = worldToScreen(r.x, r.y);
        const rad = Math.max(look.rr * k, 6);
        if (showFull) {
          if (k >= 0.3) {
            const maxW = Math.min(300, cssW - 32);
            const lay = fullCardLayout(r.text, p.x, p.y - rad, p.y + rad, maxW, 14, 500);
            if (lay && sx >= lay.x && sx <= lay.x + lay.w && sy >= lay.y && sy <= lay.y + lay.h) {
              hitLabel = { kind: 'reason', id: r.id };
              break;
            }
          }
        } else if (k >= 0.42) {
          const y = p.y + rad + 15;
          if (pillContains(r.text, p.x, y, 12.5, 500, Math.min(cssW - 40, 190), sx, sy)) {
            hitLabel = { kind: 'reason', id: r.id };
            break;
          }
        }
        if (!hitLabel && r.tag && k >= 0.45) {
          const tc = tagColor(r.tag);
          if (tc) {
            const ty = p.y - (look.rr * k * 1.28 + 3) - 14;
            if (pillContains(store.tagLabel(r.tag), p.x, ty, 11.5, 600, 120, sx, sy)) {
              hitLabel = { kind: 'reason', id: r.id };
              break;
            }
          }
        }
      }
    } else {
      for (const t of Object.values(doc.tasks)) {
        if (t.deleted) continue;
        if (isArchivedBeliefId(t.beliefId)) continue;
        const info = lights.get(t.beliefId);
        if (!info) continue;
        const rw = taskRadiusFor(info, t);
        const p = worldToScreen(t.x, t.y);
        const rad = Math.max(rw * k, 6);
        if (showFull) {
          if (k >= 0.3) {
            const maxW = Math.min(300, cssW - 32);
            const lay = fullCardLayout(t.text, p.x, p.y - rad, p.y + rad, maxW, 14, 500);
            if (lay && sx >= lay.x && sx <= lay.x + lay.w && sy >= lay.y && sy <= lay.y + lay.h) {
              hitLabel = { kind: 'task', id: t.id };
              break;
            }
          }
        } else if (k >= 0.42) {
          const y = p.y + rad + 15;
          if (pillContains(t.text, p.x, y, 13, 500, Math.min(cssW - 40, 210), sx, sy)) {
            hitLabel = { kind: 'task', id: t.id };
            break;
          }
        }
      }
    }
    ctx.restore();
    return hitLabel;
  }

  // ---------- drawing ----------

  function drawStars(theme, minX, maxX, minY, maxY) {
    const k = view.k;
    const starCol = mode === 'action' ? theme.starAction : theme.star;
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
        ctx.fillStyle = rgba(starCol, 0.07 + 0.2 * h2);
        ctx.fillRect(p.x, p.y, size, size);
      }
    }
  }

  function drawActionAurora() {
    const T = ct;
    ctx.save();
    ctx.globalCompositeOperation = T.light ? 'source-over' : 'lighter';
    let g = ctx.createRadialGradient(
      cssW * 0.2, cssH * 0.12, 0,
      cssW * 0.2, cssH * 0.12, Math.max(cssW, cssH) * 0.8
    );
    g.addColorStop(0, rgba(T.auroraA, T.light ? 0.16 : 0.11));
    g.addColorStop(0.45, rgba(T.auroraA, T.light ? 0.05 : 0.035));
    g.addColorStop(1, rgba(T.auroraA, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);
    g = ctx.createRadialGradient(
      cssW * 0.86, cssH * 0.2, 0,
      cssW * 0.86, cssH * 0.2, Math.max(cssW, cssH) * 0.72
    );
    g.addColorStop(0, rgba(T.auroraB, T.light ? 0.13 : 0.085));
    g.addColorStop(0.5, rgba(T.auroraB, T.light ? 0.04 : 0.028));
    g.addColorStop(1, rgba(T.auroraB, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.restore();
  }

  function drawLights(doc, looks, B) {
    const T = ct;
    ctx.save();
    ctx.globalCompositeOperation = T.light ? 'source-over' : 'lighter';

    for (const bid of looks.keys()) {
      const b = doc.beliefs[bid];
      if (!b || b.deleted || b.archived) continue;
      const look = looks.get(bid);
      const eff = look.eff;
      const info = lights.get(bid);
      const layout = info ? beliefLayout(info, b) : null;
      const extra = layout ? Math.max(0, layout.R - BELIEF_R) * 3.2 : 0;
      const R = 90 + 1500 * eff + extra;
      if (b.x + R < B.x0 || b.x - R > B.x1 || b.y + R < B.y0 || b.y - R > B.y1) continue;
      if (R * view.k < 8) continue;
      const a0 = T.light
        ? 0.03 + 0.2 * eff + 0.04 * look.pulse
        : 0.035 + 0.42 * eff + 0.1 * look.pulse;
      const col = mode === 'action' ? mixc(look.color, T.aura, 0.42) : look.color;
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, R);
      g.addColorStop(0, rgba(col, a0));
      g.addColorStop(0.2, rgba(col, a0 * 0.55));
      g.addColorStop(0.5, rgba(col, a0 * 0.2));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mode === 'beliefs') {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        if (isArchivedBeliefId(r.beliefId)) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const look = reasonLook(info, r);
        if (!look.growCount) continue;
        if (look.rr * view.k < 2.2) continue;
        const b = doc.beliefs[r.beliefId];
        if (!b || b.deleted) continue;
        const n = Math.min(look.growCount, 8);
        const R = look.rr * (2.2 + 0.25 * n);
        if (r.x + R < B.x0 || r.x - R > B.x1 || r.y + R < B.y0 || r.y - R > B.y1) continue;
        const lookB = looks.get(r.beliefId);
        const eff = lookB ? lookB.eff : 0;
        const a0 = (T.light ? 0.55 : 1) * (0.05 + 0.035 * n) * (0.35 + 0.65 * look.w) * (0.5 + 0.5 * eff);
        const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, R);
        g.addColorStop(0, rgba(T.reasonHi, a0));
        g.addColorStop(0.45, rgba(T.reason, a0 * 0.45));
        g.addColorStop(1, rgba(T.reason, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(r.x, r.y, R, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted || !r.tag) continue;
        if (isArchivedBeliefId(r.beliefId)) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const tc = tagColor(r.tag);
        if (!tc) continue;
        const look = reasonLook(info, r);
        if (look.rr * view.k < 2.2) continue;
        const R = look.rr * 3.2;
        if (r.x + R < B.x0 || r.x - R > B.x1 || r.y + R < B.y0 || r.y - R > B.y1) continue;
        const lookB = looks.get(r.beliefId);
        const eff = lookB ? lookB.eff : 0;
        const a0 = (T.light ? 0.6 : 1) * (0.14 + 0.08 * Math.min(look.growCount, 6)) * (0.6 + 0.4 * eff);
        const tg = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, R);
        tg.addColorStop(0, rgba(tc, a0));
        tg.addColorStop(0.5, rgba(tc, a0 * 0.4));
        tg.addColorStop(1, rgba(tc, 0));
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(r.x, r.y, R, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBranches(doc, looks, B) {
    if (mode !== 'beliefs') return;
    const T = ct;
    ctx.save();
    ctx.globalCompositeOperation = T.light ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    for (const r of Object.values(doc.reasons)) {
      if (r.deleted) continue;
      if (isArchivedBeliefId(r.beliefId)) continue;
      const info = lights.get(r.beliefId);
      if (!info) continue;
      const look = reasonLook(info, r);
      const parent = r.parentId ? doc.reasons[r.parentId] : doc.beliefs[r.beliefId];
      if (!parent || parent.deleted) continue;
      let pr;
      if (r.parentId) {
        pr = reasonLook(info, parent).rr;
      } else {
        pr = beliefLayout(info, parent).R;
      }
      const c = branchCurve(parent, pr, r, look.rr, r.bend);
      const minx = Math.min(c.ax, c.cx, c.bx), maxx = Math.max(c.ax, c.cx, c.bx);
      const miny = Math.min(c.ay, c.cy, c.by), maxy = Math.max(c.ay, c.cy, c.by);
      if (maxx < B.px0 || minx > B.px1 || maxy < B.py0 || miny > B.py1) continue;
      const lookB = looks.get(r.beliefId);
      const eff = lookB ? lookB.eff : 0;
      const growB = 1 + 0.16 * Math.min(look.growCount, 10);
      const mult = T.light ? 2.8 : 1;
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.quadraticCurveTo(c.cx, c.cy, c.bx, c.by);
      ctx.lineWidth = px((7 + 5 * look.w) * (1 + 0.10 * Math.min(look.kids, 6)));
      ctx.strokeStyle = rgba(T.reason, (0.04 + 0.07 * eff) * mult * (0.4 + 0.6 * look.w) * growB);
      ctx.stroke();
      ctx.lineWidth = px((1.2 + 1.6 * look.w) * (1 + 0.10 * Math.min(look.kids, 6)));
      ctx.strokeStyle = rgba(T.reasonHi, (0.18 + 0.5 * eff) * (T.light ? 1.4 : 1) * (0.35 + 0.65 * look.w) * growB);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawActionBranches(doc, looks, B, ts) {
    if (mode !== 'action') return;
    const T = ct;
    ctx.save();
    ctx.globalCompositeOperation = T.light ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    for (const t of Object.values(doc.tasks)) {
      if (t.deleted || isArchivedBeliefId(t.beliefId)) continue;
      const b = doc.beliefs[t.beliefId];
      if (!b || b.deleted || b.archived) continue;
      const info = lights.get(t.beliefId);
      const look = looks.get(t.beliefId);
      if (!info || !look) continue;
      const layout = beliefLayout(info, b);
      const m = taskMetrics(info, t, look, T, t.done);
      const c = branchCurve(b, layout.R, t, m.r, t.bend);
      const minx = Math.min(c.ax, c.cx, c.bx), maxx = Math.max(c.ax, c.cx, c.bx);
      const miny = Math.min(c.ay, c.cy, c.by), maxy = Math.max(c.ay, c.cy, c.by);
      if (maxx < B.px0 || minx > B.px1 || maxy < B.py0 || miny > B.py1) continue;
      const col = animInto(taskColorState, t.id, m.target, ts, 950);
      const mult = T.light ? 2.6 : 1;
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.quadraticCurveTo(c.cx, c.cy, c.bx, c.by);
      ctx.lineWidth = px((t.done ? 6.5 : 4.5) * (1 + 0.25 * m.pri));
      ctx.strokeStyle = rgba(col, (t.done ? 0.09 : 0.045) * (1 + 0.8 * m.pri) * mult);
      ctx.stroke();
      ctx.lineWidth = px((t.done ? 2 : 1.2) * (1 + 0.4 * m.pri));
      ctx.strokeStyle = rgba(mixc(col, T.branchMix, 0.25), (t.done ? 0.42 : 0.15) * (1 + 1.2 * m.pri) * (T.light ? 1.4 : 1));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLinks(doc, looks, B) {
    const T = ct;
    const baseCol = mode === 'beliefs' ? T.reason : T.task;
    const hiCol = mode === 'beliefs' ? T.reasonHi : T.taskHi;
    ctx.save();
    ctx.globalCompositeOperation = T.light ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    for (const l of Object.values(doc.links)) {
      if (l.deleted) continue;
      const g = linkCurveFor(l);
      if (!g) continue;
      const c = g.c;
      const minx = Math.min(c.ax, c.cx, c.bx), maxx = Math.max(c.ax, c.cx, c.bx);
      const miny = Math.min(c.ay, c.cy, c.by), maxy = Math.max(c.ay, c.cy, c.by);
      if (maxx < B.px0 || minx > B.px1 || maxy < B.py0 || miny > B.py1) continue;
      const ba = store.nodeBeliefId(l.a), bb = store.nodeBeliefId(l.b);
      const la = ba ? looks.get(ba) : null, lb = bb ? looks.get(bb) : null;
      const eff = ((la ? la.eff : 0) + (lb ? lb.eff : 0)) / 2;
      const isSel = selected && selected.kind === 'link' && selected.id === l.id;
      const mult = T.light ? 2.8 : 1;
      ctx.beginPath();
      ctx.moveTo(c.ax, c.ay);
      ctx.quadraticCurveTo(c.cx, c.cy, c.bx, c.by);
      ctx.lineWidth = px(isSel ? 11 : 8);
      ctx.strokeStyle = rgba(baseCol, (0.04 + 0.07 * eff) * mult + (isSel ? 0.07 : 0));
      ctx.stroke();
      ctx.lineWidth = px(isSel ? 2.4 : 1.5);
      ctx.strokeStyle = rgba(hiCol, (0.18 + 0.5 * eff) * (T.light ? 1.4 : 1) + (isSel ? 0.28 : 0));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNodes(doc, looks, ts, B) {
    const T = ct;
    const k = view.k;
    ctx.save();

    // reasons (beliefs view)
    if (mode === 'beliefs') {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        if (isArchivedBeliefId(r.beliefId)) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const look = reasonLook(info, r);
        if (r.x + 80 < B.x0 || r.x - 80 > B.x1 || r.y + 80 < B.y0 || r.y - 80 > B.y1) continue;
        const lookB = looks.get(r.beliefId);
        const eff = lookB ? lookB.eff : 0;
        const growB = 1 + 0.16 * Math.min(look.growCount, 10);
        const rr = look.rr;

        const tc = tagColor(r.tag);
        const fillCol = tc ? mixc(T.reason, tc, 0.55) : T.reason;
        const rimCol = tc ? mixc(T.reasonHi, tc, 0.5) : T.reasonHi;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rr, 0, Math.PI * 2);
        ctx.fillStyle = rgba(fillCol, Math.min(1, (0.22 + 0.78 * look.w * (0.3 + 0.7 * eff)) * growB));
        ctx.fill();
        ctx.lineWidth = px(tc ? 1.8 : 1.2);
        ctx.strokeStyle = rgba(rimCol, Math.min(1, (0.12 + 0.55 * look.w * (0.3 + 0.7 * eff)) * growB));
        ctx.stroke();

        if (tc) {
          const ringR = rr * 1.28 + px(3);
          ctx.beginPath();
          ctx.arc(r.x, r.y, ringR, 0, Math.PI * 2);
          ctx.lineWidth = px(2.2);
          ctx.setLineDash([px(6), px(4.5)]);
          ctx.strokeStyle = rgba(tc, 0.95);
          ctx.stroke();
          ctx.setLineDash([]);
          const mr = Math.max(px(2.8), rr * 0.22);
          ctx.beginPath();
          ctx.arc(r.x, r.y - ringR - mr * 1.6, mr, 0, Math.PI * 2);
          ctx.fillStyle = rgba(tc, 0.95);
          ctx.fill();
        }

        if (selected && selected.kind === 'reason' && selected.id === r.id) {
          ctx.beginPath();
          ctx.arc(r.x, r.y, rr + px(7), 0, Math.PI * 2);
          ctx.lineWidth = px(2);
          ctx.strokeStyle = rgba(T.accent, 0.8);
          ctx.stroke();
        }
        if (linkSource === r.id) {
          const pulse = 0.55 + 0.35 * Math.sin(ts / 170);
          ctx.beginPath();
          ctx.arc(r.x, r.y, rr + px(9), 0, Math.PI * 2);
          ctx.lineWidth = px(2.2);
          ctx.strokeStyle = rgba(T.accent, pulse);
          ctx.stroke();
        }
      }
    }

    // tasks (action view)
    if (mode === 'action') {
      for (const t of Object.values(doc.tasks)) {
        if (t.deleted || isArchivedBeliefId(t.beliefId)) continue;
        const look = looks.get(t.beliefId);
        const info = lights.get(t.beliefId);
        if (!look || !info) continue;
        const m = taskMetrics(info, t, look, T, t.done);
        const col = animInto(taskColorState, t.id, m.target, ts, 950);
        const r = m.r;
        if (t.x + r + px(12) < B.x0 || t.x - r - px(12) > B.x1 ||
            t.y + r + px(12) < B.y0 || t.y - r - px(12) > B.y1) continue;

        if (m.pri > 0.01) {
          ctx.beginPath();
          ctx.arc(t.x, t.y, r + px(4.5 + 2.5 * m.pri), 0, Math.PI * 2);
          ctx.lineWidth = px(1.3 + 1.1 * m.pri);
          ctx.strokeStyle = rgba(col, 0.2 + 0.42 * m.pri);
          ctx.stroke();
        }

        if (t.done) {
          ctx.beginPath();
          ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
          ctx.fillStyle = rgba(col, 0.2);
          ctx.fill();
          ctx.lineWidth = px(1.3);
          ctx.strokeStyle = rgba(mixc(col, T.taskHi, 0.4), 0.45);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(t.x - r * 0.42, t.y + r * 0.02);
          ctx.lineTo(t.x - r * 0.08, t.y + r * 0.32);
          ctx.lineTo(t.x + r * 0.46, t.y - r * 0.34);
          ctx.lineWidth = px(2);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = rgba(T.taskHi, 0.85);
          ctx.stroke();
        } else if (r * k > 2.5) {
          const g = ctx.createRadialGradient(
            t.x - r * 0.25, t.y - r * 0.3, r * 0.1,
            t.x, t.y, r
          );
          g.addColorStop(0, rgba(mixc(col, [255, 255, 255], 0.55), 0.92));
          g.addColorStop(0.65, rgba(col, 0.88));
          g.addColorStop(1, rgba(mixc(col, T.edge, 0.5), 0.9));
          ctx.beginPath();
          ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
          ctx.fillStyle = g;
          ctx.fill();
          ctx.lineWidth = px(1.4 + 0.8 * m.pri);
          ctx.strokeStyle = rgba(mixc(col, [255, 255, 255], 0.55), 0.9);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
          ctx.fillStyle = rgba(col, 0.86);
          ctx.fill();
        }

        if (t.note && t.note.trim()) {
          ctx.beginPath();
          ctx.arc(t.x + r * 0.95, t.y - r * 0.95, Math.max(r * 0.26, px(2.4)), 0, Math.PI * 2);
          ctx.fillStyle = rgba(T.taskHi, 0.95);
          ctx.fill();
        }

        if (selected && selected.kind === 'task' && selected.id === t.id) {
          ctx.beginPath();
          ctx.arc(t.x, t.y, r + px(7), 0, Math.PI * 2);
          ctx.lineWidth = px(2);
          ctx.strokeStyle = rgba(T.accent, 0.85);
          ctx.stroke();
        }
        if (linkSource === t.id) {
          const pulse = 0.55 + 0.35 * Math.sin(ts / 170);
          ctx.beginPath();
          ctx.arc(t.x, t.y, r + px(9), 0, Math.PI * 2);
          ctx.lineWidth = px(2.2);
          ctx.strokeStyle = rgba(T.accent, pulse);
          ctx.stroke();
        }
      }
    }

    ctx.restore();

    // beliefs are drawn in screen space so their words stay readable when zoomed out
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const scale = beliefEff();
    for (const bid of looks.keys()) {
      const b = doc.beliefs[bid];
      if (!b || b.deleted || b.archived) continue;
      const info = lights.get(bid);
      const look = looks.get(bid);
      const layout = beliefLayout(info, b);
      const eff = look.eff;
      const col = look.color;
      const R = layout.R * scale;
      const p = worldToScreen(b.x, b.y);
      if (p.x + R + 26 < 0 || p.x - R - 26 > cssW || p.y + R + 26 < 0 || p.y - R - 26 > cssH) continue;

      // a steady soft halo that never bulges when zooming out
      ctx.beginPath();
      ctx.arc(p.x, p.y, R + 6, 0, Math.PI * 2);
      ctx.lineWidth = 6 + 4 * eff;
      ctx.strokeStyle = rgba(col, 0.1 + 0.14 * eff);
      ctx.stroke();

      // dark glass body with the spectrum rim
      const g = ctx.createRadialGradient(
        p.x - R * 0.2, p.y - R * 0.24, R * 0.08,
        p.x, p.y, R
      );
      g.addColorStop(0, rgba(mixc(T.beliefBody, col, 0.22), 0.9));
      g.addColorStop(0.7, rgba(mixc(T.beliefMid, col, 0.34), 0.94));
      g.addColorStop(1, rgba(mixc(T.beliefEdge, col, 0.66), 0.96));
      ctx.beginPath();
      ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 2.4 + 2 * eff;
      ctx.strokeStyle = rgba(mixc(col, T.rimMix, 0.24), 0.78 + 0.2 * eff);
      ctx.stroke();

      // the belief words, wrapped inside the circle
      if (layout.lines.length && (layout.lines.length > 1 || layout.lines[0])) {
        ctx.save();
        ctx.font = `${layout.weight} ${layout.font * scale}px "SF Pro Text", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rgba(mixc(T.beliefText, col, 0.2), 0.96);
        const lh = layout.lineH * scale;
        const topY = p.y - ((layout.lines.length - 1) * lh) / 2;
        for (let i = 0; i < layout.lines.length; i++) {
          ctx.fillText(layout.lines[i], p.x, topY + i * lh);
        }
        ctx.restore();
      }

      if (mode === 'action' && info && info.total > 0) {
        const ringR = R + 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.stroke();
        if (info.actionsRatio > 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * info.actionsRatio);
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.strokeStyle = rgba(T.taskHi, 0.9);
          ctx.stroke();
        }
      }

      if (look.pulse > 0.01) {
        const rr = R + 8 + 36 * look.pulse;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = rgba(mode === 'action' ? T.taskHi : col, 0.45 * look.pulse);
        ctx.stroke();
      }

      if (selected && selected.kind === 'belief' && selected.id === bid) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, R + 12, 0, Math.PI * 2);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = rgba(T.accent, 0.85);
        ctx.stroke();
      }
      if (linkSource === bid) {
        const pulse = 0.55 + 0.35 * Math.sin(ts / 170);
        ctx.beginPath();
        ctx.arc(p.x, p.y, R + 14, 0, Math.PI * 2);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = rgba(T.accent, pulse);
        ctx.stroke();
      }
      if (Array.isArray(b.tags) && b.tags.length) drawBeliefTags(b.tags, p, R);
      if (hooks.hasVoice && hooks.hasVoice(bid)) {
        drawVoiceButton(p, R, col, !!(hooks.isVoicePlaying && hooks.isVoicePlaying(bid)));
      }
    }
    ctx.restore();
  }

  function drawLabels(doc, looks, ts) {
    const k = view.k;
    const T = ct;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const l of Object.values(doc.links)) {
      if (l.deleted || !l.text) continue;
      if (selected && selected.kind === 'link' && selected.id === l.id) continue;
      drawLinkLabel(l, T);
    }

    if (mode === 'beliefs') {
      for (const r of Object.values(doc.reasons)) {
        if (r.deleted) continue;
        if (isArchivedBeliefId(r.beliefId)) continue;
        const info = lights.get(r.beliefId);
        if (!info) continue;
        const look = reasonLook(info, r);
        const lookB = looks.get(r.beliefId);
        const eff = lookB ? lookB.eff : 0;
        const col = lookB ? lookB.color : T.reason;
        const p = worldToScreen(r.x, r.y);
        const rad = Math.max(look.rr * k, 6);
        if (p.x < -220 || p.x > cssW + 220 || p.y < -280 || p.y > cssH + 280) continue;

        const tc = tagColor(r.tag);
        if (showFull) {
          if (k >= 0.3) {
            const maxW = Math.min(300, cssW - 32);
            const lay = fullCardLayout(r.text, p.x, p.y - rad, p.y + rad, maxW, 14, 500);
            const cardCol = tc ? mixc(mixc(col, T.reasonHi, 0.25), tc, 0.5) : mixc(col, T.reasonHi, 0.35);
            drawFullCard(lay, cardCol, false);
          }
        } else if (k >= 0.42) {
          const y = p.y + rad + 15;
          drawPillText(r.text, p.x, y, {
            size: 12.5,
            weight: 500,
            color: tc ? mixc(T.pillText, tc, 0.3) : T.pillText,
            alpha: 0.5 + 0.45 * Math.min(1, 0.4 + look.w * 0.6 + eff * 0.3),
            maxWidth: Math.min(cssW - 40, 190),
            bgAlpha: 0.45,
            strike: false,
          });
        }

        if (r.tag && k >= 0.45) {
          if (tc) {
            const ty = p.y - (look.rr * k * 1.28 + 3) - 14;
            drawPillText(store.tagLabel(r.tag), p.x, ty, {
              size: 11.5,
              weight: 600,
              color: tc,
              alpha: 0.95,
              maxWidth: 120,
              bgAlpha: 0.62,
              strike: false,
            });
          }
        }
      }
    } else {
      for (const t of Object.values(doc.tasks)) {
        if (t.deleted || isArchivedBeliefId(t.beliefId)) continue;
        const look = looks.get(t.beliefId);
        const info = lights.get(t.beliefId);
        if (!look || !info) continue;
        const m = taskMetrics(info, t, look, T, t.done);
        const col = animInto(taskColorState, t.id, m.target, ts, 950);
        const p = worldToScreen(t.x, t.y);
        const rad = Math.max(m.r * k, 6);
        if (p.x < -220 || p.x > cssW + 220 || p.y < -280 || p.y > cssH + 280) continue;

        if (showFull) {
          if (k >= 0.3) {
            const maxW = Math.min(300, cssW - 32);
            const lay = fullCardLayout(t.text, p.x, p.y - rad, p.y + rad, maxW, 14, 500);
            const cardCol = mixc(col, T.priority, 0.5 * m.pri);
            drawFullCard(lay, cardCol, t.done);
          }
        } else if (k >= 0.42) {
          const y = p.y + rad + 15;
          const textCol = t.done ? mixc(col, [170, 186, 186], 0.55) : mixc(col, [255, 255, 255], 0.55);
          const labelCol = mixc(textCol, T.priority, 0.55 * m.pri);
          drawPillText(t.text, p.x, y, {
            size: 13 + 1.5 * m.pri,
            weight: 500 + Math.round(200 * m.pri),
            color: labelCol,
            alpha: Math.min(1, (t.done ? 0.45 : 0.92) + 0.08 * m.pri),
            maxWidth: Math.min(cssW - 40, 210),
            bgAlpha: (t.done ? 0.3 : 0.5) + 0.08 * m.pri,
            strike: t.done,
          });
        }
      }
    }

    // the bend handle of the selected line
    const lg = lineGeometry();
    if (lg) {
      const p = lineMidScreen(lg.c);
      const bent = Number.isFinite(lg.entity.bend);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = rgba(ct.accent, 0.95);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgba(ct.pillBg, 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, bent ? 3.2 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = rgba(ct.pillBg, 0.95);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawSearchFlash() {
    if (!flash) return;
    const now = performance.now();
    const t = (now - flash.t0) / 1600;
    if (t >= 1) { flash = null; return; }
    if (!isKindInMode(flash.kind)) { flash = null; return; }
    const e = store.getEntity(flash.kind, flash.id);
    if (!e) { flash = null; return; }
    let pos, rad;
    if (flash.kind === 'belief') {
      const info = lights.get(e.id);
      const layout = beliefLayout(info, e);
      pos = worldToScreen(e.x, e.y);
      rad = layout.R * beliefEff();
    } else if (flash.kind === 'reason') {
      const info = lights.get(e.beliefId);
      pos = worldToScreen(e.x, e.y);
      rad = Math.max(10, (info ? reasonLook(info, e).rr : 12) * view.k);
    } else if (flash.kind === 'task') {
      const info = lights.get(e.beliefId);
      pos = worldToScreen(e.x, e.y);
      rad = Math.max(10, taskRadiusFor(info, e) * view.k);
    } else {
      flash = null;
      return;
    }
    const T = ct;
    const alpha = (1 - t) * (1 - t);
    const grow = easeOutCubic(Math.min(1, t * 1.2));
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < 2; i++) {
      const r = rad + 10 + (18 + i * 12) * grow;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.lineWidth = i === 0 ? 2.6 : 1.6;
      ctx.strokeStyle = rgba(T.accent, (i === 0 ? 0.85 : 0.5) * alpha);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, rad + 12, 0, Math.PI * 2);
    ctx.fillStyle = rgba(T.accent, 0.12 * alpha);
    ctx.fill();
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
    stepCamera(ts);
    renderNow(ts);
    if (cameraBusy() || flashActive() || pulses.size > 0 || linkSource || colorAnimating()) scheduleFrame();
    if (hooks.onFrame) hooks.onFrame();
  }

  function renderNow(ts) {
    if (!cssW || !cssH) return;
    const T = ct;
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
      const base = mode === 'action' ? info.actionGlow : info.brightness;
      const eff = clamp(base + (1 - base) * 0.35 * pulse, 0, 1);
      const color = animInto(colorState, bid, store.rankColor(info.rank), ts, 950);
      looks.set(bid, { base, pulse, eff, rank: info.rank, color });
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
    ctx.fillStyle = rgbCss(mode === 'action' ? T.actionBg : T.bg);
    ctx.fillRect(0, 0, cssW, cssH);

    if (mode === 'action') drawActionAurora();
    drawStars(T, B.x0, B.x1, B.y0, B.y1);

    ctx.setTransform(
      dpr * k, 0, 0, dpr * k,
      dpr * (cssW / 2 - view.x * k),
      dpr * (cssH / 2 - view.y * k)
    );

    drawLights(doc, looks, B);
    if (mode === 'beliefs') drawBranches(doc, looks, B);
    else drawActionBranches(doc, looks, B, ts);
    drawLinks(doc, looks, B);
    drawNodes(doc, looks, ts, B);
    drawLabels(doc, looks, ts);
    drawSearchFlash();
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

  function setMode(next) {
    if (next !== 'beliefs' && next !== 'action') return;
    if (mode === next) return;
    mode = next;
    if (selected && !isKindInMode(selected.kind)) {
      selected = null;
      if (hooks.onSelectionChange) hooks.onSelectionChange(null);
    }
    requestRender();
  }

  function beginLink(nodeId) {
    linkSource = nodeId;
    refreshCursor();
    if (hooks.onLinkModeChange) hooks.onLinkModeChange(true);
    requestRender();
  }

  function cancelLink() {
    if (!linkSource) return;
    linkSource = null;
    hoverCursor = '';
    refreshCursor();
    if (hooks.onLinkModeChange) hooks.onLinkModeChange(false);
    requestRender();
  }

  function getAnchorScreen(kind, id) {
    if (kind === 'belief' || kind === 'reason' || kind === 'task') {
      if (!isKindInMode(kind)) return null;
      const e = store.getEntity(kind, id);
      if (!e) return null;
      const p = worldToScreen(e.x, e.y);
      let rWorld = 12;
      if (kind === 'belief') {
        rWorld = (beliefLayout(lights.get(id), e).R * beliefEff()) / view.k;
      } else if (kind === 'reason') {
        const info = lights.get(e.beliefId);
        rWorld = info ? reasonLook(info, e).rr : 12;
      } else {
        const info = lights.get(e.beliefId);
        rWorld = taskRadiusFor(info, e);
      }
      return { x: p.x, y: p.y - Math.max(rWorld * view.k, 12) - 12 };
    }
    if (kind === 'link') {
      const l = store.getLink(id);
      if (!l) return null;
      const g = linkCurveFor(l);
      if (!g) return null;
      const c = g.c;
      const p = worldToScreen(quadPoint(c.ax, c.cx, c.bx, 0.5), quadPoint(c.ay, c.cy, c.by, 0.5));
      return { x: p.x, y: p.y - 12 };
    }
    return null;
  }

  // ---------- zoom to selection ----------

  function selectionBounds(sel) {
    if (!sel) return null;
    if (sel.kind === 'link') {
      const l = store.getLink(sel.id);
      if (!l) return null;
      const ends = linkEnds(l);
      if (!ends) return null;
      return {
        points: [{ x: ends.ea.x, y: ends.ea.y }, { x: ends.eb.x, y: ends.eb.y }],
        extent: 26,
      };
    }
    if (sel.kind === 'belief') {
      const b = store.getBelief(sel.id);
      if (!b) return null;
      const info = lights.get(b.id);
      const layout = beliefLayout(info, b);
      const points = [{ x: b.x, y: b.y }];
      const doc = store.getDoc();
      if (mode === 'beliefs') {
        const kids = new Map();
        for (const r of Object.values(doc.reasons)) {
          if (r.deleted || r.beliefId !== b.id) continue;
          const key = r.parentId || '';
          if (!kids.has(key)) kids.set(key, []);
          kids.get(key).push(r);
        }
        const stack = kids.get('') ? [...kids.get('')] : [];
        const seen = new Set();
        while (stack.length) {
          const r = stack.pop();
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          points.push({ x: r.x, y: r.y });
          for (const c of kids.get(r.id) || []) stack.push(c);
        }
      } else {
        for (const t of Object.values(doc.tasks)) {
          if (!t.deleted && t.beliefId === b.id) points.push({ x: t.x, y: t.y });
        }
      }
      return { points, extent: layout.R + 24 };
    }
    if (!isKindInMode(sel.kind)) return null;
    const e = store.getEntity(sel.kind, sel.id);
    if (!e) return null;
    let rr = 16;
    const info = lights.get(e.beliefId);
    if (sel.kind === 'reason') rr = info ? reasonLook(info, e).rr : 12;
    else if (sel.kind === 'task') rr = taskRadiusFor(info, e);
    return { points: [{ x: e.x, y: e.y }], extent: rr + 14, single: true };
  }

  function zoomToSelection() {
    const sel = selected;
    if (!sel || !cssW) return false;
    const bounds = selectionBounds(sel);
    if (!bounds) return false;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const ext = bounds.extent || 0;
    for (const p of bounds.points) {
      if (p.x - ext < minX) minX = p.x - ext;
      if (p.x + ext > maxX) maxX = p.x + ext;
      if (p.y - ext < minY) minY = p.y - ext;
      if (p.y + ext > maxY) maxY = p.y + ext;
    }
    let k;
    if (bounds.single) {
      k = clamp(Math.max(view.k, 1.6), 1.6, 3.0);
    } else {
      const availW = Math.max(120, cssW - 96);
      const availH = Math.max(120, cssH - 200);
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      k = clamp(Math.min(availW / spanX, availH / spanY), MIN_K, 2.4);
    }
    flyTo({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, k }, 280);
    return true;
  }

  function focusNode(kind, id) {
    if (!isKindInMode(kind)) return false;
    const e = store.getEntity(kind, id);
    if (!e || !cssW) return false;
    const minK = kind === 'belief' ? 1.05 : 1.5;
    const maxK = kind === 'belief' ? 2.2 : 2.8;
    const k = clamp(Math.max(view.k, minK), minK, maxK);
    select({ kind, id });
    flash = { kind, id, t0: performance.now() };
    flyTo({ x: e.x, y: e.y, k }, 320);
    scheduleFrame();
    return true;
  }

  function flashActive() {
    return !!(flash && performance.now() - flash.t0 < 1600);
  }

  // ---------- gestures ----------

  function startPan() {
    if (!pendingDown) return;
    cancelCameraMotion();
    pan = { sx: pendingDown.sx, sy: pendingDown.sy, vx: view.x, vy: view.y };
    refreshCursor();
  }

  function startPinch() {
    const pts = [...pointers.values()];
    if (pts.length < 2) return;
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    cancelCameraMotion();
    lastPinch = null;
    pinch = {
      d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
      k0: view.k,
      worldMid: screenToWorld(mid.x, mid.y),
      lastT: performance.now(),
      lastK: view.k,
      vlog: 0,
      pointerType: pts[0].type || 'touch',
    };
  }

  function maybeStartPinchInertia() {
    const lp = lastPinch;
    lastPinch = null;
    if (!lp || !smooth || reduceMotion()) return;
    if (lp.type !== 'touch') return;
    if (performance.now() - lp.t > 120) return;
    if (Math.abs(lp.vlog) < 0.22) return;
    if (view.k <= MIN_K + 1e-9 || view.k >= MAX_K - 1e-9) return;
    inertia = {
      vlog: lp.vlog,
      sx: lp.sx,
      sy: lp.sy,
      wx: view.x + (lp.sx - cssW / 2) / view.k,
      wy: view.y + (lp.sy - cssH / 2) / view.k,
      age: 0,
    };
    scheduleFrame();
  }

  function startDrag(hit) {
    const entity = store.getEntity(hit.kind, hit.id);
    if (!entity) return;
    const world = screenToWorld(pendingDown.sx, pendingDown.sy);
    const list = [];

    if (hit.kind === 'belief') {
      list.push(entity);
      if (mode === 'beliefs') {
        for (const r of store.listReasons(entity.id)) list.push(r);
      } else {
        const doc = store.getDoc();
        for (const t of Object.values(doc.tasks)) {
          if (!t.deleted && t.beliefId === entity.id) list.push(t);
        }
      }
    } else if (hit.kind === 'reason') {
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
    } else {
      list.push(entity);
    }

    drag = {
      items: list.map((en) => ({ entity: en, ox: en.x - world.x, oy: en.y - world.y })),
    };
    refreshCursor();
  }

  function finishDrag() {
    if (!drag) return;
    const entities = drag.items.map((it) => it.entity);
    drag = null;
    hoverCursor = '';
    refreshCursor();
    store.finishMove(entities);
    requestRender();
  }

  function onWheel(e) {
    e.preventDefault();
    if (!cssW) return;
    const dy = clamp(e.deltaY, -240, 240);
    const speed = e.ctrlKey ? 0.012 : 0.0016;
    const factor = Math.exp(-dy * speed);
    if (!smooth || reduceMotion()) {
      cancelCameraMotion();
      zoomImmediateAt(e.clientX, e.clientY, factor);
      return;
    }
    camTween = null;
    inertia = null;
    const base = wheelGoal ? viewFromWheelGoal() : view;
    const g = zoomViewAt(base, e.clientX, e.clientY, factor);
    if (g.k === base.k) return;
    wheelGoal = {
      k: g.k,
      wx: g.x + (e.clientX - cssW / 2) / g.k,
      wy: g.y + (e.clientY - cssH / 2) / g.k,
      sx: e.clientX,
      sy: e.clientY,
    };
    scheduleFrame();
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    cancelCameraMotion();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

    if (pointers.size === 2) {
      if (drag) finishDrag();
      if (bendDrag) finishBendDrag();
      drag = null; pan = null; pendingDown = null;
      startPinch();
      return;
    }
    if (pointers.size > 2) {
      pendingDown = null; drag = null; pan = null;
      return;
    }

    const handle = linkSource ? null : findLineHandle(e.clientX, e.clientY);
    const hit = handle ? null : hitTest(e.clientX, e.clientY);
    pendingDown = {
      id: e.pointerId, sx: e.clientX, sy: e.clientY,
      t: performance.now(), hit, handle, moved: false,
    };
    pan = null; drag = null; pinch = null;

    if ((e.pointerType === 'mouse' && e.button === 1) || (spacePan && e.pointerType === 'mouse')) {
      pendingDown.moved = true;
      startPan();
    }
  }

  function onPointerMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') updateHover(e.clientX, e.clientY);
      return;
    }
    p.x = e.clientX; p.y = e.clientY;

    if (pointers.size === 2 && pinch) {
      const pts = [...pointers.values()];
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const k = clamp(pinch.k0 * (d / pinch.d0), MIN_K, MAX_K);
      view.k = k;
      view.x = pinch.worldMid.x - (mid.x - cssW / 2) / k;
      view.y = pinch.worldMid.y - (mid.y - cssH / 2) / k;
      const now = performance.now();
      const dt = now - pinch.lastT;
      if (dt >= 8) {
        const v = Math.log(k / pinch.lastK) / (dt / 1000);
        pinch.vlog = pinch.vlog * 0.55 + v * 0.45;
        pinch.lastT = now;
        pinch.lastK = k;
      }
      lastPinch = {
        vlog: pinch.vlog,
        t: now,
        sx: mid.x,
        sy: mid.y,
        k,
        type: pinch.pointerType,
      };
      store.setView(view);
      requestRender();
      return;
    }
    if (!pendingDown) return;

    const sx = e.clientX, sy = e.clientY;
    const dx = sx - pendingDown.sx, dy = sy - pendingDown.sy;

    if (!pendingDown.moved && Math.hypot(dx, dy) > 5) {
      pendingDown.moved = true;
      if (pendingDown.handle) {
        startBendDrag(pendingDown.handle);
      } else if (pendingDown.hit &&
          (pendingDown.hit.kind === 'belief' || pendingDown.hit.kind === 'reason' || pendingDown.hit.kind === 'task')) {
        select(pendingDown.hit);
        startDrag(pendingDown.hit);
      } else {
        startPan();
      }
    }

    if (bendDrag) {
      updateBendDrag(sx, sy);
    } else if (drag) {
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

  function tapPending(pd) {
    if (pd.handle) {
      const e = pd.handle.entity;
      if (Number.isFinite(e.bend)) {
        store.setBend(pd.handle.kind, pd.handle.id, null);
        if (hooks.onToast) hooks.onToast('خم خط خودکار شد');
      } else if (hooks.onToast) {
        hooks.onToast('این خط خودکار خم است؛ دسته‌اش را بکش تا خمش را عوض کنی');
      }
      requestRender();
      return;
    }
    handleTap(pd);
  }

  function onPointerUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);

    if (pointers.size > 0) {
      if (drag) finishDrag();
      if (bendDrag) finishBendDrag();
      drag = null; pan = null; pinch = null; pendingDown = null;
      refreshCursor();
      return;
    }

    pinch = null;
    maybeStartPinchInertia();
    if (bendDrag) {
      finishBendDrag();
      pendingDown = null;
      return;
    }
    if (drag) {
      finishDrag();
      pendingDown = null;
      return;
    }
    if (pan) {
      const wasTap = pendingDown && !pendingDown.moved;
      pan = null;
      hoverCursor = '';
      refreshCursor();
      if (wasTap) tapPending(pendingDown);
      pendingDown = null;
      return;
    }
    if (pendingDown && !pendingDown.moved) tapPending(pendingDown);
    pendingDown = null;
    refreshCursor();
  }

  function onPointerCancel(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (drag) finishDrag();
    if (bendDrag) finishBendDrag();
    drag = null; pan = null; pinch = null; pendingDown = null; lastPinch = null;
    hoverCursor = '';
    refreshCursor();
  }

  function handleTap(p) {
    const now = performance.now();
    const hit = p.hit;
    const key = hit ? hit.kind + ':' + hit.id : 'empty';

    if (hit && hit.kind === 'voice') {
      lastTap = null;
      if (hooks.onPlayVoice) hooks.onPlayVoice(hit.id);
      requestRender();
      return;
    }

    if (linkSource) {
      if (hit && hit.kind !== 'link') {
        const src = linkSource;
        linkSource = null;
        hoverCursor = '';
        refreshCursor();
        if (hit.id !== src) {
          const l = store.addLink(src, hit.id);
          if (l) select({ kind: 'link', id: l.id });
          else select(hit);
        } else {
          select(hit);
        }
        if (hooks.onLinkModeChange) hooks.onLinkModeChange(false);
        lastTap = null;
        requestRender();
        return;
      }
      if (hit && hit.kind === 'link') {
        lastTap = null;
        return;
      }
      linkSource = null;
      hoverCursor = '';
      refreshCursor();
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
    if (isDouble && hit && hit.kind === 'reason') {
      lastTap = null;
      if (hooks.onOpenReasonText) hooks.onOpenReasonText(hit.id);
      return;
    }
    if (isDouble && hit && hit.kind === 'task') {
      lastTap = null;
      if (hooks.onToggleTask) hooks.onToggleTask(hit.id);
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

  // ---------- exporting the current view as a high-resolution image ----------

  function exportPngCanvas(scale) {
    if (!cssW || !cssH) return null;
    let s = Number(scale);
    if (!Number.isFinite(s) || s <= 0) s = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const maxDim = 4096;
    const side = Math.max(cssW, cssH) * s;
    if (side > maxDim) s *= maxDim / side;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cssW * s));
    out.height = Math.max(1, Math.round(cssH * s));
    const octx = out.getContext('2d');
    if (!octx) return null;
    const prevCtx = ctx;
    const prevDpr = dpr;
    ctx = octx;
    dpr = s;
    try {
      renderNow(performance.now());
    } catch (err) {
      console.error(err);
    } finally {
      ctx = prevCtx;
      dpr = prevDpr;
    }
    requestRender();
    return out;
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
    setMode,
    setTheme(theme) {
      ct = theme || buildTheme('amber').canvas;
      requestRender();
    },
    setView(next) {
      view = { x: next.x, y: next.y, k: next.k };
      store.setView(view);
      requestRender();
    },
    setShowFull(v) {
      showFull = !!v;
      requestRender();
    },
    setCurveScale(v) {
      const n = Number(v);
      curveScale = Number.isFinite(n) ? clamp(n, 0.2, 4) : 1;
      requestRender();
    },
    setSmooth(v) {
      smooth = !!v;
      if (!smooth) cancelCameraMotion();
    },
    setSpacePan(on) {
      const next = !!on;
      if (spacePan === next) return;
      spacePan = next;
      if (!spacePan) setHoverCursor('');
      refreshCursor();
    },
    getView() { return { x: view.x, y: view.y, k: view.k }; },
    exportPngCanvas,
    flyTo,
    zoomStep(factor) { zoomStepBy(factor); },
    zoomTo,
    zoomToSelection,
    focusNode,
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
