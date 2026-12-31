// Belief Light — the «امروز» page: one suggested belief, one action for today,
// an inspiration box that becomes today's note, and the practice streak.

import {
  getDoc, listBeliefs, toggleTask, rankLabel, rankColor, faNum,
  addNote, setNoteBody, setNoteCategory, listPracticeDays, markPracticeDay, resetDailyTasks,
  listBeliefTags, beliefHasTag, getPracticeCount,
} from './store.js';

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
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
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

export function createToday({
  onToast, onToggleVoice, hasVoice, isVoicePlaying, voiceDuration, getDailyGoal, getWeeklyGoal,
} = {}) {
  const root = document.getElementById('today');
  const bodyEl = document.getElementById('today-body');
  const streakEl = document.getElementById('today-streak');

  let lightsMap = new Map();
  let active = false;
  let suggestionIndex = -1;
  let cheer = null;
  let cheerTimer = 0;
  let goalCheer = false;
  let goalTimer = 0;
  let weekCheer = false;
  let weekTimer = 0;
  let inspireDraft = '';
  let draftDay = '';
  let activeTag = '';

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

  function visibleBeliefs() {
    const all = sortedBeliefs();
    const tags = listBeliefTags();
    if (activeTag && !tags.some((t) => t.name === activeTag)) activeTag = '';
    const list = activeTag ? all.filter((b) => beliefHasTag(b, activeTag)) : all;
    return list.length ? list : all;
  }

  function sortedBeliefs() {
    return listBeliefs().slice().sort((a, b) =>
      ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  }

  function ensureSuggestion(count) {
    if (suggestionIndex >= 0 && suggestionIndex < count) return;
    const key = dayKeyOf(new Date());
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
    suggestionIndex = Math.abs(h) % count;
  }

  function tasksForBelief(beliefId) {
    const doc = getDoc();
    return Object.values(doc.tasks)
      .filter((t) => !t.deleted && t.beliefId === beliefId)
      .sort((a, b) => {
        const repeatDiff = (b.daily ? 1 : 0) - (a.daily ? 1 : 0);
        if (repeatDiff) return repeatDiff;
        return ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id));
      });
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
      const active = document.activeElement;
      if (active && bodyEl.contains(active) && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) {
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

  function render() {
    if (!active || !bodyEl) return;
    renderStreak();
    const dayKey = dayKeyOf(new Date());
    if (draftDay !== dayKey) {
      draftDay = dayKey;
      inspireDraft = '';
    }
    bodyEl.textContent = '';
    renderGoalCard();

    const beliefs = visibleBeliefs();
    if (!beliefs.length) {
      bodyEl.style.removeProperty('--td-col');
      const p = document.createElement('p');
      p.className = 'td-empty today-empty';
      p.textContent = 'هنوز باوری نساخته‌ای؛ از زبانهٔ «باورها» اولین باورت را بساز.';
      bodyEl.append(p);
      return;
    }

    // colour tag filter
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
        if (activeTag) {
          activeTag = '';
          suggestionIndex = -1;
          cheer = null;
          render();
        }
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
          suggestionIndex = -1;
          cheer = null;
          render();
        });
        filters.append(chip);
      }
      bodyEl.append(filters);
    }

    ensureSuggestion(beliefs.length);
    if (suggestionIndex < 0 || suggestionIndex >= beliefs.length) suggestionIndex = 0;
    const belief = beliefs[suggestionIndex];
    const info = lightsMap.get(belief.id);
    const rank = info ? info.rank : 0;
    const col = rankColor(rank);
    bodyEl.style.setProperty('--td-col', `${col[0]}, ${col[1]}, ${col[2]}`);

    // the suggested belief with its colour and rank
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
    bodyEl.append(beliefCard);

    const another = document.createElement('button');
    another.type = 'button';
    another.className = 'btn small today-another';
    another.textContent = 'یک باور دیگر نشانم بده';
    another.addEventListener('click', () => {
      const list = visibleBeliefs();
      if (!list.length) return;
      suggestionIndex = ((suggestionIndex < 0 ? 0 : suggestionIndex) + 1) % list.length;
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
    if (nextTask && nextTask.daily) {
      const mark = document.createElement('span');
      mark.className = 'td-repeat-mark';
      mark.textContent = 'تکرار روزانه';
      taskHead.append(mark);
    }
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

    // the inspiration box that becomes today's note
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
      const note = addNote();
      if (!note) return;
      setNoteBody(note.id, body);
      setNoteCategory(note.id, 'الهام');
      inspireDraft = '';
      input.value = '';
      if (onToast) onToast('به یادداشت‌های امروز اضافه شد');
    });
    inspireCard.append(inspireHead, input, save);
    bodyEl.append(inspireCard);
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
