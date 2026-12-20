// Belief Light — wiring the canvases, toolbars, composer, reader, settings, worlds and intentions

import * as store from './store.js';
import * as sync from './sync.js';
import { createCanvasView } from './canvas.js';
import { createSky } from './sky.js';
import { createActionWorld } from './action.js';
import { createIntentions } from './intentions.js';

const $ = (id) => document.getElementById(id);

const canvasEl = $('canvas');
const toolbarEl = $('toolbar');
const composerEl = $('composer');
const composerLabel = $('composer-label');
const composerInput = $('composer-input');
const composerOk = $('composer-ok');
const composerCancel = $('composer-cancel');
const introEl = $('intro');
const linkHintEl = $('link-hint');
const settingsEl = $('settings');
const confirmEl = $('confirm');
const confirmText = $('confirm-text');
const confirmOk = $('confirm-ok');
const confirmCancel = $('confirm-cancel');
const toastEl = $('toast');
const tagPickerEl = $('tag-picker');
const readerEl = $('reader');
const readerTagEl = $('reader-tag');
const readerTextEl = $('reader-text');
const readerClose = $('reader-close');
const fabEl = $('btn-add-belief');
const intentRoot = $('intentions');
const viewSwitchBtns = [...document.querySelectorAll('[data-mode]')];

let lights = store.computeLights();
let mode = 'beliefs';
let composerState = null;
let confirmResolve = null;
let toastTimer = 0;
let readerId = null;
let tagPickerId = null;

const sky = createSky();

const actionWorld = createActionWorld({
  onClose() { cv.requestRender(); },
});

const intentions = createIntentions({
  onOpenBelief(id) { openWorldFor(id); },
  onConfirm(message, okLabel) { return confirmDialog(message, okLabel); },
});

const cv = createCanvasView({
  canvas: canvasEl,
  store,
  sky,
  hooks: {
    onSelectionChange(sel) {
      if (readerId) closeReader(false);
      if (tagPickerId) closeTagPicker();
      if (sel) showToolbar(sel);
      else hideToolbar();
    },
    onOpenBelief(id) {
      openWorldFor(id);
    },
    onOpenReasonText(id) {
      openReader(id);
    },
    onToggleTask(id) {
      store.toggleTask(id);
    },
    onCreateBelief(worldPoint) {
      openComposer({
        type: 'new-belief',
        world: worldPoint,
        label: 'باور یا احساس تازه',
        placeholder: 'مثلاً: من می‌توانم…',
        submitLabel: 'بساز',
      });
    },
    onLinkModeChange(active) {
      linkHintEl.classList.toggle('hidden', !active);
      if (active) {
        hideToolbar();
      } else {
        const sel = cv.getSelection();
        if (sel) showToolbar(sel);
        else hideToolbar();
      }
    },
    shouldAnimate() {
      if (mode === 'intention') return false;
      if (actionWorld.isOpen()) return false;
      if (document.hidden) return false;
      if (!settingsEl.classList.contains('hidden')) return false;
      if (!confirmEl.classList.contains('hidden')) return false;
      return true;
    },
    onFrame() {
      positionFloating();
    },
  },
});

// ---------- toast & confirm ----------

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = 0;
    toastEl.classList.remove('show');
  }, 2800);
}

function confirmDialog(message, okLabel = 'تأیید') {
  confirmText.textContent = message;
  confirmOk.textContent = okLabel;
  confirmEl.classList.remove('hidden');
  return new Promise((resolve) => { confirmResolve = resolve; });
}

function settleConfirm(value) {
  if (!confirmResolve) return;
  const resolve = confirmResolve;
  confirmResolve = null;
  confirmEl.classList.add('hidden');
  resolve(value);
  cv.requestRender();
}

confirmOk.addEventListener('click', () => settleConfirm(true));
confirmCancel.addEventListener('click', () => settleConfirm(false));
confirmEl.addEventListener('click', (e) => { if (e.target === confirmEl) settleConfirm(false); });

