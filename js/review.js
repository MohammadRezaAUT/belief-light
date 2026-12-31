// Belief Light — the «مرور» page: every live reason in a stable endless cycle.
// A single «مرور شد» button counts each review and moves on; after the last
// card the cycle wraps to the first belief's first reason. The position is
// remembered for the same local day and resets on a new day.

import {
  listReviewQueue, markReasonReviewed, getReasonReviewCount,
  setText, addReason, nextReasonPosition, getReason, getBelief, faNum,
} from './store.js';

const CYCLE_KEY = 'belief-light:review-cycle';

function localDayKey(d = new Date()) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function readCycle() {
  try {
    const raw = localStorage.getItem(CYCLE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (p && typeof p.day === 'string' && typeof p.nextReasonId === 'string') return p;
  } catch (err) { /* ignore */ }
  return null;
}

function writeCycle(day, nextReasonId) {
  try {
    if (!day || !nextReasonId) localStorage.removeItem(CYCLE_KEY);
    else localStorage.setItem(CYCLE_KEY, JSON.stringify({ day, nextReasonId }));
  } catch (err) { /* ignore */ }
}

export function createReview({ onToast } = {}) {
  const root = document.getElementById('review');
  const bodyEl = document.getElementById('review-body');
  const fillEl = document.getElementById('review-progress-fill');

  let active = false;
  let queue = [];
  let index = 0;
  let cycleDay = '';
  let editingId = '';
  let addingFor = '';

  function toast(msg) { if (onToast) onToast(msg); }

  function currentItem() {
    return queue[index] || null;
  }

  function updateProgress() {
    if (!fillEl) return;
    const pct = queue.length > 0
      ? Math.max(0, Math.min(100, Math.round((index / queue.length) * 100)))
      : 0;
    fillEl.style.width = pct + '%';
  }

  function makeChip(text, cls) {
    const chip = document.createElement('span');
    chip.className = 'review-chip' + (cls ? ' ' + cls : '');
    chip.textContent = text;
    return chip;
  }

  function renderEmpty() {
    const box = document.createElement('div');
    box.className = 'review-empty';
    const p = document.createElement('p');
    p.textContent = 'هنوز دلیلی برای مرور نیست؛ هر دلیلی که برای باورهایت بنویسی اینجا می‌آید.';
    box.append(p);
    bodyEl.append(box);
  }

  function renderEditForm(card, item) {
    const form = document.createElement('div');
    form.className = 'review-form';
    const ta = document.createElement('textarea');
    ta.className = 'review-edit-input';
    ta.rows = 3;
    ta.value = item.reason.text || '';
    ta.setAttribute('aria-label', 'ویرایش متن دلیل');
    const row = document.createElement('div');
    row.className = 'review-form-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn primary small';
    save.textContent = 'ذخیرهٔ ویرایش';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn small';
    cancel.textContent = 'انصراف';
    const submit = () => {
      const text = ta.value.trim();
      if (!text) { try { ta.focus(); } catch (err) { /* ignore */ } return; }
      setText('reason', item.reason.id, text);
      editingId = '';
      const fresh = getReason(item.reason.id);
      if (fresh) item.reason = fresh;
      toast('دلیل ویرایش شد');
      render();
    };
    save.addEventListener('click', submit);
    cancel.addEventListener('click', () => { editingId = ''; render(); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    row.append(save, cancel);
    form.append(ta, row);
    card.append(form);
    requestAnimationFrame(() => { try { ta.focus({ preventScroll: true }); } catch (err) { /* ignore */ } });
  }

  function renderAddForm(card, item) {
    const form = document.createElement('div');
    form.className = 'review-form';
    const hint = document.createElement('div');
    hint.className = 'review-add-hint';
    hint.textContent = 'دلیل تازه برای باور «' + (item.belief.text || '') + '»';
    const ta = document.createElement('textarea');
    ta.className = 'review-edit-input';
    ta.rows = 2;
    ta.placeholder = 'چرا؟ چه چیزی این را ثابت می‌کند؟';
    ta.setAttribute('aria-label', 'متن دلیل تازه');
    const row = document.createElement('div');
    row.className = 'review-form-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn primary small';
    save.textContent = 'افزودن دلیل';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn small';
    cancel.textContent = 'انصراف';
    const submit = () => {
      const text = ta.value.trim();
      if (!text) { try { ta.focus(); } catch (err) { /* ignore */ } return; }
      const belief = getBelief(item.belief.id);
      if (!belief) { addingFor = ''; render(); return; }
      const pos = nextReasonPosition(belief.id, null);
      const reason = addReason(belief.id, null, text, pos.x, pos.y);
      if (!reason) return;
      queue.push({ reason, belief });
      addingFor = '';
      toast('دلیل تازه به انتهای همین دور اضافه شد');
      render();
    };
    save.addEventListener('click', submit);
    cancel.addEventListener('click', () => { addingFor = ''; render(); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    row.append(save, cancel);
    form.append(hint, ta, row);
    card.append(form);
    requestAnimationFrame(() => { try { ta.focus({ preventScroll: true }); } catch (err) { /* ignore */ } });
  }

  function answerCurrent() {
    if (!active || !queue.length) return;
    if (localDayKey() !== cycleDay) {
      startCycle(true);
      return;
    }
    const cur = currentItem();
    if (!cur) return;
    if (!getReason(cur.reason.id) || !getBelief(cur.belief.id)) {
      refresh();
      return;
    }
    markReasonReviewed(cur.reason.id);
    editingId = '';
    addingFor = '';
    if (index >= queue.length - 1) {
      index = 0;
      writeCycle(cycleDay, queue[0] ? queue[0].reason.id : '');
      toast('همهٔ دلیل‌ها مرور شدند؛ از اولین باور شروع شد');
    } else {
      index += 1;
      writeCycle(cycleDay, queue[index] ? queue[index].reason.id : '');
    }
    render();
  }

  function render() {
    if (!active || !bodyEl) return;
    updateProgress();
    bodyEl.textContent = '';

    if (!queue.length) {
      writeCycle('', '');
      renderEmpty();
      return;
    }
    let item = currentItem();
    if (!item || !getReason(item.reason.id) || !getBelief(item.belief.id)) {
      queue = listReviewQueue();
      index = 0;
      if (!queue.length) {
        writeCycle('', '');
        renderEmpty();
        return;
      }
      item = queue[index];
      writeCycle(cycleDay, item.reason.id);
    }

    const reason = getReason(item.reason.id);
    const belief = getBelief(item.belief.id);
    if (!reason || !belief) {
      render();
      return;
    }
    const count = getReasonReviewCount(reason);

    const card = document.createElement('div');
    card.className = 'review-card';

    const chips = document.createElement('div');
    chips.className = 'review-chips';
    chips.append(makeChip(
      count > 0 ? faNum(count) + ' بار مرور شده' : 'هنوز مرور نشده',
      count > 0 ? 'reviewed' : 'extra'
    ));
    const countChip = document.createElement('span');
    countChip.className = 'review-count';
    countChip.textContent = faNum(index + 1) + ' از ' + faNum(queue.length);
    chips.append(countChip);
    card.append(chips);

    const text = document.createElement('div');
    text.className = 'review-reason-text';
    text.textContent = reason.text || '';
    const beliefEl = document.createElement('div');
    beliefEl.className = 'review-belief-name';
    beliefEl.textContent = 'برای باور: ' + (belief.text || '');
    card.append(text, beliefEl);

    if (editingId === reason.id) renderEditForm(card, { reason, belief });
    else if (addingFor === belief.id) renderAddForm(card, { reason, belief });
    else {
      const sub = document.createElement('div');
      sub.className = 'review-subactions';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn small review-mini';
      editBtn.textContent = 'ویرایش دلیل';
      editBtn.addEventListener('click', () => {
        addingFor = '';
        editingId = reason.id;
        render();
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn small review-mini';
      addBtn.textContent = 'افزودن دلیل';
      addBtn.addEventListener('click', () => {
        editingId = '';
        addingFor = belief.id;
        render();
      });
      sub.append(editBtn, addBtn);
      card.append(sub);
    }
    bodyEl.append(card);

    if (editingId === reason.id || addingFor === belief.id) return;

    const actions = document.createElement('div');
    actions.className = 'review-actions';
    const reviewed = document.createElement('button');
    reviewed.type = 'button';
    reviewed.className = 'btn primary review-btn review-btn-single';
    reviewed.textContent = 'مرور شد';
    reviewed.addEventListener('click', answerCurrent);
    actions.append(reviewed);
    bodyEl.append(actions);
  }

  function startCycle(reset = false) {
    cycleDay = localDayKey();
    editingId = '';
    addingFor = '';
    queue = listReviewQueue();
    index = 0;
    if (!queue.length) {
      writeCycle('', '');
      render();
      return;
    }
    if (!reset) {
      const saved = readCycle();
      if (saved && saved.day === cycleDay) {
        const found = queue.findIndex((it) => it.reason.id === saved.nextReasonId);
        if (found >= 0) index = found;
      }
    }
    writeCycle(cycleDay, queue[index].reason.id);
    render();
  }

  function refresh() {
    if (!active) return;
    if (localDayKey() !== cycleDay) {
      startCycle(true);
      return;
    }
    const cur = currentItem();
    if (editingId || addingFor) {
      if (cur && getReason(cur.reason.id) && getBelief(cur.belief.id)) return;
      editingId = '';
      addingFor = '';
    }
    const currentId = cur ? cur.reason.id : '';
    const nextQueue = listReviewQueue();
    if (!nextQueue.length) {
      queue = [];
      index = 0;
      writeCycle('', '');
      render();
      return;
    }
    const found = currentId ? nextQueue.findIndex((it) => it.reason.id === currentId) : -1;
    queue = nextQueue;
    index = found >= 0 ? found : 0;
    writeCycle(cycleDay, queue[index].reason.id);
    render();
  }

  setInterval(() => {
    if (active && localDayKey() !== cycleDay) startCycle(true);
  }, 30000);

  return {
    activate() {
      active = true;
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      startCycle(false);
    },
    deactivate() {
      active = false;
      queue = [];
      index = 0;
      editingId = '';
      addingFor = '';
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
    },
    refresh,
    checkDay() {
      if (active && localDayKey() !== cycleDay) startCycle(true);
    },
  };
}
