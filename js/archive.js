// Belief Light — the archive shelf for beliefs that are resting for now.

import { listArchivedBeliefs, archiveBelief, rankLabel, rankColor, faNum } from './store.js';
import { J_MONTHS, msToJalaliParts } from './jalali.js';

function archiveDate(ms) {
  const p = msToJalaliParts(Number(ms) || 0);
  if (!p) return '';
  return faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '') + ' ' + faNum(p.jy);
}

export function createArchive({ onToast } = {}) {
  const root = document.getElementById('archive');
  const listEl = document.getElementById('archive-list');

  let active = false;
  let lightsMap = new Map();

  function render() {
    if (!active || !listEl) return;
    listEl.textContent = '';
    const items = listArchivedBeliefs();
    if (!items.length) {
      const box = document.createElement('div');
      box.className = 'archive-empty';
      const title = document.createElement('div');
      title.className = 'archive-empty-title';
      title.textContent = 'قفسه خالی است';
      const p = document.createElement('p');
      p.textContent = 'هنوز باوری بایگانی نکرده‌ای؛ هر باوری که فعلاً در تمرین روزمره نیست را از نوار ابزارش بایگانی کن تا اینجا بماند.';
      box.append(title, p);
      listEl.append(box);
      return;
    }
    for (const b of items) {
      const info = lightsMap.get(b.id);
      const rank = info ? Number(info.rank) || 0 : 0;
      const col = rankColor(rank);
      const card = document.createElement('div');
      card.className = 'archive-card';

      const text = document.createElement('div');
      text.className = 'archive-text';
      text.textContent = b.text || '';

      const meta = document.createElement('div');
      meta.className = 'archive-meta';
      const chip = document.createElement('span');
      chip.className = 'rank-chip archive-rank';
      chip.textContent = rankLabel(rank);
      chip.style.color = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
      chip.style.borderColor = `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.45)`;
      const when = document.createElement('span');
      when.className = 'archive-date';
      const at = b.archivedAt || b.updatedAt || b.createdAt;
      when.textContent = 'بایگانی شده در ' + archiveDate(at);
      meta.append(chip, when);

      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'btn small archive-restore';
      restore.textContent = 'برگرداندن';
      restore.addEventListener('click', () => {
        if (archiveBelief(b.id, false)) {
          if (onToast) onToast('باور به بوم برگشت');
        }
        render();
      });

      card.append(text, meta, restore);
      listEl.append(card);
    }
  }

  return {
    setLights(map) {
      lightsMap = map || new Map();
      if (active) render();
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
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
    },
    refresh() {
      if (active) render();
    },
  };
}
