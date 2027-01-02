// Belief Light — the «امروز» page: one fixed suggested belief for the day, one
// action for today, adding reasons, the inspiration box, mood question and streak.

import {
  getDoc, listBeliefs, toggleTask, rankLabel, rankColor, faNum,
  syncInspirationNote, listPracticeDays, markPracticeDay, resetDailyTasks,
  listBeliefTags, beliefHasTag, getPracticeCount, getBelief, addReason, nextReasonPosition,
  localDayKey, listNotes, getNote,
} from './store.js';
import { createMoodCard } from './mood.js';

const SUGGESTION_KEY = 'belief-light:today-suggestion';
const DAILY_NOTE_KEY = 'belief-light:daily-note';

function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return [255, 200, 130];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hexRgba(hex, a) {
  const c = hexRgb(hex);
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function dayKeyOf(d) {
  return localDayKey(d);
}

function rankNum(v) {
  const s = (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return faNum(s).replace('.', '٫');
}

function voiceDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return faNum(Math.floor(s / 60)) + ':' + faNum(String(s % 60).padStart(2, '0'));
}

function rgbCss(c) {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function rgbaCss(c, a) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function readStoredSuggestion() {
  try {
    const raw = localStorage.getItem(SUGGESTION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (p && typeof p.day === 'string' && typeof p.beliefId === 'string') return p;
  } catch (err) { /* ignore */ }
  return null;
}

function writeStoredSuggestion(day, beliefId) {
  try { localStorage.setItem(SUGGESTION_KEY, JSON.stringify({ day, beliefId })); } catch (err) { /* ignore */ }
}

function readStoredDailyNote() {
  try {
    const raw = localStorage.getItem(DAILY_NOTE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (p && typeof p.day === 'string' && typeof p.noteId === 'string') return p;
  } catch (err) { /* ignore */ }
  return null;
}

function writeStoredDailyNote(day, noteId) {
  try { localStorage.setItem(DAILY_NOTE_KEY, JSON.stringify({ day, noteId })); } catch (err) { /* ignore */ }
}

export function createToday({
  onToast, onToggleVoice, hasVoice, isVoicePlaying, voiceDuration, getDailyGoal, getWeeklyGoal,
  onOpenBelief, onOpenReasons, onOpenNote,
} = {}) {
  const root = document.getElementById('today');
  const bodyEl = document.getElementById('today-body');
  const streakEl = document.getElementById('today-streak');

  let lightsMap = new Map();
  let active = false;
  let suggestedId = '';
  let suggestedDay = '';
  let dailyNoteId = '';
  let dailyNoteDay = '';
  let cheer = null;
  let cheerTimer = 0;
  let goalCheer = false;
  let goalTimer = 0;
  let weekCheer = false;
  let weekTimer = 0;
  let inspireDraft = '';
  let draftDay = '';
  let activeTag = '';
  let addSuggestedOpen = false;
  let addSuggestedDraft = '';
  let anyBeliefId = '';
  let anyReasonDraft = '';

  function currentGoal() {
    const raw = getDailyGoal ? Number(getDailyGoal()) : 3;
    return Math.max(1, Math.min(20, Math.round(Number.isFinite(raw) ? raw : 3)));
  }

  function currentWeeklyGoal() {
    const raw = getWeeklyGoal ? Number(getWeeklyGoal()) : 5;
    return Math.max(1, Math.min(7, Math.round(Number.isFinite(raw) ? raw : 5)));
  }

  function weeklyPracticeCount() {
    const days = new Set(listPracticeDays());
    const cur = new Date();
    cur.setHours(12, 0, 0, 0);
    const col = (cur.getDay() + 1) % 7;
    cur.setDate(cur.getDate() - col);
    let n = 0;
    for (let i = 0; i < 7; i++) {
      if (days.has(dayKeyOf(cur))) n += 1;
      cur.setDate(cur.getDate() + 1);
    }
    return n;
  }

  function sortedBeliefs() {
    return listBeliefs().slice().sort((a, b) =>
      ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  }

  function filteredBeliefs(all) {
    const tags = listBeliefTags();
    if (activeTag && !tags.some((t) => t.name === activeTag)) activeTag = '';
    if (!activeTag) return all;
    const list = all.filter((b) => beliefHasTag(b, activeTag));
    return list.length ? list : all;
  }

  function ensureSuggestion(all) {
    const key = dayKeyOf(new Date());
    const stored = readStoredSuggestion();
    if (stored && stored.day === key) {
      const found = all.find((b) => b.id === stored.beliefId);
      if (found) {
        suggestedId = found.id;
        suggestedDay = key;
        return found;
      }
    }
    if (suggestedId && suggestedDay === key) {
      const still = all.find((b) => b.id === suggestedId);
      if (still) return still;
    }
    let pick = null;
    if (stored && stored.beliefId) {
      const idx = all.findIndex((b) => b.id === stored.beliefId);
      if (idx >= 0) pick = all[(idx + 1) % all.length];
    }
    if (!pick) {
      let h = 0;
      for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
      pick = all[Math.abs(h) % all.length];
    }
    suggestedId = pick.id;
    suggestedDay = key;
    writeStoredSuggestion(key, pick.id);
    return pick;
  }

  function ensureDailyNote() {
    const key = dayKeyOf(new Date());
    const allNotes = listNotes().filter((n) =>
      String(n.title || '').trim() || String(n.body || '').trim());
    if (!allNotes.length) return null;
    const stored = readStoredDailyNote();
    if (stored && stored.day === key) {
      const found = allNotes.find((n) => n.id === stored.noteId);
      if (found) {
        dailyNoteId = found.id;
        dailyNoteDay = key;
        return found;
      }
    }
    if (dailyNoteId && dailyNoteDay === key) {
      const still = allNotes.find((n) => n.id === dailyNoteId);
      if (still) return still;
    }
    let pick = null;
    if (stored && stored.noteId) {
      const idx = allNotes.findIndex((n) => n.id === stored.noteId);
      if (idx >= 0) pick = allNotes[(idx + 1) % allNotes.length];
    }
    if (!pick) {
      let h = 0;
      for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
      pick = allNotes[Math.abs(h) % allNotes.length];
    }
    dailyNoteId = pick.id;
    dailyNoteDay = key;
    writeStoredDailyNote(key, pick.id);
    return pick;
  }

  function noteFirstLine(text) {
    const s = String(text || '').trim();
    if (!s) return '';
    const line = s.split('\n')[0].trim();
    return line.length > 64 ? line.slice(0, 64) + '…' : line;
  }

  function renderDailyNote() {
    const card = document.createElement('section');
    card.className = 'today-daily-note';
    const head = document.createElement('div');
    head.className = 'td-card-head td-note-head';
    const title = document.createElement('span');
    title.textContent = 'مرور روز';
    const kicker = document.createElement('span');
    kicker.className = 'td-note-kicker';
    kicker.textContent = 'یادآوری از یادداشت‌هایت';
    head.append(title, kicker);

    const note = ensureDailyNote();
    if (!note) {
      const p = document.createElement('p');
      p.className = 'td-empty';
      p.textContent = 'هنوز یادداشتی نداری؛ هر یادداشتی که بنویسی، هر روز یکی‌شان برای یادآوری اینجا می‌آید.';
      card.append(head, p);
      return card;
    }
    const live = getNote(note.id) || note;
    const rawTitle = String(live.title || '').trim();
    const rawBody = String(live.body || '').trim();
    const noteTitle = document.createElement('div');
    noteTitle.className = 'td-note-title';
    noteTitle.textContent = rawTitle || noteFirstLine(rawBody) || 'یادداشت بی‌عنوان';
    card.append(head, noteTitle);

    const meta = document.createElement('div');
    meta.className = 'td-note-meta';
    if (live.category) {
      const chip = document.createElement('span');
      chip.className = 'td-note-chip td-note-cat';
      chip.textContent = live.category;
      meta.append(chip);
    }
    for (const tag of (live.tags || [])) {
      if (!tag) continue;
      const chip = document.createElement('span');
      chip.className = 'td-note-chip';
      chip.textContent = '#' + tag;
      meta.append(chip);
    }
    if (meta.childNodes.length) card.append(meta);

    const snippet = document.createElement('p');
    snippet.className = 'td-note-body';
    snippet.textContent = rawBody
      ? (rawBody.length > 280 ? rawBody.slice(0, 280).trim() + '…' : rawBody)
      : 'این یادداشت فقط عنوان دارد.';
    card.append(snippet);

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn small primary td-note-open';
    open.textContent = 'بازکردن یادداشت';
    open.addEventListener('click', () => {
      if (onOpenNote) onOpenNote(live.id);
    });
    card.append(open);
    return card;
  }

  function tasksForBelief(beliefId) {
    const doc = getDoc();
    return Object.values(doc.tasks)
      .filter((t) => !t.deleted && t.beliefId === beliefId)
      .sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  }

  function computeStreak() {
    const days = new Set(listPracticeDays());
    const cur = new Date();
    cur.setHours(12, 0, 0, 0);
    if (!days.has(dayKeyOf(cur))) {
      cur.setDate(cur.getDate() - 1);
      if (!days.has(dayKeyOf(cur))) return 0;
    }
    let n = 0;
    while (days.has(dayKeyOf(cur))) {
      n += 1;
      cur.setDate(cur.getDate() - 1);
    }
    return n;
  }

  function renderStreak() {
    if (!streakEl) return;
    const n = computeStreak();
    streakEl.textContent = '';
    const num = document.createElement('span');
    num.className = 'td-streak-num';
    num.textContent = faNum(n);
    const label = document.createElement('span');
    label.className = 'td-streak-label';
    label.textContent = 'روز پشت‌سرهم';
    streakEl.append(num, label);
  }

  function tickTask(belief, task) {
    const todayKey = dayKeyOf(new Date());
    const goal = currentGoal();
    const weekGoal = currentWeeklyGoal();
    const beforeCount = getPracticeCount(todayKey);
    const beforeWeek = weeklyPracticeCount();
    const beforeInfo = lightsMap.get(belief.id);
    const before = beforeInfo ? beforeInfo.rank : 0;
    toggleTask(task.id);
    markPracticeDay(todayKey);
    const afterCount = getPracticeCount(todayKey);
    const afterWeek = weeklyPracticeCount();
    if (beforeCount < goal && afterCount >= goal) startGoalCheer();
    if (beforeWeek < weekGoal && afterWeek >= weekGoal) startWeekCheer();
    const afterInfo = lightsMap.get(belief.id);
    const after = afterInfo ? afterInfo.rank : 0;
    cheer = { before, after };
    if (cheerTimer) clearTimeout(cheerTimer);
    cheerTimer = setTimeout(() => {
      cheerTimer = 0;
      if (!cheer) return;
      cheer = null;
      const activeEl = document.activeElement;
      if (activeEl && bodyEl.contains(activeEl) && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT')) {
        const el = bodyEl.querySelector('.today-cheer');
        if (el) el.remove();
        return;
      }
      render();
    }, 5200);
    render();
  }

  function renderCheer() {
    if (!cheer) return;
    const box = document.createElement('div');
    box.className = 'today-cheer';
    const title = document.createElement('div');
    title.className = 'td-cheer-title';
    title.textContent = 'آفرین! کار امروز انجام شد.';
    const sub = document.createElement('div');
    sub.className = 'td-cheer-sub';
    if (cheer.after > cheer.before + 0.01) {
      sub.textContent = 'نورش بیشتر شد؛ رتبه از ' + rankNum(cheer.before) + ' به ' + rankNum(cheer.after) + ' رسید.';
    } else {
      sub.textContent = 'نورش بیشتر شد؛ رتبه‌اش حالا ' + rankLabel(cheer.after) + ' است.';
    }
    box.append(title, sub);
    bodyEl.append(box);
  }

  function startGoalCheer() {
    goalCheer = true;
    if (goalTimer) clearTimeout(goalTimer);
    goalTimer = setTimeout(() => {
      goalTimer = 0;
      goalCheer = false;
      if (!active || !bodyEl) return;
      const card = bodyEl.querySelector('.today-goal');
      if (!card) return;
      card.classList.remove('burst');
      const msg = card.querySelector('.td-day-burst');
      if (msg) msg.remove();
    }, 3200);
  }

  function startWeekCheer() {
    weekCheer = true;
    if (weekTimer) clearTimeout(weekTimer);
    weekTimer = setTimeout(() => {
      weekTimer = 0;
      weekCheer = false;
      if (!active || !bodyEl) return;
      const card = bodyEl.querySelector('.today-goal');
      if (!card) return;
      card.classList.remove('week-burst');
      const msg = card.querySelector('.td-week-burst');
      if (msg) msg.remove();
    }, 3200);
  }

  function renderGoalCard() {
    const goal = currentGoal();
    const count = getPracticeCount(dayKeyOf(new Date()));
    const reached = count >= goal;
    const weekGoal = currentWeeklyGoal();
    const weekCount = weeklyPracticeCount();
    const weekReached = weekCount >= weekGoal;
    const card = document.createElement('div');
    card.className = 'today-goal' + (reached ? ' reached' : '') + (goalCheer ? ' burst' : '') +
      (weekCheer ? ' week-burst' : '');
    const head = document.createElement('div');
    head.className = 'td-goal-head';
    const label = document.createElement('span');
    label.className = 'td-goal-label';
    label.textContent = 'هدف امروز';
    const text = document.createElement('span');
    text.className = 'td-goal-text';
    text.textContent = 'امروز ' + faNum(count) + ' از ' + faNum(goal) + ' کار';
    head.append(label, text);
    const track = document.createElement('div');
    track.className = 'td-goal-track';
    const fill = document.createElement('span');
    fill.className = 'td-goal-fill';
    fill.style.width = Math.min(100, Math.max(0, Math.round((count / goal) * 100))) + '%';
    track.append(fill);

    const weekWrap = document.createElement('div');
    weekWrap.className = 'td-goal-week' + (weekReached ? ' reached' : '');
    const weekHead = document.createElement('div');
    weekHead.className = 'td-goal-head';
    const weekLabel = document.createElement('span');
    weekLabel.className = 'td-goal-label';
    weekLabel.textContent = 'هدف هفتگی';
    const weekText = document.createElement('span');
    weekText.className = 'td-goal-text';
    weekText.textContent = 'این هفته ' + faNum(weekCount) + ' از ' + faNum(weekGoal) + ' روز';
    weekHead.append(weekLabel, weekText);
    const weekTrack = document.createElement('div');
    weekTrack.className = 'td-goal-track';
    const weekFill = document.createElement('span');
    weekFill.className = 'td-goal-fill';
    weekFill.style.width = Math.min(100, Math.max(0, Math.round((weekCount / weekGoal) * 100))) + '%';
    weekTrack.append(weekFill);
    weekWrap.append(weekHead, weekTrack);
    if (weekCheer) {
      const weekMsg = document.createElement('div');
      weekMsg.className = 'td-goal-burst td-week-burst';
      weekMsg.textContent = 'به هدف هفتگی رسیدی!';
      weekWrap.append(weekMsg);
    }

    card.append(head, track);
    if (goalCheer) {
      const msg = document.createElement('div');
      msg.className = 'td-goal-burst td-day-burst';
      msg.textContent = 'به هدف امروز رسیدی!';
      card.append(msg);
    }
    card.append(weekWrap);
    bodyEl.append(card);
  }

  function addReasonFor(belief, text) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    const pos = nextReasonPosition(belief.id, null);
    const rec = addReason(belief.id, null, clean, pos.x, pos.y);
    if (!rec) return false;
    const info = lightsMap.get(belief.id);
    const rank = info ? info.rank : 0;
    if (onToast) onToast('دلیل ثبت شد؛ نور «' + (belief.text || '').slice(0, 26) + '» بیشتر شد (' + rankLabel(rank) + ')');
    return true;
  }

  function renderSuggestedActions(belief) {
    const actions = document.createElement('div');
    actions.className = 'td-belief-actions';
    const reasonsBtn = document.createElement('button');
    reasonsBtn.type = 'button';
    reasonsBtn.className = 'btn small';
    reasonsBtn.textContent = 'همهٔ دلیل‌ها';
    reasonsBtn.addEventListener('click', () => {
      if (onOpenReasons) onOpenReasons(belief.id);
    });
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn small';
    addBtn.textContent = addSuggestedOpen ? 'بستن فرم دلیل' : 'افزودن دلیل';
    addBtn.setAttribute('aria-expanded', addSuggestedOpen ? 'true' : 'false');
    addBtn.addEventListener('click', () => {
      addSuggestedOpen = !addSuggestedOpen;
      if (!addSuggestedOpen) addSuggestedDraft = '';
      render();
    });
    const worldBtn = document.createElement('button');
    worldBtn.type = 'button';
    worldBtn.className = 'btn small primary';
    worldBtn.textContent = 'دنیای عمل';
    worldBtn.addEventListener('click', () => {
      if (onOpenBelief) onOpenBelief(belief.id);
    });
    actions.append(reasonsBtn, addBtn, worldBtn);
    return actions;
  }

  function renderSuggestedAddForm(belief) {
    const form = document.createElement('form');
    form.className = 'td-inline-form';
    const ta = document.createElement('textarea');
    ta.className = 'td-inline-input';
    ta.rows = 2;
    ta.placeholder = 'دلیل تازه برای این باور…';
    ta.setAttribute('aria-label', 'دلیل تازه برای باور پیشنهادی');
    ta.value = addSuggestedDraft;
    ta.addEventListener('input', () => { addSuggestedDraft = ta.value; });
    const row = document.createElement('div');
    row.className = 'td-inline-actions';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'btn primary small';
    save.textContent = 'ثبت دلیل';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn small';
    cancel.textContent = 'انصراف';
    cancel.addEventListener('click', () => {
      addSuggestedOpen = false;
      addSuggestedDraft = '';
      render();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!addReasonFor(belief, ta.value)) { try { ta.focus(); } catch (err) { /* ignore */ } return; }
      addSuggestedOpen = false;
      addSuggestedDraft = '';
      render();
    });
    row.append(save, cancel);
    form.append(ta, row);
    requestAnimationFrame(() => { try { ta.focus({ preventScroll: true }); } catch (err) { /* ignore */ } });
    return form;
  }

  function renderAnyReason(all) {
    const choices = filteredBeliefs(all);
    if (!choices.length) return null;
    if (!anyBeliefId || !choices.some((b) => b.id === anyBeliefId)) {
      anyBeliefId = choices[0].id;
    }
    const card = document.createElement('section');
    card.className = 'today-any-reason';
    const head = document.createElement('div');
    head.className = 'td-card-head';
    head.textContent = 'افزودن دلیل به هر باور';
    const hint = document.createElement('p');
    hint.className = 'td-any-hint';
    hint.textContent = activeTag
      ? 'صافی برچسب فقط این فهرست را محدود می‌کند؛ باور پیشنهادی امروز ثابت می‌ماند.'
      : 'هر باوری را انتخاب کن و دلیل تازه‌اش را همان‌جا بنویس.';

    const select = document.createElement('select');
    select.className = 'td-select';
    select.setAttribute('aria-label', 'انتخاب باور برای افزودن دلیل');
    for (const b of choices) {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.text || 'بی‌نام';
      if (b.id === anyBeliefId) opt.selected = true;
      select.append(opt);
    }
    select.addEventListener('change', () => { anyBeliefId = select.value; });

    const form = document.createElement('form');
    form.className = 'td-inline-form td-any-form';
    const ta = document.createElement('textarea');
    ta.className = 'td-inline-input';
    ta.rows = 2;
    ta.placeholder = 'چرا؟ چه چیزی این را ثابت می‌کند؟';
    ta.setAttribute('aria-label', 'دلیل تازه');
    ta.value = anyReasonDraft;
    ta.addEventListener('input', () => { anyReasonDraft = ta.value; });
    const row = document.createElement('div');
    row.className = 'td-inline-actions';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'btn primary small';
    save.textContent = 'ثبت دلیل';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const belief = getBelief(anyBeliefId);
      if (!belief) return;
      if (!addReasonFor(belief, ta.value)) { try { ta.focus(); } catch (err) { /* ignore */ } return; }
      anyReasonDraft = '';
      render();
    });
    row.append(save);
    form.append(ta, row);
    card.append(head, hint, select, form);
    return card;
  }

  function render() {
    if (!active || !bodyEl) return;
    renderStreak();
    const dayKey = dayKeyOf(new Date());
    if (draftDay !== dayKey) {
      draftDay = dayKey;
      inspireDraft = '';
      addSuggestedOpen = false;
      addSuggestedDraft = '';
      anyReasonDraft = '';
    }
    bodyEl.textContent = '';
    renderGoalCard();
    bodyEl.append(createMoodCard({ onChange: () => { if (active) render(); } }));
    bodyEl.append(renderDailyNote());

    const all = sortedBeliefs();
    if (!all.length) {
      bodyEl.style.removeProperty('--td-col');
      const p = document.createElement('p');
      p.className = 'td-empty today-empty';
      p.textContent = 'هنوز باوری نساخته‌ای؛ از زبانهٔ «باورها» اولین باورت را بساز.';
      bodyEl.append(p);
      return;
    }

    // colour tag filter (filters the «add reason to any belief» choices)
    const availableTags = listBeliefTags();
    if (availableTags.length) {
      const filters = document.createElement('div');
      filters.className = 'today-filters';
      filters.setAttribute('role', 'group');
      filters.setAttribute('aria-label', 'صافی برچسب‌ها');
      const allChip = document.createElement('button');
      allChip.type = 'button';
      allChip.className = 'today-filter' + (!activeTag ? ' active' : '');
      allChip.textContent = 'همه';
      allChip.setAttribute('aria-pressed', !activeTag ? 'true' : 'false');
      allChip.addEventListener('click', () => {
        if (activeTag) { activeTag = ''; render(); }
      });
      filters.append(allChip);
      for (const tag of availableTags) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'today-filter' + (activeTag === tag.name ? ' active' : '');
        chip.setAttribute('aria-pressed', activeTag === tag.name ? 'true' : 'false');
        const dot = document.createElement('span');
        dot.className = 'today-filter-dot';
        dot.style.background = tag.color;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = tag.name;
        chip.append(dot, nameSpan);
        if (activeTag === tag.name) {
          chip.style.borderColor = hexRgba(tag.color, 0.7);
          chip.style.background = hexRgba(tag.color, 0.16);
        }
        chip.addEventListener('click', () => {
          activeTag = activeTag === tag.name ? '' : tag.name;
          render();
        });
        filters.append(chip);
      }
      bodyEl.append(filters);
    }

    const belief = ensureSuggestion(all);
    const info = lightsMap.get(belief.id);
    const rank = info ? info.rank : 0;
    const col = rankColor(rank);
    bodyEl.style.setProperty('--td-col', `${col[0]}, ${col[1]}, ${col[2]}`);

    // the fixed suggested belief with its colour, rank and actions
    const beliefCard = document.createElement('div');
    beliefCard.className = 'today-belief';
    const label = document.createElement('div');
    label.className = 'td-belief-label';
    label.textContent = 'باور پیشنهادی امروز';
    const text = document.createElement('div');
    text.className = 'td-belief-text';
    text.textContent = belief.text || '';
    const rankChip = document.createElement('span');
    rankChip.className = 'rank-chip td-rank';
    rankChip.textContent = rankLabel(rank);
    rankChip.style.color = rgbCss(col);
    rankChip.style.borderColor = rgbaCss(col, 0.45);
    beliefCard.append(label, text, rankChip);
    if (Array.isArray(belief.tags) && belief.tags.length) {
      const tagsRow = document.createElement('div');
      tagsRow.className = 'today-tags';
      for (const tag of belief.tags) {
        if (!tag || !tag.name) continue;
        const pill = document.createElement('span');
        pill.className = 'today-tag';
        pill.style.borderColor = hexRgba(tag.color, 0.6);
        pill.style.background = hexRgba(tag.color, 0.16);
        const dot = document.createElement('span');
        dot.className = 'today-tag-dot';
        dot.style.background = tag.color;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = tag.name;
        pill.append(dot, nameSpan);
        tagsRow.append(pill);
      }
      if (tagsRow.childNodes.length) beliefCard.append(tagsRow);
    }
    if (hasVoice && hasVoice(belief.id)) {
      const voiceRow = document.createElement('div');
      voiceRow.className = 'td-voice-row';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'btn small td-voice-play';
      play.textContent = isVoicePlaying && isVoicePlaying(belief.id) ? 'توقف' : 'پخش پیام صوتی';
      play.addEventListener('click', () => {
        if (onToggleVoice) onToggleVoice(belief.id);
      });
      const dur = document.createElement('span');
      dur.className = 'td-voice-dur';
      dur.textContent = voiceDur(voiceDuration ? voiceDuration(belief.id) : 0);
      voiceRow.append(play, dur);
      beliefCard.append(voiceRow);
    }
    beliefCard.append(renderSuggestedActions(belief));
    if (addSuggestedOpen) beliefCard.append(renderSuggestedAddForm(belief));
    bodyEl.append(beliefCard);

    const another = document.createElement('button');
    another.type = 'button';
    another.className = 'btn small today-another';
    another.textContent = 'یک باور دیگر نشانم بده';
    another.addEventListener('click', () => {
      if (!all.length) return;
      const idx = all.findIndex((b) => b.id === suggestedId);
      const next = all[(idx < 0 ? 0 : idx + 1) % all.length];
      suggestedId = next.id;
      suggestedDay = dayKeyOf(new Date());
      writeStoredSuggestion(dayKeyOf(new Date()), next.id);
      addSuggestedOpen = false;
      addSuggestedDraft = '';
      cheer = null;
      render();
    });
    bodyEl.append(another);

    // one task to tick today
    const tasks = tasksForBelief(belief.id);
    const nextTask = tasks.find((t) => !t.done);
    const taskCard = document.createElement('div');
    taskCard.className = 'today-task';
    const taskHead = document.createElement('div');
    taskHead.className = 'td-card-head';
    taskHead.textContent = 'یک کار برای امروز';
    taskCard.append(taskHead);
    if (nextTask) {
      const row = document.createElement('div');
      row.className = 'td-task-row';
      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'td-check';
      check.setAttribute('role', 'checkbox');
      check.setAttribute('aria-checked', 'false');
      check.setAttribute('aria-label', 'انجام شد');
      const taskText = document.createElement('div');
      taskText.className = 'td-task-text';
      taskText.textContent = nextTask.text || '';
      check.addEventListener('click', () => tickTask(belief, nextTask));
      row.append(check, taskText);
      taskCard.append(row);
    } else {
      const p = document.createElement('p');
      p.className = 'td-empty';
      p.textContent = tasks.length
        ? 'همهٔ کارهای این باور را انجام داده‌ای؛ یک باور دیگر نشانم بده.'
        : 'این باور هنوز کاری ندارد؛ در میدان عملش برایش کار بنویس.';
      taskCard.append(p);
    }
    bodyEl.append(taskCard);

    renderCheer();

    // the inspiration box that becomes the belief's linked inspiration note
    const inspireCard = document.createElement('div');
    inspireCard.className = 'today-inspire';
    const inspireHead = document.createElement('div');
    inspireHead.className = 'td-card-head';
    inspireHead.textContent = 'جعبهٔ الهام';
    const input = document.createElement('textarea');
    input.className = 'td-inspire-input';
    input.rows = 3;
    input.placeholder = 'هر چه امروز در این باره در دلت آمد…';
    input.value = inspireDraft;
    input.addEventListener('input', () => { inspireDraft = input.value; });
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn primary small';
    save.textContent = 'تبدیل به یادداشت امروز';
    save.addEventListener('click', () => {
      const body = (input.value || '').trim();
      if (!body) {
        if (onToast) onToast('اول چیزی در جعبهٔ الهام بنویس');
        try { input.focus(); } catch (err) { /* ignore */ }
        return;
      }
      const current = getBelief(belief.id);
      if (!current) return;
      const note = syncInspirationNote(current.id, body);
      if (!note) return;
      inspireDraft = '';
      input.value = '';
      if (onToast) onToast('در یادداشت‌های الهام ذخیره شد');
    });
    inspireCard.append(inspireHead, input, save);
    bodyEl.append(inspireCard);

    const anyCard = renderAnyReason(all);
    if (anyCard) bodyEl.append(anyCard);
  }

  return {
    setLights(map) {
      lightsMap = map || new Map();
    },
    activate() {
      active = true;
      root.classList.remove('hidden');
      root.setAttribute('aria-hidden', 'false');
      root.scrollTop = 0;
      resetDailyTasks();
      render();
    },
    deactivate() {
      active = false;
      root.classList.add('hidden');
      root.setAttribute('aria-hidden', 'true');
      cheer = null;
      if (cheerTimer) {
        clearTimeout(cheerTimer);
        cheerTimer = 0;
      }
      goalCheer = false;
      if (goalTimer) {
        clearTimeout(goalTimer);
        goalTimer = 0;
      }
      weekCheer = false;
      if (weekTimer) {
        clearTimeout(weekTimer);
        weekTimer = 0;
      }
    },
    refresh() {
      if (!active) return;
      render();
    },
  };
}
