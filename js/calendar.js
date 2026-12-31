// Belief Light — the «تقویم تمرین» page: a Jalali calendar of recent months
// with each practised day coloured from the theme spectrum by how many tasks
// were ticked that day, plus the practice streak and best period.

import { faNum, rankColor, listPracticeLog } from './store.js';
import { J_MONTHS, toJalali, fromJalali, dateToJalaliParts } from './jalali.js';

const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const MONTHS_TO_SHOW = 6;
const LEVEL_RANKS = [2.4, 4.8, 7.2, 10];
const LEVEL_ALPHA = [0.28, 0.44, 0.6, 0.78];

function dayKeyOf(d) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function parseDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (!y || !mo || !d) return null;
  return { y, mo, d };
}

function utcDayNum(y, mo, d) {
  return Math.round(Date.UTC(y, mo - 1, d) / 86400000);
}

function levelFor(count) {
  if (count >= 5) return 4;
  if (count >= 3) return 3;
  if (count >= 2) return 2;
  return 1;
}

function monthDays(jy, jm) {
  const out = [];
  for (let jd = 1; jd <= 31; jd++) {
    const g = fromJalali(jy, jm, jd);
    if (!g) break;
    const back = toJalali(g.gy, g.gm, g.gd);
    if (!back || back.jy !== jy || back.jm !== jm || back.jd !== jd) break;
    const date = new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0, 0);
    out.push({
      jd,
      dayKey: dayKeyOf(date),
      col: (date.getDay() + 1) % 7,
      dayNum: utcDayNum(date.getFullYear(), date.getMonth() + 1, date.getDate()),
    });
  }
  return out;
}

function previousMonth(jy, jm) {
  return jm === 1 ? { jy: jy - 1, jm: 12 } : { jy, jm: jm - 1 };
}

function computeStreaks(dayNums) {
  const sorted = [...dayNums].sort((a, b) => a - b);
  const now = new Date();
  const todayNum = utcDayNum(now.getFullYear(), now.getMonth() + 1, now.getDate());
  let current = 0;
  let cursor = todayNum;
  if (!dayNums.has(cursor)) cursor -= 1;
  while (dayNums.has(cursor)) {
    current += 1;
    cursor -= 1;
  }
  let best = 0, run = 0, prev = null;
  for (const n of sorted) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = n;
  }
  return { current, best, total: sorted.length };
}

