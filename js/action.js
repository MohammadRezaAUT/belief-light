// Belief Light — the world of action: writing from inside a belief

import {
  getPrompts, getAnswer, setAnswer,
  addPrompt, setPromptText, deletePrompt, getBelief,
} from './store.js';

export function createActionWorld() {
  const root = document.getElementById('world');
  const titleEl = document.getElementById('world-title');
  const listEl = document.getElementById('world-questions');
  const lightFill = document.getElementById('world-lightfill');
  const backBtn = document.getElementById('world-back');
  const addBtn = document.getElementById('world-add-question');

  let opened = false;
  let currentId = null;
  let hideTimer = 0;

  function grow(ta) {
    ta.style.height = 'auto';
    const max = Math.max(160, Math.round(window.innerHeight * 0.45));
    ta.style.height = Math.min(ta.scrollHeight, max) + 'px';
  }

  function makeCard({ key, text, value, custom }) {
    const card = document.createElement('section');
    card.className = 'q-card';

    if (custom) {
      const head = document.createElement('div');
      head.className = 'q-custom-head';

      const qInput = document.createElement('input');
      qInput.type = 'text';
      qInput.className = 'q-custom-input';
      qInput.value = text || '';
      qInput.placeholder = 'سؤالت را بنویس…';
      qInput.setAttribute('aria-label', 'متن سؤال');
      qInput.addEventListener('input', () => setPromptText(key, qInput.value));

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'q-del';
      del.textContent = '×';
      del.setAttribute('aria-label', 'حذف این سؤال');
      del.addEventListener('click', () => {
        deletePrompt(key);
        render();
      });

      head.append(qInput, del);
      card.append(head);
    } else {
      const label = document.createElement('label');
      label.className = 'q-label';
      label.htmlFor = 'ans-' + key;
      label.textContent = text;
      card.append(label);
    }

    const ta = document.createElement('textarea');
    ta.id = 'ans-' + key;
    ta.className = 'q-answer';
    ta.rows = 2;
    ta.placeholder = 'بنویس…';
    ta.value = value || '';
    ta.setAttribute('aria-label', custom ? 'جواب' : text);
    ta.addEventListener('input', () => {
      grow(ta);
      if (currentId) setAnswer(currentId, key, ta.value);
    });
    card.append(ta);

    return card;
  }

  function render() {
    if (!currentId) return;
    const belief = getBelief(currentId);
    if (!belief) { close(); return; }

    titleEl.textContent = belief.text;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    const { fixed, extra } = getPrompts(currentId);
    for (const q of fixed) {
      listEl.append(makeCard({
        key: q.id, text: q.text, value: getAnswer(currentId, q.id), custom: false,
      }));
    }
    for (const q of extra) {
      listEl.append(makeCard({
        key: q.id, text: q.text, value: getAnswer(currentId, q.id), custom: true,
      }));
    }
    for (const ta of listEl.querySelectorAll('textarea')) grow(ta);
  }

  function open(beliefId, opts = {}) {
    const belief = getBelief(beliefId);
    if (!belief) return;

    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }

    currentId = beliefId;
    opened = true;

    const light = Math.max(0, Math.min(1, Number(opts.brightness) || 0));
    root.style.setProperty('--light', String(light));
    lightFill.style.width = Math.round(light * 100) + '%';

    const ox = opts.origin ? opts.origin.x : window.innerWidth / 2;
    const oy = opts.origin ? opts.origin.y : window.innerHeight * 0.45;
    root.style.transformOrigin = `${Math.round(ox)}px ${Math.round(oy)}px`;

    render();
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    root.scrollTop = 0;
    void root.offsetWidth;
    root.classList.add('open');
    document.body.classList.add('world-open');
  }

  function close() {
    if (!opened) return;
    opened = false;
    currentId = null;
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
    if (active && root.contains(active) && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) return;
    render();
  }

  backBtn.addEventListener('click', close);

  addBtn.addEventListener('click', () => {
    if (!currentId) return;
    addPrompt(currentId, '');
    render();
    const inputs = listEl.querySelectorAll('.q-custom-input');
    const last = inputs[inputs.length - 1];
    if (last) {
      last.scrollIntoView({ block: 'center', behavior: 'smooth' });
      last.focus({ preventScroll: true });
    }
  });

  return { open, close, refresh, isOpen: () => opened };
}
