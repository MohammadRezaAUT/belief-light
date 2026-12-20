// Belief Light — data, saving, merging and light calculation

const DATA_KEY = 'belief-light:data';
const VIEW_KEY = 'belief-light:view';

export const FIXED_QUESTIONS = [
  { id: 'do', text: 'اگر واقعاً این باور و احساس را داشتی، چه می‌کردی؟' },
  { id: 'notdo', text: 'چه کارهایی نمی‌کردی؟' },
  { id: 'behave', text: 'چطور رفتار می‌کردی؟' },
  { id: 'walk', text: 'چطور راه می‌رفتی؟' },
  { id: 'breathe', text: 'چطور نفس می‌کشیدی؟' },
];

const COLLECTIONS = ['beliefs', 'reasons', 'links', 'prompts', 'answers'];
const DEPTH_WEIGHT = [0, 1, 0.7, 0.5, 0.35];
const LINK_WEIGHT = 0.5;
const HALF_SATURATION = 8;

let doc = loadDoc();
let view = loadView();
const listeners = new Set();
let saveTimer = 0;

export function uid(prefix) {
  let rnd;
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') {
    rnd = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } else {
    rnd = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }
  return prefix + '_' + rnd;
}

function emptyDoc() {
  return { version: 1, updatedAt: Date.now(), beliefs: {}, reasons: {}, links: {}, prompts: {}, answers: {} };
}

function normalizeDoc(input) {
  const out = emptyDoc();
  if (!input || typeof input !== 'object') return out;
  out.updatedAt = Number(input.updatedAt) || 0;
  for (const name of COLLECTIONS) {
    const src = input[name];
    if (src && typeof src === 'object' && !Array.isArray(src)) out[name] = { ...src };
  }
  return out;
}

function loadDoc() {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) return normalizeDoc(JSON.parse(raw));
  } catch (err) {
    console.warn('Could not read saved data', err);
  }
  return emptyDoc();
}

function loadView() {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.k) && v.k > 0) {
        return { x: v.x, y: v.y, k: v.k };
      }
    }
  } catch (err) {
    console.warn('Could not read saved view', err);
  }
  return { x: 0, y: 0, k: 1 };
}

export function getDoc() { return doc; }
export function getView() { return view; }

export function setView(next) {
  view = { x: next.x, y: next.y, k: next.k };
  try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (err) { /* ignore */ }
}

function saveNow() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
  try { localStorage.setItem(DATA_KEY, JSON.stringify(doc)); } catch (err) { console.warn('Could not save data', err); }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = 0; saveNow(); }, 300);
}

export function flushSave() { saveNow(); }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(kind, info) {
  for (const fn of [...listeners]) {
    try { fn(kind, info); } catch (err) { console.error(err); }
  }
}

function touch() { doc.updatedAt = Date.now(); }

function changed(kind, info) {
  touch();
  scheduleSave();
  emit(kind || 'change', info);
}

export function isLive(e) { return !!e && !e.deleted; }

export function listBeliefs() {
  return Object.values(doc.beliefs).filter(isLive);
}

export function listReasons(beliefId) {
  return Object.values(doc.reasons).filter((r) => isLive(r) && r.beliefId === beliefId);
}

export function getBelief(id) {
  const b = doc.beliefs[id];
  return isLive(b) ? b : null;
}

export function getReason(id) {
  const r = doc.reasons[id];
  return isLive(r) ? r : null;
}

export function getLink(id) {
  const l = doc.links[id];
  return isLive(l) ? l : null;
}

export function getEntity(kind, id) {
  if (kind === 'belief') return getBelief(id);
  if (kind === 'reason') return getReason(id);
  if (kind === 'link') return getLink(id);
  return null;
}

// ---------- mutations ----------

export function createBelief(text, x, y) {
  const now = Date.now();
  const b = { id: uid('b'), text: text.trim(), x, y, createdAt: now, updatedAt: now, deleted: false };
  doc.beliefs[b.id] = b;
  changed('change', { pulseBeliefs: [b.id] });
  return b;
}

export function setText(kind, id, text) {
  const coll = kind === 'belief' ? doc.beliefs : doc.reasons;
  const e = coll[id];
  if (!isLive(e)) return;
  const clean = text.trim();
  if (!clean || clean === e.text) return;
  e.text = clean;
  e.updatedAt = Date.now();
  changed('change');
}

export function markMoved() {
  doc.updatedAt = Date.now();
  scheduleSave();
  emit('move');
}

export function finishMove(entities) {
  const now = Date.now();
  for (const e of entities) {
    if (e && e.id) e.updatedAt = now;
  }
  changed('move');
}

