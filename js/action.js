// Belief Light — the world of action: checklist from inside a belief

import {
  FIXED_QUESTIONS, getPrompts, getBelief,
  getInspiration, setInspiration, syncInspirationNote,
  listTasks, addTask, toggleTask, setTaskText, setTaskNote, deleteTask, setTaskDaily,
  addPrompt, setPromptText, deletePrompt,
  rankLabel, rankColor, faNum,
} from './store.js';

export function createActionWorld() {
  const root = document.getElementById('world');
  const titleEl = document.getElementById('world-title');
  const listEl = document.getElementById('world-questions');
  const lightFill = document.getElementById('world-lightfill');
  const rankText = document.getElementById('world-rank-text');
  const rankHint = document.getElementById('world-rank-hint');
  const inspEl = document.getElementById('world-inspiration');
  const backBtn = document.getElementById('world-back');
  const addPromptBtn = document.getElementById('world-add-question');

  let opened = false;
  let currentId = null;
  let hideTimer = 0;
  let lightsMap = new Map();
  let inspFor = '';
  let inspTimer = 0;
  let inspPending = null;

  function flushInspirationNote() {
    if (inspTimer) { clearTimeout(inspTimer); inspTimer = 0; }
    if (!inspPending) return;
    const pending = inspPending;
    inspPending = null;
    syncInspirationNote(pending.beliefId, pending.text);
  }

  function scheduleInspirationNote(beliefId, text) {
    if (inspTimer) clearTimeout(inspTimer);
    inspPending = { beliefId, text };
    inspTimer = setTimeout(() => {
      inspTimer = 0;
      const pending = inspPending;
      inspPending = null;
      if (pending) syncInspirationNote(pending.beliefId, pending.text);
    }, 900);
  }

  function grow(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    const max = Math.max(120, Math.round(window.innerHeight * 0.4));
    el.style.height = Math.min(el.scrollHeight, max) + 'px';
  }

  function taskGrow(el) {
    el.style.height = 'auto';
    const max = Math.round(window.innerHeight * 0.3);
    el.style.height = Math.min(el.scrollHeight, max) + 'px';
  }

  function refreshCounts(counts, beliefId, key) {
    const list = listTasks(beliefId, key);
    const done = list.filter((t) => t.done).length;
    counts.textContent = list.length ? faNum(done) + ' از ' + faNum(list.length) + ' انجام شد' : '';
  }

  function taskRow(beliefId, key, task, onChange) {
    const li = document.createElement('li');
    li.className = 'task' + (task.done ? ' done' : '');
    li.dataset.id = task.id;

    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'task-check';
    check.setAttribute('role', 'checkbox');
    check.setAttribute('aria-checked', task.done ? 'true' : 'false');
    check.setAttribute('aria-label', task.done ? 'انجام‌نشده کن' : 'انجام شد');
    check.addEventListener('click', () => {
      toggleTask(task.id);
      const nowDone = !li.classList.contains('done');
      li.classList.toggle('done', nowDone);
      check.setAttribute('aria-checked', nowDone ? 'true' : 'false');
      check.setAttribute('aria-label', nowDone ? 'انجام‌نشده کن' : 'انجام شد');
      if (onChange) onChange();
    });

    const body = document.createElement('div');
    body.className = 'task-body';

    const text = document.createElement('div');
    text.className = 'task-text';
    text.contentEditable = 'true';
    text.spellcheck = false;
    text.setAttribute('role', 'textbox');
    text.setAttribute('aria-multiline', 'true');
    text.setAttribute('data-placeholder', 'کار…');
    text.textContent = task.text || '';
    text.addEventListener('input', () => {
      setTaskText(task.id, text.innerText.replace(/\n$/, ''));
    });

    const foot = document.createElement('div');
    foot.className = 'task-foot';

    const repeatBtn = document.createElement('button');
    repeatBtn.type = 'button';
    repeatBtn.className = 'task-repeat' + (task.daily ? ' active' : '');
    repeatBtn.textContent = 'تکرار';
    repeatBtn.title = 'تکرار روزانه';
    repeatBtn.setAttribute('aria-pressed', task.daily ? 'true' : 'false');
    repeatBtn.addEventListener('click', () => {
      const next = !task.daily;
      setTaskDaily(task.id, next);
      task.daily = next;
      repeatBtn.classList.toggle('active', next);
      repeatBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    });

    const noteToggle = document.createElement('button');
    noteToggle.type = 'button';
    noteToggle.className = 'task-note-toggle' + (task.note && task.note.trim() ? ' has-note' : '');
    noteToggle.textContent = 'یادداشت';
    noteToggle.setAttribute('aria-expanded', 'false');

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'task-del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'حذف این کار');
    del.addEventListener('click', () => {
      deleteTask(task.id);
      li.remove();
      if (onChange) onChange();
    });
    foot.append(repeatBtn, noteToggle, del);

    const note = document.createElement('textarea');
    note.id = 'note-' + task.id;
    note.className = 'task-note' + (task.note && task.note.trim() ? '' : ' hidden');
    note.rows = 1;
    note.placeholder = 'یادداشت این کار…';
    note.value = task.note || '';
    note.setAttribute('aria-label', 'یادداشت این کار');
    note.addEventListener('input', () => {
      taskGrow(note);
      setTaskNote(task.id, note.value);
      noteToggle.classList.toggle('has-note', !!note.value.trim());
    });

    noteToggle.addEventListener('click', () => {
      const hidden = note.classList.toggle('hidden');
      noteToggle.setAttribute('aria-expanded', hidden ? 'false' : 'true');
      if (!hidden) {
        taskGrow(note);
        note.focus({ preventScroll: true });
      }
    });

    body.append(text, foot, note);
    li.append(check, body);
    return li;
  }

  function promptSection(beliefId, prompt, custom) {
    const section = document.createElement('section');
    section.className = 'q-card prompt-block';

    if (custom) {
      const head = document.createElement('div');
      head.className = 'q-custom-head';
      const qInput = document.createElement('input');
      qInput.type = 'text';
      qInput.className = 'q-custom-input';
      qInput.value = prompt.text || '';
      qInput.placeholder = 'سؤالت را بنویس…';
      qInput.setAttribute('aria-label', 'متن سؤال');
      qInput.addEventListener('input', () => setPromptText(prompt.id, qInput.value));
      const qDel = document.createElement('button');
      qDel.type = 'button';
      qDel.className = 'q-del';
      qDel.textContent = '×';
      qDel.setAttribute('aria-label', 'حذف این سؤال و کارهایش');
      qDel.addEventListener('click', () => {
        deletePrompt(prompt.id);
        section.remove();
      });
      head.append(qInput, qDel);
      section.append(head);
    } else {
      const h = document.createElement('h3');
      h.className = 'q-label';
      h.textContent = prompt.text;
      section.append(h);
    }

    const counts = document.createElement('span');
    counts.className = 'task-counts';
    section.append(counts);

    const refresh = () => refreshCounts(counts, beliefId, prompt.id);

    const ul = document.createElement('ul');
    ul.className = 'tasks';
    const tasks = listTasks(beliefId, prompt.id);
    for (const t of tasks) ul.append(taskRow(beliefId, prompt.id, t, refresh));
    section.append(ul);
    refresh();

    const form = document.createElement('form');
    form.className = 'task-add';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'task-add-input';
    input.placeholder = 'کار تازه… (اینتر)';
    input.setAttribute('aria-label', 'کار تازه');
    input.autocomplete = 'off';
    input.spellcheck = false;
    form.append(input);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = input.value.trim();
      if (!txt) { input.focus({ preventScroll: true }); return; }
      const task = addTask(beliefId, prompt.id, txt);
      if (!task) return;
      ul.append(taskRow(beliefId, prompt.id, task, refresh));
      input.value = '';
      refresh();
      updateRank();
      input.focus({ preventScroll: true });
    });
    section.append(form);

    return section;
  }

  function render() {
    if (!currentId) return;
    const belief = getBelief(currentId);
    if (!belief) { close(); return; }

    titleEl.textContent = belief.text;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    const { fixed, extra } = getPrompts(currentId);
    for (const q of fixed) listEl.append(promptSection(currentId, q, false));
    for (const q of extra) listEl.append(promptSection(currentId, q, true));
    for (const ta of listEl.querySelectorAll('textarea')) grow(ta);
  }

  function updateRank() {
    if (!opened || !currentId) return;
    const info = lightsMap.get(currentId);
    const rank = info ? info.rank : 0;
    const col = rankColor(rank);
    const rgb = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
    const light = Math.max(0, Math.min(1, rank / 10));

    root.style.setProperty('--light', String(light));
    lightFill.style.width = Math.round(light * 100) + '%';

    rankText.textContent = rankLabel(rank);
    rankText.style.color = rgb;
    rankText.style.borderColor = `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.45)`;
    rankText.style.boxShadow = `0 0 18px rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.25)`;
    lightFill.style.background = rgb;
    lightFill.style.boxShadow = `0 0 14px rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.55)`;

    if (!info || info.total === 0) {
      rankHint.textContent = 'هنوز کاری برای این باور ننوشته‌ای؛ از دلِ باور، کارهای کوچک بساز و تیک بزن.';
    } else if (info.done < info.total) {
      rankHint.textContent = faNum(info.done) + ' از ' + faNum(info.total) + ' کار انجام شده — تا ۱۰ از ۱۰ ادامه بده.';
    } else if (rank >= 9.5) {
      rankHint.textContent = 'همهٔ کارها انجام شد و به ۱۰ از ۱۰ رسیدی.';
    } else {
      rankHint.textContent = 'همهٔ کارها انجام شد؛ با دلیل‌های بیشتر نورش را به ۱۰ از ۱۰ برسان.';
    }
  }

  function open(beliefId, opts = {}) {
    const belief = getBelief(beliefId);
    if (!belief) return;
    flushInspirationNote();

    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    currentId = beliefId;
    opened = true;

    inspFor = beliefId;
    inspEl.value = getInspiration(beliefId);
    grow(inspEl);

    render();
    updateRank();

    const ox = opts.origin ? opts.origin.x : window.innerWidth / 2;
    const oy = opts.origin ? opts.origin.y : window.innerHeight * 0.45;
    root.style.transformOrigin = `${Math.round(ox)}px ${Math.round(oy)}px`;

    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    root.scrollTop = 0;
    void root.offsetWidth;
    root.classList.add('open');
    document.body.classList.add('world-open');
  }

  function close() {
    if (!opened) return;
    if (inspPending && inspFor) {
      inspPending.beliefId = inspFor;
      inspPending.text = inspEl.value;
    }
    flushInspirationNote();
    opened = false;
    currentId = null;
    inspFor = '';
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('world-open');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideTimer = 0;
      if (!opened) root.classList.add('hidden');
    }, 430);
  }

  function refresh() {
    if (!opened || !currentId) return;
    const active = document.activeElement;
    if (active && root.contains(active) &&
        (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.isContentEditable)) {
      updateRank();
      return;
    }
    render();
    if (inspFor === currentId) {
      inspEl.value = getInspiration(currentId);
      grow(inspEl);
    }
    updateRank();
  }

  function focusTask(taskId) {
    if (!opened) return;
    const row = root.querySelector('.task[data-id="' + taskId + '"]');
    if (!row) return;
    const note = row.querySelector('.task-note');
    const btn = row.querySelector('.task-note-toggle');
    if (note && note.classList.contains('hidden')) {
      note.classList.remove('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'true');
    }
    if (!note) return;
    taskGrow(note);
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    requestAnimationFrame(() => { note.focus({ preventScroll: true }); });
  }

  function setLights(map) {
    lightsMap = map || new Map();
    updateRank();
  }

  backBtn.addEventListener('click', close);

  addPromptBtn.addEventListener('click', () => {
    if (!currentId) return;
    const p = addPrompt(currentId, '');
    const section = promptSection(currentId, p, true);
    listEl.append(section);
    const qInput = section.querySelector('.q-custom-input');
    if (qInput) {
      qInput.scrollIntoView({ block: 'center', behavior: 'smooth' });
      qInput.focus({ preventScroll: true });
    }
  });

  inspEl.addEventListener('input', () => {
    grow(inspEl);
    if (inspFor) {
      setInspiration(inspFor, inspEl.value);
      scheduleInspirationNote(inspFor, inspEl.value);
    }
  });
  inspEl.addEventListener('blur', () => {
    if (inspFor && inspPending) flushInspirationNote();
  });
  window.addEventListener('pagehide', flushInspirationNote);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushInspirationNote();
  });

  // keep the fixed list referenced so a trimmed build never drops it
  void FIXED_QUESTIONS;

  return { open, close, refresh, focusTask, setLights, isOpen: () => opened };
}
