// Belief Light — the «بازنویسی باور» page: the current belief, a few guiding
// questions, and the new empowering sentence to replace or rebuild it.

import { getBelief, setText, createBelief, getView, faNum } from './store.js';

const QUESTIONS = [
  'این جمله چه حسی به تو می‌دهد و چه چیزی را دربارهٔ خودت باور می‌کند؟',
  'اگر این باور کمی مهربان‌تر و منصفانه‌تر بود، چه می‌گفت؟',
  'چه تجربه یا شاهد کوچکی داری که جملهٔ تازه را باورپذیرتر می‌کند؟',
  'با این باور تازه، امروز چه کاری می‌کردی یا چطور رفتار می‌کردی؟',
];

export function createReframe({ onToast, onReplaced, onCreated } = {}) {
  const root = document.getElementById('reframe');
  const originalEl = document.getElementById('reframe-original');
  const questionsEl = document.getElementById('reframe-questions');
  const inputEl = document.getElementById('reframe-input');
  const replaceBtn = document.getElementById('reframe-replace');
  const createBtn = document.getElementById('reframe-create');

  let beliefId = null;

  function renderQuestions() {
    if (!questionsEl) return;
    questionsEl.textContent = '';
    QUESTIONS.forEach((q, i) => {
      const item = document.createElement('div');
      item.className = 'rf-question';
      const num = document.createElement('span');
      num.className = 'rf-q-num';
      num.textContent = faNum(i + 1);
      const text = document.createElement('span');
      text.className = 'rf-q-text';
      text.textContent = q;
      item.append(num, text);
      questionsEl.append(item);
    });
  }

  function render() {
    if (!beliefId) return;
    const b = getBelief(beliefId);
    if (!b) {
      beliefId = null;
      if (originalEl) originalEl.textContent = '';
      return;
    }
    if (originalEl) originalEl.textContent = b.text || '';
  }

  function open(id) {
    const b = getBelief(id);
    if (!b) return;
    beliefId = id;
    if (inputEl) inputEl.value = '';
    render();
    if (questionsEl && !questionsEl.childNodes.length) renderQuestions();
  }

  function submit(kind) {
    if (!beliefId) return;
    const b = getBelief(beliefId);
    if (!b) {
      if (onToast) onToast('این باور پیدا نشد');
      return;
    }
    const text = (inputEl ? inputEl.value : '').trim();
    if (!text) {
      if (onToast) onToast('اول جملهٔ تازه را بنویس');
      try { if (inputEl) inputEl.focus(); } catch (err) { /* ignore */ }
      return;
    }
    if (kind === 'replace') {
      setText('belief', beliefId, text);
      if (onReplaced) onReplaced(beliefId);
      else if (onToast) onToast('باور بازنویسی شد');
    } else {
      const v = getView();
      const x = Number.isFinite(Number(b.x)) ? Number(b.x) + 220 : v.x;
      const y = Number.isFinite(Number(b.y)) ? Number(b.y) + 180 : v.y;
      const nb = createBelief(text, x, y);
      if (!nb) return;
      if (onCreated) onCreated(nb.id);
      else if (onToast) onToast('باور تازه ساخته شد');
    }
  }

  if (replaceBtn) replaceBtn.addEventListener('click', () => submit('replace'));
  if (createBtn) createBtn.addEventListener('click', () => submit('create'));

  return {
    open,
    activate() {
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      if (questionsEl && !questionsEl.childNodes.length) renderQuestions();
      render();
    },
    deactivate() {
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
    },
    refresh() {
      if (!root.classList.contains('hidden')) render();
    },
  };
}
