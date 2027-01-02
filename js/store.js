// Belief Light — data, saving, merging and light/rank calculation

const DATA_KEY = 'belief-light:data';
const VIEW_KEY = 'belief-light:view';

export const FIXED_QUESTIONS = [
  { id: 'do', text: 'اگر واقعاً این باور و احساس را داشتی، چه می‌کردی؟' },
  { id: 'notdo', text: 'چه کارهایی نمی‌کردی؟' },
  { id: 'behave', text: 'چطور رفتار می‌کردی؟' },
  { id: 'walk', text: 'چطور راه می‌رفتی؟' },
  { id: 'breathe', text: 'چطور نفس می‌کشیدی؟' },
];

export const REASON_TAGS = [
  { id: '', label: 'بدون نشان' },
  { id: 'agahi', label: 'آگاهی' },
  { id: 'bavar', label: 'باور' },
  { id: 'shohud', label: 'شهود' },
];

export const BELIEF_TAG_COLORS = [
  '#ff8a7a', '#ffb86b', '#ffe07a', '#9be08a', '#6fe0c0',
  '#7cc7ff', '#9aa8ff', '#c79bff', '#ff9bd2', '#b9c2d0',
];

export const REVIEW_INTERVALS = [1, 3, 7, 14];

// طيف نور: از سرخِ کم‌فرکانس تا بنفشِ روشنِ پرفرکانس
export const SPECTRUM = [
  [255, 92, 60],
  [255, 128, 44],
  [255, 170, 48],
  [255, 214, 72],
  [196, 240, 94],
  [96, 232, 156],
  [70, 224, 224],
  [92, 180, 255],
  [140, 132, 255],
  [232, 196, 255],
];

const COLLECTIONS = ['beliefs', 'reasons', 'links', 'prompts', 'answers', 'tasks', 'inspirations', 'tables', 'intents', 'tableBeliefs', 'nowItems', 'notes', 'media', 'practice', 'rankHistory', 'noteCategories', 'moods', 'beliefHistory', 'reviewState'];
const DEPTH_WEIGHT = [0, 1, 0.7, 0.5, 0.35];
const LINK_WEIGHT = 0.5;
const REASONS_SCALE = 8;   // دلیل‌ها تا ۸ از ۱۰ را روشن می‌کنند
const REASONS_K = 4;       // شیب نزدیک‌شدن دلیل‌ها به ۸
const ACTIONS_SCALE = 2;   // عمل‌کردن به کارها ۲ نمرهٔ آخر را می‌آورد

export function faNum(value) {
  const map = '۰۱۲۳۴۵۶۷۸۹';
  return String(value).replace(/\d/g, (d) => map[Number(d)]);
}

let activeSpectrum = SPECTRUM;

export function setSpectrum(list) {
  if (Array.isArray(list) && list.length >= 2) {
    activeSpectrum = list.map((c) => [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0]);
  }
}

export function rankColor(rank) {
  const spec = activeSpectrum;
  const t = (Math.max(0, Math.min(10, Number(rank) || 0)) / 10) * (spec.length - 1);
  const i = Math.min(spec.length - 2, Math.floor(t));
  const f = t - i;
  const a = spec[i], b = spec[i + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export function rankLabel(rank) {
  const n = Math.round(Math.max(0, Math.min(10, Number(rank) || 0)));
  return 'رتبهٔ ' + faNum(n) + ' از ۱۰';
}

export function tagLabel(tag) {
  const found = REASON_TAGS.find((t) => t.id === tag);
  return found ? found.label : 'بدون نشان';
}

let doc = loadDoc();
let view = loadView();
const listeners = new Set();
let saveTimer = 0;

// ---------- session history for the canvas edits ----------

const HISTORY_COLLECTIONS = ['beliefs', 'reasons', 'links', 'tasks'];
const HISTORY_KINDS = new Set(['change', 'move', 'task']);
const HISTORY_LIMIT = 60;
const undoStack = [];
const redoStack = [];
let lastSnapshot = null;
let historyCoalesceKey = '';
let historyLastPush = 0;

function snapshotEditable() {
  return JSON.stringify({
    beliefs: doc.beliefs,
    reasons: doc.reasons,
    links: doc.links,
    tasks: doc.tasks,
  });
}

function pushUndo(entry) {
  if (!entry || !entry.before || !entry.after) return false;
  if (entry.before === entry.after) return false;
  const top = undoStack[undoStack.length - 1];
  if (top && top.before === entry.before && top.after === entry.after) return false;
  undoStack.push(entry);
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  return true;
}

lastSnapshot = snapshotEditable();

export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }

function applyHistoryEntry(entry, direction) {
  let target, reference;
  try {
    target = JSON.parse(direction === 'undo' ? entry.before : entry.after);
    reference = JSON.parse(direction === 'undo' ? entry.after : entry.before);
  } catch (err) {
    return false;
  }
  if (!target || typeof target !== 'object' || !reference || typeof reference !== 'object') return false;
  const now = Date.now();
  for (const name of HISTORY_COLLECTIONS) {
    const tColl = target[name] && typeof target[name] === 'object' ? target[name] : {};
    const rColl = reference[name] && typeof reference[name] === 'object' ? reference[name] : {};
    const cur = doc[name] && typeof doc[name] === 'object' ? doc[name] : {};
    const keys = new Set([...Object.keys(tColl), ...Object.keys(rColl)]);
    for (const k of keys) {
      const tb = tColl[k];
      const rb = rColl[k];
      if (JSON.stringify(tb) === JSON.stringify(rb)) continue; // this action did not touch it
      const a = cur[k];
      if (!tb) {
        // the action created this entity; going back removes it with a tombstone for sync
        if (a) {
          if (!a.deleted) doc[name][k] = { ...a, deleted: true, updatedAt: now };
        } else {
          doc[name][k] = { id: k, deleted: true, createdAt: now, updatedAt: now };
        }
      } else if (!a || JSON.stringify(a) !== JSON.stringify(tb)) {
        const next = { ...tb };
        if (a && a.createdAt && !next.createdAt) next.createdAt = a.createdAt;
        next.updatedAt = now;
        doc[name][k] = next;
      }
    }
  }
  lastSnapshot = snapshotEditable();
  historyCoalesceKey = '';
  touch();
  scheduleSave();
  return true;
}

export function undo() {
  if (!undoStack.length) return false;
  const entry = undoStack.pop();
  if (!applyHistoryEntry(entry, 'undo')) {
    undoStack.push(entry);
    return false;
  }
  redoStack.push(entry);
  if (redoStack.length > HISTORY_LIMIT) redoStack.shift();
  emit('change', { history: true });
  return true;
}

export function redo() {
  if (!redoStack.length) return false;
  const entry = redoStack.pop();
  if (!applyHistoryEntry(entry, 'redo')) {
    redoStack.push(entry);
    return false;
  }
  pushUndo(entry);
  emit('change', { history: true });
  return true;
}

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
  return {
    version: 1, updatedAt: Date.now(),
    beliefs: {}, reasons: {}, links: {}, prompts: {}, answers: {}, tasks: {}, inspirations: {},
    tables: {}, intents: {}, tableBeliefs: {}, nowItems: {}, notes: {}, media: {}, practice: {},
    rankHistory: {}, noteCategories: {}, moods: {}, beliefHistory: {}, reviewState: {},
  };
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
  const k = kind || 'change';
  const opts = (info && typeof info === 'object') ? info : {};
  const after = snapshotEditable();
  if (HISTORY_KINDS.has(k) && opts.history !== false) {
    const coalesce = opts.coalesce || '';
    const now = Date.now();
    const mergeWithLast = !!(coalesce && coalesce === historyCoalesceKey &&
      now - historyLastPush < 900 && undoStack.length);
    if (mergeWithLast) {
      undoStack[undoStack.length - 1].after = after;
      historyLastPush = now;
    } else {
      const pushed = pushUndo({ before: lastSnapshot, after });
      if (pushed) redoStack.length = 0;
      historyLastPush = now;
    }
    historyCoalesceKey = coalesce;
  } else {
    historyCoalesceKey = '';
  }
  lastSnapshot = after;
  touch();
  scheduleSave();
  emit(k, info);
}

