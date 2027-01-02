// Belief Light — the notes page: inspiration & notes like the iPhone Notes app,
// with photos, voice memos, tags, categories and Jalali date & time.

import {
  listNotes, getNote, addNote, setNoteTitle, setNoteBody, setNoteContent, setNoteCategory,
  toggleNotePin, addNoteTag, removeNoteTag, setNoteDate, deleteNote,
  listNoteMedia, addNoteMedia, deleteNoteMedia, serializedSize,
  NOTE_CATEGORIES, listNoteCategories, listCustomNoteCategories,
  addNoteCategory, renameNoteCategory, faNum,
} from './store.js';
import {
  isSpellConfigured, openSpellSettings, requestCorrection, showSpellPreview,
} from './spellcheck.js';
import {
  J_MONTHS, dateToJalaliParts, validJalaliParts,
} from './jalali.js';

const NOTE_COLOR_OPTIONS = [
  { cls: 'nt-c-gold', label: 'طلایی' },
  { cls: 'nt-c-rose', label: 'صورتی' },
  { cls: 'nt-c-lav', label: 'بنفش' },
  { cls: 'nt-c-teal', label: 'فیروزه‌ای' },
  { cls: 'nt-c-green', label: 'سبز' },
  { cls: 'nt-c-blue', label: 'آبی' },
];
const NOTE_COLOR_RE = /^nt-c-(gold|rose|lav|teal|green|blue|plain)$/;
const NOTE_COLOR_MARK_RE = /class="nt-c-(?:gold|rose|lav|teal|green|blue|plain)"/;

function sanitizeNoteHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '');
  const out = document.createElement('div');
  const walk = (node, dest) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        dest.appendChild(document.createTextNode(child.nodeValue || ''));
        continue;
      }
      if (child.nodeType !== 1) continue;
      const tag = child.tagName;
      if (tag === 'BR') { dest.appendChild(document.createElement('br')); continue; }
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') continue;
      if (tag === 'SPAN') {
        const cls = [...child.classList].find((c) => NOTE_COLOR_RE.test(c));
        if (cls) {
          const span = document.createElement('span');
          span.className = cls;
          walk(child, span);
          dest.appendChild(span);
          continue;
        }
      }
      if (tag === 'DIV' || tag === 'P' || tag === 'LI') {
        if (dest.childNodes.length) dest.appendChild(document.createElement('br'));
        walk(child, dest);
        continue;
      }
      walk(child, dest);
    }
  };
  walk(tpl.content, out);
  for (const sp of [...out.querySelectorAll('span')]) {
    if (!sp.textContent && !sp.querySelector('br')) sp.remove();
  }
  return out.innerHTML;
}

function pad2(n) { return String(n).padStart(2, '0'); }

function fmtJalaliParts(p, withTime) {
  if (!p) return '';
  let s = faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '') + ' ' + faNum(p.jy);
  if (withTime) s += ' · ' + faNum(pad2(p.h)) + ':' + faNum(pad2(p.mi));
  return s;
}

function dateForDisplay(ms, withTime = true) {
  const p = dateToJalaliParts(new Date(ms));
  if (p) return fmtJalaliParts(p, withTime);
  const d = new Date(ms);
  return faNum(pad2(d.getFullYear())) + '/' + faNum(pad2(d.getMonth() + 1)) + '/' + faNum(pad2(d.getDate())) +
    (withTime ? ' · ' + faNum(pad2(d.getHours())) + ':' + faNum(pad2(d.getMinutes())) : '');
}

function noteWhen(n) {
  if (n.dateOverride) return fmtJalaliParts(n.dateOverride, true) + ' (دستی)';
  return dateForDisplay(n.createdAt, true);
}

function voiceDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return faNum(Math.floor(s / 60)) + ':' + faNum(pad2(s % 60));
}

function loadBitmap(file) {
  return new Promise((resolve, reject) => {
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(file).then((bmp) => resolve({ src: bmp, w: bmp.width, h: bmp.height })).catch(() => fallback());
    } else {
      fallback();
    }
    function fallback() {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ src: img, w: img.naturalWidth, h: img.naturalHeight });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('عکس خوانده نشد'));
      };
      img.src = url;
    }
  });
}

async function compressImage(file) {
  const bmp = await loadBitmap(file);
  const w0 = bmp.w, h0 = bmp.h;
  if (!w0 || !h0) throw new Error('عکس خوانده نشد');
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const dims = [1100, 880, 700, 560, 450, 360, 290];
  const quals = [0.56, 0.46, 0.38, 0.3, 0.24];
  let last = '';
  for (const dim of dims) {
    const sc = Math.min(1, dim / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * sc));
    const h = Math.max(1, Math.round(h0 * sc));
    c.width = w;
    c.height = h;
    g.clearRect(0, 0, w, h);
    g.drawImage(bmp.src, 0, 0, w, h);
    for (const q of quals) {
      const url = c.toDataURL('image/jpeg', q);
      last = url;
      if (url.length <= 38000) return url;
    }
  }
  return last;
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
}

