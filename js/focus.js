// Belief Light — the «تمرکز» mode: one belief, its light, its reasons and its
// undone tasks on a quiet full-screen curtain.

import { getBelief, getDoc, toggleTask, rankLabel, rankColor, faNum } from './store.js';

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function rgbCss(c) { return `rgb(${c[0]}, ${c[1]}, ${c[2]})`; }
function rgbaCss(c, a) { return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`; }

function voiceDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return faNum(Math.floor(s / 60)) + ':' + faNum(String(s % 60).padStart(2, '0'));
}

function topReasonsFor(belief, info) {
  const doc = getDoc();
  const weights = info && info.weights instanceof Map ? info.weights : new Map();
  const kids = info && info.reasonKids instanceof Map ? info.reasonKids : new Map();
  const links = info && info.reasonLinks instanceof Map ? info.reasonLinks : new Map();
  const list = Object.values(doc.reasons).filter((r) => !r.deleted && r.beliefId === belief.id);
  const score = (r) => (weights.get(r.id) || 0.35) +
    0.08 * (kids.get(r.id) || 0) + 0.06 * (links.get(r.id) || 0);
  list.sort((a, b) => {
    const diff = score(b) - score(a);
    if (Math.abs(diff) > 1e-6) return diff;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
  return list.slice(0, 3);
}

export function createFocus({
  onRecordVoice, onToggleVoice, hasVoice, isVoicePlaying, voiceDuration, onClose,
} = {}) {
  const root = document.getElementById('focus');
  const closeBtn = document.getElementById('focus-close');
  const textEl = document.getElementById('focus-belief-text');
  const rankEl = document.getElementById('focus-rank');
  const spectrumWrap = document.getElementById('focus-spectrum-wrap');
  const voiceEl = document.getElementById('focus-voice');
  const reasonsEl = document.getElementById('focus-reasons');
  const tasksEl = document.getElementById('focus-tasks');

  let active = false;
  let beliefId = null;
  let lightsMap = new Map();

  function tasksFor(id) {
    const doc = getDoc();
    return Object.values(doc.tasks)
      .filter((t) => !t.deleted && t.beliefId === id)
      .sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  }

  function renderSpectrum(rank, col) {
    if (!spectrumWrap) return;
    spectrumWrap.textContent = '';
    const bar = document.createElement('div');
    bar.className = 'focus-spectrum';
    for (let i = 0; i < 10; i++) {
      const seg = document.createElement('span');
      const c = rankColor(i);
      seg.style.background = rgbCss(c);
      bar.append(seg);
    }
    const marker = document.createElement('span');
    marker.className = 'focus-marker';
    marker.style.right = (clamp(rank, 0, 10) / 10 * 100) + '%';
    marker.style.borderColor = rgbCss(col);
    const labels = document.createElement('div');
    labels.className = 'focus-spectrum-labels';
    const l0 = document.createElement('span');
    l0.textContent = '۰';
    const l10 = document.createElement('span');
    l10.textContent = '۱۰';
    labels.append(l0, l10);
    spectrumWrap.append(bar, marker, labels);
  }

  function render() {
    if (!active || !beliefId) return;
    const belief = getBelief(beliefId);
    if (!belief) { close(); return; }
    const info = lightsMap.get(beliefId);
    const rank = info ? Number(info.rank) || 0 : 0;
    const col = rankColor(rank);
    root.style.setProperty('--fc-col', `${col[0]}, ${col[1]}, ${col[2]}`);

    if (textEl) {
      const text = belief.text || '';
      textEl.textContent = text;
      const len = text.length;
      textEl.style.fontSize = (len > 140 ? 17 : len > 80 ? 20 : len > 40 ? 23 : 27) + 'px';
    }
    if (rankEl) {
      rankEl.textContent = rankLabel(rank);
      rankEl.style.color = rgbCss(col);
      rankEl.style.borderColor = rgbaCss(col, 0.55);
      rankEl.style.background = rgbaCss(col, 0.12);
    }
    renderSpectrum(rank, col);

    if (voiceEl) {
      voiceEl.textContent = '';
      const has = !!(hasVoice && hasVoice(beliefId));
      if (has) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn small focus-voice-play';
        playBtn.textContent = isVoicePlaying && isVoicePlaying(beliefId) ? 'توقف' : 'پخش صدا';
        playBtn.addEventListener('click', () => {
          if (onToggleVoice) onToggleVoice(beliefId);
        });
        const dur = document.createElement('span');
        dur.className = 'focus-voice-dur';
        dur.textContent = voiceDur(voiceDuration ? voiceDuration(beliefId) : 0);
        voiceEl.append(playBtn, dur);
      }
      const recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'btn small focus-voice-rec';
      recBtn.textContent = has ? 'ضبط دوباره' : 'ضبط صدا';
      recBtn.addEventListener('click', () => {
        if (onRecordVoice) onRecordVoice(beliefId);
      });
      voiceEl.append(recBtn);
    }

    if (reasonsEl) {
      reasonsEl.textContent = '';
      const reasons = topReasonsFor(belief, info);
      if (!reasons.length) {
        const p = document.createElement('p');
        p.className = 'focus-empty';
        p.textContent = 'هنوز دلیلی برای این باور نوشته نشده.';
        reasonsEl.append(p);
      } else {
        for (const r of reasons) {
          const card = document.createElement('div');
          card.className = 'focus-reason';
          card.textContent = r.text || '';
          reasonsEl.append(card);
        }
      }
    }

    if (tasksEl) {
      tasksEl.textContent = '';
      const all = tasksFor(beliefId);
      const undone = all.filter((t) => !t.done);
      if (!undone.length) {
        const p = document.createElement('p');
        p.className = 'focus-empty';
        p.textContent = all.length ? 'همهٔ کارهای این باور انجام شده‌اند.' : 'هنوز کاری برای این باور نوشته نشده.';
        tasksEl.append(p);
      } else {
        for (const t of undone) {
          const row = document.createElement('div');
          row.className = 'focus-task';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'focus-check';
          btn.setAttribute('role', 'checkbox');
          btn.setAttribute('aria-checked', 'false');
          btn.setAttribute('aria-label', 'انجام شد');
          btn.addEventListener('click', () => { toggleTask(t.id); });
          const txt = document.createElement('span');
          txt.className = 'focus-task-text';
          txt.textContent = t.text || '';
          row.append(btn, txt);
          tasksEl.append(row);
        }
      }
    }
  }

  function open(id) {
    if (!getBelief(id)) return;
    beliefId = id;
    active = true;
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    root.scrollTop = 0;
    render();
  }

  function close() {
    if (!active) return;
    active = false;
    beliefId = null;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    if (onClose) onClose();
  }

  if (closeBtn) closeBtn.addEventListener('click', close);

  return {
    setLights(map) {
      lightsMap = map || new Map();
      if (active) render();
    },
    open,
    close,
    isOpen: () => active,
    refresh() {
      if (active) render();
    },
  };
}
