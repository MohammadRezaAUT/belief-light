// Belief Light — the «خط زمان باور» page: all events of one belief, in order,
// each with its Jalali date on a vertical timeline.

import { getDoc, getBelief, faNum } from './store.js';
import { J_MONTHS, msToJalaliParts } from './jalali.js';

function dateText(ms) {
  const p = msToJalaliParts(Number(ms) || 0);
  if (!p) return '';
  return faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '') + ' ' + faNum(p.jy);
}

function shortText(text, max = 60) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + '…';
}

export function createTimeline({ onBack } = {}) {
  const root = document.getElementById('timeline');
  const titleEl = document.getElementById('timeline-belief');
  const listEl = document.getElementById('timeline-list');
  const backBtn = document.getElementById('timeline-back');

  let active = false;
  let beliefId = null;

  function nodeLabel(doc, id) {
    const b = doc.beliefs[id];
    if (b && !b.deleted) return shortText(b.text, 34);
    const r = doc.reasons[id];
    if (r && !r.deleted) return shortText(r.text, 34);
    const t = doc.tasks[id];
    if (t && !t.deleted) return shortText(t.text, 34);
    return '';
  }

  function collectEvents(belief) {
    const doc = getDoc();
    const events = [];
    let seq = 0;
    const push = (type, title, text, t) => {
      events.push({
        type, title, text,
        t: Number(t) || 0,
        order: seq++,
      });
    };

    const bid = belief.id;
    push('belief', 'باور ساخته شد', shortText(belief.text, 90), belief.createdAt || belief.updatedAt || 0);

    const ownReasons = Object.values(doc.reasons).filter((r) => !r.deleted && r.beliefId === bid);
    const reasonIds = new Set(ownReasons.map((r) => r.id));
    for (const r of ownReasons) {
      push('reason', r.parentId ? 'زیردلیل تازه' : 'دلیل تازه', shortText(r.text, 90), r.createdAt || r.updatedAt || 0);
    }

    const ownTasks = Object.values(doc.tasks).filter((t) => !t.deleted && t.beliefId === bid);
    const taskIds = new Set(ownTasks.map((t) => t.id));
    for (const t of ownTasks) {
      push('task', 'کار تازه', shortText(t.text, 90), t.createdAt || t.updatedAt || 0);
      if (t.done) {
        push('task', 'کار انجام شد', shortText(t.text, 90), t.updatedAt || t.createdAt || 0);
      }
    }

    for (const l of Object.values(doc.links)) {
      if (l.deleted) continue;
      const inA = l.a === bid || reasonIds.has(l.a) || taskIds.has(l.a);
      const inB = l.b === bid || reasonIds.has(l.b) || taskIds.has(l.b);
      if (!inA && !inB) continue;
      let detail = shortText(l.text, 90);
      if (!detail) {
        const la = nodeLabel(doc, l.a);
        const lb = nodeLabel(doc, l.b);
        detail = (la || lb) ? 'بین «' + (la || '؟') + '» و «' + (lb || '؟') + '»' : '';
      }
      push('link', 'اتصال تازه', detail, l.createdAt || l.updatedAt || 0);
    }

    events.sort((a, b) => (a.t - b.t) || (a.order - b.order));
    return events;
  }

  function render() {
    if (!active || !listEl) return;
    const belief = beliefId ? getBelief(beliefId) : null;
    if (!belief) {
      if (titleEl) titleEl.textContent = '';
      listEl.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'tl-empty';
      const p = document.createElement('p');
      p.textContent = 'هنوز رویدادی برای این باور نیست.';
      empty.append(p);
      listEl.append(empty);
      return;
    }
    if (titleEl) titleEl.textContent = belief.text || '';
    listEl.textContent = '';
    const events = collectEvents(belief);
    if (!events.length) {
      const empty = document.createElement('div');
      empty.className = 'tl-empty';
      const p = document.createElement('p');
      p.textContent = 'هنوز رویدادی برای این باور نیست.';
      empty.append(p);
      listEl.append(empty);
      return;
    }
    events.forEach((ev, i) => {
      const item = document.createElement('div');
      item.className = 'tl-item ' + (i % 2 === 0 ? 'side-right' : 'side-left');
      const card = document.createElement('div');
      card.className = 'tl-card';
      const date = document.createElement('div');
      date.className = 'tl-date';
      date.textContent = dateText(ev.t);
      const title = document.createElement('div');
      title.className = 'tl-ev-title';
      title.textContent = ev.title;
      card.append(date, title);
      if (ev.text) {
        const text = document.createElement('div');
        text.className = 'tl-ev-text';
        text.textContent = ev.text;
        card.append(text);
      }
      const dot = document.createElement('span');
      dot.className = 'tl-dot type-' + ev.type;
      dot.setAttribute('aria-hidden', 'true');
      item.append(card, dot);
      listEl.append(item);
    });
  }

  if (backBtn) {
    backBtn.addEventListener('click', () => {
      const id = beliefId;
      if (onBack) onBack(id);
    });
  }

  return {
    open(id) {
      beliefId = id;
    },
    activate() {
      active = true;
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      render();
    },
    deactivate() {
      active = false;
      beliefId = null;
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
    },
    refresh() {
      if (active) render();
    },
  };
}