export function createCalendar({ onBack, getDailyGoal, getWeeklyGoal } = {}) {
  const root = document.getElementById('calendar');
  const monthsEl = document.getElementById('calendar-months');
  const statDays = document.getElementById('cal-stat-days');
  const statStreak = document.getElementById('cal-stat-streak');
  const statBest = document.getElementById('cal-stat-best');
  const backBtn = document.getElementById('calendar-back');

  let active = false;

  function currentGoal() {
    const raw = getDailyGoal ? Number(getDailyGoal()) : 3;
    return Math.max(1, Math.min(20, Math.round(Number.isFinite(raw) ? raw : 3)));
  }

  function currentWeeklyGoal() {
    const raw = getWeeklyGoal ? Number(getWeeklyGoal()) : 5;
    return Math.max(1, Math.min(7, Math.round(Number.isFinite(raw) ? raw : 5)));
  }

  function buildMonth(jy, jm, byDay, todayKey, todayNum, goal, weekCounts, weeklyGoal) {
    const card = document.createElement('div');
    card.className = 'cal-month';

    const head = document.createElement('div');
    head.className = 'cal-month-head';
    const name = document.createElement('span');
    name.className = 'cal-month-name';
    name.textContent = (J_MONTHS[jm - 1] || '') + ' ' + faNum(jy);
    head.append(name);
    card.append(head);

    const week = document.createElement('div');
    week.className = 'cal-weekdays';
    week.setAttribute('aria-hidden', 'true');
    for (const w of WEEKDAYS) {
      const cell = document.createElement('span');
      cell.className = 'cal-weekday';
      cell.textContent = w;
      week.append(cell);
    }
    card.append(week);

    const grid = document.createElement('div');
    grid.className = 'cal-grid';
    const days = monthDays(jy, jm);
    if (days.length) {
      for (let i = 0; i < days[0].col; i++) {
        const blank = document.createElement('span');
        blank.className = 'cal-blank';
        blank.setAttribute('aria-hidden', 'true');
        grid.append(blank);
      }
    }
    const flaggedWeeks = new Set();
    for (const d of days) {
      const cell = document.createElement('span');
      cell.className = 'cal-day';
      cell.textContent = faNum(d.jd);
      const label = faNum(d.jd) + ' ' + (J_MONTHS[jm - 1] || '') + ' ' + faNum(jy);
      const weekStart = d.dayNum - d.col;
      const weekReached = (weekCounts.get(weekStart) || 0) >= weeklyGoal;
      const weekSuffix = weekReached ? ' — هفتهٔ هدف' : '';
      if (weekReached) {
        cell.classList.add('week-goal');
        if (!flaggedWeeks.has(weekStart)) {
          flaggedWeeks.add(weekStart);
          cell.classList.add('week-flag');
        }
      }
      if (byDay.has(d.dayKey)) {
        const count = byDay.get(d.dayKey) || 0;
        const level = levelFor(count);
        const reachedGoal = count >= goal;
        const col = rankColor(LEVEL_RANKS[level - 1]);
        cell.classList.add('practiced', 'lv' + level);
        if (reachedGoal) cell.classList.add('goal');
        cell.style.setProperty('--cal-rgb', col[0] + ', ' + col[1] + ', ' + col[2]);
        cell.style.setProperty('--cal-alpha', String(LEVEL_ALPHA[level - 1]));
        let tip = count > 0 ? label + ' — ' + faNum(count) + ' کار' : label + ' — تمرین شده';
        if (reachedGoal) tip += ' — به هدف رسید';
        tip += weekSuffix;
        cell.title = tip;
        cell.setAttribute('aria-label', tip);
      } else {
        if (d.dayNum > todayNum) cell.classList.add('future');
        const tip = label + weekSuffix;
        cell.title = tip;
        cell.setAttribute('aria-label', tip);
      }
      if (d.dayKey === todayKey) cell.classList.add('today');
      grid.append(cell);
    }
    card.append(grid);
    return card;
  }

  function render() {
    if (!active || !monthsEl) return;
    const byDay = new Map();
    const dayNums = new Set();
    for (const item of listPracticeLog()) {
      const p = parseDayKey(item.day);
      if (!p) continue;
      byDay.set(item.day, Math.max(0, Number(item.count) || 0));
      dayNums.add(utcDayNum(p.y, p.mo, p.d));
    }

    const now = new Date();
    const todayKey = dayKeyOf(now);
    const todayNum = utcDayNum(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const parts = dateToJalaliParts(now);
    let cursorY = parts ? parts.jy : 1400;
    let cursorM = parts ? parts.jm : 1;

    monthsEl.textContent = '';
    const goal = currentGoal();
    const weeklyGoal = currentWeeklyGoal();
    const weekCounts = new Map();
    for (const num of dayNums) {
      const col = (new Date(num * 86400000).getUTCDay() + 1) % 7;
      const weekStart = num - col;
      weekCounts.set(weekStart, (weekCounts.get(weekStart) || 0) + 1);
    }
    for (let i = 0; i < MONTHS_TO_SHOW; i++) {
      monthsEl.append(buildMonth(cursorY, cursorM, byDay, todayKey, todayNum, goal, weekCounts, weeklyGoal));
      const prev = previousMonth(cursorY, cursorM);
      cursorY = prev.jy;
      cursorM = prev.jm;
    }

    const streaks = computeStreaks(dayNums);
    if (statDays) statDays.textContent = faNum(streaks.total);
    if (statStreak) statStreak.textContent = faNum(streaks.current);
    if (statBest) statBest.textContent = faNum(streaks.best);
  }

  if (backBtn) {
    backBtn.addEventListener('click', () => {
      if (onBack) onBack();
    });
  }

  return {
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