async function askDelete(message, action) {
  hideToolbar();
  const ok = await confirmDialog(message, 'حذف');
  if (ok) {
    action();
  } else {
    const sel = cv.getSelection();
    if (sel) showToolbar(sel);
  }
}

// ---------- mode switch ----------

function setMode(next) {
  if (next !== 'beliefs' && next !== 'action' && next !== 'intention') return;
  if (mode === next) return;

  const leavingIntention = mode === 'intention';
  const enteringIntention = next === 'intention';
  mode = next;

  for (const b of viewSwitchBtns) {
    const on = b.dataset.mode === mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }

  closeReader(false);
  closeTagPicker();
  if (composerState) closeComposer(false);

  if (enteringIntention) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    intentRoot.classList.remove('hidden');
    intentRoot.setAttribute('aria-hidden', 'false');
    intentions.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (leavingIntention) {
    intentions.deactivate();
    intentRoot.setAttribute('aria-hidden', 'true');
    fabEl.classList.remove('hidden');
  }

  cv.setMode(next);
  sky.setMode(next);
  canvasEl.setAttribute('aria-label', next === 'action' ? 'میدان عمل' : 'بوم باورها');
  updateIntro();
  cv.requestRender();
}

for (const b of viewSwitchBtns) {
  b.addEventListener('click', () => setMode(b.dataset.mode));
}

// ---------- node toolbar ----------

function hideToolbar() {
  toolbarEl.classList.add('hidden');
  toolbarEl.textContent = '';
}

function addToolbarButton(label, onClick, cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  toolbarEl.appendChild(b);
}

function addRankChip(rank) {
  const chip = document.createElement('span');
  chip.className = 'rank-chip toolbar-rank';
  const col = store.rankColor(rank);
  chip.textContent = store.rankLabel(rank);
  chip.style.color = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
  chip.style.borderColor = `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.45)`;
  toolbarEl.appendChild(chip);
}

function showToolbar(sel) {
  if (!sel) { hideToolbar(); return; }
  toolbarEl.textContent = '';

  if (sel.kind === 'belief') {
    const belief = store.getBelief(sel.id);
    if (!belief) { hideToolbar(); return; }
    const info = lights.get(sel.id);
    addRankChip(info ? info.rank : 0);
    addToolbarButton('افزودن دلیل', () => {
      hideToolbar();
      openReasonComposer({ beliefId: sel.id, parentId: null });
    });
    addToolbarButton('اتصال', () => { cv.beginLink(sel.id); });
    addToolbarButton('دنیای عمل', () => openWorldFor(sel.id));
    addToolbarButton('ویرایش', () => openEditComposer('belief', sel.id));
    addToolbarButton('حذف', () => {
      askDelete('این باور و همهٔ دلیل‌ها و کارهایش حذف شود؟', () => store.deleteBelief(sel.id));
    }, 'danger');
  } else if (sel.kind === 'reason') {
    const reason = store.getReason(sel.id);
    if (!reason) { hideToolbar(); return; }
    addToolbarButton('افزودن دلیل', () => {
      hideToolbar();
      openReasonComposer({ beliefId: reason.beliefId, parentId: reason.id });
    });
    addToolbarButton('اتصال', () => { cv.beginLink(sel.id); });
    addToolbarButton('متن کامل', () => openReader(sel.id));
    addToolbarButton('نشان: ' + store.tagLabel(reason.tag), () => openTagPicker(sel.id));
    addToolbarButton('ویرایش', () => openEditComposer('reason', sel.id));
    addToolbarButton('حذف', () => {
      askDelete('این دلیل و دلیل‌های زیرش حذف شود؟', () => store.deleteReason(sel.id));
    }, 'danger');
  } else if (sel.kind === 'task') {
    const task = store.getTask(sel.id);
    if (!task) { hideToolbar(); return; }
    addToolbarButton(task.done ? 'انجام‌نشده کن' : 'انجام شد', () => {
      store.toggleTask(sel.id);
    });
    addToolbarButton('اتصال', () => { cv.beginLink(sel.id); });
    addToolbarButton('یادداشت', () => {
      openWorldFor(task.beliefId);
      actionWorld.focusTask(task.id);
    });
    addToolbarButton('حذف', () => {
      hideToolbar();
      store.deleteTask(sel.id);
    }, 'danger');
  } else if (sel.kind === 'link') {
    addToolbarButton('حذف اتصال', () => {
      askDelete('این اتصال حذف شود؟', () => store.deleteLink(sel.id));
    }, 'danger');
  } else {
    hideToolbar();
    return;
  }

  toolbarEl.classList.remove('hidden');
  positionFloating();
}

