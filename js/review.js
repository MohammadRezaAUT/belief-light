// Belief Light — the «مرور» page: every live reason in a stable endless cycle.
// The position is synced in reviewState and survives closing the app or changing
// the day; the cycle only wraps after the last card has been reviewed.

import {
  listReviewQueue, markReasonReviewed, getReasonReviewCount,
  getReviewNextReasonId, setReviewNextReasonId,
  setText, addReason, nextReasonPosition, getReason, getBelief,
  getDoc, listBeliefs, toggleTask, rankLabel, rankColor, faNum,
} from './store.js';

const LEGACY_CYCLE_KEY = 'belief-light:review-cycle';

function readLegacyCursor() {
  try {
    const raw = localStorage.getItem(LEGACY_CYCLE_KEY);
    if (!raw) return '';
    const p = JSON.parse(raw);
    localStorage.removeItem(LEGACY_CYCLE_KEY);
    if (p && typeof p.nextReasonId === 'string') return p.nextReasonId;
  } catch (err) { /* ignore */ }
  return '';
}

export function createReview({ onToast } = {}) {
  const root = document.getElementById('review');
  const bodyEl = document.getElementById('review-body');
  const fillEl = document.getElementById('review-progress-fill');
  const tasksEl = document.getElementById('review-today-tasks');

  let active = false;
  let queue = [];
  let index = 0;
  let editingId = '';
  let addingFor = '';
  let lightsMap = new Map();
  let tasksExpanded = false;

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

  // ---------- today's tasks panel ----------

  function activeTasksByBelief() {
    const doc = getDoc();
    const beliefs = listBeliefs().slice().sort((a, b) =>
      ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
    const groups = [];
    let total = 0;
    let done = 0;
    for (const belief of beliefs) {
      const tasks = Object.values(doc.tasks)
        .filter((t) => !t.deleted && t.beliefId === belief.id)
        .sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
      if (!tasks.length) continue;
      const groupDone = tasks.filter((t) => t.done).length;
      total += tasks.length;
      done += groupDone;
      groups.push({ belief, tasks, done: groupDone });
    }
    return { groups, total, done };
  }

  function bestNameFor(belief) {
    return (belief && belief.text) ? belief.text : 'بی‌نام';
  }

  function renderTodayTasks() {
    if (!tasksEl) return;
    tasksEl.textContent = '';
    const { groups, total, done } = activeTasksByBelief();
    const allDone = total > 0 && done >= total;

    const panel = document.createElement('section');
    panel.className = 'review-tasks' + (allDone ? ' all-done' : '') + (tasksExpanded ? ' open' : '');

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'review-tasks-toggle';
    toggle.setAttribute('aria-expanded', tasksExpanded ? 'true' : 'false');
    if (total > 0) {
      toggle.addEventListener('click', () => {
        tasksExpanded = !tasksExpanded;
        renderTodayTasks();
      });
    }

    const headText = document.createElement('span');
    headText.className = 'review-tasks-title';
    const titleStrong = document.createElement('strong');
    titleStrong.textContent = 'کارهای امروز';
    headText.append(titleStrong);
    const summary = document.createElement('span');
    summary.className = 'review-tasks-summary';
    summary.textContent = total > 0
      ? (allDone ? 'همهٔ کارهای امروز انجام شد' : faNum(done) + ' از ' + faNum(total) + ' انجام شد')
      : 'هنوز کاری نساخته‌ای';
    headText.append(summary);

    const side = document.createElement('span');
    side.className = 'review-tasks-side';
    if (total > 0) {
      const pct = Math.round((done / total) * 100);
      const track = document.createElement('span');
      track.className = 'review-tasks-track';
      const fill = document.createElement('span');
      fill.className = 'review-tasks-fill';
      fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
      track.append(fill);
      side.append(track);
      const arrow = document.createElement('span');
      arrow.className = 'review-tasks-arrow';
      arrow.textContent = tasksExpanded ? 'بستن' : 'باز کردن';
      side.append(arrow);
    }
    toggle.append(headText, side);
    panel.append(toggle);

    if (allDone) {
      const glow = document.createElement('div');
      glow.className = 'review-tasks-cheer';
      glow.textContent = 'آفرین! امروز همهٔ کارهایت را انجام دادی؛ نور باورها بیشتر شد.';
      panel.append(glow);
    }

    if (!groups.length) {
      const empty = document.createElement('p');
      empty.className = 'review-tasks-empty';
      empty.textContent = 'در دنیای عمل هر باوری کار بنویس تا هر روز اینجا برای تیک‌زدن بیاید.';
      panel.append(empty);
      tasksEl.append(panel);
      return;
    }

    if (tasksExpanded) {
      const list = document.createElement('div');
      list.className = 'review-task-groups';
      for (const group of groups) {
        const g = document.createElement('section');
        g.className = 'review-task-group';
        const gHead = document.createElement('div');
        gHead.className = 'review-task-belief';
        const name = document.createElement('span');
        name.className = 'review-task-belief-name';
        name.textContent = bestNameFor(group.belief);
        const info = lightsMap.get(group.belief.id);
        const rank = info ? info.rank : 0;
        const col = rankColor(rank);
        const rankEl = document.createElement('span');
        rankEl.className = 'rank-chip review-task-rank';
        rankEl.textContent = rankLabel(rank);
        rankEl.style.color = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
        rankEl.style.borderColor = `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.45)`;
        const count = document.createElement('span');
        count.className = 'review-task-count';
        count.textContent = 'امروز ' + faNum(group.done) + ' از ' + faNum(group.tasks.length);
        gHead.append(name, rankEl, count);
        g.append(gHead);

        for (const task of group.tasks) {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'review-task-row' + (task.done ? ' done' : '');
          row.setAttribute('role', 'checkbox');
          row.setAttribute('aria-checked', task.done ? 'true' : 'false');
          row.setAttribute('aria-label', (task.done ? 'برداشتن تیک ' : 'انجام شد ') + (task.text || 'کار'));
          const box = document.createElement('span');
          box.className = 'review-task-box';
          box.textContent = task.done ? '✓' : '';
          const txt = document.createElement('span');
          txt.className = 'review-task-text';
          txt.textContent = (task.text || '').trim() || 'کار بی‌نام';
          row.append(box, txt);
          row.addEventListener('click', () => {
            const before = activeTasksByBelief();
            toggleTask(task.id);
            const after = activeTasksByBelief();
            if (after.total > 0 && after.done === after.total && before.done < before.total) {
              toast('همهٔ کارهای امروز انجام شد!');
            }
            if (active) renderTodayTasks();
          });
          g.append(row);
        }
        list.append(g);
      }
      panel.append(list);
    }
    tasksEl.append(panel);
  }

  // ---------- reason review card ----------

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
      setReviewNextReasonId(queue[0] ? queue[0].reason.id : '');
      toast('همهٔ دلیل‌ها مرور شدند؛ دور بعد از اولین باور شروع شد');
    } else {
      index += 1;
      setReviewNextReasonId(queue[index] ? queue[index].reason.id : '');
    }
    render();
  }

  function render() {
    if (!active || !bodyEl) return;
    updateProgress();
    bodyEl.textContent = '';

    if (!queue.length) {
      setReviewNextReasonId('');
      renderEmpty();
      renderTodayTasks();
      return;
    }
    let item = currentItem();
    if (!item || !getReason(item.reason.id) || !getBelief(item.belief.id)) {
      queue = listReviewQueue();
      index = 0;
      if (!queue.length) {
        setReviewNextReasonId('');
        renderEmpty();
        renderTodayTasks();
        return;
      }
      item = queue[index];
      setReviewNextReasonId(item.reason.id);
    }

    const reason = getReason(item.reason.id);
    const belief = getBelief(item.belief.id);
    if (!reason || !belief) {
      refresh();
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

    if (editingId === reason.id || addingFor === belief.id) {
      renderTodayTasks();
      return;
    }

    const actions = document.createElement('div');
    actions.className = 'review-actions';
    const reviewed = document.createElement('button');
    reviewed.type = 'button';
    reviewed.className = 'btn primary review-btn review-btn-single';
    reviewed.textContent = 'مرور شد';
    reviewed.addEventListener('click', answerCurrent);
    actions.append(reviewed);
    bodyEl.append(actions);
    renderTodayTasks();
  }

  function startCycle() {
    editingId = '';
    addingFor = '';
    queue = listReviewQueue();
    index = 0;
    if (!queue.length) {
      setReviewNextReasonId('');
      render();
      return;
    }
    let nextId = getReviewNextReasonId();
    if (!nextId) nextId = readLegacyCursor();
    const found = nextId ? queue.findIndex((it) => it.reason.id === nextId) : -1;
    if (found >= 0) index = found;
    setReviewNextReasonId(queue[index].reason.id);
    render();
  }

  function refresh() {
    if (!active) return;
    const cur = currentItem();
    if (editingId || addingFor) {
      if (cur && getReason(cur.reason.id) && getBelief(cur.belief.id)) {
        renderTodayTasks();
        return;
      }
      editingId = '';
      addingFor = '';
    }
    const nextQueue = listReviewQueue();
    if (!nextQueue.length) {
      queue = [];
      index = 0;
      setReviewNextReasonId('');
      render();
      return;
    }
    const savedId = getReviewNextReasonId() || (cur ? cur.reason.id : '');
    let found = savedId ? nextQueue.findIndex((it) => it.reason.id === savedId) : -1;
    if (found < 0 && cur) found = nextQueue.findIndex((it) => it.reason.id === cur.reason.id);
    queue = nextQueue;
    index = found >= 0 ? found : 0;
    setReviewNextReasonId(queue[index].reason.id);
    render();
  }

  return {
    setLights(map) {
      lightsMap = map || new Map();
      if (active) renderTodayTasks();
    },
    activate() {
      active = true;
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      startCycle();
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
  };
}
