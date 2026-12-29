// Belief Light — the «مرور امروز» spaced review page: due reasons come one by
// one as cards and the two buttons schedule the next review.

import { listDueReasons, reviewReason } from './store.js';

export function createReview() {
  const root = document.getElementById('review');
  const bodyEl = document.getElementById('review-body');
  const fillEl = document.getElementById('review-progress-fill');

  let active = false;
  let queue = [];
  let done = 0;
  let total = 0;

  function updateProgress() {
    if (!fillEl) return;
    let pct = 0;
    if (total > 0) pct = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    fillEl.style.width = pct + '%';
  }

  function render() {
    if (!active || !bodyEl) return;
    updateProgress();
    bodyEl.textContent = '';
    if (!queue.length) {
      const box = document.createElement('div');
      box.className = 'review-empty';
      const p = document.createElement('p');
      p.textContent = 'امروز چیزی برای مرور نیست؛ هر دلیلی که وقت مرورش برسد اینجا می‌آید.';
      box.append(p);
      bodyEl.append(box);
      return;
    }
    const item = queue[0];
    const card = document.createElement('div');
    card.className = 'review-card';
    const text = document.createElement('div');
    text.className = 'review-reason-text';
    text.textContent = item.reason.text || '';
    const belief = document.createElement('div');
    belief.className = 'review-belief-name';
    belief.textContent = item.belief.text || '';
    card.append(text, belief);
    bodyEl.append(card);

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
      render();
    };
    remembered.addEventListener('click', () => answer(true));
    again.addEventListener('click', () => answer(false));
    actions.append(remembered, again);
    bodyEl.append(actions);
  }

  function startSession() {
    queue = listDueReasons();
    done = 0;
    total = queue.length;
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
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
    },
    refresh() {
      if (!active) return;
      startSession();
    },
  };
}
