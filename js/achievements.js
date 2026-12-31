// Belief Light — the «دستاوردها» page: badges unlocked automatically from the
// beliefs, reasons, tasks, practice days, rank history and notes already saved.

import {
  getDoc, listPracticeDays, listRankHistory, faNum, rankColor,
} from './store.js';
import { J_MONTHS, dateToJalaliParts } from './jalali.js';

function dateText(ms) {
  const p = dateToJalaliParts(new Date(Number(ms) || 0));
  if (!p) return '';
  return faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '') + ' ' + faNum(p.jy);
}

function svg(paths) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
}

const ICONS = {
  sparkles: svg('<path d="M12 3l1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7z"></path><path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"></path>'),
  branch: svg('<circle cx="6" cy="6" r="2.2"></circle><circle cx="6" cy="18" r="2.2"></circle><circle cx="18" cy="12" r="2.2"></circle><path d="M8.2 6h3.3a2 2 0 0 1 2 2v2M8.2 18h3.3a2 2 0 0 0 2-2v-2"></path>'),
  check: svg('<circle cx="12" cy="12" r="8.5"></circle><path d="M8 12.5l2.7 2.7L16.5 9"></path>'),
  flame: svg('<path d="M12 3c3 3.5 5.5 6 5.5 9.5a5.5 5.5 0 0 1-11 0C6.5 9.5 8.2 7.5 10 5.5c.2 2 .8 3.2 2 4.2.2-2.3.2-4.4 0-6.7z"></path>'),
  crown: svg('<path d="M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4L20 17z"></path><path d="M5 20h14"></path>'),
  checklist: svg('<path d="M5 7l1.6 1.6L9.5 5.5M5 13l1.6 1.6 2.9-3.1M5 19l1.6 1.6 2.9-3.1M13 7h6M13 13h6M13 19h6"></path>'),
  medal: svg('<circle cx="12" cy="9" r="5"></circle><path d="M9 13l-2 7 5-2.5L17 20l-2-7"></path>'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"></path><path d="M8 6H5a2 2 0 0 0 2 3h1M16 6h3a2 2 0 0 1-2 3h-1M12 13v4M8.5 20h7M10 17h4"></path>'),
  calendar: svg('<rect x="4" y="5.5" width="16" height="14" rx="2.5"></rect><path d="M8 3.5v4M16 3.5v4M4 10h16M9 15l2 2 4-4"></path>'),
  note: svg('<path d="M6 4h9l4 4v12H6z"></path><path d="M15 4v4h4M9 12h6M9 16h4"></path>'),
};

const LOCK_ICON = svg('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"></rect><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"></path>');

function practiceMilestones() {
  const days = new Map();
  for (const day of listPracticeDays()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    if (!m) continue;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const num = Math.round(Date.UTC(y, mo - 1, d) / 86400000);
    if (!Number.isFinite(num)) continue;
    if (!days.has(num)) days.set(num, { y, mo, d });
  }
  const nums = [...days.keys()].sort((a, b) => a - b);
  const out = {};
  let run = 0, prev = null;
  for (const n of nums) {
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    prev = n;
    const info = days.get(n);
    const ms = new Date(info.y, info.mo - 1, info.d, 12, 0, 0).getTime();
    if (run >= 3 && !out[3]) out[3] = ms;
    if (run >= 7 && !out[7]) out[7] = ms;
    if (run >= 30 && !out[30]) out[30] = ms;
  }
  return out;
}

function collectBadges() {
  const doc = getDoc();
  const beliefs = Object.values(doc.beliefs)
    .filter((b) => !b.deleted)
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  const firstBeliefMs = beliefs.length ? (Number(beliefs[0].createdAt) || 0) : 0;

  const reasons = Object.values(doc.reasons)
    .filter((r) => !r.deleted)
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  const firstReasonMs = reasons.length ? (Number(reasons[0].createdAt) || 0) : 0;

  const doneTasks = Object.values(doc.tasks)
    .filter((t) => !t.deleted && t.done)
    .sort((a, b) => ((Number(a.updatedAt) || Number(a.createdAt) || 0) -
      (Number(b.updatedAt) || Number(b.createdAt) || 0)));
  const taskMs = (n) => {
    if (doneTasks.length < n) return 0;
    const t = doneTasks[n - 1];
    return (Number(t.updatedAt) || Number(t.createdAt) || 0);
  };

  const notes = Object.values(doc.notes)
    .filter((n) => !n.deleted)
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  const firstNoteMs = notes.length ? (Number(notes[0].createdAt) || 0) : 0;
  const reviewNote = notes.find((n) => String(n.title || '').indexOf('بازبینی هفته') === 0);
  const weeklyReviewMs = reviewNote ? (Number(reviewNote.createdAt) || 0) : 0;

  const streaks = practiceMilestones();
  let tenMs = 0;
  for (const p of listRankHistory()) {
    const ten = (p.ten === undefined || p.ten === null)
      ? (Number(p.avg) >= 9.5 ? 1 : 0)
      : (Number(p.ten) || 0);
    if (ten > 0) {
      tenMs = Number(p.t) || 0;
      break;
    }
  }

  return [
    {
      id: 'first-belief', title: 'اولین باور', icon: ICONS.sparkles, rank: 2,
      desc: 'نخستین جملهٔ باور را در بوم نوشتی.',
      unlocked: beliefs.length > 0, dateMs: firstBeliefMs,
    },
    {
      id: 'first-reason', title: 'اولین دلیل', icon: ICONS.branch, rank: 4.5,
      desc: 'نخستین دلیل را به یکی از باورهایت وصل کردی.',
      unlocked: reasons.length > 0, dateMs: firstReasonMs,
    },
    {
      id: 'first-task', title: 'اولین کار انجام‌شده', icon: ICONS.check, rank: 6,
      desc: 'نخستین کار میدان عمل را تیک زدی.',
      unlocked: doneTasks.length > 0, dateMs: taskMs(1),
    },
    {
      id: 'streak-3', title: 'سه روز پشت‌سرهم', icon: ICONS.flame, rank: 7,
      desc: 'سه روز پیوسته تمرین کردی.',
      unlocked: !!streaks[3], dateMs: streaks[3] || 0,
    },
    {
      id: 'streak-7', title: 'هفت روز پشت‌سرهم', icon: ICONS.flame, rank: 8,
      desc: 'یک هفتهٔ کامل بی‌وقفه تمرین کردی.',
      unlocked: !!streaks[7], dateMs: streaks[7] || 0,
    },
    {
      id: 'streak-30', title: 'سی روز پشت‌سرهم', icon: ICONS.flame, rank: 9,
      desc: 'سی روز پیوسته تمرین کردی.',
      unlocked: !!streaks[30], dateMs: streaks[30] || 0,
    },
    {
      id: 'belief-ten', title: 'باور ۱۰ از ۱۰', icon: ICONS.crown, rank: 10,
      desc: 'نخستین باور به روشنایی کامل رسید.',
      unlocked: tenMs > 0, dateMs: tenMs,
    },
    {
      id: 'tasks-3', title: 'سه کار انجام‌شده', icon: ICONS.checklist, rank: 3.5,
      desc: 'سه کار را در میدان عمل انجام دادی.',
      unlocked: doneTasks.length >= 3, dateMs: taskMs(3),
    },
    {
      id: 'tasks-10', title: 'ده کار انجام‌شده', icon: ICONS.medal, rank: 5.5,
      desc: 'ده کار را تیک زدی و پیش رفتی.',
      unlocked: doneTasks.length >= 10, dateMs: taskMs(10),
    },
    {
      id: 'tasks-50', title: 'پنجاه کار انجام‌شده', icon: ICONS.trophy, rank: 7.5,
      desc: 'پنجاه کار انجام شد؛ نوری روی نوری.',
      unlocked: doneTasks.length >= 50, dateMs: taskMs(50),
    },
    {
      id: 'weekly-review', title: 'اولین بازبینی هفته', icon: ICONS.calendar, rank: 6.5,
      desc: 'نخستین بازبینی هفته را نوشتی و ذخیره کردی.',
      unlocked: !!reviewNote, dateMs: weeklyReviewMs,
    },
    {
      id: 'first-note', title: 'اولین یادداشت', icon: ICONS.note, rank: 4,
      desc: 'نخستین یادداشتت را در صفحهٔ یادداشت‌ها نوشتی.',
      unlocked: notes.length > 0, dateMs: firstNoteMs,
    },
  ];
}

export function createAchievements({ onBack } = {}) {
  const root = document.getElementById('achievements');
  const gridEl = document.getElementById('ach-grid');
  const countEl = document.getElementById('ach-count');
  const backBtn = document.getElementById('achievements-back');

  let active = false;

  function render() {
    if (!active || !gridEl) return;
    const badges = collectBadges();
    const unlockedCount = badges.filter((b) => b.unlocked).length;
    if (countEl) {
      countEl.textContent = faNum(unlockedCount) + ' از ' + faNum(badges.length) + ' نشان';
    }
    gridEl.textContent = '';
    for (const b of badges) {
      const card = document.createElement('article');
      card.className = 'ach-card ' + (b.unlocked ? 'unlocked' : 'locked');
      if (b.unlocked) {
        const col = rankColor(b.rank);
        card.style.setProperty('--ach-rgb', col[0] + ', ' + col[1] + ', ' + col[2]);
      }
      const icon = document.createElement('div');
      icon.className = 'ach-icon';
      icon.innerHTML = b.icon;
      const title = document.createElement('div');
      title.className = 'ach-card-title';
      title.textContent = b.title;
      const desc = document.createElement('div');
      desc.className = 'ach-card-desc';
      desc.textContent = b.desc;
      const status = document.createElement('div');
      status.className = 'ach-card-status';
      if (b.unlocked) {
        status.textContent = 'باز شد' + (b.dateMs ? ' · ' + dateText(b.dateMs) : '');
      } else {
        const lock = document.createElement('span');
        lock.className = 'ach-lock-icon';
        lock.innerHTML = LOCK_ICON;
        const txt = document.createElement('span');
        txt.textContent = 'هنوز قفل است';
        status.append(lock, txt);
      }
      card.append(icon, title, desc, status);
      gridEl.append(card);
    }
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