// ---------- tag picker ----------

function openTagPicker(reasonId) {
  const reason = store.getReason(reasonId);
  if (!reason) return;
  tagPickerId = reasonId;
  tagPickerEl.textContent = '';
  for (const tag of store.REASON_TAGS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tag-chip' + ((reason.tag || '') === tag.id ? ' active' : '');
    b.textContent = tag.label;
    b.dataset.tag = tag.id;
    b.setAttribute('aria-pressed', (reason.tag || '') === tag.id ? 'true' : 'false');
    b.addEventListener('click', () => {
      store.setReasonTag(reasonId, tag.id);
      closeTagPicker();
      const sel = cv.getSelection();
      if (sel) showToolbar(sel);
    });
    tagPickerEl.appendChild(b);
  }
  tagPickerEl.classList.remove('hidden');
  positionTagPicker();
}

function closeTagPicker() {
  if (!tagPickerId) return;
  tagPickerId = null;
  tagPickerEl.classList.add('hidden');
  tagPickerEl.textContent = '';
}

function positionTagPicker() {
  if (!tagPickerId || tagPickerEl.classList.contains('hidden')) return;
  const anchor = cv.getAnchorScreen('reason', tagPickerId);
  if (!anchor) { closeTagPicker(); return; }
  const pr = tagPickerEl.getBoundingClientRect();
  const half = pr.width / 2;
  const W = window.innerWidth;
  let top = anchor.y;
  if (!toolbarEl.classList.contains('hidden')) {
    const tr = toolbarEl.getBoundingClientRect();
    top = Math.min(anchor.y, tr.top - 10);
  }
  const x = Math.min(Math.max(anchor.x, half + 8), Math.max(half + 8, W - half - 8));
  tagPickerEl.style.left = x + 'px';
  tagPickerEl.style.top = Math.max(top, pr.height + 60) + 'px';
}

// ---------- full text reader ----------

function fillReader(reasonOrId) {
  const reason = typeof reasonOrId === 'string' ? store.getReason(reasonOrId) : reasonOrId;
  if (!reason) return;
  const hasTag = !!(reason.tag && reason.tag !== '');
  readerTagEl.classList.toggle('hidden', !hasTag);
  if (hasTag) {
    readerTagEl.textContent = store.tagLabel(reason.tag);
    readerTagEl.dataset.tag = reason.tag;
  }
  readerTextEl.textContent = reason.text;
}

function openReader(reasonId) {
  const reason = store.getReason(reasonId);
  if (!reason) return;
  if (tagPickerId) closeTagPicker();
  readerId = reasonId;
  fillReader(reason);
  hideToolbar();
  readerEl.classList.remove('hidden');
  positionFloating();
  void readerEl.offsetWidth;
  readerEl.classList.add('open');
}

function closeReader(restoreToolbar = true) {
  if (!readerId) return;
  readerId = null;
  readerEl.classList.remove('open');
  readerEl.classList.add('hidden');
  if (restoreToolbar) {
    const sel = cv.getSelection();
    if (sel) showToolbar(sel);
    else hideToolbar();
  }
}

readerClose.addEventListener('click', () => closeReader(true));

// ---------- composer ----------

function autoGrowComposer() {
  composerInput.style.height = 'auto';
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
  const max = Math.max(60, Math.round(vh * 0.4));
  composerInput.style.height = Math.min(composerInput.scrollHeight, max) + 'px';
}