async function copyClipboard(text) {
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

export function createNotes({ onConfirm, onToast } = {}) {
  const root = document.getElementById('notes');
  const listView = document.getElementById('notes-list-view');
  const listEl = document.getElementById('notes-list');
  const searchEl = document.getElementById('notes-search');
  const catsEl = document.getElementById('notes-cats');
  const tagFilterEl = document.getElementById('notes-tags');
  const addBtn = document.getElementById('note-add');
  const editorEl = document.getElementById('note-editor');
  const viewerEl = document.getElementById('photo-viewer');
  const viewerImg = document.getElementById('photo-viewer-img');
  const viewerClose = document.getElementById('photo-viewer-close');

  let editorId = null;
  let activeCat = 'همه';
  let activeTag = '';
  let query = '';
  let rec = null;
  let recStream = null;
  let recChunks = [];
  let recTimer = 0;
  let recStart = 0;
  let recRefs = null;
  let recNoteId = '';
  let audioEl = null;
  let audioId = null;
  let createdEl = null;
  let editedEl = null;
  let catDialog = null;
  let activeSelectionHandler = null;

  function toast(msg) { if (onToast) onToast(msg); }

  function detachSelectionHandler() {
    if (activeSelectionHandler) {
      document.removeEventListener('selectionchange', activeSelectionHandler);
      activeSelectionHandler = null;
    }
  }

  function closeCategoryDialog() {
    if (!catDialog) return;
    catDialog.remove();
    catDialog = null;
  }

  function openCategoryDialog({ mode = 'add', id = '', name = '', onDone } = {}) {
    closeCategoryDialog();
    const overlay = document.createElement('div');
    overlay.className = 'nt-cat-modal';
    const box = document.createElement('div');
    box.className = 'nt-cat-box';
    const title = document.createElement('h2');
    title.className = 'nt-cat-modal-title';
    title.textContent = mode === 'rename' ? 'تغییر نام دسته' : 'دستهٔ تازه';
    const hint = document.createElement('p');
    hint.className = 'nt-cat-modal-hint';
    hint.textContent = mode === 'rename'
      ? 'نام تازه روی همهٔ یادداشت‌های این دسته هم می‌نشیند.'
      : 'یک نام کوتاه برای دستهٔ دلخواهت بنویس؛ بعد می‌شود در فهرست یادداشت‌ها انتخابش کرد.';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'nt-cat-modal-input';
    input.value = name || '';
    input.maxLength = 24;
    input.placeholder = 'مثلاً: خواب، سفر، کار…';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'نام دسته');
    const err = document.createElement('p');
    err.className = 'nt-cat-modal-err';
    const actions = document.createElement('div');
    actions.className = 'nt-cat-modal-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn primary';
    save.textContent = mode === 'rename' ? 'ذخیرهٔ نام' : 'ساختن دسته';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = 'انصراف';
    const submit = () => {
      const value = input.value.trim();
      if (!value) {
        err.textContent = 'نام دسته نمی‌تواند خالی باشد';
        try { input.focus(); } catch (e) { /* ignore */ }
        return;
      }
      if (mode === 'rename') {
        const cleanName = value.replace(/\s+/g, ' ').trim().slice(0, 24);
        if (!renameNoteCategory(id, cleanName)) {
          err.textContent = 'این نام خالی یا تکراری است';
          try { input.focus(); } catch (e) { /* ignore */ }
          return;
        }
        closeCategoryDialog();
        if (onDone) onDone(cleanName, null);
        return;
      }
      const rec = addNoteCategory(value);
      if (!rec) {
        err.textContent = 'این نام خالی یا تکراری است';
        try { input.focus(); } catch (e) { /* ignore */ }
        return;
      }
      closeCategoryDialog();
      if (onDone) onDone(rec.name, rec);
    };
    save.addEventListener('click', submit);
    cancel.addEventListener('click', closeCategoryDialog);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        submit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeCategoryDialog();
      }
    });
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeCategoryDialog(); });
    actions.append(save, cancel);
    box.append(title, hint, input, err, actions);
    overlay.append(box);
    document.body.append(overlay);
    catDialog = overlay;
    requestAnimationFrame(() => { try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ } });
  }

  function sizeCheck() {
    if (serializedSize() > 92000) {
      toast('حجم داده‌ها به مرز ۱۰۰ کیلوبایت JSONBin نزدیک شد؛ اگر همگام‌سازی خطا داد، عکس یا ویس کمتری بگذار.');
    }
  }

  // ---------- photo viewer ----------

  function openViewer(src) {
    viewerImg.src = src;
    viewerEl.classList.remove('hidden');
    viewerEl.setAttribute('aria-hidden', 'false');
  }

  function closeViewer() {
    if (viewerEl.classList.contains('hidden')) return;
    viewerEl.classList.add('hidden');
    viewerEl.setAttribute('aria-hidden', 'true');
    viewerImg.removeAttribute('src');
  }

  viewerClose.addEventListener('click', closeViewer);
  viewerEl.addEventListener('click', (e) => { if (e.target === viewerEl) closeViewer(); });

  // ---------- voice ----------

  function stopStream() {
    if (recStream) {
      try { recStream.getTracks().forEach((t) => t.stop()); } catch (err) { /* ignore */ }
      recStream = null;
    }
  }

  function updateRecUi() {
    if (!recRefs) return;
    if (rec) {
      recRefs.btn.textContent = '■ توقف ضبط';
      recRefs.btn.classList.add('recording');
    } else {
      recRefs.btn.textContent = '● ضبط ویس';
      recRefs.btn.classList.remove('recording');
      recRefs.time.textContent = '';
    }
  }

  function stopAudio() {
    if (audioEl) {
      try { audioEl.pause(); } catch (err) { /* ignore */ }
    }
    audioEl = null;
    audioId = null;
  }

  function stopRecorder(discard) {
    if (recTimer) { clearInterval(recTimer); recTimer = 0; }
    if (rec && rec.state !== 'inactive') {
      if (discard) rec.onstop = null;
      try { rec.stop(); } catch (err) { /* ignore */ }
    }
    if (discard) recChunks = [];
    rec = null;
    stopStream();
    updateRecUi();
  }

  async function startRec(noteId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('ضبط صدا در این مرورگر پشتیبانی نمی‌شود');
      return;
    }
    try {
      recNoteId = noteId;
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
      let mime = '';
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        for (const t of types) {
          if (MediaRecorder.isTypeSupported(t)) { mime = t; break; }
        }
      }
      try {
        rec = mime ? new MediaRecorder(recStream, { mimeType: mime, audioBitsPerSecond: 24000 }) : new MediaRecorder(recStream);
      } catch (err) {
        rec = new MediaRecorder(recStream);
      }
      recChunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
      rec.onstop = async () => {
        const chunks = recChunks.slice();
        const type = (rec && rec.mimeType) || 'audio/mp4';
        recChunks = [];
        rec = null;
        stopStream();
        const dur = Math.min(20, Math.max(1, Math.round((Date.now() - recStart) / 1000)));
        updateRecUi();
        if (!chunks.length) return;
        const blob = new Blob(chunks, { type });
        const data = await blobToDataUrl(blob);
        if (!data) { toast('ویس ذخیره نشد'); return; }
        if (getNote(recNoteId)) addNoteMedia(recNoteId, 'voice', data, type, '', dur);
        if (editorId === recNoteId && recRefs) recRefs.renderVoice();
        toast('ویس ذخیره شد');
        sizeCheck();
      };
      recStart = Date.now();
      rec.start();
      updateRecUi();
      recTimer = setInterval(() => {
        const el = (Date.now() - recStart) / 1000;
        if (recRefs) recRefs.time.textContent = voiceDur(el);
        if (el >= 20) stopRecorder(false);
      }, 250);
    } catch (err) {
      stopStream();
      rec = null;
      updateRecUi();
      toast('دسترسی میکروفون داده نشد');
    }
  }

  // ---------- notes list ----------

  function firstLine(text) {
    const s = String(text || '').trim();
    if (!s) return '';
    const line = s.split('\n')[0].trim();
    return line.length > 60 ? line.slice(0, 60) + '…' : line;
  }

  function noteCard(n) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nt-card' + (n.pinned ? ' pinned' : '');

    const top = document.createElement('div');
    top.className = 'nt-card-top';
    const title = document.createElement('span');
    title.className = 'nt-card-title';
    title.textContent = (n.title || '').trim() || firstLine(n.body) || 'یادداشت بی‌عنوان';
    top.append(title);
    if (n.pinned) {
      const pin = document.createElement('span');
      pin.className = 'nt-pin-mark';
      pin.textContent = 'سنجاق';
      top.append(pin);
    }
    btn.append(top);

    const bodyText = String(n.body || '').trim();
    if (bodyText) {
      const snip = document.createElement('span');
      snip.className = 'nt-card-snip';
      snip.textContent = bodyText.slice(0, 150);
      btn.append(snip);
    }

    const meta = document.createElement('span');
    meta.className = 'nt-card-meta';
    const when = document.createElement('span');
    when.textContent = noteWhen(n);
    meta.append(when);
    if (n.category) {
      const chip = document.createElement('span');
      chip.className = 'nt-mini-chip nt-cat-chip';
      chip.textContent = n.category;
      meta.append(chip);
    }
    for (const t of (n.tags || [])) {
      const chip = document.createElement('span');
      chip.className = 'nt-mini-chip';
      chip.textContent = '#' + t;
      meta.append(chip);
    }
    const media = listNoteMedia(n.id);
    const photos = media.filter((m) => m.kind === 'photo').length;
    const voices = media.filter((m) => m.kind === 'voice').length;
    if (photos || voices) {
      const mchip = document.createElement('span');
      mchip.className = 'nt-mini-chip nt-media-chip';
      mchip.textContent = (photos ? faNum(photos) + ' عکس' : '') +
        (photos && voices ? ' · ' : '') +
        (voices ? faNum(voices) + ' ویس' : '');
      meta.append(mchip);
    }
    btn.append(meta);

    btn.addEventListener('click', () => openEditor(n.id));
    return btn;
  }

  function renderCats(all, counts) {
    while (catsEl.firstChild) catsEl.removeChild(catsEl.firstChild);
    const categories = listNoteCategories();
    const custom = listCustomNoteCategories();
    const customById = new Map(custom.map((c) => [c.name, c]));
    const items = ['همه', ...categories, 'بدون دسته'];

    const makeCatBtn = (name, label, isCustom) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-cat' + (activeCat === name ? ' active' : '');
      b.setAttribute('aria-pressed', activeCat === name ? 'true' : 'false');
      b.textContent = label;
      b.addEventListener('click', () => {
        activeCat = name;
        renderList();
      });
      if (!isCustom) return b;
      const wrap = document.createElement('span');
      wrap.className = 'nt-cat-wrap';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'nt-cat-edit';
      edit.textContent = '✎';
      edit.title = 'تغییر نام دسته';
      edit.setAttribute('aria-label', 'تغییر نام دستهٔ ' + name);
      edit.addEventListener('click', (e) => {
        e.stopPropagation();
        const rec = customById.get(name);
        if (!rec) return;
        openCategoryDialog({
          mode: 'rename',
          id: rec.id,
          name: rec.name,
          onDone: (newName) => {
            if (activeCat === name) activeCat = newName;
            renderList();
          },
        });
      });
      wrap.append(b, edit);
      return wrap;
    };

    for (const name of items) {
      if (name === 'بدون دسته' && !counts.get('بدون دسته') && activeCat !== 'بدون دسته') continue;
      const n = name === 'همه' ? all : (counts.get(name) || 0);
      const label = name + (n ? ' ' + faNum(n) : '');
      const isCustom = customById.has(name);
      catsEl.append(makeCatBtn(name, label, isCustom));
    }
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'nt-cat nt-cat-add';
    add.textContent = '+ دستهٔ تازه';
    add.setAttribute('aria-label', 'ساختن دستهٔ تازه');
    add.addEventListener('click', () => {
      openCategoryDialog({ mode: 'add', onDone: () => renderList() });
    });
    catsEl.append(add);
  }

  function renderTagFilters(tags) {
    if (!tagFilterEl) return;
    tagFilterEl.textContent = '';
    if (!tags.length) {
      tagFilterEl.classList.add('hidden');
      return;
    }
    tagFilterEl.classList.remove('hidden');
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'nt-tag' + (!activeTag ? ' active' : '');
    allBtn.textContent = 'همه';
    allBtn.setAttribute('aria-pressed', !activeTag ? 'true' : 'false');
    allBtn.addEventListener('click', () => {
      if (activeTag) {
        activeTag = '';
        renderList();
      }
    });
    tagFilterEl.append(allBtn);
    for (const tag of tags) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-tag' + (activeTag === tag ? ' active' : '');
      b.textContent = '#' + tag;
      b.setAttribute('aria-pressed', activeTag === tag ? 'true' : 'false');
      b.addEventListener('click', () => {
        activeTag = activeTag === tag ? '' : tag;
        renderList();
      });
      tagFilterEl.append(b);
    }
  }

  function renderList() {
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    const all = listNotes();
    if (activeCat !== 'همه' && activeCat !== 'بدون دسته' && !listNoteCategories().includes(activeCat)) {
      activeCat = 'همه';
    }
    const counts = new Map();
    for (const n of all) {
      const key = n.category || 'بدون دسته';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    renderCats(all.length, counts);

    const tagSet = new Set();
    for (const n of all) {
      const list = Array.isArray(n.tags) ? n.tags : [];
      for (const t of list) {
        const s = String(t || '').trim();
        if (s) tagSet.add(s);
      }
    }
    const allTags = [...tagSet].sort((a, b) => a.localeCompare(b, 'fa'));
    if (activeTag && !allTags.includes(activeTag)) activeTag = '';
    renderTagFilters(allTags);

    const q = query.trim().toLowerCase();
    const filtered = all.filter((n) => {
      const cat = n.category || 'بدون دسته';
      if (activeCat !== 'همه' && cat !== activeCat) return false;
      if (activeTag) {
        const list = Array.isArray(n.tags) ? n.tags : [];
        if (!list.some((t) => String(t || '').trim() === activeTag)) return false;
      }
      if (!q) return true;
      const hay = ((n.title || '') + ' ' + (n.body || '') + ' ' + (n.tags || []).join(' ')).toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'nt-empty';
      const t = document.createElement('p');
      t.className = 'nt-empty-title';
      t.textContent = all.length ? 'چیزی پیدا نشد' : 'هنوز یادداشتی نداری';
      const s = document.createElement('p');
      s.textContent = all.length
        ? 'دسته، برچسب یا جست‌وجو را عوض کن.'
        : '«+ یادداشت تازه» را بزن؛ هر چه از الهام و یادداشت در ذهن داری بنویس؛ عکس و ویس هم می‌توانی اضافه کنی.';
      empty.append(t, s);
      listEl.append(empty);
      return;
    }
    for (const n of filtered) listEl.append(noteCard(n));
  }

  // ---------- editor ----------

  function grow(ta) {
    if (!ta || ta.tagName !== 'TEXTAREA') return;
    ta.style.height = 'auto';
    const max = Math.max(180, Math.round(window.innerHeight * 2.4));
    ta.style.height = Math.min(ta.scrollHeight, max) + 'px';
  }

  function closeEditor() {
    stopRecorder(true);
    stopAudio();
    closeViewer();
    closeCategoryDialog();
    detachSelectionHandler();
    editorId = null;
    recRefs = null;
    createdEl = null;
    editedEl = null;
    editorEl.textContent = '';
    editorEl.classList.add('hidden');
    listView.classList.remove('hidden');
    root.scrollTop = 0;
    renderList();
  }

  function openEditor(id) {
    const note = getNote(id);
    if (!note) return;
    stopRecorder(true);
    stopAudio();
    editorId = id;
    renderEditor();
    listView.classList.add('hidden');
    editorEl.classList.remove('hidden');
    root.scrollTop = 0;
  }

  function refreshEditorDates() {
    const now = getNote(editorId);
    if (!now) return;
    if (createdEl) createdEl.textContent = 'نوشته: ' + noteWhen(now);
    if (editedEl) editedEl.textContent = 'ویرایش: ' + dateForDisplay(now.updatedAt, true);
  }

  function renderEditor() {
    const note = getNote(editorId);
    if (!note) { closeEditor(); return; }
    detachSelectionHandler();
    while (editorEl.firstChild) editorEl.removeChild(editorEl.firstChild);
    let bodyEditor = null;
    let savedRange = null;

    // header
    const head = document.createElement('div');
    head.className = 'nt-ed-head';

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn small';
    back.textContent = 'همهٔ یادداشت‌ها';
    back.addEventListener('click', closeEditor);

    const actions = document.createElement('div');
    actions.className = 'nt-ed-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn small';
    copyBtn.textContent = 'کپی متن';
    copyBtn.addEventListener('click', async () => {
      const now = getNote(editorId);
      if (!now) return;
      const parts = [];
      if ((now.title || '').trim()) parts.push(now.title.trim());
      if ((now.body || '').trim()) parts.push(now.body.trim());
      const txt = parts.join('\n\n');
      if (!txt) { toast('چیزی برای کپی نیست'); return; }
      const ok = await copyClipboard(txt);
      toast(ok ? 'متن یادداشت کپی شد' : 'کپی نشد');
    });

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'btn small' + (note.pinned ? ' active-soft' : '');
    pinBtn.textContent = note.pinned ? 'سنجاق‌شده' : 'سنجاق';
    pinBtn.setAttribute('aria-pressed', note.pinned ? 'true' : 'false');
    pinBtn.addEventListener('click', () => {
      toggleNotePin(editorId);
      const now = getNote(editorId);
      if (!now) return;
      pinBtn.classList.toggle('active-soft', now.pinned);
      pinBtn.textContent = now.pinned ? 'سنجاق‌شده' : 'سنجاق';
      pinBtn.setAttribute('aria-pressed', now.pinned ? 'true' : 'false');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn small ghost-danger';
    delBtn.textContent = 'حذف';
    delBtn.addEventListener('click', async () => {
      const ok = onConfirm
        ? await onConfirm('این یادداشت با همهٔ عکس‌ها و ویس‌هایش حذف شود؟', 'حذف')
        : true;
      if (!ok) return;
      deleteNote(editorId);
      closeEditor();
    });

    const spellBtn = document.createElement('button');
    spellBtn.type = 'button';
    spellBtn.className = 'btn small nt-spell-btn';
    spellBtn.textContent = 'بررسی نوشتاری';
    spellBtn.disabled = !isSpellConfigured();
    spellBtn.title = isSpellConfigured()
      ? 'بررسی املا و نگارش با هوش مصنوعی؛ اول پیش‌نمایش را می‌بینی'
      : 'اول در تنظیمات تصحیح نوشتاری کلید API را وارد کن';

    const spellSettingsBtn = document.createElement('button');
    spellSettingsBtn.type = 'button';
    spellSettingsBtn.className = 'btn small';
    spellSettingsBtn.textContent = 'تنظیمات تصحیح';
    spellSettingsBtn.title = 'تنظیم کلید و سرویس تصحیح نوشتاری (فقط روی همین دستگاه)';
    spellSettingsBtn.addEventListener('click', () => {
      openSpellSettings({
        onSaved: () => {
          toast('تنظیمات تصحیح نوشتاری ذخیره شد');
          if (editorId) renderEditor();
        },
      });
    });

    spellBtn.addEventListener('click', async () => {
      const noteId = editorId;
      const current = getNote(noteId);
      if (!current) return;
      const original = String(current.body || '').trim();
      if (!original) {
        toast('اول چیزی در یادداشت بنویس');
        return;
      }
      if (!isSpellConfigured()) {
        toast('اول در تنظیمات تصحیح نوشتاری کلید API را وارد کن');
        return;
      }
      const hasColors = !!current.bodyHtml && NOTE_COLOR_MARK_RE.test(current.bodyHtml);
      spellBtn.disabled = true;
      spellBtn.textContent = 'در حال بررسی…';
      try {
        const corrected = await requestCorrection(original);
        if (corrected === original) {
          toast('متن نیاز به اصلاحی نداشت');
          return;
        }
        showSpellPreview({
          original,
          corrected,
          hasColors,
          onApply: (out) => {
            if (!getNote(noteId)) return;
            setNoteContent(noteId, out, '');
            if (editorId === noteId && bodyEditor) {
              bodyEditor.textContent = out;
              savedRange = null;
            }
            toast('متن اصلاح شد');
          },
        });
      } catch (err) {
        toast((err && err.message) || 'تصحیح نوشتاری انجام نشد');
      } finally {
        if (document.body.contains(spellBtn)) {
          spellBtn.disabled = !isSpellConfigured();
          spellBtn.textContent = 'بررسی نوشتاری';
        }
      }
    });

    actions.append(copyBtn, spellBtn, spellSettingsBtn, pinBtn, delBtn);
    head.append(back, actions);

    // dates
    const meta = document.createElement('div');
    meta.className = 'nt-ed-meta';
    createdEl = document.createElement('span');
    createdEl.className = 'nt-ed-date';
    createdEl.textContent = 'نوشته: ' + noteWhen(note);
    editedEl = document.createElement('span');
    editedEl.className = 'nt-ed-date';
    editedEl.textContent = 'ویرایش: ' + dateForDisplay(note.updatedAt, true);
    const dateBtn = document.createElement('button');
    dateBtn.type = 'button';
    dateBtn.className = 'btn small';
    dateBtn.textContent = 'تغییر تاریخ';
    dateBtn.setAttribute('aria-expanded', 'false');
    meta.append(createdEl, editedEl, dateBtn);

    // date panel
    const datePanel = document.createElement('div');
    datePanel.className = 'nt-date-panel hidden';

    const numInput = (min, max, val) => {
      const i = document.createElement('input');
      i.type = 'number';
      i.inputMode = 'numeric';
      i.min = String(min);
      i.max = String(max);
      i.value = String(val);
      i.className = 'nt-date-input';
      return i;
    };
    const mkField = (labelText, input) => {
      const lab = document.createElement('label');
      lab.className = 'nt-date-field';
      const s = document.createElement('span');
      s.textContent = labelText;
      lab.append(s, input);
      return lab;
    };

    const cur = note.dateOverride || dateToJalaliParts(new Date()) || { jy: 1403, jm: 1, jd: 1, h: 12, mi: 0 };
    const inpY = numInput(1200, 1600, cur.jy);
    const inpM = numInput(1, 12, cur.jm);
    const inpD = numInput(1, 31, cur.jd);
    const inpH = numInput(0, 23, cur.h);
    const inpMi = numInput(0, 59, cur.mi);

    const grid = document.createElement('div');
    grid.className = 'nt-date-grid';
    grid.append(
      mkField('سال', inpY), mkField('ماه', inpM), mkField('روز', inpD),
      mkField('ساعت', inpH), mkField('دقیقه', inpMi)
    );
    const dateHint = document.createElement('p');
    dateHint.className = 'nt-date-hint';
    dateHint.textContent = 'تاریخ خودکار شمسی از سیستم گرفته می‌شود؛ اگر نخواستی، همین‌جا دستی بگذار.';

    const dateRow = document.createElement('div');
    dateRow.className = 'row';
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn small primary';
    applyBtn.textContent = 'ثبت تاریخ شمسی';
    const autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'btn small';
    autoBtn.textContent = 'خودکار';
    dateRow.append(applyBtn, autoBtn);
    datePanel.append(grid, dateHint, dateRow);

    const fillDates = () => {
      const now = getNote(editorId);
      if (!now) return;
      const src = now.dateOverride || dateToJalaliParts(new Date());
      if (!src) return;
      inpY.value = String(src.jy);
      inpM.value = String(src.jm);
      inpD.value = String(src.jd);
      inpH.value = String(src.h);
      inpMi.value = String(src.mi);
    };

    dateBtn.addEventListener('click', () => {
      const hidden = datePanel.classList.toggle('hidden');
      dateBtn.setAttribute('aria-expanded', hidden ? 'false' : 'true');
      if (!hidden) fillDates();
    });

    applyBtn.addEventListener('click', () => {
      const p = {
        jy: Math.round(Number(inpY.value) || 0),
        jm: Math.round(Number(inpM.value) || 0),
        jd: Math.round(Number(inpD.value) || 0),
        h: Math.round(Number(inpH.value) || 0),
        mi: Math.round(Number(inpMi.value) || 0),
      };
      if (!validJalaliParts(p)) {
        toast('این تاریخ شمسی درست نیست');
        return;
      }
      setNoteDate(editorId, p);
      refreshEditorDates();
      datePanel.classList.add('hidden');
      dateBtn.setAttribute('aria-expanded', 'false');
      toast('تاریخ ثبت شد');
    });

    autoBtn.addEventListener('click', () => {
      setNoteDate(editorId, null);
      refreshEditorDates();
      fillDates();
      datePanel.classList.add('hidden');
      dateBtn.setAttribute('aria-expanded', 'false');
      toast('تاریخ خودکار شد');
    });

    // title
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'nt-ed-title';
    titleInput.placeholder = 'عنوان (اختیاری)';
    titleInput.value = note.title || '';
    titleInput.autocomplete = 'off';
    titleInput.spellcheck = false;
    titleInput.addEventListener('input', () => setNoteTitle(editorId, titleInput.value));

    // body: rich editor that grows with its text and supports colouring a selection
    function readEditorText() {
      if (!bodyEditor) return '';
      let t = String(bodyEditor.innerText || '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
      t = t.replace(/\r\n/g, '\n').replace(/\n$/, '');
      return t;
    }

    function saveEditorContent() {
      if (!editorId || !bodyEditor) return;
      const text = readEditorText();
      const cleanHtml = sanitizeNoteHtml(bodyEditor.innerHTML);
      const hasColor = NOTE_COLOR_MARK_RE.test(cleanHtml);
      setNoteContent(editorId, text, hasColor ? cleanHtml : '');
    }

    function applyNoteColor(cls) {
      if (!savedRange || !bodyEditor.contains(savedRange.commonAncestorContainer)) {
        toast('اول بخشی از متن را انتخاب کن و بعد رنگ را بزن');
        return;
      }
      const range = savedRange.cloneRange();
      try {
        bodyEditor.focus({ preventScroll: true });
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (err) { /* ignore */ }
      const frag = range.extractContents();
      for (const sp of [...frag.querySelectorAll('span')]) {
        if ([...sp.classList].some((c) => NOTE_COLOR_RE.test(c))) {
          const parent = sp.parentNode;
          if (!parent) continue;
          while (sp.firstChild) parent.insertBefore(sp.firstChild, sp);
          parent.removeChild(sp);
        }
      }
      const span = document.createElement('span');
      span.className = cls;
      span.appendChild(frag);
      range.insertNode(span);
      try {
        const nr = document.createRange();
        nr.selectNodeContents(span);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(nr);
        savedRange = nr.cloneRange();
      } catch (err) { savedRange = null; }
      saveEditorContent();
    }

    const colorBar = document.createElement('div');
    colorBar.className = 'nt-color-bar';
    const colorLabel = document.createElement('span');
    colorLabel.className = 'nt-color-label';
    colorLabel.textContent = 'رنگ متن:';
    colorBar.append(colorLabel);
    for (const opt of NOTE_COLOR_OPTIONS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-color-btn ' + opt.cls;
      b.title = 'رنگ ' + opt.label;
      b.setAttribute('aria-label', 'رنگ ' + opt.label + ' برای متن انتخاب‌شده');
      const dot = document.createElement('span');
      dot.className = 'nt-color-dot';
      b.append(dot);
      b.addEventListener('click', () => applyNoteColor(opt.cls));
      colorBar.append(b);
    }
    const plainBtn = document.createElement('button');
    plainBtn.type = 'button';
    plainBtn.className = 'nt-color-btn nt-color-plain nt-c-plain';
    plainBtn.title = 'رنگ پیش‌فرض';
    plainBtn.setAttribute('aria-label', 'رنگ پیش‌فرض برای متن انتخاب‌شده');
    plainBtn.textContent = 'بی‌رنگ';
    plainBtn.addEventListener('click', () => applyNoteColor('nt-c-plain'));
    colorBar.append(plainBtn);
    const colorHint = document.createElement('span');
    colorHint.className = 'nt-color-hint';
    colorHint.textContent = 'بخشی از متن را انتخاب کن، بعد رنگ را بزن.';
    colorBar.append(colorHint);

    bodyEditor = document.createElement('div');
    bodyEditor.className = 'nt-ed-body nt-ed-rich';
    bodyEditor.contentEditable = 'true';
    bodyEditor.spellcheck = false;
    bodyEditor.setAttribute('role', 'textbox');
    bodyEditor.setAttribute('aria-multiline', 'true');
    bodyEditor.setAttribute('aria-label', 'متن یادداشت');
    bodyEditor.setAttribute('data-placeholder', 'هر چه در دلت است…');
    const safeInitialHtml = note.bodyHtml ? sanitizeNoteHtml(note.bodyHtml) : '';
    if (safeInitialHtml) bodyEditor.innerHTML = safeInitialHtml;
    else bodyEditor.textContent = note.body || '';

    bodyEditor.addEventListener('input', saveEditorContent);
    bodyEditor.addEventListener('beforeinput', () => { savedRange = null; });
    bodyEditor.addEventListener('pointerdown', () => { savedRange = null; });
    bodyEditor.addEventListener('paste', (e) => {
      e.preventDefault();
      const clip = e.clipboardData || window.clipboardData;
      const raw = clip ? clip.getData('text/plain') : '';
      if (!raw) return;
      const clean = String(raw).replace(/\r\n/g, '\n');
      let inserted = false;
      try { inserted = document.execCommand('insertText', false, clean); } catch (err) { inserted = false; }
      if (!inserted) {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        if (!bodyEditor.contains(range.commonAncestorContainer)) return;
        range.deleteContents();
        const lines = clean.split('\n');
        const frag = document.createDocumentFragment();
        lines.forEach((line, i) => {
          if (i) frag.append(document.createElement('br'));
          frag.append(document.createTextNode(line));
        });
        const last = frag.lastChild;
        range.insertNode(frag);
        if (last) {
          const nr = document.createRange();
          nr.setStartAfter(last);
          nr.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nr);
        }
      }
      saveEditorContent();
    });

    activeSelectionHandler = () => {
      if (!editorId || !bodyEditor || !document.body.contains(bodyEditor)) return;
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      if (!range.collapsed && bodyEditor.contains(range.commonAncestorContainer)) {
        savedRange = range.cloneRange();
      }
    };
    document.addEventListener('selectionchange', activeSelectionHandler);

    // categories
    const catsTitle = document.createElement('h3');
    catsTitle.className = 'nt-ed-sub';
    catsTitle.textContent = 'دسته';
    const catRow = document.createElement('div');
    catRow.className = 'nt-ed-cats';
    const renderEditorCats = () => {
      while (catRow.firstChild) catRow.removeChild(catRow.firstChild);
      const now = getNote(editorId);
      if (!now) return;
      const active = now.category || '';
      for (const cat of ['', ...listNoteCategories()]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'nt-cat' + (active === cat ? ' active' : '');
        b.textContent = cat || 'بدون دسته';
        b.setAttribute('aria-pressed', active === cat ? 'true' : 'false');
        b.addEventListener('click', () => {
          setNoteCategory(editorId, cat);
          renderEditorCats();
        });
        catRow.append(b);
      }
      const addCat = document.createElement('button');
      addCat.type = 'button';
      addCat.className = 'nt-cat nt-cat-add';
      addCat.textContent = '+ دستهٔ تازه';
      addCat.addEventListener('click', () => {
        openCategoryDialog({
          mode: 'add',
          onDone: (newName) => {
            if (!editorId) return;
            setNoteCategory(editorId, newName);
            renderEditorCats();
          },
        });
      });
      catRow.append(addCat);
    };
    renderEditorCats();

    // tags
    const tagsTitle = document.createElement('h3');
    tagsTitle.className = 'nt-ed-sub';
    tagsTitle.textContent = 'برچسب‌ها';
    const tagList = document.createElement('div');
    tagList.className = 'nt-tag-list';
    const tagForm = document.createElement('form');
    tagForm.className = 'nt-tag-form';
    const tagInput = document.createElement('input');
    tagInput.type = 'text';
    tagInput.className = 'nt-tag-input';
    tagInput.placeholder = 'برچسب تازه… (اینتر)';
    tagInput.autocomplete = 'off';
    tagInput.spellcheck = false;
    const tagAdd = document.createElement('button');
    tagAdd.type = 'button';
    tagAdd.className = 'btn small';
    tagAdd.textContent = 'افزودن';
    tagForm.append(tagInput, tagAdd);

    const renderTags = () => {
      const now = getNote(editorId);
      while (tagList.firstChild) tagList.removeChild(tagList.firstChild);
      if (!now) return;
      for (const t of now.tags || []) {
        const chip = document.createElement('span');
        chip.className = 'nt-tag';
        const txt = document.createElement('span');
        txt.textContent = '#' + t;
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'nt-tag-x';
        x.textContent = '×';
        x.setAttribute('aria-label', 'برداشتن برچسب ' + t);
        x.addEventListener('click', () => {
          removeNoteTag(editorId, t);
          renderTags();
        });
        chip.append(txt, x);
        tagList.append(chip);
      }
    };
    const submitTag = () => {
      const v = tagInput.value.trim();
      if (!v) { tagInput.focus(); return; }
      addNoteTag(editorId, v);
      tagInput.value = '';
      renderTags();
      tagInput.focus({ preventScroll: true });
    };
    tagForm.addEventListener('submit', (e) => { e.preventDefault(); submitTag(); });
    tagAdd.addEventListener('click', submitTag);

    // media: photos
    const mediaWrap = document.createElement('div');
    mediaWrap.className = 'nt-ed-media';

    const photosHead = document.createElement('h3');
    photosHead.className = 'nt-ed-sub';
    photosHead.textContent = 'عکس‌ها';

    const photosGrid = document.createElement('div');
    photosGrid.className = 'nt-photos';

    const photoAddLabel = document.createElement('label');
    photoAddLabel.className = 'btn small nt-file-btn';
    photoAddLabel.textContent = '+ افزودن عکس';
    const photoInput = document.createElement('input');
    photoInput.type = 'file';
    photoInput.accept = 'image/*';
    photoInput.multiple = true;
    photoAddLabel.append(photoInput);

    const renderPhotos = () => {
      while (photosGrid.firstChild) photosGrid.removeChild(photosGrid.firstChild);
      const curMedia = listNoteMedia(editorId).filter((m) => m.kind === 'photo');
      for (const m of curMedia) {
        const fig = document.createElement('figure');
        fig.className = 'nt-photo';
        const img = document.createElement('img');
        img.src = m.data;
        img.alt = m.name || 'عکس یادداشت';
        img.loading = 'lazy';
        img.addEventListener('click', () => openViewer(m.data));
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'nt-photo-x';
        x.textContent = '×';
        x.setAttribute('aria-label', 'حذف این عکس');
        x.addEventListener('click', () => {
          deleteNoteMedia(m.id);
          renderPhotos();
        });
        fig.append(img, x);
        photosGrid.append(fig);
      }
    };
    renderPhotos();

    photoInput.addEventListener('change', async () => {
      const files = [...(photoInput.files || [])];
      photoInput.value = '';
      if (!files.length) return;
      for (const f of files) {
        if (!editorId) break;
        toast('در حال فشرده‌کردن عکس…');
        try {
          const data = await compressImage(f);
          if (data && editorId) addNoteMedia(editorId, 'photo', data, 'image/jpeg', f.name || '', 0);
        } catch (err) {
          toast('عکس خوانده نشد');
        }
      }
      renderPhotos();
      sizeCheck();
    });

    // media: voice
    const voiceHead = document.createElement('h3');
    voiceHead.className = 'nt-ed-sub';
    voiceHead.textContent = 'صداها';

    const voiceRow = document.createElement('div');
    voiceRow.className = 'nt-voice-row';

    const recBtn = document.createElement('button');
    recBtn.type = 'button';
    recBtn.className = 'btn small';
    recBtn.textContent = '● ضبط ویس';
    recBtn.addEventListener('click', () => {
      if (rec) stopRecorder(false);
      else startRec(editorId);
    });

    const recTime = document.createElement('span');
    recTime.className = 'nt-rec-time';

    const voiceList = document.createElement('div');
    voiceList.className = 'nt-voices';

    const renderVoice = () => {
      while (voiceList.firstChild) voiceList.removeChild(voiceList.firstChild);
      const curMedia = listNoteMedia(editorId).filter((m) => m.kind === 'voice');
      for (const m of curMedia) {
        const row = document.createElement('div');
        row.className = 'nt-voice';
        const play = document.createElement('button');
        play.type = 'button';
        play.className = 'btn small';
        play.textContent = audioId === m.id ? 'توقف' : 'پخش';
        play.addEventListener('click', () => {
          if (audioId === m.id) {
            stopAudio();
            renderVoice();
            return;
          }
          stopAudio();
          audioEl = new Audio(m.data);
          audioId = m.id;
          audioEl.onended = () => {
            if (audioId === m.id) {
              audioId = null;
              audioEl = null;
              renderVoice();
            }
          };
          audioEl.play().catch(() => {
            toast('پخش نشد');
            audioId = null;
            audioEl = null;
            renderVoice();
          });
          renderVoice();
        });
        const dur = document.createElement('span');
        dur.className = 'nt-voice-dur';
        dur.textContent = voiceDur(m.duration);
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'row-del';
        x.textContent = '×';
        x.setAttribute('aria-label', 'حذف این ویس');
        x.addEventListener('click', () => {
          if (audioId === m.id) stopAudio();
          deleteNoteMedia(m.id);
          renderVoice();
        });
        row.append(play, dur, x);
        voiceList.append(row);
      }
    };
    renderVoice();

    recRefs = { btn: recBtn, time: recTime, renderVoice };
    updateRecUi();

    voiceRow.append(recBtn, recTime);
    mediaWrap.append(photosHead, photosGrid, photoAddLabel, voiceHead, voiceRow, voiceList);

    editorEl.append(head, meta, datePanel, titleInput, colorBar, bodyEditor, catsTitle, catRow, tagsTitle, tagList, tagForm, mediaWrap);
  }

  // ---------- public ----------

  root.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA' && !t.isContentEditable)) return;
    setTimeout(() => {
      try { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { /* ignore */ }
    }, 280);
  });

  searchEl.addEventListener('input', () => {
    query = searchEl.value || '';
    renderList();
  });

  addBtn.addEventListener('click', () => {
    const n = addNote();
    if (n) openEditor(n.id);
  });

  function resetEditorView() {
    stopRecorder(true);
    stopAudio();
    closeViewer();
    closeCategoryDialog();
    detachSelectionHandler();
    editorId = null;
    recRefs = null;
    createdEl = null;
    editedEl = null;
    editorEl.textContent = '';
    editorEl.classList.add('hidden');
    listView.classList.remove('hidden');
  }

  return {
    activate() {
      resetEditorView();
      renderList();
    },
    deactivate() {
      resetEditorView();
      root.classList.add('hidden');
    },
    refresh() {
      if (root.classList.contains('hidden')) return;
      if (editorId) {
        const active = document.activeElement;
        if (active && editorEl.contains(active) &&
            (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
          refreshEditorDates();
          return;
        }
        if (getNote(editorId)) renderEditor();
        else closeEditor();
      } else {
        renderList();
      }
    },
    openNote(id) {
      const note = getNote(id);
      if (!note) return false;
      resetEditorView();
      openEditor(id);
      return true;
    },
    closeTransient() {
      if (catDialog) { closeCategoryDialog(); return true; }
      if (!viewerEl.classList.contains('hidden')) { closeViewer(); return true; }
      if (editorId) { closeEditor(); return true; }
      return false;
    },
  };
}