export function isLive(e) { return !!e && !e.deleted; }

export function listBeliefs() {
  return Object.values(doc.beliefs).filter((b) => isLive(b) && !b.archived);
}

export function listArchivedBeliefs() {
  return Object.values(doc.beliefs)
    .filter((b) => isLive(b) && b.archived)
    .sort((a, b) => ((b.archivedAt || 0) - (a.archivedAt || 0)) || ((b.createdAt || 0) - (a.createdAt || 0)));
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

export function getTask(id) {
  const t = doc.tasks[id];
  return isLive(t) ? t : null;
}

export function getNode(id) {
  if (doc.beliefs[id] && !doc.beliefs[id].deleted) return doc.beliefs[id];
  if (doc.reasons[id] && !doc.reasons[id].deleted) return doc.reasons[id];
  if (doc.tasks[id] && !doc.tasks[id].deleted) return doc.tasks[id];
  return null;
}

export function nodeKind(id) {
  if (doc.beliefs[id] && !doc.beliefs[id].deleted) return 'belief';
  if (doc.reasons[id] && !doc.reasons[id].deleted) return 'reason';
  if (doc.tasks[id] && !doc.tasks[id].deleted) return 'task';
  return null;
}

export function nodeBeliefId(id) {
  if (doc.beliefs[id] && !doc.beliefs[id].deleted) return id;
  const r = doc.reasons[id];
  if (r && !r.deleted && doc.beliefs[r.beliefId] && !doc.beliefs[r.beliefId].deleted) return r.beliefId;
  const t = doc.tasks[id];
  if (t && !t.deleted && doc.beliefs[t.beliefId] && !doc.beliefs[t.beliefId].deleted) return t.beliefId;
  return null;
}

export function getEntity(kind, id) {
  if (kind === 'belief') return getBelief(id);
  if (kind === 'reason') return getReason(id);
  if (kind === 'task') return getTask(id);
  if (kind === 'link') return getLink(id);
  return null;
}

// ---------- beliefs & reasons ----------

export function createBelief(text, x, y) {
  const now = Date.now();
  const b = {
    id: uid('b'), text: text.trim(), x, y, tags: [],
    archived: false, archivedAt: 0, createdAt: now, updatedAt: now, deleted: false,
  };
  doc.beliefs[b.id] = b;
  changed('change', { pulseBeliefs: [b.id] });
  return b;
}

export function archiveBelief(id, archived = true) {
  const b = doc.beliefs[id];
  if (!isLive(b)) return false;
  const value = !!archived;
  if (!!b.archived === value) return false;
  const now = Date.now();
  b.archived = value;
  b.archivedAt = value ? now : 0;
  b.updatedAt = now;
  changed('change', value ? undefined : { pulseBeliefs: [id] });
  return true;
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

export function setReasonTag(id, tag) {
  const r = doc.reasons[id];
  if (!isLive(r)) return;
  const valid = REASON_TAGS.some((t) => t.id === tag) ? tag : '';
  if ((r.tag || '') === valid) return;
  r.tag = valid;
  r.updatedAt = Date.now();
  changed('change');
}

// ---------- coloured tags on beliefs ----------

export function listBeliefTags() {
  const map = new Map();
  for (const b of listBeliefs()) {
    if (!Array.isArray(b.tags)) continue;
    for (const t of b.tags) {
      if (!t || !t.name || map.has(t.name)) continue;
      const color = /^#[0-9a-fA-F]{6}$/.test(String(t.color || '')) ? String(t.color).toLowerCase() : BELIEF_TAG_COLORS[0];
      map.set(t.name, { name: t.name, color });
    }
  }
  return [...map.values()];
}

export function beliefHasTag(belief, name) {
  if (!belief || !name || !Array.isArray(belief.tags)) return false;
  return belief.tags.some((t) => t && t.name === name);
}

export function addBeliefTag(id, name, color) {
  const b = doc.beliefs[id];
  if (!isLive(b)) return null;
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!clean) return null;
  const col = /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? String(color).toLowerCase() : BELIEF_TAG_COLORS[0];
  if (!Array.isArray(b.tags)) b.tags = [];
  const existing = b.tags.find((t) => t && t.name.toLowerCase() === clean.toLowerCase());
  if (existing) {
    if (existing.color === col) return existing;
    existing.color = col;
    b.updatedAt = Date.now();
    changed('change');
    return existing;
  }
  if (b.tags.length >= 12) return null;
  const tag = { name: clean, color: col };
  b.tags.push(tag);
  b.updatedAt = Date.now();
  changed('change');
  return tag;
}

export function removeBeliefTag(id, name) {
  const b = doc.beliefs[id];
  if (!isLive(b) || !Array.isArray(b.tags)) return false;
  const before = b.tags.length;
  b.tags = b.tags.filter((t) => !(t && t.name === name));
  if (b.tags.length === before) return false;
  b.updatedAt = Date.now();
  changed('change');
  return true;
}

export function setReasonBrief(id, brief) {
  const r = doc.reasons[id];
  if (!isLive(r)) return;
  const v = !!brief;
  if (!!r.brief === v) return;
  r.brief = v;
  r.updatedAt = Date.now();
  changed('change');
}

export function setBend(kind, id, bend) {
  const e = kind === 'link' ? doc.links[id]
    : kind === 'reason' ? doc.reasons[id]
      : kind === 'task' ? doc.tasks[id] : null;
  if (!isLive(e)) return;
  const v = (bend === null || bend === undefined || !Number.isFinite(Number(bend))) ? null : Number(bend);
  const cur = Number.isFinite(e.bend) ? e.bend : null;
  if (cur === v) return;
  e.bend = v;
  e.updatedAt = Date.now();
  changed('move');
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
  const deadTaskIds = new Set();
  for (const t of Object.values(doc.tasks)) {
    if (t.beliefId === id) {
      deadTaskIds.add(t.id);
      if (!t.deleted) { t.deleted = true; t.updatedAt = now; }
    }
  }
  for (const l of Object.values(doc.links)) {
    if (l.deleted) continue;
    if (l.a === id || l.b === id ||
        deadReasonIds.has(l.a) || deadReasonIds.has(l.b) ||
        deadTaskIds.has(l.a) || deadTaskIds.has(l.b)) {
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
  const insp = doc.inspirations[id];
  if (insp && !insp.deleted) { insp.deleted = true; insp.updatedAt = now; }
  for (const m of Object.values(doc.media)) {
    if (m.beliefId === id && !m.deleted) { m.deleted = true; m.updatedAt = now; }
  }
  for (const tb of Object.values(doc.tableBeliefs)) {
    if (tb.beliefId === id && !tb.deleted) { tb.deleted = true; tb.updatedAt = now; }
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

export function nextReasonPosition(beliefId, parentId) {
  const parent = parentId ? doc.reasons[parentId] : doc.beliefs[beliefId];
  if (!parent) return { x: 0, y: 0 };

  const siblings = Object.values(doc.reasons).filter((r) =>
    !r.deleted && r.beliefId === beliefId && (r.parentId || null) === (parentId || null)
  );
  const n = siblings.length;

  if (!parentId) {
    const angle = -Math.PI / 2 + n * 2.399963229728653;
    const dist = 170 + Math.floor(n / 5) * 60;
    return { x: parent.x + Math.cos(angle) * dist, y: parent.y + Math.sin(angle) * dist };
  }

  const grand = parent.parentId ? doc.reasons[parent.parentId] : doc.beliefs[beliefId];
  let dx = parent.x - (grand ? grand.x : parent.x);
  let dy = parent.y - (grand ? grand.y : parent.y);
  let len = Math.hypot(dx, dy);
  if (len < 1) { dx = 0; dy = -1; len = 1; }
  dx /= len; dy /= len;

  const base = Math.atan2(dy, dx);
  let offset = 0;
  if (n > 0) {
    const sign = n % 2 === 1 ? 1 : -1;
    offset = sign * Math.ceil(n / 2) * 0.36;
    offset = Math.max(-1.35, Math.min(1.35, offset));
  }
  const dist = 125 + Math.max(0, Math.ceil(n / 2) - 3) * 40;
  const a = base + offset;
  return { x: parent.x + Math.cos(a) * dist, y: parent.y + Math.sin(a) * dist };
}

export function addReason(beliefId, parentId, text, x, y) {
  const now = Date.now();
  const r = {
    id: uid('r'), beliefId, parentId: parentId || null, text: text.trim(),
    tag: '', brief: false, bend: null, reviewStep: -1, reviewDue: 0,
    reviewCount: 0, reviewedAt: 0,
    x, y, createdAt: now, updatedAt: now, deleted: false,
  };
  doc.reasons[r.id] = r;
  changed('change', { pulseBeliefs: [beliefId] });
  return r;
}

// ---------- continuous review of reasons ----------

export function reasonIsDue(reason, now = Date.now()) {
  if (!reason || reason.deleted) return false;
  if (!reason.reviewDue) return true;
  return Number(reason.reviewDue) <= now;
}

export function listReviewQueue() {
  const beliefs = [];
  for (const b of Object.values(doc.beliefs)) {
    if (isLive(b) && !b.archived) beliefs.push(b);
  }
  beliefs.sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));

  const byBelief = new Map();
  for (const r of Object.values(doc.reasons)) {
    if (!isLive(r) || !doc.beliefs[r.beliefId]) continue;
    const b = doc.beliefs[r.beliefId];
    if (!isLive(b) || b.archived) continue;
    if (!byBelief.has(r.beliefId)) byBelief.set(r.beliefId, []);
    byBelief.get(r.beliefId).push(r);
  }

  const ordered = [];
  for (const b of beliefs) {
    const list = byBelief.get(b.id) || [];
    const children = new Map();
    for (const r of list) {
      const key = r.parentId || '';
      if (!children.has(key)) children.set(key, []);
      children.get(key).push(r);
    }
    for (const arr of children.values()) {
      arr.sort((a, b2) => ((a.createdAt || 0) - (b2.createdAt || 0)) || String(a.id).localeCompare(String(b2.id)));
    }
    const seen = new Set();
    const walk = (parentKey) => {
      for (const r of children.get(parentKey) || []) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        ordered.push({ reason: r, belief: b });
        walk(r.id);
      }
    };
    walk('');
    for (const r of list) {
      if (seen.has(r.id)) continue;
      ordered.push({ reason: r, belief: b });
    }
  }
  return ordered;
}

export function getReasonReviewCount(reason) {
  return Math.max(0, Math.round(Number(reason && reason.reviewCount) || 0));
}

export function markReasonReviewed(id) {
  const r = doc.reasons[id];
  if (!isLive(r)) return null;
  const now = Date.now();
  r.reviewCount = getReasonReviewCount(r) + 1;
  r.reviewedAt = now;
  r.updatedAt = now;
  changed('review');
  return r.reviewCount;
}

// ---------- continuous review cursor (synced between devices) ----------

const REVIEW_STATE_ID = 'cycle';

export function getReviewNextReasonId() {
  const rec = doc.reviewState[REVIEW_STATE_ID];
  if (!rec || rec.deleted) return '';
  return typeof rec.nextReasonId === 'string' ? rec.nextReasonId : '';
}

export function setReviewNextReasonId(nextReasonId) {
  const clean = String(nextReasonId || '');
  const now = Date.now();
  let rec = doc.reviewState[REVIEW_STATE_ID];
  if (!rec) {
    if (!clean) return;
    rec = { id: REVIEW_STATE_ID, nextReasonId: clean, createdAt: now, updatedAt: now, deleted: false };
    doc.reviewState[REVIEW_STATE_ID] = rec;
  } else {
    if (!rec.deleted && (rec.nextReasonId || '') === clean) return;
    rec.nextReasonId = clean;
    rec.deleted = false;
    rec.updatedAt = now;
  }
  changed('reviewState');
}

export function listDueReasons(now = Date.now()) {
  const beliefs = new Map();
  for (const b of Object.values(doc.beliefs)) {
    if (isLive(b) && !b.archived) beliefs.set(b.id, b);
  }
  return Object.values(doc.reasons)
    .filter((r) => isLive(r) && beliefs.has(r.beliefId) && reasonIsDue(r, now))
    .map((r) => ({ reason: r, belief: beliefs.get(r.beliefId) }))
    .sort((a, b) => {
      const da = Number(a.reason.reviewDue) || 0;
      const db = Number(b.reason.reviewDue) || 0;
      if (da !== db) return da - db;
      return (a.reason.createdAt || 0) - (b.reason.createdAt || 0);
    });
}

export function reviewReason(id, remembered) {
  const r = doc.reasons[id];
  if (!isLive(r)) return null;
  let step;
  if (remembered) {
    const cur = Number.isInteger(r.reviewStep) ? r.reviewStep : -1;
    step = Math.min(REVIEW_INTERVALS.length - 1, cur + 1);
    if (step < 0) step = 0;
  } else {
    step = 0;
  }
  const days = REVIEW_INTERVALS[step];
  const due = new Date();
  due.setHours(0, 0, 0, 0);
  due.setDate(due.getDate() + days);
  r.reviewStep = step;
  r.reviewDue = due.getTime();
  r.updatedAt = Date.now();
  changed('review');
  return { step, days, due: r.reviewDue };
}

// ---------- links between any two nodes (باور/دلیل/کار) ----------

export function addLink(a, b) {
  if (!a || !b || a === b) return null;
  const na = getNode(a), nb = getNode(b);
  if (!na || !nb) return null;
  const low = a < b ? a : b, high = a < b ? b : a;
  for (const l of Object.values(doc.links)) {
    if (l.deleted) continue;
    const ll = l.a < l.b ? l.a : l.b, lh = l.a < l.b ? l.b : l.a;
    if (ll === low && lh === high) return l;
  }
  const now = Date.now();
  const l = { id: uid('l'), a: low, b: high, text: '', bend: null, createdAt: now, updatedAt: now, deleted: false };
  doc.links[l.id] = l;
  const pulses = new Set();
  const ba = nodeBeliefId(a), bb = nodeBeliefId(b);
  if (ba) pulses.add(ba);
  if (bb) pulses.add(bb);
  changed('change', { pulseBeliefs: [...pulses] });
  return l;
}

export function deleteLink(id) {
  const l = doc.links[id];
  if (!isLive(l)) return;
  const now = Date.now();
  l.deleted = true;
  l.updatedAt = now;
  const pulses = new Set();
  const ba = nodeBeliefId(l.a), bb = nodeBeliefId(l.b);
  if (ba) pulses.add(ba);
  if (bb) pulses.add(bb);
  changed('change', { pulseBeliefs: [...pulses] });
}

export function setLinkText(id, text) {
  const l = doc.links[id];
  if (!isLive(l)) return;
  const clean = String(text || '').trim();
  if ((l.text || '') === clean) return;
  l.text = clean;
  l.updatedAt = Date.now();
  changed('change');
}

// ---------- action world: prompts, tasks and inspiration ----------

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
  const deadTasks = new Set();
  for (const t of Object.values(doc.tasks)) {
    if (t.beliefId === p.beliefId && t.key === p.id && !t.deleted) {
      t.deleted = true;
      t.updatedAt = now;
      deadTasks.add(t.id);
    }
  }
  for (const l of Object.values(doc.links)) {
    if (!l.deleted && (deadTasks.has(l.a) || deadTasks.has(l.b))) {
      l.deleted = true;
      l.updatedAt = now;
    }
  }
  changed('task', { pulseBeliefs: [p.beliefId], history: false });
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

export function listTasks(beliefId, key) {
  return Object.values(doc.tasks)
    .filter((t) => isLive(t) && t.beliefId === beliefId && t.key === key)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function addTask(beliefId, key, text) {
  const belief = getBelief(beliefId);
  if (!belief) return null;
  const now = Date.now();

  let n = 0;
  for (const t of Object.values(doc.tasks)) {
    if (isLive(t) && t.beliefId === beliefId) n++;
  }
  const angle = -Math.PI / 2 + n * 2.399963229728653;
  const dist = 125 + Math.floor(n / 6) * 55;
  const x = belief.x + Math.cos(angle) * dist;
  const y = belief.y + Math.sin(angle) * dist;

  const t = {
    id: uid('t'), beliefId, key: String(key || ''), text: String(text || '').trim(),
    done: false, note: '', bend: null, daily: true, doneOn: '',
    x, y, createdAt: now, updatedAt: now, deleted: false,
  };
  doc.tasks[t.id] = t;
  changed('task', { pulseBeliefs: [beliefId] });
  return t;
}

export function toggleTask(id) {
  const t = doc.tasks[id];
  if (!isLive(t)) return;
  const today = localDayKey(new Date());
  const wasDone = !!t.done;
  const tickDay = wasDone ? String(t.doneOn || '') : '';
  t.done = !t.done;
  t.doneOn = t.done ? today : '';
  t.updatedAt = Date.now();
  if (t.done) bumpPracticeCount(today, 1);
  else if (tickDay === today) bumpPracticeCount(today, -1);
  changed('task', { pulseBeliefs: [t.beliefId] });
}

export function localDayKey(d = new Date()) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

export function setTaskDaily(id, daily) {
  const t = doc.tasks[id];
  if (!isLive(t)) return;
  const value = !!daily;
  if (!!t.daily === value) return;
  t.daily = value;
  if (value && t.done) t.doneOn = localDayKey(new Date());
  if (!value) t.doneOn = '';
  t.updatedAt = Date.now();
  changed('task');
}

export function resetDailyTasks() {
  const today = localDayKey(new Date());
  const now = Date.now();
  let any = false;
  for (const t of Object.values(doc.tasks)) {
    if (t.deleted) continue;
    if (!t.done || t.doneOn === today) continue;
    t.done = false;
    t.doneOn = '';
    t.updatedAt = now;
    any = true;
  }
  if (!any) return false;
  changed('task', { history: false });
  return true;
}

export function setTaskText(id, text) {
  const t = doc.tasks[id];
  if (!isLive(t)) return;
  const clean = String(text || '').replace(/\n$/, '');
  if (t.text === clean) return;
  t.text = clean;
  t.updatedAt = Date.now();
  changed('task', { coalesce: 'task-text:' + id });
}

export function setTaskNote(id, note) {
  const t = doc.tasks[id];
  if (!isLive(t)) return;
  if (t.note === note) return;
  t.note = note;
  t.updatedAt = Date.now();
  changed('task', { coalesce: 'task-note:' + id });
}

export function deleteTask(id) {
  const t = doc.tasks[id];
  if (!isLive(t)) return;
  const now = Date.now();
  t.deleted = true;
  t.updatedAt = now;
  for (const l of Object.values(doc.links)) {
    if (!l.deleted && (l.a === id || l.b === id)) { l.deleted = true; l.updatedAt = now; }
  }
  changed('task', { pulseBeliefs: [t.beliefId] });
}

export function getInspiration(beliefId) {
  const n = doc.inspirations[beliefId];
  return n && !n.deleted ? n.text || '' : '';
}

export function setInspiration(beliefId, text) {
  const now = Date.now();
  let n = doc.inspirations[beliefId];
  if (!n) {
    n = { id: beliefId, text, updatedAt: now, deleted: false };
    doc.inspirations[beliefId] = n;
  } else {
    if (n.text === text && !n.deleted) return;
    n.text = text;
    n.deleted = false;
    n.updatedAt = now;
  }
  changed('inspiration');
}

// ---------- intention tables: letters, intents (thoughts) and feelings ----------

export function listTables() {
  return Object.values(doc.tables)
    .filter(isLive)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getTable(id) {
  const t = doc.tables[id];
  return isLive(t) ? t : null;
}

export function findTableByLetter(letter) {
  const clean = String(letter || '').trim();
  return Object.values(doc.tables).find((t) => isLive(t) && t.letter === clean) || null;
}

export function addTable(letter) {
  const clean = String(letter || '').trim().slice(0, 2);
  const existing = findTableByLetter(clean);
  if (existing) return existing;
  const now = Date.now();
  const t = { id: uid('g'), letter: clean, createdAt: now, updatedAt: now, deleted: false };
  doc.tables[t.id] = t;
  changed('intention');
  return t;
}

export function deleteTable(id) {
  const t = doc.tables[id];
  if (!isLive(t)) return;
  const now = Date.now();
  t.deleted = true;
  t.updatedAt = now;
  for (const i of Object.values(doc.intents)) {
    if (i.tableId === id && !i.deleted) { i.deleted = true; i.updatedAt = now; }
  }
  for (const n of Object.values(doc.nowItems)) {
    if (n.tableId === id && !n.deleted) { n.deleted = true; n.updatedAt = now; }
  }
  for (const tb of Object.values(doc.tableBeliefs)) {
    if (tb.tableId === id && !tb.deleted) { tb.deleted = true; tb.updatedAt = now; }
  }
  changed('intention');
}

export function listIntents(tableId) {
  return Object.values(doc.intents)
    .filter((i) => isLive(i) && i.tableId === tableId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function addIntent(tableId, text) {
  const t = getTable(tableId);
  if (!t) return null;
  const now = Date.now();
  const i = { id: uid('i'), tableId, text: String(text || '').trim(), createdAt: now, updatedAt: now, deleted: false };
  doc.intents[i.id] = i;
  changed('intention');
  return i;
}

export function setTableLetter(id, letter) {
  const t = doc.tables[id];
  if (!isLive(t)) return false;
  const clean = String(letter || '').trim().slice(0, 2);
  if (!clean || clean === t.letter) return false;
  const duplicate = Object.values(doc.tables).some((x) => isLive(x) && x.id !== id && x.letter === clean);
  if (duplicate) return false;
  t.letter = clean;
  t.updatedAt = Date.now();
  changed('intention');
  return true;
}

export function deleteIntent(id) {
  const i = doc.intents[id];
  if (!isLive(i)) return;
  i.deleted = true;
  i.updatedAt = Date.now();
  changed('intention');
}

export function setIntentText(id, text) {
  const i = doc.intents[id];
  if (!isLive(i)) return false;
  const clean = String(text || '').trim();
  if (!clean) return false;
  if (clean === i.text) return true;
  i.text = clean;
  i.updatedAt = Date.now();
  changed('intention');
  return true;
}

export function deleteIntentByText(id, text) {
  const i = doc.intents[id];
  if (!isLive(i)) return;
  const clean = String(text || '').trim();
  if (clean && clean !== i.text) {
    i.text = clean;
    i.updatedAt = Date.now();
  }
  changed('intention');
}

export function listNowItems(tableId) {
  return Object.values(doc.nowItems)
    .filter((n) => isLive(n) && n.tableId === tableId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function addNowItem(tableId, text) {
  const t = getTable(tableId);
  if (!t) return null;
  const now = Date.now();
  const n = { id: uid('w'), tableId, text: String(text || '').trim(), createdAt: now, updatedAt: now, deleted: false };
  doc.nowItems[n.id] = n;
  changed('intention');
  return n;
}

export function deleteNowItem(id) {
  const n = doc.nowItems[id];
  if (!isLive(n)) return;
  n.deleted = true;
  n.updatedAt = Date.now();
  changed('intention');
}

export function setNowItemText(id, text) {
  const n = doc.nowItems[id];
  if (!isLive(n)) return false;
  const clean = String(text || '').trim();
  if (!clean) return false;
  if (clean === n.text) return true;
  n.text = clean;
  n.updatedAt = Date.now();
  changed('intention');
  return true;
}

export function listTableBeliefs(tableId) {
  return Object.values(doc.tableBeliefs)
    .filter((tb) => isLive(tb) && tb.tableId === tableId && doc.beliefs[tb.beliefId] && !doc.beliefs[tb.beliefId].deleted)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function addTableBelief(tableId, beliefId) {
  if (!getTable(tableId) || !getBelief(beliefId)) return null;
  for (const tb of Object.values(doc.tableBeliefs)) {
    if (!tb.deleted && tb.tableId === tableId && tb.beliefId === beliefId) return tb;
  }
  const now = Date.now();
  const tb = { id: uid('f'), tableId, beliefId, createdAt: now, updatedAt: now, deleted: false };
  doc.tableBeliefs[tb.id] = tb;
  changed('intention');
  return tb;
}

export function deleteTableBelief(id) {
  const tb = doc.tableBeliefs[id];
  if (!isLive(tb)) return;
  tb.deleted = true;
  tb.updatedAt = Date.now();
  changed('intention');
}

// ---------- notes: the inspiration & note cards ----------

export const NOTE_CATEGORIES = ['الهام', 'ایده', 'نیت', 'سپاس‌گزاری', 'روزانه'];

function cleanCategoryName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

export function listCustomNoteCategories() {
  return Object.values(doc.noteCategories)
    .filter(isLive)
    .filter((c) => c && c.name)
    .sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
}

export function listNoteCategories() {
  const custom = listCustomNoteCategories().map((c) => c.name);
  const out = [...NOTE_CATEGORIES];
  for (const name of custom) {
    if (!out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

export function addNoteCategory(name) {
  const clean = cleanCategoryName(name);
  if (!clean) return null;
  const all = listNoteCategories();
  if (all.some((x) => x.toLowerCase() === clean.toLowerCase())) return null;
  const now = Date.now();
  const rec = { id: uid('nc'), name: clean, createdAt: now, updatedAt: now, deleted: false };
  doc.noteCategories[rec.id] = rec;
  changed('note');
  return rec;
}

export function renameNoteCategory(id, name) {
  const rec = doc.noteCategories[id];
  if (!isLive(rec)) return false;
  const clean = cleanCategoryName(name);
  if (!clean) return false;
  const duplicate = listNoteCategories().some((x) => x.toLowerCase() === clean.toLowerCase() && x !== rec.name);
  if (duplicate) return false;
  if (clean === rec.name) return true;
  const oldName = rec.name;
  const now = Date.now();
  rec.name = clean;
  rec.updatedAt = now;
  for (const n of Object.values(doc.notes)) {
    if (!isLive(n) || n.category !== oldName) continue;
    n.category = clean;
    n.updatedAt = now;
  }
  changed('note');
  return true;
}

export function listNotes() {
  const notes = Object.values(doc.notes).filter(isLive);
  notes.sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return b.updatedAt - a.updatedAt;
  });
  return notes;
}

export function getNote(id) {
  const n = doc.notes[id];
  return isLive(n) ? n : null;
}

export function addNote(extra = {}) {
  const now = Date.now();
  const n = {
    id: uid('n'), title: '', body: '', category: '', tags: [], pinned: false,
    dateOverride: null, createdAt: now, updatedAt: now, deleted: false,
  };
  if (extra && typeof extra === 'object') {
    if (typeof extra.title === 'string') n.title = extra.title;
    if (typeof extra.body === 'string') n.body = extra.body;
    if (typeof extra.category === 'string') n.category = extra.category;
    if (typeof extra.linkedBeliefId === 'string') n.linkedBeliefId = extra.linkedBeliefId;
  }
  doc.notes[n.id] = n;
  changed('note');
  return n;
}

export function syncInspirationNote(beliefId, text) {
  const b = getBelief(beliefId);
  if (!b) return null;
  const id = 'nip_' + beliefId;
  const now = Date.now();
  const clean = String(text || '');
  let n = doc.notes[id];
  if (!n) {
    if (!clean.trim()) return null;
    n = {
      id, title: 'الهام — ' + (b.text || ''), body: clean, category: 'الهام',
      tags: [], pinned: false, dateOverride: null, linkedBeliefId: beliefId,
      createdAt: now, updatedAt: now, deleted: false,
    };
    doc.notes[id] = n;
    changed('note');
    return n;
  }
  if (n.deleted && !clean.trim()) return null;
  let dirty = false;
  const titlePrefix = 'الهام — ';
  if (n.deleted) { n.deleted = false; dirty = true; }
  if (!n.category) { n.category = 'الهام'; dirty = true; }
  if (typeof n.title !== 'string' || !n.title || n.title.startsWith(titlePrefix)) {
    const nextTitle = titlePrefix + (b.text || '');
    if (n.title !== nextTitle) { n.title = nextTitle; dirty = true; }
  }
  if ((n.body || '') !== clean) {
    n.body = clean;
    delete n.bodyHtml;
    dirty = true;
  }
  if (n.bodyHtml) {
    delete n.bodyHtml;
    dirty = true;
  }
  if (n.linkedBeliefId !== beliefId) { n.linkedBeliefId = beliefId; dirty = true; }
  if (!dirty) return n;
  n.updatedAt = now;
  changed('note');
  return n;
}

export function getInspirationNote(beliefId) {
  const n = doc.notes['nip_' + beliefId];
  return isLive(n) ? n : null;
}

export function setNoteTitle(id, text) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  const clean = String(text || '');
  if (n.title === clean) return;
  n.title = clean;
  n.updatedAt = Date.now();
  changed('note');
}

export function setNoteBody(id, text) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  const clean = String(text || '');
  const hadHtml = !!n.bodyHtml;
  if (n.body === clean && !hadHtml) return;
  n.body = clean;
  delete n.bodyHtml;
  n.updatedAt = Date.now();
  changed('note');
}

export function setNoteContent(id, text, html) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  const clean = String(text || '');
  const cleanHtml = String(html || '');
  const hasHtml = !!cleanHtml;
  if (n.body === clean && (n.bodyHtml || '') === (hasHtml ? cleanHtml : '')) return;
  n.body = clean;
  if (hasHtml) n.bodyHtml = cleanHtml;
  else delete n.bodyHtml;
  n.updatedAt = Date.now();
  changed('note');
}

export function setNoteCategory(id, category) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  const clean = listNoteCategories().includes(category) ? category : '';
  if ((n.category || '') === clean) return;
  n.category = clean;
  n.updatedAt = Date.now();
  changed('note');
}

export function toggleNotePin(id) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  n.pinned = !n.pinned;
  n.updatedAt = Date.now();
  changed('note');
}

export function addNoteTag(id, tag) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  const clean = String(tag || '').trim().slice(0, 24);
  if (!clean) return;
  if (!Array.isArray(n.tags)) n.tags = [];
  if (n.tags.includes(clean)) return;
  n.tags.push(clean);
  n.updatedAt = Date.now();
  changed('note');
}

export function removeNoteTag(id, tag) {
  const n = doc.notes[id];
  if (!isLive(n) || !Array.isArray(n.tags)) return;
  const next = n.tags.filter((t) => t !== tag);
  if (next.length === n.tags.length) return;
  n.tags = next;
  n.updatedAt = Date.now();
  changed('note');
}

export function setNoteDate(id, override) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  let clean = null;
  if (override && typeof override === 'object') {
    clean = {
      jy: Number(override.jy) || 0, jm: Number(override.jm) || 1, jd: Number(override.jd) || 1,
      h: Number(override.h) || 0, mi: Number(override.mi) || 0,
    };
  }
  n.dateOverride = clean;
  n.updatedAt = Date.now();
  changed('note');
}

export function deleteNote(id) {
  const n = doc.notes[id];
  if (!isLive(n)) return;
  const now = Date.now();
  n.deleted = true;
  n.updatedAt = now;
  for (const m of Object.values(doc.media)) {
    if (m.noteId === id && !m.deleted) { m.deleted = true; m.updatedAt = now; }
  }
  changed('note');
}

export function listNoteMedia(noteId) {
  return Object.values(doc.media)
    .filter((m) => isLive(m) && m.noteId === noteId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function addNoteMedia(noteId, kind, data, mime, name, duration) {
  const n = doc.notes[noteId];
  if (!isLive(n)) return null;
  if (!data) return null;
  const now = Date.now();
  const m = {
    id: uid('m'), noteId, kind: kind === 'voice' ? 'voice' : 'photo',
    data: String(data), mime: String(mime || ''), name: String(name || ''),
    duration: Number(duration) || 0, createdAt: now, updatedAt: now, deleted: false,
  };
  doc.media[m.id] = m;
  n.updatedAt = now;
  changed('media');
  return m;
}

export function deleteNoteMedia(id) {
  const m = doc.media[id];
  if (!isLive(m)) return;
  const now = Date.now();
  m.deleted = true;
  m.updatedAt = now;
  const n = doc.notes[m.noteId];
  if (isLive(n)) n.updatedAt = now;
  changed('media');
}

// ---------- voice messages on beliefs ----------

export function getBeliefVoice(beliefId) {
  let found = null;
  for (const m of Object.values(doc.media)) {
    if (!isLive(m) || m.kind !== 'voice' || !m.beliefId || m.beliefId !== beliefId) continue;
    if (!found || (Number(m.updatedAt) || 0) > (Number(found.updatedAt) || 0)) found = m;
  }
  return found;
}

export function setBeliefVoice(beliefId, data, mime, duration) {
  const b = doc.beliefs[beliefId];
  if (!isLive(b) || !data) return null;
  const now = Date.now();
  const dur = Math.max(1, Math.min(20, Math.round(Number(duration) || 1)));
  let rec = getBeliefVoice(beliefId);
  for (const m of Object.values(doc.media)) {
    if (!isLive(m) || m.kind !== 'voice' || m.beliefId !== beliefId || m === rec) continue;
    m.deleted = true;
    m.updatedAt = now;
  }
  if (rec) {
    rec.data = String(data);
    rec.mime = String(mime || '');
    rec.duration = dur;
    rec.updatedAt = now;
  } else {
    rec = {
      id: uid('m'), noteId: '', beliefId, kind: 'voice',
      data: String(data), mime: String(mime || ''), name: '',
      duration: dur, createdAt: now, updatedAt: now, deleted: false,
    };
    doc.media[rec.id] = rec;
  }
  changed('media');
  return rec;
}

export function serializedSize() {
  try { return JSON.stringify(doc).length; } catch (err) { return 0; }
}

// ---------- the today page: practice days ----------

export function listPracticeDays() {
  return Object.values(doc.practice).filter(isLive).map((p) => p.day).filter(Boolean);
}

export function listPracticeLog() {
  const out = [];
  for (const p of Object.values(doc.practice)) {
    if (!isLive(p) || !p.day) continue;
    out.push({ day: p.day, count: Math.max(0, Number(p.count) || 0) });
  }
  return out;
}

export function getPracticeCount(day) {
  const p = doc.practice[String(day || '')];
  if (!p || p.deleted) return 0;
  return Math.max(0, Number(p.count) || 0);
}

export function hasPracticeDay(day) {
  const p = doc.practice[String(day)];
  return !!(p && !p.deleted);
}

function practiceRecord(day) {
  const key = String(day || '');
  if (!key) return null;
  const existing = doc.practice[key];
  if (existing && !existing.deleted) return existing;
  const now = Date.now();
  const rec = {
    id: key, day: key, count: 0,
    createdAt: now, updatedAt: now, deleted: false,
  };
  doc.practice[key] = rec;
  return rec;
}

function bumpPracticeCount(day, delta) {
  const rec = practiceRecord(day);
  if (!rec) return;
  rec.count = Math.max(0, (Number(rec.count) || 0) + delta);
  rec.updatedAt = Date.now();
}

export function markPracticeDay(day) {
  const key = String(day || '');
  if (!key) return false;
  const existing = doc.practice[key];
  if (existing && !existing.deleted) return false;
  const now = Date.now();
  doc.practice[key] = { id: key, day: key, count: 0, createdAt: now, updatedAt: now, deleted: false };
  changed('practice');
  return true;
}

// ---------- daily mood (1..10) ----------

const MOOD_DAYS_LIMIT = 365;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getMood(day) {
  const key = String(day || '');
  const rec = doc.moods[key];
  if (!rec || rec.deleted) return null;
  const score = Math.round(Number(rec.score));
  return Number.isFinite(score) && score >= 1 && score <= 10 ? score : null;
}

export function setMood(day, score) {
  const key = String(day || '');
  if (!DAY_KEY_RE.test(key)) return false;
  const value = Math.round(Number(score));
  if (!Number.isFinite(value) || value < 1 || value > 10) return false;
  const now = Date.now();
  let rec = doc.moods[key];
  if (!rec) {
    rec = { id: key, day: key, score: value, createdAt: now, updatedAt: now, deleted: false };
    doc.moods[key] = rec;
  } else {
    if (!rec.deleted && rec.score === value) return true;
    rec.score = value;
    rec.deleted = false;
    rec.updatedAt = now;
  }
  const days = Object.values(doc.moods)
    .filter((m) => m && !m.deleted && DAY_KEY_RE.test(String(m.day || '')))
    .sort((a, b) => String(a.day).localeCompare(String(b.day)));
  if (days.length > MOOD_DAYS_LIMIT) {
    for (const old of days.slice(0, days.length - MOOD_DAYS_LIMIT)) delete doc.moods[old.id];
  }
  changed('mood');
  return true;
}

export function listMoods() {
  return Object.values(doc.moods)
    .filter(isLive)
    .map((m) => ({ day: String(m.day || ''), score: Math.round(Number(m.score)) }))
    .filter((m) => DAY_KEY_RE.test(m.day) && Number.isFinite(m.score) && m.score >= 1 && m.score <= 10)
    .sort((a, b) => a.day.localeCompare(b.day));
}

// ---------- rank history for the progress page ----------

const HISTORY_POINTS_LIMIT = 240;
let lastRankSignature = null;

function signatureHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function listRankHistory() {
  return Object.values(doc.rankHistory)
    .filter(isLive)
    .filter((p) => Number.isFinite(Number(p.t)) && Number.isFinite(Number(p.avg)))
    .sort((a, b) => Number(a.t) - Number(b.t));
}

function recordRankHistory(lights) {
  const parts = [];
  let sum = 0;
  let tenCount = 0;
  for (const [id, info] of lights) {
    const b = doc.beliefs[id];
    if (!b || b.deleted || b.archived) continue;
    const rawRank = Number(info.rank) || 0;
    const r = Math.round(rawRank * 1000) / 1000;
    parts.push(id + ':' + r);
    sum += r;
    if (Math.round(rawRank) >= 10) tenCount++;
  }
  parts.sort();
  const signature = signatureHash(parts.length + '|' + parts.join(','));
  if (lastRankSignature === null) {
    const existing = listRankHistory();
    const latest = existing.length ? existing[existing.length - 1] : null;
    lastRankSignature = latest && latest.sig ? String(latest.sig) : '';
  }
  if (signature === lastRankSignature) return;
  lastRankSignature = signature;
  if (!parts.length) return;
  const now = Date.now();
  const id = uid('h');
  doc.rankHistory[id] = {
    id, t: now, avg: sum / parts.length, total: sum, beliefs: parts.length, ten: tenCount,
    sig: signature, createdAt: now, updatedAt: now, deleted: false,
  };
  const live = Object.values(doc.rankHistory)
    .filter(isLive)
    .sort((a, b) => Number(a.t) - Number(b.t));
  if (live.length > HISTORY_POINTS_LIMIT) {
    for (const old of live.slice(0, live.length - HISTORY_POINTS_LIMIT)) {
      delete doc.rankHistory[old.id];
    }
  }
  touch();
  scheduleSave();
  emit('rankHistory');
}

// ---------- per-belief daily rank snapshots ----------

const BELIEF_HISTORY_DAYS = 120;

export function listBeliefHistory() {
  return Object.values(doc.beliefHistory)
    .filter(isLive)
    .filter((d) => DAY_KEY_RE.test(String(d.day || '')) && d.ranks && typeof d.ranks === 'object')
    .sort((a, b) => String(a.day).localeCompare(String(b.day)));
}

export function listBeliefHistoryFor(beliefId) {
  const out = [];
  for (const d of listBeliefHistory()) {
    if (!Object.prototype.hasOwnProperty.call(d.ranks, beliefId)) continue;
    const rank = Number(d.ranks[beliefId]);
    if (!Number.isFinite(rank)) continue;
    out.push({ day: d.day, rank: Math.max(0, Math.min(10, Math.round(rank * 1000) / 1000)) });
  }
  return out;
}

function recordBeliefHistory(lights) {
  const day = localDayKey(new Date());
  const ranks = {};
  let any = false;
  for (const [bid, info] of lights) {
    const b = doc.beliefs[bid];
    if (!b || b.deleted || b.archived) continue;
    ranks[bid] = Math.round(Math.max(0, Math.min(10, Number(info.rank) || 0)) * 1000) / 1000;
    any = true;
  }
  if (!any) return;
  const now = Date.now();
  let dirty = false;
  const existing = doc.beliefHistory[day];
  if (!existing || existing.deleted) {
    doc.beliefHistory[day] = {
      id: day, day, ranks,
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now, deleted: false,
    };
    dirty = true;
  } else {
    const old = existing.ranks && typeof existing.ranks === 'object' ? existing.ranks : {};
    const keys = new Set([...Object.keys(old), ...Object.keys(ranks)]);
    let diff = false;
    for (const k of keys) {
      if (Number(old[k]) !== Number(ranks[k]) || Object.prototype.hasOwnProperty.call(old, k) !== Object.prototype.hasOwnProperty.call(ranks, k)) {
        diff = true;
        break;
      }
    }
    if (diff) {
      existing.ranks = ranks;
      existing.updatedAt = now;
      dirty = true;
    }
  }
  const days = Object.values(doc.beliefHistory)
    .filter((d) => d && !d.deleted && DAY_KEY_RE.test(String(d.day || '')))
    .sort((a, b) => String(a.day).localeCompare(String(b.day)));
  if (days.length > BELIEF_HISTORY_DAYS) {
    for (const old of days.slice(0, days.length - BELIEF_HISTORY_DAYS)) delete doc.beliefHistory[old.id];
    dirty = true;
  }
  if (!dirty) return;
  touch();
  scheduleSave();
  emit('beliefHistory');
}

// ---------- light & rank ----------

export function computeLights() {
  const lights = new Map();
  for (const b of Object.values(doc.beliefs)) {
    if (b.deleted) continue;
    lights.set(b.id, {
      brightness: 0, rank: 0, reasonsRank: 0, actionPart: 0, actionsRatio: 0,
      done: 0, total: 0, score: 0, actionGlow: 0, touches: 0,
      weights: new Map(), reasonKids: new Map(), reasonLinks: new Map(), taskBreadth: new Map(),
    });
  }

  const children = new Map();
  for (const r of Object.values(doc.reasons)) {
    if (r.deleted) continue;
    if (!lights.has(r.beliefId)) continue;
    const key = r.parentId ? 'r:' + r.parentId : 'b:' + r.beliefId;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(r);
  }
  const kidCount = new Map();
  for (const [key, arr] of children) {
    if (key.startsWith('r:')) kidCount.set(key.slice(2), arr.length);
  }

  for (const [bid, info] of lights) {
    const stack = [];
    for (const r of children.get('b:' + bid) || []) stack.push({ r, depth: 1 });
    while (stack.length) {
      const item = stack.pop();
      const w = DEPTH_WEIGHT[Math.min(item.depth, DEPTH_WEIGHT.length - 1)];
      info.weights.set(item.r.id, w);
      info.score += w;
      const kids = children.get('r:' + item.r.id);
      if (kids) for (const k of kids) stack.push({ r: k, depth: item.depth + 1 });
    }
    for (const r of Object.values(doc.reasons)) {
      if (r.deleted || r.beliefId !== bid || info.weights.has(r.id)) continue;
      info.weights.set(r.id, 0.5);
      info.score += 0.5;
    }
  }

  const reasonLinkCount = new Map();
  const taskBeliefSets = new Map();
  for (const l of Object.values(doc.links)) {
    if (l.deleted) continue;
    const ka = nodeKind(l.a), kb = nodeKind(l.b);
    if (!ka || !kb) continue;
    const ba = nodeBeliefId(l.a), bb = nodeBeliefId(l.b);
    const targets = new Set();
    if (ba && lights.has(ba)) targets.add(ba);
    if (bb && lights.has(bb)) targets.add(bb);
    for (const bid of targets) {
      const info = lights.get(bid);
      info.score += LINK_WEIGHT;
      info.touches++;
    }
    if (doc.reasons[l.a] && !doc.reasons[l.a].deleted) reasonLinkCount.set(l.a, (reasonLinkCount.get(l.a) || 0) + 1);
    if (doc.reasons[l.b] && !doc.reasons[l.b].deleted) reasonLinkCount.set(l.b, (reasonLinkCount.get(l.b) || 0) + 1);
    if (ka === 'task' && bb) {
      const t = doc.tasks[l.a];
      if (t && !t.deleted) {
        let set = taskBeliefSets.get(t.id);
        if (!set) { set = new Set([t.beliefId]); taskBeliefSets.set(t.id, set); }
        set.add(bb);
      }
    }
    if (kb === 'task' && ba) {
      const t = doc.tasks[l.b];
      if (t && !t.deleted) {
        let set = taskBeliefSets.get(t.id);
        if (!set) { set = new Set([t.beliefId]); taskBeliefSets.set(t.id, set); }
        set.add(ba);
      }
    }
  }
  for (const t of Object.values(doc.tasks)) {
    if (t.deleted) continue;
    let set = taskBeliefSets.get(t.id);
    if (!set) set = new Set([t.beliefId]);
    else set.add(t.beliefId);
    for (const bid of set) {
      const info = lights.get(bid);
      if (!info) continue;
      info.total++;
      if (t.done) info.done++;
      info.taskBreadth.set(t.id, set.size);
    }
  }

  for (const [bid, info] of lights) {
    for (const rid of info.weights.keys()) {
      if (kidCount.has(rid)) info.reasonKids.set(rid, kidCount.get(rid));
      if (reasonLinkCount.has(rid)) info.reasonLinks.set(rid, reasonLinkCount.get(rid));
    }
    info.reasonsRank = REASONS_SCALE * (1 - Math.exp(-info.score / REASONS_K));
    info.actionsRatio = info.total > 0 ? info.done / info.total : 0;
    info.actionPart = ACTIONS_SCALE * info.actionsRatio;
    info.rank = Math.max(0, Math.min(10, info.reasonsRank + info.actionPart));
    info.brightness = info.rank / 10;
    info.actionGlow = info.done / (info.done + 3);
  }
  recordRankHistory(lights);
  recordBeliefHistory(lights);
  return lights;
}

// ---------- merging and import ----------

export function mergeDocs(a, b) {
  const local = normalizeDoc(a), remote = normalizeDoc(b);
  const out = emptyDoc();
  out.updatedAt = Math.max(local.updatedAt, remote.updatedAt);
  let localGains = false;   // merged has something local lacked (came from remote)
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
  lastSnapshot = snapshotEditable();
  historyCoalesceKey = '';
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
  lastSnapshot = snapshotEditable();
  historyCoalesceKey = '';
  scheduleSave();
  emit('merged', { imported: true });
}