function openComposer(state) {
  hideToolbar();
  composerState = state;
  composerInput.value = state.initial || '';
  composerInput.placeholder = state.placeholder || '';
  composerLabel.textContent = state.label || '';
  composerOk.textContent = state.submitLabel || 'ثبت';
  composerEl.classList.remove('hidden');
  autoGrowComposer();
  positionFloating();
  requestAnimationFrame(() => {
    composerInput.focus({ preventScroll: true });
    try {
      const len = composerInput.value.length;
      composerInput.setSelectionRange(len, len);
    } catch (err) { /* ignore */ }
    positionFloating();
  });
  updateIntro();
}

function closeComposer(restoreToolbar = true) {
  if (!composerState) return;
  composerState = null;
  composerEl.classList.add('hidden');
  composerInput.blur();
  composerInput.value = '';
  if (restoreToolbar) {
    const sel = cv.getSelection();
    if (sel) showToolbar(sel);
    else hideToolbar();
  }
  updateIntro();
}

function submitComposer() {
  if (!composerState) return;
  const text = composerInput.value.trim();
  if (!text) {
    composerInput.focus();
    return;
  }
  const st = composerState;

  if (st.type === 'new-belief') {
    const belief = store.createBelief(text, st.world.x, st.world.y);
    closeComposer(false);
    cv.selectById('belief', belief.id);
  } else if (st.type === 'new-reason') {
    const pos = nextChildPosition(st.beliefId, st.parentId);
    const reason = store.addReason(st.beliefId, st.parentId || null, text, pos.x, pos.y);
    closeComposer(false);
    cv.selectById('reason', reason.id);
  } else if (st.type === 'edit') {
    store.setText(st.kind, st.id, text);
    closeComposer(true);
  }
}

function openReasonComposer({ beliefId, parentId }) {
  const parent = parentId ? store.getReason(parentId) : store.getBelief(beliefId);
  if (!parent) return;
  openComposer({
    type: 'new-reason',
    beliefId,
    parentId: parentId || null,
    world: { x: parent.x, y: parent.y },
    label: parentId ? 'دلیلِ این دلیل' : 'دلیلِ این باور',
    placeholder: 'چرا؟ چه چیزی این را ثابت می‌کند؟',
    submitLabel: 'افزودن دلیل',
  });
}

function openEditComposer(kind, id) {
  const entity = store.getEntity(kind, id);
  if (!entity) return;
  openComposer({
    type: 'edit',
    kind,
    id,
    world: { x: entity.x, y: entity.y },
    initial: entity.text,
    label: kind === 'belief' ? 'ویرایش باور' : 'ویرایش دلیل',
    placeholder: 'متن…',
    submitLabel: 'ذخیره',
  });
}