export function deleteBelief(id) {
  const b = doc.beliefs[id];
  if (!isLive(b)) return;
  const now = Date.now();
  const deadReasonIds = new Set();
  for (const r of Object.values(doc.reasons)) {
    if (r.beliefId === id) {
      deadReasonIds.add(r.id);
      if (!r.deleted) { r.deleted = true; r.updatedAt = now; }
    }
  }
  for (const l of Object.values(doc.links)) {
    if (!l.deleted && (deadReasonIds.has(l.a) || deadReasonIds.has(l.b))) {
      l.deleted = true;
      l.updatedAt = now;
    }
  }
  for (const p of Object.values(doc.prompts)) {
    if (p.beliefId === id && !p.deleted) { p.deleted = true; p.updatedAt = now; }
  }
  for (const a of Object.values(doc.answers)) {
    if (a.beliefId === id && !a.deleted) { a.deleted = true; a.updatedAt = now; }
  }
  b.deleted = true;
  b.updatedAt = now;
  changed('change');
}

export function deleteReason(id) {
  const r = doc.reasons[id];
  if (!isLive(r)) return;
  const now = Date.now();
  const childrenByParent = new Map();
  for (const x of Object.values(doc.reasons)) {
    if (x.deleted) continue;
    const key = x.parentId || '';
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(x);
  }
  const dead = new Set();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    if (dead.has(cur)) continue;
    dead.add(cur);
    const kids = childrenByParent.get(cur);
    if (kids) for (const k of kids) stack.push(k.id);
  }
  for (const rid of dead) {
    const rr = doc.reasons[rid];
    if (rr && !rr.deleted) { rr.deleted = true; rr.updatedAt = now; }
  }
  for (const l of Object.values(doc.links)) {
    if (!l.deleted && (dead.has(l.a) || dead.has(l.b))) {
      l.deleted = true;
      l.updatedAt = now;
    }
  }
  changed('change', { pulseBeliefs: [r.beliefId] });
}

export function addReason(beliefId, parentId, text, x, y) {
  const now = Date.now();
  const r = {
    id: uid('r'), beliefId, parentId: parentId || null, text: text.trim(),
    x, y, createdAt: now, updatedAt: now, deleted: false,
  };
  doc.reasons[r.id] = r;
  changed('change', { pulseBeliefs: [beliefId] });
  return r;
}

export function addLink(a, b) {
  if (!a || !b || a === b) return null;
  const ra = getReason(a), rb = getReason(b);
  if (!ra || !rb) return null;
  const low = a < b ? a : b, high = a < b ? b : a;
  for (const l of Object.values(doc.links)) {
    if (l.deleted) continue;
    const ll = l.a < l.b ? l.a : l.b, lh = l.a < l.b ? l.b : l.a;
    if (ll === low && lh === high) return l;
  }
  const now = Date.now();
  const l = { id: uid('l'), a: low, b: high, createdAt: now, updatedAt: now, deleted: false };
  doc.links[l.id] = l;
  changed('change', { pulseBeliefs: [ra.beliefId, rb.beliefId] });
  return l;
}

export function deleteLink(id) {
  const l = doc.links[id];
  if (!isLive(l)) return;
  const now = Date.now();
  l.deleted = true;
  l.updatedAt = now;
  const pulses = [];
  const ra = doc.reasons[l.a], rb = doc.reasons[l.b];
  if (ra) pulses.push(ra.beliefId);
  if (rb) pulses.push(rb.beliefId);
  changed('change', { pulseBeliefs: pulses });
}

// ---------- action world: prompts and answers ----------

export function getPrompts(beliefId) {
  const extra = Object.values(doc.prompts)
    .filter((p) => !p.deleted && p.beliefId === beliefId)
    .sort((a, b) => a.createdAt - b.createdAt);
  return { fixed: FIXED_QUESTIONS, extra };
}

export function addPrompt(beliefId, text) {
  const now = Date.now();
  const p = { id: uid('q'), beliefId, text: text || '', createdAt: now, updatedAt: now, deleted: false };
  doc.prompts[p.id] = p;
  changed('prompt');
  return p;
}

export function setPromptText(id, text) {
  const p = doc.prompts[id];
  if (!isLive(p)) return;
  if (p.text === text) return;
  p.text = text;
  p.updatedAt = Date.now();
  changed('prompt');
}

export function deletePrompt(id) {
  const p = doc.prompts[id];
  if (!isLive(p)) return;
  const now = Date.now();
  p.deleted = true;
  p.updatedAt = now;
  const ans = doc.answers[p.beliefId + '::' + p.id];
  if (ans && !ans.deleted) { ans.deleted = true; ans.updatedAt = now; }
  changed('prompt');
}

