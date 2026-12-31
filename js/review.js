// Belief Light — the «مرور امروز» page: due reasons first, then every other
// live reason in a stable order; edit and add reasons right inside the review.

import {
  listReviewQueue, reviewReason, setText, addReason, nextReasonPosition, getReason, getBelief, faNum,
} from './store.js';

export function createReview({ onToast } = {}) {
  const root = document.getElementById('review');
  const bodyEl = document.getElementById('review-body');
  const fillEl = document.getElementById('review-progress-fill');

  let active = false;
  let queue = [];
  let done = 0;
  let total = 0;
  let editingId = '';
  let addingFor = '';

  function toast(msg) { if (onToast) onToast(msg); }

  function updateProgress() {
    if (!fillEl) return;
    let pct = 0;
    if (total > 0) pct = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    fillEl.style.width = pct + '%';
  }

  function makeChip(text, cls) {
    const chip = document.createElement('span');
    chip.className = 'review-chip' + (cls ? ' ' + cls : '');
    chip.textContent = text;
    return chip;
  }

  function renderCompletion() {
    const box = document.createElement('div');
    box.className = 'review-empty review-finish';
    const title = document.createElement('p');
    title.className = 'review-finish-title';
    title.textContent = 'همهٔ دلیل‌ها را مرور کردی';
    const sub = document.createElement('p');
    sub.textContent = faNum(done) + ' دلیل را در این نشست مرور کردی؛ نورشان تازه شد.';
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn primary review-finish-btn';
    again.textContent = 'مرور دوباره';
    again.addEventListener('click', startSession);
    box.append(title, sub, again);
    bodyEl.append(box);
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
      queue.push({ reason, belief, due: false });
      total = queue.length;
      addingFor = '';
      toast('دلیل تازه به همین نشست اضافه شد');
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

  function render() {
    if (!active || !bodyEl) return;
    updateProgress();
    bodyEl.textContent = '';
    if (!queue.length) {
      if (total > 0 && done >= total) renderCompletion();
      else renderEmpty();
      return;
    }
    const item = queue[0];
    const card = document.createElement('div');
    card.className = 'review-card';

    const chips = document.createElement('div');
    chips.className = 'review-chips';
    chips.append(makeChip(item.due ? 'سررسید' : 'مرور دوره‌ای', item.due ? 'due' : 'extra'));
    const countChip = document.createElement('span');
    countChip.className = 'review-count';
    countChip.textContent = faNum(done + 1) + ' از ' + faNum(total);
    chips.append(countChip);
    card.append(chips);

    const text = document.createElement('div');
    text.className = 'review-reason-text';
    text.textContent = item.reason.text || '';
    const belief = document.createElement('div');
    belief.className = 'review-belief-name';
    belief.textContent = 'برای باور: ' + (item.belief.text || '');
    card.append(text, belief);

    if (editingId === item.reason.id) renderEditForm(card, item);
    else if (addingFor === item.belief.id) renderAddForm(card, item);
    else {
      const sub = document.createElement('div');
      sub.className = 'review-subactions';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn small review-mini';
      editBtn.textContent = 'ویرایش دلیل';
      editBtn.addEventListener('click', () => {
        addingFor = '';
        editingId = item.reason.id;
        render();
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn small review-mini';
      addBtn.textContent = 'افزودن دلیل';
      addBtn.addEventListener('click', () => {
        editingId = '';
        addingFor = item.belief.id;
        render();
      });
      sub.append(editBtn, addBtn);
      card.append(sub);
    }
    bodyEl.append(card);

    if (editingId === item.reason.id || addingFor === item.belief.id) return;

    const actions = document.createElement('div');
    actions.className = 'review-actions';
    const remembered = document.createElement('button');
    remembered.type = 'button';
    remembered.className = 'btn primary review-btn';
    remembered.textContent = 'یادم بود';
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn review-btn';
    again.textContent = 'دوباره ببینم';
    const answer = (ok) => {
      const cur = queue.shift();
      if (!cur) return;
      reviewReason(cur.reason.id, ok);
      done += 1;
      editingId = '';
      addingFor = '';
      render();
    };
    remembered.addEventListener('click', () => answer(true));
    again.addEventListener('click', () => answer(false));
    actions.append(remembered, again);
    bodyEl.append(actions);
  }

  function startSession() {
    queue = listReviewQueue();
    done = 0;
    total = queue.length;
    editingId = '';
    addingFor = '';
    render();
  }

  return {
    activate() {
      active = true;
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      startSession();
    },
    deactivate() {
      active = false;
      queue = [];
      editingId = '';
      addingFor = '';
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
    },
    refresh() {
      if (!active) return;
      if (editingId || addingFor) {
        const current = queue[0];
        if (current && getReason(current.reason.id) && getBelief(current.belief.id)) return;
        editingId = '';
        addingFor = '';
      }
      const liveQueue = queue.filter((it) => getReason(it.reason.id) && getBelief(it.belief.id));
      if (liveQueue.length !== queue.length) {
        const removed = queue.length - liveQueue.length;
        queue = liveQueue;
        total = Math.max(0, total - removed);
        if (done > total) done = total;
      }
      render();
    },
  };
}