function nextChildPosition(beliefId, parentId) {
  const doc = store.getDoc();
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

// ---------- opening the action world ----------

function openWorldFor(beliefId) {
  const belief = store.getBelief(beliefId);
  if (!belief) return;
  if (composerState) closeComposer(false);
  if (readerId) closeReader(false);
  if (tagPickerId) closeTagPicker();
  const info = lights.get(beliefId);
  const p = cv.worldToScreen(belief.x, belief.y);
  actionWorld.open(beliefId, { brightness: info ? info.rank / 10 : 0, origin: p });
}

// ---------- keeping floating things glued to the canvas ----------

function positionFloating() {
  const W = window.innerWidth;
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;

  if (!toolbarEl.classList.contains('hidden')) {
    const sel = cv.getSelection();
    const anchor = sel ? cv.getAnchorScreen(sel.kind, sel.id) : null;
    if (!anchor) {
      hideToolbar();
    } else {
      const r = toolbarEl.getBoundingClientRect();
      const half = r.width / 2;
      const x = Math.min(Math.max(anchor.x, half + 8), Math.max(half + 8, W - half - 8));
      const top = Math.max(anchor.y, r.height + 60);
      toolbarEl.style.left = x + 'px';
      toolbarEl.style.top = top + 'px';
    }
  }

  if (tagPickerId) positionTagPicker();

  if (readerId) {
    const anchor = cv.getAnchorScreen('reason', readerId);
    if (!anchor) {
      closeReader(false);
    } else {
      const r = readerEl.getBoundingClientRect();
      const half = r.width / 2;
      const x = Math.min(Math.max(anchor.x, half + 8), Math.max(half + 8, W - half - 8));
      const top = Math.max(anchor.y, r.height + 64);
      readerEl.style.left = x + 'px';
      readerEl.style.top = Math.min(top, Math.max(64, vh - 12)) + 'px';
    }
  }

  if (composerState && !composerEl.classList.contains('hidden')) {
    const p = cv.worldToScreen(composerState.world.x, composerState.world.y);
    const r = composerEl.getBoundingClientRect();
    const cw = r.width, ch = r.height;
    const x = Math.min(Math.max(p.x - cw / 2, 10), Math.max(10, W - cw - 10));
    let y = p.y + 26;
    if (y + ch > vh - 12) y = p.y - ch - 26;
    if (y < 64) y = 64;
    if (y + ch > vh - 8) y = Math.max(8, vh - ch - 8);
    composerEl.style.left = x + 'px';
    composerEl.style.top = y + 'px';
  }
}

function updateIntro() {
  const hasAny = store.listBeliefs().length > 0;
  const composing = !composerEl.classList.contains('hidden');
  introEl.classList.toggle('gone', hasAny || composing || mode === 'intention');
}

// ---------- store subscription ----------

store.subscribe((kind, info) => {
  if (info && info.pulseBeliefs) {
    for (const id of info.pulseBeliefs) cv.pulse(id);
  }

  if (kind === 'answer' || kind === 'prompt' || kind === 'inspiration' || kind === 'intention') return;

  if (kind !== 'move') {
    lights = store.computeLights();
    cv.setLights(lights);
    actionWorld.setLights(lights);
    intentions.setLights(lights);
  }

  const sel = cv.getSelection();
  if (sel && !store.getEntity(sel.kind, sel.id)) {
    cv.clearSelection();
  } else if (sel && kind === 'task' && !actionWorld.isOpen()) {
    showToolbar(sel);
  }

  if (kind === 'merged') {
    actionWorld.refresh();
    intentions.refresh();
    if (readerId) {
      if (store.getReason(readerId)) fillReader(readerId);
      else closeReader(false);
    }
    if (tagPickerId && !store.getReason(tagPickerId)) closeTagPicker();
    const nowSel = cv.getSelection();
    if (nowSel) showToolbar(nowSel);
  }

  updateIntro();
  cv.requestRender();
});

// ---------- settings & sync ----------

function refreshSyncUi() {
  const cfg = sync.getConfig();
  const on = !!(cfg.key && cfg.binId);
  $('sync-setup').classList.toggle('hidden', on);
  $('sync-on').classList.toggle('hidden', !on);
  if (on) {
    $('sync-bin-code').textContent = cfg.binId;
    $('sync-key').value = cfg.key;
  }
}

function openSettings() {
  refreshSyncUi();
  settingsEl.classList.remove('hidden');
  const panel = settingsEl.querySelector('.sheet-panel');
  if (panel) panel.scrollTop = 0;
}

function closeSettings() {
  settingsEl.classList.add('hidden');
  cv.requestRender();
}

async function withBusy(btn, label, fn) {
  if (btn.disabled) return;
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  try {
    await fn();
  } catch (err) {
    toast((err && err.message) || 'انجام نشد');
  } finally {
    btn.disabled = false;
    btn.textContent = prev;
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) { /* try the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (err) {
    return false;
  }
}

sync.onStatus((st) => {
  const dot = $('sync-dot');
  dot.classList.remove('off', 'idle', 'syncing', 'synced', 'error');
  let cls = 'off';
  let label = 'همگام‌سازی خاموش است';
  if (st.state === 'idle') { cls = 'idle'; label = 'همگام‌سازی روشن است، هنوز همگام نشده'; }
  else if (st.state === 'syncing') { cls = 'syncing'; label = 'در حال همگام‌سازی…'; }
  else if (st.state === 'synced') { cls = 'synced'; label = 'همگام است'; }
  else if (st.state === 'error') { cls = 'error'; label = st.message || 'خطای همگام‌سازی'; }
  dot.classList.add(cls);
  dot.title = label;
  dot.setAttribute('aria-label', label);
  const stateEl = $('sync-state');
  if (stateEl) stateEl.textContent = st.state === 'off' ? '' : label;
});

$('btn-settings').addEventListener('click', openSettings);
$('sync-dot').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', closeSettings);
settingsEl.addEventListener('click', (e) => { if (e.target === settingsEl) closeSettings(); });

$('sync-create').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  withBusy(btn, 'در حال ساخت…', async () => {
    await sync.createBin($('sync-key').value);
    refreshSyncUi();
    toast('همگام‌سازی روشن شد');
  });
});

$('sync-connect').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  withBusy(btn, 'در حال اتصال…', async () => {
    await sync.connectBin($('sync-key').value, $('sync-bin').value);
    refreshSyncUi();
    toast('به مخزن وصل شد و داده‌ها ادغام شد');
  });
});

$('sync-now').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  withBusy(btn, 'در حال همگام‌سازی…', async () => {
    const ok = await sync.pullNow();
    if (!ok) {
      const st = sync.getStatus();
      if (st.state === 'error') throw new Error(st.message || 'همگام‌سازی ناموفق بود');
      return;
    }
    toast('همگام شد');
  });
});

$('sync-off').addEventListener('click', async () => {
  if (!(await confirmDialog('همگام‌سازی قطع شود؟ داده‌های همین دستگاه می‌ماند.', 'قطع کن'))) return;
  sync.disconnect();
  refreshSyncUi();
  toast('همگام‌سازی قطع شد');
});

$('sync-copy').addEventListener('click', async () => {
  const code = $('sync-bin-code').textContent || '';
  const ok = await copyText(code);
  toast(ok ? 'کپی شد' : 'کپی نشد؛ دستی انتخابش کن');
});

$('export-json').addEventListener('click', () => {
  try {
    const blob = new Blob([store.serialize()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const stamp = d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
    a.href = url;
    a.download = 'belief-light-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('فایل پشتیبان ساخته شد');
  } catch (err) {
    toast('ساخت فایل ناموفق بود');
  }
});

$('import-json').addEventListener('change', async (e) => {
  const input = e.currentTarget;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    store.importJson(text);
    sync.pushSoon(600);
    toast('پشتیبان وارد و با داده‌های فعلی ادغام شد');
  } catch (err) {
    toast((err && err.message) || 'فایل خوانده نشد');
  }
});

// ---------- canvas buttons & keyboard ----------

fabEl.addEventListener('click', () => {
  const view = store.getView();
  openComposer({
    type: 'new-belief',
    world: { x: view.x, y: view.y },
    label: 'باور یا احساس تازه',
    placeholder: 'مثلاً: من می‌توانم…',
    submitLabel: 'بساز',
  });
});

$('link-cancel').addEventListener('click', () => { cv.cancelLink(); });

composerOk.addEventListener('click', submitComposer);
composerCancel.addEventListener('click', () => closeComposer(true));
composerInput.addEventListener('input', () => {
  autoGrowComposer();
  positionFloating();
});
composerInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    submitComposer();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!confirmEl.classList.contains('hidden')) { settleConfirm(false); return; }
  if (!settingsEl.classList.contains('hidden')) { closeSettings(); return; }
  if (mode === 'intention' && intentions.closeTransient()) return;
  if (tagPickerId) { closeTagPicker(); return; }
  if (readerId) { closeReader(true); return; }
  if (actionWorld.isOpen()) { actionWorld.close(); return; }
  if (composerState) { closeComposer(true); return; }
  if (!linkHintEl.classList.contains('hidden')) { cv.cancelLink(); return; }
  cv.clearSelection();
});

window.addEventListener('resize', () => { positionFloating(); });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => { positionFloating(); });
}
window.addEventListener('pagehide', () => { store.flushSave(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flushSave();
  else cv.requestRender();
});

// ---------- start ----------

cv.setLights(lights);
actionWorld.setLights(lights);
intentions.setLights(lights);
updateIntro();
sync.attach();