export function getAnswer(beliefId, key) {
  const a = doc.answers[beliefId + '::' + key];
  return a && !a.deleted ? a.text || '' : '';
}

export function setAnswer(beliefId, key, text) {
  const id = beliefId + '::' + key;
  const now = Date.now();
  let a = doc.answers[id];
  if (!a) {
    a = { id, beliefId, key, text, updatedAt: now, deleted: false };
    doc.answers[id] = a;
  } else {
    if (a.text === text && !a.deleted) return;
    a.text = text;
    a.deleted = false;
    a.updatedAt = now;
  }
  changed('answer');
}

// ---------- light ----------

export function computeLights() {
  const lights = new Map();
  for (const b of Object.values(doc.beliefs)) {
    if (b.deleted) continue;
    lights.set(b.id, { brightness: 0, score: 0, reasonCount: 0, linkCount: 0, weights: new Map() });
  }

  const children = new Map();
  for (const r of Object.values(doc.reasons)) {
    if (r.deleted) continue;
    if (!lights.has(r.beliefId)) continue;
    const key = r.parentId ? 'r:' + r.parentId : 'b:' + r.beliefId;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(r);
  }

  for (const [bid, info] of lights) {
    const stack = [];
    for (const r of children.get('b:' + bid) || []) stack.push({ r, depth: 1 });
    while (stack.length) {
      const item = stack.pop();
      const w = DEPTH_WEIGHT[Math.min(item.depth, DEPTH_WEIGHT.length - 1)];
      info.weights.set(item.r.id, w);
      info.score += w;
      info.reasonCount++;
      const kids = children.get('r:' + item.r.id);
      if (kids) for (const k of kids) stack.push({ r: k, depth: item.depth + 1 });
    }
    // safety for orphans (a reason whose parent was removed concurrently)
    for (const r of Object.values(doc.reasons)) {
      if (r.deleted || r.beliefId !== bid || info.weights.has(r.id)) continue;
      info.weights.set(r.id, 0.5);
      info.score += 0.5;
      info.reasonCount++;
    }
  }

  for (const l of Object.values(doc.links)) {
    if (l.deleted) continue;
    const ra = doc.reasons[l.a], rb = doc.reasons[l.b];
    if (!ra || !rb || ra.deleted || rb.deleted) continue;
    const targets = new Set();
    const ia = lights.get(ra.beliefId), ib = lights.get(rb.beliefId);
    if (ia && ia.weights.has(ra.id)) targets.add(ra.beliefId);
    if (ib && ib.weights.has(rb.id)) targets.add(rb.beliefId);
    for (const bid of targets) {
      const info = lights.get(bid);
      info.score += LINK_WEIGHT;
      info.linkCount++;
    }
  }

  for (const info of lights.values()) {
    info.brightness = info.score / (info.score + HALF_SATURATION);
  }
  return lights;
}

// ---------- merging and import ----------

export function mergeDocs(a, b) {
  const local = normalizeDoc(a), remote = normalizeDoc(b);
  const out = emptyDoc();
  out.updatedAt = Math.max(local.updatedAt, remote.updatedAt);
  let localGains = false;   // merged has something local lacked (it came from remote)
  let remoteGains = false;  // merged has something remote lacked (needs pushing)

  for (const name of COLLECTIONS) {
    const la = local[name], rb = remote[name];
    const keys = new Set([...Object.keys(la), ...Object.keys(rb)]);
    for (const k of keys) {
      const ea = la[k], eb = rb[k];
      if (!ea && eb) { out[name][k] = eb; localGains = true; continue; }
      if (ea && !eb) { out[name][k] = ea; remoteGains = true; continue; }
      const ta = Number(ea.updatedAt) || 0, tb = Number(eb.updatedAt) || 0;
      if (tb > ta) {
        out[name][k] = eb;
        localGains = true;
      } else {
        out[name][k] = ea;
        if (JSON.stringify(ea) !== JSON.stringify(eb)) remoteGains = true;
      }
    }
  }
  return { doc: out, localGains, remoteGains };
}

export function applyMerged(merged, kind = 'merged') {
  doc = normalizeDoc(merged);
  scheduleSave();
  emit(kind);
}

export function serialize() {
  return JSON.stringify(doc, null, 2);
}

export function importJson(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (err) { throw new Error('فایل معتبر نبود'); }
  if (!parsed || typeof parsed !== 'object' || !parsed.beliefs) throw new Error('فایل معتبر نبود');
  const { doc: merged } = mergeDocs(doc, parsed);
  doc = normalizeDoc(merged);
  scheduleSave();
  emit('merged', { imported: true });
}
