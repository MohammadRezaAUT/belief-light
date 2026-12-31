// Belief Light — the notes page: inspiration & notes like the iPhone Notes app,
// with photos, voice memos, tags, categories and Jalali date & time.

import {
  listNotes, getNote, addNote, setNoteTitle, setNoteBody, setNoteCategory,
  toggleNotePin, addNoteTag, removeNoteTag, setNoteDate, deleteNote,
  listNoteMedia, addNoteMedia, deleteNoteMedia, serializedSize,
  NOTE_CATEGORIES, faNum,
} from './store.js';
import {
  J_MONTHS, dateToJalaliParts, validJalaliParts,
} from './jalali.js';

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

  function toast(msg) { if (onToast) onToast(msg); }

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
    const items = ['همه', ...NOTE_CATEGORIES, 'بدون دسته'];
    for (const name of items) {
      if (name === 'بدون دسته' && !counts.get('بدون دسته') && activeCat !== 'بدون دسته') continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-cat' + (activeCat === name ? ' active' : '');
      b.setAttribute('aria-pressed', activeCat === name ? 'true' : 'false');
      const n = name === 'همه' ? all : (counts.get(name) || 0);
      b.textContent = name + (n ? ' ' + faNum(n) : '');
      b.addEventListener('click', () => {
        activeCat = name;
        renderList();
      });
      catsEl.append(b);
    }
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
    while (editorEl.firstChild) editorEl.removeChild(editorEl.firstChild);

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

    actions.append(copyBtn, pinBtn, delBtn);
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

    // body
    const bodyInput = document.createElement('textarea');
    bodyInput.className = 'nt-ed-body';
    bodyInput.rows = 6;
    bodyInput.placeholder = 'هر چه در دلت است…';
    bodyInput.value = note.body || '';
    bodyInput.addEventListener('input', () => {
      grow(bodyInput);
      setNoteBody(editorId, bodyInput.value);
    });

    // categories
    const catsTitle = document.createElement('h3');
    catsTitle.className = 'nt-ed-sub';
    catsTitle.textContent = 'دسته';
    const catRow = document.createElement('div');
    catRow.className = 'nt-ed-cats';
    const catButtons = [];
    const refreshCats = () => {
      const now = getNote(editorId);
      const active = now ? now.category || '' : '';
      for (const it of catButtons) {
        const on = it.cat === active;
        it.btn.classList.toggle('active', on);
        it.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    };
    for (const cat of ['', ...NOTE_CATEGORIES]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-cat' + ((note.category || '') === cat ? ' active' : '');
      b.textContent = cat || 'بدون دسته';
      b.setAttribute('aria-pressed', (note.category || '') === cat ? 'true' : 'false');
      b.addEventListener('click', () => {
        setNoteCategory(editorId, cat);
        refreshCats();
      });
      catButtons.push({ cat, btn: b });
      catRow.append(b);
    }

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

    editorEl.append(head, meta, datePanel, titleInput, bodyInput, catsTitle, catRow, tagsTitle, tagList, tagForm, mediaWrap);
    grow(bodyInput);
  }

  // ---------- public ----------

  root.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return;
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
            (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          refreshEditorDates();
          return;
        }
        if (getNote(editorId)) renderEditor();
        else closeEditor();
      } else {
        renderList();
      }
    },
    closeTransient() {
      if (!viewerEl.classList.contains('hidden')) { closeViewer(); return true; }
      if (editorId) { closeEditor(); return true; }
      return false;
    },
  };
}
