// Belief Light — wiring the canvases, toolbars, composer, reader, settings, worlds and intentions

import * as store from './store.js';
import * as sync from './sync.js';
import { createCanvasView } from './canvas.js';
import { createActionWorld } from './action.js';
import { createIntentions } from './intentions.js';
import { createNotes } from './notes.js';
import { createToday } from './today.js';
import { createProgress } from './progress.js';
import { createWeekly } from './weekly.js';
import { createFocus } from './focus.js';
import { createJourney } from './journey.js';
import { createArchive } from './archive.js';
import { createReview } from './review.js';
import { createReframe } from './reframe.js';
import { createTimeline } from './timeline.js';
import { createCalendar } from './calendar.js';
import { buildCalendarCardCanvas } from './calendarimage.js';
import { createAchievements } from './achievements.js';
import { createLock } from './lock.js';
import { createBeliefVoice } from './voicecard.js';
import { buildBookletPdf } from './booklet.js';
import { buildBookletMarkdown } from './markdown.js';
import { buildBeliefCardCanvas, shareOrDownloadImage } from './share.js';
import {
  buildTheme, THEME_ORDER, rgbToHex, defaultCustomColors,
} from './themes.js';

const $ = (id) => document.getElementById(id);

const canvasEl = $('canvas');
const toolbarEl = $('toolbar');
const composerEl = $('composer');
const composerLabel = $('composer-label');
const composerInput = $('composer-input');
const composerOk = $('composer-ok');
const composerCancel = $('composer-cancel');
const introEl = $('intro');
const linkHintEl = $('link-hint');
const settingsEl = $('settings');
const confirmEl = $('confirm');
const confirmText = $('confirm-text');
const confirmOk = $('confirm-ok');
const confirmCancel = $('confirm-cancel');
const toastEl = $('toast');
const tagPickerEl = $('tag-picker');
const readerEl = $('reader');
const readerTagEl = $('reader-tag');
const readerTextEl = $('reader-text');
const readerClose = $('reader-close');
const readerModeBtn = $('reader-mode');
const fabEl = $('btn-add-belief');
const intentRoot = $('intentions');
const notesRoot = $('notes');
const todayRoot = $('today');
const progressRoot = $('progress');
const weeklyRoot = $('weekly');
const archiveRoot = $('archive');
const reviewRoot = $('review');
const reframeRoot = $('reframe');
const timelineRoot = $('timeline');
const calendarRoot = $('calendar');
const achievementsRoot = $('achievements');
const reasonSheetEl = $('reason-sheet');
const reasonSheetTitle = $('reason-sheet-title');
const reasonSheetList = $('reason-sheet-list');
const reasonSheetClose = $('reason-sheet-close');
const prefShowFullEl = $('pref-show-full');
const prefSmoothEl = $('pref-smooth');
const curveRowEl = $('pref-curve-row');
const zoomHudEl = $('zoom-hud');
const zoomLevelEl = $('zoom-level');
const zoomSelBtn = $('zoom-selection');
const searchEl = $('search');
const searchInput = $('search-input');
const searchResultsEl = $('search-results');
const searchTagsEl = $('search-tags');
const searchCloseBtn = $('search-close');
const btnSearch = $('btn-search');
const btnUndo = $('btn-undo');
const btnRedo = $('btn-redo');
const beliefTagDialogEl = $('belief-tag-dialog');
const beliefTagListEl = $('belief-tag-list');
const beliefTagInputEl = $('belief-tag-input');
const beliefTagColorsEl = $('belief-tag-colors');
const beliefTagAddBtn = $('belief-tag-add');
const beliefTagCloseBtn = $('belief-tag-close');
const minimapEl = $('minimap');
const minimapPanelEl = $('minimap-panel');
const minimapCanvas = $('minimap-canvas');
const minimapToggleBtn = $('minimap-toggle');
const prefMinimapEl = $('pref-minimap');
const prefDailyGoalEl = $('pref-daily-goal');
const prefWeeklyGoalEl = $('pref-weekly-goal');
const lockPinInput = $('lock-pin-input');
const lockSaveBtn = $('lock-save-btn');
const lockOffBtn = $('lock-off-btn');
const lockStatusEl = $('lock-status');
const prefAutoLockEl = $('pref-auto-lock');
const themeListEl = $('theme-list');
const tcBg = $('tc-bg');
const tcPanel = $('tc-panel');
const tcInk = $('tc-ink');
const tcAccent = $('tc-accent');
const tcReason = $('tc-reason');
const tcSpecA = $('tc-spec-a');
const tcSpecB = $('tc-spec-b');
const prefAutoThemeEl = $('pref-auto-theme');
const autoDaySelect = $('auto-day-theme');
const autoNightSelect = $('auto-night-theme');
const autoModeSunBtn = $('auto-mode-sun');
const autoModeCustomBtn = $('auto-mode-custom');
const autoSunInfoEl = $('auto-sun-info');
const autoCustomTimesEl = $('auto-custom-times');
const autoDayStartEl = $('auto-day-start');
const autoNightStartEl = $('auto-night-start');
const autoThemeStateEl = $('auto-theme-state');
const viewSwitchBtns = [...document.querySelectorAll('[data-mode]')];
const todayTabBadge = $('today-tab-badge');
const todayReviewBadge = $('today-review-badge');

const PREFS_KEY = 'belief-light:prefs';
const CURVE_SCALES = [0.5, 1, 1.8, 2.6];
const AUTO_LOCK_VALUES = [0, 1, 5, 15];
const DEFAULT_GEO = { lat: 35.6892, lon: 51.389 };
let showFull = false;
let smooth = true;
let curveScale = 1;
let minimapEnabled = true;
let dailyGoal = 3;
let weeklyGoal = 5;
let lockEnabled = false;
let lockHash = '';
let autoLockMinutes = 0;
let lastActivityAt = Date.now();
let themeId = 'amber';
let customColors = null;
let autoTheme = false;
let autoDayTheme = 'paper';
let autoNightTheme = 'amber';
let autoSchedule = 'sun';
let autoDayStart = '07:00';
let autoNightStart = '19:00';
let autoGeo = null;
let appliedThemeId = '';
try {
  const raw = localStorage.getItem(PREFS_KEY);
  if (raw) {
    const p = JSON.parse(raw);
    showFull = !!p.showFull;
    smooth = p.smooth !== false;
    if (CURVE_SCALES.includes(Number(p.curve))) curveScale = Number(p.curve);
    minimapEnabled = p.minimap !== false;
    if (Number.isFinite(Number(p.dailyGoal))) dailyGoal = Math.max(1, Math.min(20, Math.round(Number(p.dailyGoal))));
    if (Number.isFinite(Number(p.weeklyGoal))) weeklyGoal = Math.max(1, Math.min(7, Math.round(Number(p.weeklyGoal))));
    lockEnabled = !!p.lockEnabled;
    if (typeof p.lockHash === 'string') lockHash = p.lockHash;
    if (!lockEnabled || !lockHash) { lockEnabled = false; lockHash = ''; }
    if (AUTO_LOCK_VALUES.includes(Number(p.autoLockMinutes))) autoLockMinutes = Number(p.autoLockMinutes);
    if (typeof p.theme === 'string' && THEME_ORDER.includes(p.theme)) themeId = p.theme;
    if (p.custom && typeof p.custom === 'object') customColors = p.custom;
    autoTheme = !!p.autoTheme;
    if (typeof p.autoDayTheme === 'string' && THEME_ORDER.includes(p.autoDayTheme)) autoDayTheme = p.autoDayTheme;
    if (typeof p.autoNightTheme === 'string' && THEME_ORDER.includes(p.autoNightTheme)) autoNightTheme = p.autoNightTheme;
    if (p.autoSchedule === 'custom') autoSchedule = 'custom';
    if (typeof p.autoDayStart === 'string' && normHM(p.autoDayStart)) autoDayStart = normHM(p.autoDayStart);
    if (typeof p.autoNightStart === 'string' && normHM(p.autoNightStart)) autoNightStart = normHM(p.autoNightStart);
    if (p.autoGeo && Number.isFinite(Number(p.autoGeo.lat)) && Number.isFinite(Number(p.autoGeo.lon))) {
      autoGeo = { lat: Number(p.autoGeo.lat), lon: Number(p.autoGeo.lon) };
    }
  }
} catch (err) { /* ignore */ }

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      showFull, smooth, curve: curveScale, minimap: minimapEnabled, dailyGoal, weeklyGoal,
      lockEnabled, lockHash, autoLockMinutes,
      theme: themeId, custom: customColors,
      autoTheme, autoDayTheme, autoNightTheme, autoSchedule,
      autoDayStart, autoNightStart, autoGeo,
    }));
  } catch (err) { /* ignore */ }
}

let themeObj = buildTheme(effectiveThemeId(), customColors);
appliedThemeId = themeObj.id;

function applyThemeVars(t) {
  const root = document.documentElement;
  root.dataset.theme = t.id;
  for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(k, v);
  store.setSpectrum(t.canvas.spectrum);
}

applyThemeVars(themeObj);

store.resetDailyTasks();
let lights = store.computeLights();
let mode = 'beliefs';
let composerState = null;
let confirmResolve = null;
let toastTimer = 0;
let readerId = null;
let tagPickerId = null;
let sheetBeliefId = null;
let beliefTagDialogId = null;
let beliefTagColor = store.BELIEF_TAG_COLORS[0];
let cvReady = false;

const actionWorld = createActionWorld();

const intentions = createIntentions({
  onOpenBelief(id) { openWorldFor(id); },
  onConfirm(message, okLabel) { return confirmDialog(message, okLabel); },
});

const notes = createNotes({
  onConfirm(message, okLabel) { return confirmDialog(message, okLabel); },
  onToast(message) { toast(message); },
});

const today = createToday({
  onToast(message) { toast(message); },
  onToggleVoice(id) { voice.togglePlay(id); },
  hasVoice(id) { return voice.hasVoice(id); },
  isVoicePlaying(id) { return voice.isPlaying(id); },
  voiceDuration(id) { return voice.durationOf(id); },
  getDailyGoal() { return dailyGoal; },
  getWeeklyGoal() { return weeklyGoal; },
});

const progress = createProgress({
  getWeeklyGoal() { return weeklyGoal; },
});

const weekly = createWeekly({
  onToast(message) { toast(message); },
});

const focus = createFocus({
  onRecordVoice(id) { voice.openRecorder(id); },
  onToggleVoice(id) { voice.togglePlay(id); },
  hasVoice(id) { return voice.hasVoice(id); },
  isVoicePlaying(id) { return voice.isPlaying(id); },
  voiceDuration(id) { return voice.durationOf(id); },
  onClose() { voice.stopPlayback(); },
});

const journey = createJourney();

const archive = createArchive({
  onToast(message) { toast(message); },
});

const review = createReview();

const reframe = createReframe({
  onToast(message) { toast(message); },
  onReplaced(id) {
    setMode('beliefs');
    cv.selectById('belief', id);
    toast('باور بازنویسی شد');
  },
  onCreated(id) {
    setMode('beliefs');
    cv.selectById('belief', id);
    cv.pulse(id);
    toast('باور تازه ساخته شد');
  },
});

const timeline = createTimeline({
  onBack(id) {
    const belief = id ? store.getBelief(id) : null;
    setMode('beliefs');
    if (belief) cv.selectById('belief', id);
  },
});

const calendar = createCalendar({
  onBack() { setMode('progress'); },
  getDailyGoal() { return dailyGoal; },
  getWeeklyGoal() { return weeklyGoal; },
});

const achievements = createAchievements({
  onBack() { setMode('progress'); },
});

const lock = createLock({
  verify(pin) { return !!(lockEnabled && lockHash && hashPin(pin) === lockHash); },
  onUnlock() { lastActivityAt = Date.now(); },
});

const voice = createBeliefVoice({
  onToast(message) { toast(message); },
  onChange() {
    cv.requestRender();
    focus.refresh();
    today.refresh();
  },
});

const cv = createCanvasView({
  canvas: canvasEl,
  store,
  hooks: {
    onSelectionChange(sel) {
      if (readerId) closeReader(false);
      if (tagPickerId) closeTagPicker();
      if (sheetBeliefId && (!sel || sel.kind !== 'belief' || sel.id !== sheetBeliefId)) closeReasonSheet();
      if (sel) showToolbar(sel);
      else hideToolbar();
    },
    onOpenBelief(id) {
      openWorldFor(id);
    },
    onOpenReasonText(id) {
      openReader(id);
    },
    onToggleTask(id) {
      store.toggleTask(id);
    },
    onPlayVoice(id) {
      voice.togglePlay(id);
    },
    hasVoice(id) {
      return voice.hasVoice(id);
    },
    isVoicePlaying(id) {
      return voice.isPlaying(id);
    },
    onToast(message) {
      toast(message);
    },
    onCreateBelief(worldPoint) {
      openComposer({
        type: 'new-belief',
        world: worldPoint,
        label: 'باور یا احساس تازه',
        placeholder: 'مثلاً: من می‌توانم…',
        submitLabel: 'بساز',
      });
    },
    onLinkModeChange(active) {
      linkHintEl.classList.toggle('hidden', !active);
      if (active) {
        hideToolbar();
      } else {
        const sel = cv.getSelection();
        if (sel) showToolbar(sel);
        else hideToolbar();
      }
    },
    onFrame() {
      positionFloating();
      updateZoomReadout();
      drawMinimap();
    },
  },
});

cvReady = true;

// ---------- toast & confirm ----------

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = 0;
    toastEl.classList.remove('show');
  }, 2800);
}

function confirmDialog(message, okLabel = 'تأیید') {
  confirmText.textContent = message;
  confirmOk.textContent = okLabel;
  confirmEl.classList.remove('hidden');
  return new Promise((resolve) => { confirmResolve = resolve; });
}

function settleConfirm(value) {
  if (!confirmResolve) return;
  const resolve = confirmResolve;
  confirmResolve = null;
  confirmEl.classList.add('hidden');
  resolve(value);
}

confirmOk.addEventListener('click', () => settleConfirm(true));
confirmCancel.addEventListener('click', () => settleConfirm(false));
confirmEl.addEventListener('click', (e) => { if (e.target === confirmEl) settleConfirm(false); });

async function askDelete(message, action) {
  hideToolbar();
  const ok = await confirmDialog(message, 'حذف');
  if (ok) {
    action();
  } else {
    const sel = cv.getSelection();
    if (sel) showToolbar(sel);
  }
}

// ---------- mode switch ----------

function setMode(next) {
  if (next !== 'beliefs' && next !== 'action' && next !== 'intention' && next !== 'notes' && next !== 'today' && next !== 'progress' && next !== 'weekly' && next !== 'archive' && next !== 'review' && next !== 'reframe' && next !== 'timeline' && next !== 'calendar' && next !== 'achievements') return;
  if (mode === next) return;

  const leavingIntention = mode === 'intention';
  const leavingNotes = mode === 'notes';
  const leavingToday = mode === 'today';
  const leavingProgress = mode === 'progress';
  const leavingWeekly = mode === 'weekly';
  const leavingArchive = mode === 'archive';
  const leavingReview = mode === 'review';
  const leavingReframe = mode === 'reframe';
  const leavingTimeline = mode === 'timeline';
  const leavingCalendar = mode === 'calendar';
  const leavingAchievements = mode === 'achievements';
  const enteringIntention = next === 'intention';
  const enteringNotes = next === 'notes';
  const enteringToday = next === 'today';
  const enteringProgress = next === 'progress';
  const enteringWeekly = next === 'weekly';
  const enteringArchive = next === 'archive';
  const enteringReview = next === 'review';
  const enteringReframe = next === 'reframe';
  const enteringTimeline = next === 'timeline';
  const enteringCalendar = next === 'calendar';
  const enteringAchievements = next === 'achievements';
  mode = next;

  syncZoomHudVisibility();

  const tabMode = (mode === 'weekly' || mode === 'calendar' || mode === 'achievements') ? 'progress' : (mode === 'review' ? 'today' : ((mode === 'reframe' || mode === 'timeline') ? 'beliefs' : mode));
  for (const b of viewSwitchBtns) {
    const on = b.dataset.mode === tabMode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }

  closeReader(false);
  closeTagPicker();
  closeBeliefTagDialog();
  closeReasonSheet();
  if (voice.isOpen()) voice.closeRecorder();
  voice.stopPlayback();
  if (composerState) closeComposer(false);

  if (leavingIntention) {
    intentions.deactivate();
    intentRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingNotes) {
    notes.deactivate();
    notesRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingToday) {
    today.deactivate();
    todayRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingProgress) {
    progress.deactivate();
    progressRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingWeekly) {
    weekly.deactivate();
    weeklyRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingArchive) {
    archive.deactivate();
    archiveRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingReview) {
    review.deactivate();
    reviewRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingReframe) {
    reframe.deactivate();
    reframeRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingTimeline) {
    timeline.deactivate();
    timelineRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingCalendar) {
    calendar.deactivate();
    calendarRoot.setAttribute('aria-hidden', 'true');
  }
  if (leavingAchievements) {
    achievements.deactivate();
    achievementsRoot.setAttribute('aria-hidden', 'true');
  }

  if (enteringToday) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    todayRoot.classList.remove('hidden');
    todayRoot.setAttribute('aria-hidden', 'false');
    today.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringProgress) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    progressRoot.classList.remove('hidden');
    progressRoot.setAttribute('aria-hidden', 'false');
    progress.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringWeekly) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    weeklyRoot.classList.remove('hidden');
    weeklyRoot.setAttribute('aria-hidden', 'false');
    weekly.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringArchive) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    archiveRoot.classList.remove('hidden');
    archiveRoot.setAttribute('aria-hidden', 'false');
    archive.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringReview) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    reviewRoot.classList.remove('hidden');
    reviewRoot.setAttribute('aria-hidden', 'false');
    review.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringReframe) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    reframeRoot.classList.remove('hidden');
    reframeRoot.setAttribute('aria-hidden', 'false');
    reframe.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringTimeline) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    timelineRoot.classList.remove('hidden');
    timelineRoot.setAttribute('aria-hidden', 'false');
    timeline.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringCalendar) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    calendarRoot.classList.remove('hidden');
    calendarRoot.setAttribute('aria-hidden', 'false');
    calendar.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringAchievements) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    achievementsRoot.classList.remove('hidden');
    achievementsRoot.setAttribute('aria-hidden', 'false');
    achievements.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringIntention) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    intentRoot.classList.remove('hidden');
    intentRoot.setAttribute('aria-hidden', 'false');
    intentions.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  if (enteringNotes) {
    hideToolbar();
    cv.clearSelection();
    fabEl.classList.add('hidden');
    notesRoot.classList.remove('hidden');
    notesRoot.setAttribute('aria-hidden', 'false');
    notes.activate();
    updateIntro();
    cv.requestRender();
    return;
  }

  fabEl.classList.remove('hidden');
  cv.setMode(next);
  canvasEl.setAttribute('aria-label', next === 'action' ? 'میدان عمل' : 'بوم باورها');
  updateIntro();
  cv.requestRender();
}

for (const b of viewSwitchBtns) {
  b.addEventListener('click', () => setMode(b.dataset.mode));
}

const viewFitBtn = $('view-fit');
const viewResetBtn = $('view-reset');

function syncZoomHudVisibility() {
  const canvasMode = mode === 'beliefs' || mode === 'action';
  if (zoomHudEl) zoomHudEl.classList.toggle('hidden', !canvasMode);
  if (minimapEl) minimapEl.classList.toggle('hidden', !canvasMode || !minimapEnabled);
}

let lastZoomShown = -1;
function updateZoomReadout() {
  if (!cvReady) return;
  if (!zoomHudEl || zoomHudEl.classList.contains('hidden')) return;
  const k = cv.getView().k;
  const pct = Math.round(k * 100);
  if (pct !== lastZoomShown) {
    lastZoomShown = pct;
    if (zoomLevelEl) zoomLevelEl.textContent = pct < 1 ? 'زیر ۱٪' : store.faNum(pct) + '٪';
  }
  if (zoomSelBtn) {
    const show = !!cv.getSelection();
    zoomSelBtn.classList.toggle('hidden', !show);
  }
}

function fitViewToBeliefs() {
  const beliefs = store.listBeliefs();
  if (!beliefs.length) { toast('هنوز باوری نساخته‌ای'); return; }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const b of beliefs) {
    if (b.x < minX) minX = b.x;
    if (b.x > maxX) maxX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.y > maxY) maxY = b.y;
  }
  const spanX = Math.max(360, maxX - minX + 360);
  const spanY = Math.max(360, maxY - minY + 360);
  const W = window.innerWidth;
  const Hh = window.innerHeight;
  const k = Math.min(1, Math.max(0.03, Math.min((W - 32) / spanX, (Hh - 180) / spanY)));
  cv.flyTo({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, k });
  toast('همهٔ باورها در صفحه جا شد');
}

if (viewFitBtn) viewFitBtn.addEventListener('click', fitViewToBeliefs);
if (viewResetBtn) {
  viewResetBtn.addEventListener('click', () => {
    cv.zoomTo(1);
    toast('زوم ۱۰۰٪ شد');
  });
}

const zoomInBtn = $('zoom-in');
const zoomOutBtn = $('zoom-out');
const zoomFitBtn = $('zoom-fit');
if (zoomInBtn) zoomInBtn.addEventListener('click', (e) => { e.currentTarget.blur(); cv.zoomStep(1.3); });
if (zoomOutBtn) zoomOutBtn.addEventListener('click', (e) => { e.currentTarget.blur(); cv.zoomStep(1 / 1.3); });
if (zoomFitBtn) zoomFitBtn.addEventListener('click', (e) => { e.currentTarget.blur(); fitViewToBeliefs(); });
if (zoomLevelEl) {
  zoomLevelEl.addEventListener('click', (e) => {
    e.currentTarget.blur();
    cv.zoomTo(1);
  });
}
if (zoomSelBtn) {
  zoomSelBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (!cv.zoomToSelection()) toast('چیزی انتخاب نشده');
  });
}

// ---------- minimap ----------

let minimapOpen = false;
let minimapTransform = null;
let minimapDrag = null;
let minimapLastMove = 0;

function cssRgba(c, a) {
  if (!c) return `rgba(255, 255, 255, ${a})`;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function setMinimapOpen(open) {
  minimapOpen = !!open;
  if (minimapPanelEl) minimapPanelEl.classList.toggle('hidden', !minimapOpen);
  if (minimapToggleBtn) {
    minimapToggleBtn.setAttribute('aria-expanded', minimapOpen ? 'true' : 'false');
    minimapToggleBtn.setAttribute('aria-label', minimapOpen ? 'بستن نقشهٔ کوچک بوم' : 'باز کردن نقشهٔ کوچک بوم');
  }
  if (minimapOpen) {
    drawMinimap();
    if (cvReady) cv.requestRender();
  }
}

function minimapNodePos(doc, id) {
  const b = doc.beliefs[id];
  if (b && !b.deleted) return b.archived ? null : b;
  const r = doc.reasons[id];
  if (r && !r.deleted) {
    const bb = doc.beliefs[r.beliefId];
    if (!bb || bb.deleted || bb.archived) return null;
    return r;
  }
  const t = doc.tasks[id];
  if (t && !t.deleted) {
    const bb = doc.beliefs[t.beliefId];
    if (!bb || bb.deleted || bb.archived) return null;
    return t;
  }
  return null;
}

function drawMinimap() {
  if (!cvReady || !minimapOpen || !minimapEnabled) return;
  if (!minimapCanvas || !minimapCanvas.clientWidth) return;
  const cw = minimapCanvas.clientWidth;
  const ch = minimapCanvas.clientHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const tw = Math.max(1, Math.round(cw * ratio));
  const th = Math.max(1, Math.round(ch * ratio));
  if (minimapCanvas.width !== tw || minimapCanvas.height !== th) {
    minimapCanvas.width = tw;
    minimapCanvas.height = th;
  }
  const ctx2 = minimapCanvas.getContext('2d');
  if (!ctx2) return;
  ctx2.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx2.clearRect(0, 0, cw, ch);

  const doc = store.getDoc();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const include = (x, y) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const b of Object.values(doc.beliefs)) {
    if (b.deleted || b.archived) continue;
    include(b.x, b.y);
  }
  for (const r of Object.values(doc.reasons)) {
    if (r.deleted) continue;
    const b = doc.beliefs[r.beliefId];
    if (!b || b.deleted || b.archived) continue;
    include(r.x, r.y);
  }
  for (const t of Object.values(doc.tasks)) {
    if (t.deleted) continue;
    const b = doc.beliefs[t.beliefId];
    if (!b || b.deleted || b.archived) continue;
    include(t.x, t.y);
  }
  if (!Number.isFinite(minX)) {
    minX = -600; maxX = 600; minY = -600; maxY = 600;
  } else {
    const spanX0 = Math.max(1, maxX - minX);
    const spanY0 = Math.max(1, maxY - minY);
    const padX = Math.max(200, spanX0 * 0.18);
    const padY = Math.max(200, spanY0 * 0.18);
    minX -= padX; maxX += padX;
    minY -= padY; maxY += padY;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const inner = 8;
  const scale = Math.min((cw - inner) / spanX, (ch - inner) / spanY);
  const ox = (cw - spanX * scale) / 2;
  const oy = (ch - spanY * scale) / 2;
  minimapTransform = { minX, minY, scale, ox, oy };
  const mx = (wx) => (wx - minX) * scale + ox;
  const my = (wy) => (wy - minY) * scale + oy;

  const T = themeObj.canvas;
  ctx2.save();

  const linkCol = mode === 'action' ? T.task : T.reason;
  ctx2.lineWidth = 0.8;
  ctx2.strokeStyle = cssRgba(linkCol, 0.3);
  ctx2.beginPath();
  for (const l of Object.values(doc.links)) {
    if (l.deleted) continue;
    const ea = minimapNodePos(doc, l.a);
    const eb = minimapNodePos(doc, l.b);
    if (!ea || !eb) continue;
    ctx2.moveTo(mx(ea.x), my(ea.y));
    ctx2.lineTo(mx(eb.x), my(eb.y));
  }
  ctx2.stroke();

  const view = cv.getView();
  const halfW = (window.innerWidth / 2) / view.k;
  const halfH = (window.innerHeight / 2) / view.k;
  const vx0 = mx(view.x - halfW);
  const vy0 = my(view.y - halfH);
  const vw = (halfW * 2) * scale;
  const vh = (halfH * 2) * scale;
  if (vw > 0 && vh > 0) {
    ctx2.fillStyle = cssRgba(T.accent, 0.08);
    ctx2.fillRect(vx0, vy0, vw, vh);
    ctx2.lineWidth = 1.2;
    ctx2.strokeStyle = cssRgba(T.accent, 0.85);
    ctx2.strokeRect(vx0 + 0.5, vy0 + 0.5, Math.max(1, vw - 1), Math.max(1, vh - 1));
  }

  for (const b of Object.values(doc.beliefs)) {
    if (b.deleted || b.archived) continue;
    const info = lights.get(b.id);
    const rank = info ? info.rank : 0;
    const col = store.rankColor(rank);
    const rad = 2 + Math.max(0, Math.min(10, rank)) * 0.16;
    ctx2.beginPath();
    ctx2.arc(mx(b.x), my(b.y), rad, 0, Math.PI * 2);
    ctx2.fillStyle = cssRgba(col, 0.95);
    ctx2.fill();
  }
  ctx2.restore();
}

function minimapWorldAt(clientX, clientY) {
  if (!minimapTransform || !minimapCanvas) return null;
  const rect = minimapCanvas.getBoundingClientRect();
  const { minX, minY, scale, ox, oy } = minimapTransform;
  if (!(scale > 0)) return null;
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  return {
    x: (x - ox) / scale + minX,
    y: (y - oy) / scale + minY,
  };
}

function minimapJumpTo(clientX, clientY, dur) {
  const w = minimapWorldAt(clientX, clientY);
  if (!w) return;
  const v = cv.getView();
  cv.flyTo({ x: w.x, y: w.y, k: v.k }, dur);
}

if (minimapToggleBtn) {
  minimapToggleBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    setMinimapOpen(!minimapOpen);
  });
}

if (minimapCanvas) {
  minimapCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { minimapCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    minimapDrag = { id: e.pointerId };
    minimapLastMove = 0;
    minimapJumpTo(e.clientX, e.clientY, 180);
  });
  minimapCanvas.addEventListener('pointermove', (e) => {
    if (!minimapDrag || minimapDrag.id !== e.pointerId) return;
    e.preventDefault();
    const now = performance.now();
    if (now - minimapLastMove < 30) return;
    minimapLastMove = now;
    minimapJumpTo(e.clientX, e.clientY, 120);
  });
  const endMinimapDrag = (e) => {
    if (minimapDrag && minimapDrag.id === e.pointerId) minimapDrag = null;
  };
  minimapCanvas.addEventListener('pointerup', endMinimapDrag);
  minimapCanvas.addEventListener('pointercancel', endMinimapDrag);
}

// ---------- search in the canvas ----------

let searchOpen = false;
let searchTag = '';
const SEARCH_KIND_LABEL = { belief: 'باور', reason: 'دلیل', task: 'کار' };

function hexToRgba(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return `rgba(255, 200, 130, ${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function normalizeSearchText(s) {
  return String(s || '').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').trim();
}

function collectSearchResults(query) {
  const q = normalizeSearchText(query);
  const tag = searchTag;
  if (!q && !tag) return [];
  const doc = store.getDoc();
  const out = [];
  const matchTag = (b) => !tag || (Array.isArray(b.tags) && b.tags.some((t) => t && t.name === tag));
  for (const b of Object.values(doc.beliefs)) {
    if (b.deleted || b.archived || !b.text) continue;
    if (!matchTag(b)) continue;
    if (q && !normalizeSearchText(b.text).includes(q)) continue;
    out.push({ kind: 'belief', id: b.id, text: b.text, beliefText: '' });
  }
  for (const r of Object.values(doc.reasons)) {
    if (r.deleted || !r.text) continue;
    if (q && !normalizeSearchText(r.text).includes(q)) continue;
    const b = doc.beliefs[r.beliefId];
    if (!b || b.deleted || b.archived || !matchTag(b)) continue;
    out.push({
      kind: 'reason', id: r.id, text: r.text,
      beliefText: b ? b.text : '',
    });
  }
  for (const t of Object.values(doc.tasks)) {
    if (t.deleted || !t.text) continue;
    if (q && !normalizeSearchText(t.text).includes(q)) continue;
    const b = doc.beliefs[t.beliefId];
    if (!b || b.deleted || b.archived || !matchTag(b)) continue;
    out.push({
      kind: 'task', id: t.id, text: t.text,
      beliefText: b ? b.text : '',
    });
  }
  return out.slice(0, 80);
}

function renderSearchTagChips() {
  if (!searchTagsEl) return;
  searchTagsEl.textContent = '';
  const tags = store.listBeliefTags();
  if (!tags.length) {
    searchTagsEl.classList.add('hidden');
    return;
  }
  searchTagsEl.classList.remove('hidden');
  const makeChip = (label, tag, active) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'search-tag' + (active ? ' active' : '');
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (tag) {
      const dot = document.createElement('span');
      dot.className = 'search-tag-dot';
      dot.style.background = tag.color;
      b.append(dot);
      if (active) {
        b.style.borderColor = hexToRgba(tag.color, 0.7);
        b.style.background = hexToRgba(tag.color, 0.16);
      }
    }
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    b.append(labelEl);
    return b;
  };
  const allChip = makeChip('همه', null, !searchTag);
  allChip.addEventListener('click', () => {
    if (!searchTag) return;
    searchTag = '';
    renderSearchTagChips();
    renderSearchResults();
  });
  searchTagsEl.append(allChip);
  for (const tag of tags) {
    const chip = makeChip(tag.name, tag, searchTag === tag.name);
    chip.addEventListener('click', () => {
      searchTag = searchTag === tag.name ? '' : tag.name;
      renderSearchTagChips();
      renderSearchResults();
    });
    searchTagsEl.append(chip);
  }
}

function renderSearchResults() {
  searchResultsEl.textContent = '';
  const rawQuery = normalizeSearchText(searchInput.value);
  if (!rawQuery && !searchTag) {
    const p = document.createElement('p');
    p.className = 'search-empty';
    p.textContent = 'چیزی بنویس تا در باورها، دلیل‌ها و کارها بگردم.';
    searchResultsEl.append(p);
    return;
  }
  const results = collectSearchResults(searchInput.value);
  if (!results.length) {
    const p = document.createElement('p');
    p.className = 'search-empty';
    p.textContent = searchTag && !rawQuery ? 'چیزی با این برچسب پیدا نشد.' : 'چیزی با این نوشته پیدا نشد.';
    searchResultsEl.append(p);
    return;
  }
  for (const r of results) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'search-item';
    const top = document.createElement('div');
    top.className = 'search-item-top';
    const title = document.createElement('span');
    title.className = 'search-title';
    title.textContent = r.text;
    const kind = document.createElement('span');
    kind.className = 'search-kind kind-' + r.kind;
    kind.textContent = SEARCH_KIND_LABEL[r.kind] || '';
    top.append(title, kind);
    item.append(top);
    if (r.kind !== 'belief' && r.beliefText) {
      const rel = document.createElement('span');
      rel.className = 'search-belief';
      rel.textContent = 'برای باور: ' + r.beliefText;
      item.append(rel);
    }
    item.addEventListener('click', () => jumpToSearchResult(r));
    searchResultsEl.append(item);
  }
}

function openSearch() {
  if (searchOpen) return;
  searchOpen = true;
  searchTag = '';
  searchInput.value = '';
  renderSearchTagChips();
  renderSearchResults();
  searchEl.classList.remove('hidden');
  searchEl.setAttribute('aria-hidden', 'false');
  setTimeout(() => { try { searchInput.focus(); } catch (err) { /* ignore */ } }, 30);
}

function closeSearch() {
  if (!searchOpen) return;
  searchOpen = false;
  searchTag = '';
  if (searchTagsEl) {
    searchTagsEl.textContent = '';
    searchTagsEl.classList.add('hidden');
  }
  searchEl.classList.add('hidden');
  searchEl.setAttribute('aria-hidden', 'true');
  searchResultsEl.textContent = '';
  try { searchInput.blur(); } catch (err) { /* ignore */ }
}

function jumpToSearchResult(r) {
  if (!store.getEntity(r.kind, r.id)) return;
  closeSearch();
  if (r.kind === 'reason') {
    if (mode !== 'beliefs') setMode('beliefs');
  } else if (r.kind === 'task') {
    if (mode !== 'action') setMode('action');
  } else if (mode !== 'beliefs' && mode !== 'action') {
    setMode('beliefs');
  }
  cv.focusNode(r.kind, r.id);
}

if (btnSearch) btnSearch.addEventListener('click', openSearch);
if (searchCloseBtn) searchCloseBtn.addEventListener('click', closeSearch);
if (searchEl) searchEl.addEventListener('click', (e) => { if (e.target === searchEl) closeSearch(); });
if (searchInput) searchInput.addEventListener('input', renderSearchResults);

// ---------- undo / redo ----------

function updateHistoryButtons() {
  if (btnUndo) btnUndo.disabled = !store.canUndo();
  if (btnRedo) btnRedo.disabled = !store.canRedo();
}

function refreshAfterHistory() {
  actionWorld.refresh();
  intentions.refresh();
  notes.refresh();
  today.refresh();
  progress.refresh();
  weekly.refresh();
  archive.refresh();
  review.refresh();
  reframe.refresh();
  timeline.refresh();
  calendar.refresh();
  if (sheetBeliefId) {
    if (store.getBelief(sheetBeliefId)) renderReasonSheet();
    else closeReasonSheet();
  }
  if (readerId) {
    if (store.getReason(readerId)) fillReader(readerId);
    else closeReader(false);
  }
  if (tagPickerId && !store.getReason(tagPickerId)) closeTagPicker();
  const sel = cv.getSelection();
  if (sel && store.getEntity(sel.kind, sel.id)) showToolbar(sel);
  else if (sel) cv.clearSelection();
  cv.requestRender();
  updateHistoryButtons();
}

function applyHistory(which) {
  const ok = which === 'redo' ? store.redo() : store.undo();
  if (!ok) return;
  refreshAfterHistory();
}

if (btnUndo) btnUndo.addEventListener('click', (e) => { e.currentTarget.blur(); applyHistory('undo'); });
if (btnRedo) btnRedo.addEventListener('click', (e) => { e.currentTarget.blur(); applyHistory('redo'); });
updateHistoryButtons();

// ---------- node toolbar ----------

function hideToolbar() {
  toolbarEl.classList.add('hidden');
  toolbarEl.textContent = '';
}

function addToolbarButton(label, onClick, cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  toolbarEl.appendChild(b);
}

function addRankChip(rank) {
  const chip = document.createElement('span');
  chip.className = 'rank-chip toolbar-rank';
  const col = store.rankColor(rank);
  chip.textContent = store.rankLabel(rank);
  chip.style.color = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
  chip.style.borderColor = `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.45)`;
  toolbarEl.appendChild(chip);
}

function showToolbar(sel) {
  if (!sel) { hideToolbar(); return; }
  toolbarEl.textContent = '';

  if (sel.kind === 'belief') {
    const belief = store.getBelief(sel.id);
    if (!belief) { hideToolbar(); return; }
    const info = lights.get(sel.id);
    addRankChip(info ? info.rank : 0);
    addToolbarButton('افزودن دلیل', () => {
      hideToolbar();
      openReasonComposer({ beliefId: sel.id, parentId: null });
    });
    addToolbarButton('اتصال', () => { cv.beginLink(sel.id); });
    addToolbarButton('دنیای عمل', () => openWorldFor(sel.id));
    addToolbarButton('تمرکز', () => focus.open(sel.id));
    addToolbarButton('پیام صوتی', () => voice.openRecorder(sel.id));
    addToolbarButton('کارت تصویری', () => exportBeliefCard(sel.id));
    addToolbarButton('PDF دفترچه', () => exportBookletPdf());
    addToolbarButton('بایگانی', () => archiveBeliefFromToolbar(sel.id));
    addToolbarButton('برچسب‌ها', () => openBeliefTagDialog(sel.id));
    addToolbarButton('بازنویسی', () => openReframe(sel.id));
    addToolbarButton('خط زمان', () => openTimeline(sel.id));
    addToolbarButton('همهٔ دلیل‌ها', () => {
      if (sheetBeliefId === sel.id) closeReasonSheet();
      else openReasonSheet(sel.id);
    });
    addToolbarButton('ویرایش', () => openEditComposer('belief', sel.id));
    addToolbarButton('حذف', () => {
      askDelete('این باور و همهٔ دلیل‌ها و کارهایش حذف شود؟', () => store.deleteBelief(sel.id));
    }, 'danger');
  } else if (sel.kind === 'reason') {
    const reason = store.getReason(sel.id);
    if (!reason) { hideToolbar(); return; }
    addToolbarButton('افزودن دلیل', () => {
      hideToolbar();
      openReasonComposer({ beliefId: reason.beliefId, parentId: reason.id });
    });
    addToolbarButton('اتصال', () => { cv.beginLink(sel.id); });
    addToolbarButton('متن کامل', () => openReader(sel.id));
    addToolbarButton('نشان: ' + store.tagLabel(reason.tag), () => openTagPicker(sel.id));
    addToolbarButton('ویرایش', () => openEditComposer('reason', sel.id));
    if (Number.isFinite(reason.bend)) {
      addToolbarButton('خم خودکار', () => {
        store.setBend('reason', reason.id, null);
        showToolbar(sel);
      });
    }
    addToolbarButton('حذف', () => {
      askDelete('این دلیل و دلیل‌های زیرش حذف شود؟', () => store.deleteReason(sel.id));
    }, 'danger');
  } else if (sel.kind === 'task') {
    const task = store.getTask(sel.id);
    if (!task) { hideToolbar(); return; }
    addToolbarButton(task.done ? 'انجام‌نشده کن' : 'انجام شد', () => {
      store.toggleTask(sel.id);
    });
    addToolbarButton('اتصال', () => { cv.beginLink(sel.id); });
    addToolbarButton('یادداشت', () => {
      openWorldFor(task.beliefId);
      actionWorld.focusTask(task.id);
    });
    if (Number.isFinite(task.bend)) {
      addToolbarButton('خم خودکار', () => {
        store.setBend('task', task.id, null);
        showToolbar(sel);
      });
    }
    addToolbarButton('حذف', () => {
      hideToolbar();
      store.deleteTask(sel.id);
    }, 'danger');
  } else if (sel.kind === 'link') {
    addToolbarButton('نوشتن روی خط', () => openLinkTextComposer(sel.id));
    const linkNow = store.getLink(sel.id);
    if (linkNow && Number.isFinite(linkNow.bend)) {
      addToolbarButton('خم خودکار', () => {
        store.setBend('link', sel.id, null);
        showToolbar(sel);
      });
    }
    addToolbarButton('حذف اتصال', () => {
      askDelete('این اتصال حذف شود؟', () => store.deleteLink(sel.id));
    }, 'danger');
  } else {
    hideToolbar();
    return;
  }

  toolbarEl.classList.remove('hidden');
  positionFloating();
}

// ---------- tag picker ----------

function openTagPicker(reasonId) {
  const reason = store.getReason(reasonId);
  if (!reason) return;
  tagPickerId = reasonId;
  tagPickerEl.textContent = '';
  for (const tag of store.REASON_TAGS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tag-chip' + ((reason.tag || '') === tag.id ? ' active' : '');
    b.textContent = tag.label;
    b.dataset.tag = tag.id;
    b.setAttribute('aria-pressed', (reason.tag || '') === tag.id ? 'true' : 'false');
    b.addEventListener('click', () => {
      store.setReasonTag(reasonId, tag.id);
      closeTagPicker();
      const sel = cv.getSelection();
      if (sel) showToolbar(sel);
    });
    tagPickerEl.appendChild(b);
  }
  tagPickerEl.classList.remove('hidden');
  positionTagPicker();
}

function closeTagPicker() {
  if (!tagPickerId) return;
  tagPickerId = null;
  tagPickerEl.classList.add('hidden');
  tagPickerEl.textContent = '';
}

function positionTagPicker() {
  if (!tagPickerId || tagPickerEl.classList.contains('hidden')) return;
  const anchor = cv.getAnchorScreen('reason', tagPickerId);
  if (!anchor) { closeTagPicker(); return; }
  const pr = tagPickerEl.getBoundingClientRect();
  const half = pr.width / 2;
  const W = window.innerWidth;
  let top = anchor.y;
  if (!toolbarEl.classList.contains('hidden')) {
    const tr = toolbarEl.getBoundingClientRect();
    top = Math.min(anchor.y, tr.top - 10);
  }
  const x = Math.min(Math.max(anchor.x, half + 8), Math.max(half + 8, W - half - 8));
  tagPickerEl.style.left = x + 'px';
  tagPickerEl.style.top = Math.max(top, pr.height + 60) + 'px';
}

// ---------- belief tags dialog ----------

function renderBeliefTagDialog() {
  if (!beliefTagDialogId) return;
  const belief = store.getBelief(beliefTagDialogId);
  if (!belief) { closeBeliefTagDialog(); return; }
  beliefTagListEl.textContent = '';
  const tags = Array.isArray(belief.tags) ? belief.tags : [];
  if (!tags.length) {
    const p = document.createElement('p');
    p.className = 'belief-tag-empty';
    p.textContent = 'هنوز برچسبی برای این باور نگذاشته‌ای.';
    beliefTagListEl.append(p);
  } else {
    for (const tag of tags) {
      if (!tag || !tag.name) continue;
      const chip = document.createElement('span');
      chip.className = 'belief-tag-chip';
      chip.style.borderColor = hexToRgba(tag.color, 0.65);
      chip.style.background = hexToRgba(tag.color, 0.14);
      const dot = document.createElement('span');
      dot.className = 'belief-tag-dot';
      dot.style.background = tag.color;
      const label = document.createElement('span');
      label.textContent = tag.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'belief-tag-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'حذف برچسب ' + tag.name);
      remove.addEventListener('click', () => {
        store.removeBeliefTag(belief.id, tag.name);
        renderBeliefTagDialog();
        const sel = cv.getSelection();
        if (sel) showToolbar(sel);
      });
      chip.append(dot, label, remove);
      beliefTagListEl.append(chip);
    }
  }
  beliefTagColorsEl.textContent = '';
  for (const col of store.BELIEF_TAG_COLORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'belief-tag-color' + (col === beliefTagColor ? ' active' : '');
    b.style.background = col;
    b.setAttribute('aria-label', 'رنگ برچسب ' + col);
    b.setAttribute('aria-pressed', col === beliefTagColor ? 'true' : 'false');
    b.addEventListener('click', () => {
      beliefTagColor = col;
      renderBeliefTagDialog();
    });
    beliefTagColorsEl.append(b);
  }
}

function openBeliefTagDialog(beliefId) {
  const belief = store.getBelief(beliefId);
  if (!belief) return;
  beliefTagDialogId = beliefId;
  beliefTagColor = store.BELIEF_TAG_COLORS[0];
  if (beliefTagInputEl) beliefTagInputEl.value = '';
  renderBeliefTagDialog();
  beliefTagDialogEl.classList.remove('hidden');
}

function closeBeliefTagDialog() {
  if (!beliefTagDialogId) return;
  beliefTagDialogId = null;
  beliefTagDialogEl.classList.add('hidden');
}

function submitBeliefTag() {
  if (!beliefTagDialogId) return;
  const name = (beliefTagInputEl.value || '').trim();
  if (!name) {
    toast('اول نام برچسب را بنویس');
    try { beliefTagInputEl.focus(); } catch (err) { /* ignore */ }
    return;
  }
  const tag = store.addBeliefTag(beliefTagDialogId, name, beliefTagColor);
  if (!tag) {
    toast('برچسب اضافه نشد');
    return;
  }
  beliefTagInputEl.value = '';
  renderBeliefTagDialog();
  const sel = cv.getSelection();
  if (sel) showToolbar(sel);
}

if (beliefTagAddBtn) beliefTagAddBtn.addEventListener('click', submitBeliefTag);
if (beliefTagInputEl) {
  beliefTagInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      submitBeliefTag();
    }
  });
}
if (beliefTagCloseBtn) beliefTagCloseBtn.addEventListener('click', closeBeliefTagDialog);
if (beliefTagDialogEl) {
  beliefTagDialogEl.addEventListener('click', (e) => {
    if (e.target === beliefTagDialogEl) closeBeliefTagDialog();
  });
}

// ---------- full text reader ----------

function applyReaderMode(reason) {
  const brief = !!(reason && reason.brief);
  readerEl.classList.toggle('brief', brief);
  readerModeBtn.textContent = brief ? 'متن کامل' : 'خلاصه';
  readerModeBtn.setAttribute('aria-pressed', brief ? 'true' : 'false');
}

function fillReader(reasonOrId) {
  const reason = typeof reasonOrId === 'string' ? store.getReason(reasonOrId) : reasonOrId;
  if (!reason) return;
  const hasTag = !!(reason.tag && reason.tag !== '');
  readerTagEl.classList.toggle('hidden', !hasTag);
  if (hasTag) {
    readerTagEl.textContent = store.tagLabel(reason.tag);
    readerTagEl.dataset.tag = reason.tag;
  }
  readerTextEl.textContent = reason.text;
  applyReaderMode(reason);
}

function openReader(reasonId) {
  const reason = store.getReason(reasonId);
  if (!reason) return;
  if (tagPickerId) closeTagPicker();
  readerId = reasonId;
  fillReader(reason);
  hideToolbar();
  readerEl.classList.remove('hidden');
  positionFloating();
  void readerEl.offsetWidth;
  readerEl.classList.add('open');
}

function closeReader(restoreToolbar = true) {
  if (!readerId) return;
  readerId = null;
  readerEl.classList.remove('open');
  readerEl.classList.add('hidden');
  if (restoreToolbar) {
    const sel = cv.getSelection();
    if (sel) showToolbar(sel);
    else hideToolbar();
  }
}

readerClose.addEventListener('click', () => closeReader(true));
readerModeBtn.addEventListener('click', () => {
  if (!readerId) return;
  const r = store.getReason(readerId);
  if (!r) return;
  store.setReasonBrief(readerId, !r.brief);
  applyReaderMode(store.getReason(readerId));
});

// ---------- composer ----------

function autoGrowComposer() {
  composerInput.style.height = 'auto';
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
  const max = Math.max(60, Math.round(vh * 0.4));
  composerInput.style.height = Math.min(composerInput.scrollHeight, max) + 'px';
}

function openComposer(state) {
  hideToolbar();
  closeReasonSheet();
  composerState = state;
  composerInput.value = state.initial || '';
  composerInput.placeholder = state.placeholder || '';
  composerLabel.textContent = state.label || '';
  composerOk.textContent = state.submitLabel || 'ثبت';
  composerEl.classList.remove('hidden');
  autoGrowComposer();
  positionFloating();
  requestAnimationFrame(() => {
    composerInput.focus({ preventScroll: true });
    try {
      const len = composerInput.value.length;
      composerInput.setSelectionRange(len, len);
    } catch (err) { /* ignore */ }
    positionFloating();
  });
  updateIntro();
}

function closeComposer(restoreToolbar = true) {
  if (!composerState) return;
  composerState = null;
  composerEl.classList.add('hidden');
  composerInput.blur();
  composerInput.value = '';
  if (restoreToolbar) {
    const sel = cv.getSelection();
    if (sel) showToolbar(sel);
    else hideToolbar();
  }
  updateIntro();
}

function submitComposer() {
  if (!composerState) return;
  const text = composerInput.value.trim();
  const st = composerState;
  if (!text && !st.allowEmpty) {
    composerInput.focus();
    return;
  }

  if (st.type === 'new-belief') {
    const belief = store.createBelief(text, st.world.x, st.world.y);
    closeComposer(false);
    cv.selectById('belief', belief.id);
  } else if (st.type === 'new-reason') {
    const pos = nextChildPosition(st.beliefId, st.parentId);
    const reason = store.addReason(st.beliefId, st.parentId || null, text, pos.x, pos.y);
    closeComposer(false);
    cv.selectById('reason', reason.id);
  } else if (st.type === 'edit') {
    store.setText(st.kind, st.id, text);
    closeComposer(true);
  } else if (st.type === 'edit-link') {
    store.setLinkText(st.id, text);
    closeComposer(true);
  }
}

function openLinkTextComposer(id) {
  const link = store.getLink(id);
  if (!link) return;
  const ea = store.getNode(link.a), eb = store.getNode(link.b);
  if (!ea || !eb) return;
  openComposer({
    type: 'edit-link',
    id,
    world: { x: (ea.x + eb.x) / 2, y: (ea.y + eb.y) / 2 },
    initial: link.text || '',
    label: 'متن روی خط اتصال',
    placeholder: 'هر چه می‌خواهی روی خط بنویس…',
    submitLabel: 'ذخیره',
    allowEmpty: true,
  });
}

function openReasonComposer({ beliefId, parentId }) {
  const parent = parentId ? store.getReason(parentId) : store.getBelief(beliefId);
  if (!parent) return;
  openComposer({
    type: 'new-reason',
    beliefId,
    parentId: parentId || null,
    world: { x: parent.x, y: parent.y },
    label: parentId ? 'دلیلِ این دلیل' : 'دلیلِ این باور',
    placeholder: 'چرا؟ چه چیزی این را ثابت می‌کند؟',
    submitLabel: 'افزودن دلیل',
  });
}

function openEditComposer(kind, id) {
  const entity = store.getEntity(kind, id);
  if (!entity) return;
  openComposer({
    type: 'edit',
    kind,
    id,
    world: { x: entity.x, y: entity.y },
    initial: entity.text,
    label: kind === 'belief' ? 'ویرایش باور' : 'ویرایش دلیل',
    placeholder: 'متن…',
    submitLabel: 'ذخیره',
  });
}

function nextChildPosition(beliefId, parentId) {
  const doc = store.getDoc();
  const parent = parentId ? doc.reasons[parentId] : doc.beliefs[beliefId];
  if (!parent) return { x: 0, y: 0 };

  const siblings = Object.values(doc.reasons).filter((r) =>
    !r.deleted && r.beliefId === beliefId && (r.parentId || null) === (parentId || null)
  );
  const n = siblings.length;

  if (!parentId) {
    const angle = -Math.PI / 2 + n * 2.399963229728653;
    const dist = 170 + Math.floor(n / 5) * 60;
    return { x: parent.x + Math.cos(angle) * dist, y: parent.y + Math.sin(angle) * dist };
  }

  const grand = parent.parentId ? doc.reasons[parent.parentId] : doc.beliefs[beliefId];
  let dx = parent.x - (grand ? grand.x : parent.x);
  let dy = parent.y - (grand ? grand.y : parent.y);
  let len = Math.hypot(dx, dy);
  if (len < 1) { dx = 0; dy = -1; len = 1; }
  dx /= len; dy /= len;

  const base = Math.atan2(dy, dx);
  let offset = 0;
  if (n > 0) {
    const sign = n % 2 === 1 ? 1 : -1;
    offset = sign * Math.ceil(n / 2) * 0.36;
    offset = Math.max(-1.35, Math.min(1.35, offset));
  }
  const dist = 125 + Math.max(0, Math.ceil(n / 2) - 3) * 40;
  const a = base + offset;
  return { x: parent.x + Math.cos(a) * dist, y: parent.y + Math.sin(a) * dist };
}

// ---------- opening the action world ----------

function openWorldFor(beliefId) {
  const belief = store.getBelief(beliefId);
  if (!belief) return;
  if (composerState) closeComposer(false);
  if (readerId) closeReader(false);
  if (tagPickerId) closeTagPicker();
  const info = lights.get(beliefId);
  const p = cv.worldToScreen(belief.x, belief.y);
  actionWorld.open(beliefId, { brightness: info ? info.rank / 10 : 0, origin: p });
}

// ---------- the reason cards sheet of a belief ----------

function closeReasonSheet() {
  if (!sheetBeliefId) return;
  sheetBeliefId = null;
  reasonSheetEl.classList.add('hidden');
  reasonSheetEl.setAttribute('aria-hidden', 'true');
  reasonSheetList.textContent = '';
}

function collectRelatedReasons() {
  const doc = store.getDoc();
  const belief = doc.beliefs[sheetBeliefId];
  if (!belief || belief.deleted) return [];
  const included = new Map();
  const links = Object.values(doc.links).filter((l) => !l.deleted);

  const own = Object.values(doc.reasons)
    .filter((r) => !r.deleted && r.beliefId === sheetBeliefId)
    .sort((a, b) => a.createdAt - b.createdAt);
  const frontier = new Set([sheetBeliefId]);
  for (const r of own) {
    included.set(r.id, r);
    frontier.add(r.id);
  }
  for (const t of Object.values(doc.tasks)) {
    if (!t.deleted && t.beliefId === sheetBeliefId) frontier.add(t.id);
  }

  let guard = 0;
  let grew = true;
  while (grew && guard++ < 6) {
    grew = false;
    for (const l of links) {
      const aIn = frontier.has(l.a), bIn = frontier.has(l.b);
      if (aIn === bIn) continue;
      const other = aIn ? l.b : l.a;
      const r = doc.reasons[other];
      if (r && !r.deleted) {
        if (!included.has(r.id)) { included.set(r.id, r); grew = true; }
        if (!frontier.has(r.id)) { frontier.add(r.id); grew = true; }
      }
      const t = doc.tasks[other];
      if (t && !t.deleted && !frontier.has(t.id)) { frontier.add(t.id); grew = true; }
    }
  }

  const rest = [];
  for (const r of included.values()) {
    if (r.beliefId !== sheetBeliefId) rest.push(r);
  }
  rest.sort((a, b) => a.createdAt - b.createdAt);
  return [...own, ...rest];
}

function renderReasonSheet() {
  if (!sheetBeliefId) return;
  const belief = store.getBelief(sheetBeliefId);
  if (!belief) { closeReasonSheet(); return; }
  reasonSheetTitle.textContent = belief.text;
  reasonSheetList.textContent = '';

  const reasons = collectRelatedReasons();
  if (!reasons.length) {
    const p = document.createElement('p');
    p.className = 'rs-empty';
    p.textContent = 'هنوز دلیلی برای این باور نیست؛ با «افزودن دلیل» اولین دلیلش را بنویس.';
    reasonSheetList.append(p);
    return;
  }

  for (const r of reasons) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'rs-card';
    card.setAttribute('aria-expanded', 'false');

    const chips = document.createElement('div');
    chips.className = 'rs-chips';
    const other = r.beliefId !== sheetBeliefId;
    const rel = document.createElement('span');
    rel.className = 'rs-chip' + (other ? ' rs-chip-other' : '');
    rel.textContent = other ? 'از باور دیگر' : (r.parentId ? 'زیرِ دلیل' : 'دلیل مستقیم');
    chips.append(rel);
    if (r.tag) {
      const tchip = document.createElement('span');
      tchip.className = 'rs-chip rs-chip-tag';
      tchip.dataset.tag = r.tag;
      tchip.textContent = store.tagLabel(r.tag);
      chips.append(tchip);
    }
    card.append(chips);

    const txt = document.createElement('div');
    txt.className = 'rs-text';
    txt.textContent = r.text;
    card.append(txt);

    card.addEventListener('click', () => {
      const open = card.classList.toggle('open');
      card.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    reasonSheetList.append(card);
  }
}

function openReasonSheet(beliefId) {
  const belief = store.getBelief(beliefId);
  if (!belief) { closeReasonSheet(); return; }
  sheetBeliefId = beliefId;
  renderReasonSheet();
  reasonSheetEl.classList.remove('hidden');
  reasonSheetEl.setAttribute('aria-hidden', 'false');
}

reasonSheetClose.addEventListener('click', closeReasonSheet);
reasonSheetEl.addEventListener('click', (e) => { if (e.target === reasonSheetEl) closeReasonSheet(); });

// ---------- keeping floating things glued to the canvas ----------

function positionFloating() {
  const W = window.innerWidth;
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;

  if (!toolbarEl.classList.contains('hidden')) {
    const sel = cv.getSelection();
    const anchor = sel ? cv.getAnchorScreen(sel.kind, sel.id) : null;
    if (!anchor) {
      hideToolbar();
    } else {
      const r = toolbarEl.getBoundingClientRect();
      const half = r.width / 2;
      const x = Math.min(Math.max(anchor.x, half + 8), Math.max(half + 8, W - half - 8));
      const top = Math.max(anchor.y, r.height + 60);
      toolbarEl.style.left = x + 'px';
      toolbarEl.style.top = top + 'px';
    }
  }

  if (tagPickerId) positionTagPicker();

  if (readerId) {
    const anchor = cv.getAnchorScreen('reason', readerId);
    if (!anchor) {
      closeReader(false);
    } else {
      const r = readerEl.getBoundingClientRect();
      const half = r.width / 2;
      const x = Math.min(Math.max(anchor.x, half + 8), Math.max(half + 8, W - half - 8));
      const top = Math.max(anchor.y, r.height + 64);
      readerEl.style.left = x + 'px';
      readerEl.style.top = Math.min(top, Math.max(64, vh - 12)) + 'px';
    }
  }

  if (composerState && !composerEl.classList.contains('hidden')) {
    const p = cv.worldToScreen(composerState.world.x, composerState.world.y);
    const r = composerEl.getBoundingClientRect();
    const cw = r.width, ch = r.height;
    const x = Math.min(Math.max(p.x - cw / 2, 10), Math.max(10, W - cw - 10));
    let y = p.y + 26;
    if (y + ch > vh - 12) y = p.y - ch - 26;
    if (y < 64) y = 64;
    if (y + ch > vh - 8) y = Math.max(8, vh - ch - 8);
    composerEl.style.left = x + 'px';
    composerEl.style.top = y + 'px';
  }
}

function updateIntro() {
  const hasAny = store.listBeliefs().length > 0;
  const composing = !composerEl.classList.contains('hidden');
  introEl.classList.toggle('gone', hasAny || composing || mode === 'intention' || mode === 'notes' || mode === 'today' || mode === 'progress' || mode === 'weekly' || mode === 'archive' || mode === 'review' || mode === 'reframe' || mode === 'timeline' || mode === 'calendar' || mode === 'achievements');
}

// ---------- store subscription ----------

function updateReviewBadge() {
  const count = store.listDueReasons().length;
  const text = count > 0 ? store.faNum(count) : '';
  for (const el of [todayTabBadge, todayReviewBadge]) {
    if (!el) continue;
    el.textContent = text;
    el.classList.toggle('hidden', count <= 0);
  }
}

store.subscribe((kind, info) => {
  updateHistoryButtons();
  updateReviewBadge();
  if (info && info.pulseBeliefs) {
    for (const id of info.pulseBeliefs) cv.pulse(id);
  }

  if (kind === 'answer' || kind === 'prompt' || kind === 'inspiration' || kind === 'intention' || kind === 'note' || kind === 'media' || kind === 'practice' || kind === 'rankHistory' || kind === 'review') {
    if (kind === 'note' || kind === 'practice' || kind === 'rankHistory' || kind === 'review') achievements.refresh();
    if (kind === 'practice') progress.refresh();
    return;
  }

  if (kind !== 'move') {
    lights = store.computeLights();
    cv.setLights(lights);
    actionWorld.setLights(lights);
    intentions.setLights(lights);
    today.setLights(lights);
    progress.setLights(lights);
    focus.setLights(lights);
    archive.setLights(lights);
  }

  const sel = cv.getSelection();
  if (sel && !store.getEntity(sel.kind, sel.id)) {
    cv.clearSelection();
  } else if (sel && selectionIsArchived(sel)) {
    cv.clearSelection();
  } else if (sel && kind === 'task' && !actionWorld.isOpen()) {
    showToolbar(sel);
  }
  if (beliefTagDialogId) {
    const tagged = store.getBelief(beliefTagDialogId);
    if (!tagged || tagged.archived) closeBeliefTagDialog();
  }

  if (kind === 'merged') {
    actionWorld.refresh();
    intentions.refresh();
    notes.refresh();
    today.refresh();
    progress.refresh();
    weekly.refresh();
    journey.refresh();
    archive.refresh();
    review.refresh();
    reframe.refresh();
    timeline.refresh();
    calendar.refresh();
    voice.refresh();
    if (sheetBeliefId) {
      if (store.getBelief(sheetBeliefId)) renderReasonSheet();
      else closeReasonSheet();
    }
    if (readerId) {
      if (store.getReason(readerId)) fillReader(readerId);
      else closeReader(false);
    }
    if (tagPickerId && !store.getReason(tagPickerId)) closeTagPicker();
    const nowSel = cv.getSelection();
    if (nowSel) showToolbar(nowSel);
  }

  updateIntro();
  achievements.refresh();
  cv.requestRender();
});

// ---------- automatic day & night theme ----------

function parseHM(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(mi) || h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

function normHM(value) {
  const mins = parseHM(value);
  if (mins === null) return '';
  return String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
}

function formatMins(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return store.faNum(String(Math.floor(m / 60)).padStart(2, '0')) + ':' +
    store.faNum(String(m % 60).padStart(2, '0'));
}

function inDayRange(mins, dayStart, nightStart) {
  if (dayStart === nightStart) return true;
  if (dayStart < nightStart) return mins >= dayStart && mins < nightStart;
  return mins >= dayStart || mins < nightStart;
}

function dayOfYearUTC(y, m, d) {
  return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000);
}

function sunTimesFor(date, lat, lon) {
  const doy = dayOfYearUTC(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const gamma = (2 * Math.PI / 365) * (doy - 1 + 0.5);
  const eqtime = 229.18 * (0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918
    - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma);
  const latRad = lat * Math.PI / 180;
  const zenith = 90.833 * Math.PI / 180;
  const cosH = (Math.cos(zenith) - Math.sin(latRad) * Math.sin(decl)) /
    (Math.cos(latRad) * Math.cos(decl));
  if (cosH >= 1) return { polar: 'night' };
  if (cosH <= -1) return { polar: 'day' };
  const ha = Math.acos(cosH) * 180 / Math.PI;
  const tz = -date.getTimezoneOffset();
  const wrap = (v) => ((v % 1440) + 1440) % 1440;
  return {
    sunrise: wrap(720 - 4 * (lon + ha) - eqtime + tz),
    sunset: wrap(720 - 4 * (lon - ha) - eqtime + tz),
  };
}

function autoPeriod(now) {
  const date = now || new Date();
  const mins = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  if (autoSchedule === 'sun') {
    const geo = autoGeo || DEFAULT_GEO;
    const t = sunTimesFor(date, geo.lat, geo.lon);
    if (t.polar === 'day') return { isDay: true, polar: 'day', date };
    if (t.polar === 'night') return { isDay: false, polar: 'night', date };
    return { isDay: inDayRange(mins, t.sunrise, t.sunset), sunrise: t.sunrise, sunset: t.sunset, date };
  }
  const dayStart = parseHM(autoDayStart);
  const nightStart = parseHM(autoNightStart);
  return {
    isDay: inDayRange(mins, dayStart === null ? 7 * 60 : dayStart, nightStart === null ? 19 * 60 : nightStart),
    date,
  };
}

function effectiveThemeId() {
  if (!autoTheme) return themeId;
  const p = autoPeriod(new Date());
  return p.isDay ? autoDayTheme : autoNightTheme;
}

function requestAutoGeo() {
  if (autoGeo) return;
  if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) return;
  try {
    navigator.geolocation.getCurrentPosition((pos) => {
      if (!pos || !pos.coords) return;
      const lat = Number(pos.coords.latitude), lon = Number(pos.coords.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      autoGeo = { lat, lon };
      if (autoTheme && autoSchedule === 'sun') applyThemeState();
      else {
        savePrefs();
        refreshAutoThemeUi();
      }
    }, () => { /* fall back to Tehran */ }, { timeout: 8000, maximumAge: 24 * 60 * 60 * 1000 });
  } catch (err) { /* ignore */ }
}

function buildAutoThemeSelects() {
  const fill = (select, current, wantLight) => {
    if (!select) return;
    select.textContent = '';
    for (const id of THEME_ORDER) {
      const t = buildTheme(id, id === 'custom' ? customColors : null);
      if (!!t.canvas.light !== wantLight && id !== current) continue;
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = t.name;
      select.append(opt);
    }
    if (![...select.options].some((o) => o.value === current)) {
      const t = buildTheme(current, current === 'custom' ? customColors : null);
      const opt = document.createElement('option');
      opt.value = current;
      opt.textContent = t.name;
      select.append(opt);
    }
    select.value = current;
  };
  fill(autoDaySelect, autoDayTheme, true);
  fill(autoNightSelect, autoNightTheme, false);
}

function updateAutoThemeStatus() {
  if (autoSunInfoEl) {
    if (autoSchedule === 'sun') {
      const p = autoPeriod(new Date());
      const geoNote = autoGeo ? '' : ' (برای تهران)';
      if (p.polar === 'day') autoSunInfoEl.textContent = 'این روزها خورشید غروب نمی‌کند.' + geoNote;
      else if (p.polar === 'night') autoSunInfoEl.textContent = 'این روزها خورشید طلوع نمی‌کند.' + geoNote;
      else autoSunInfoEl.textContent = 'امروز طلوع ' + formatMins(p.sunrise) + ' و غروب ' + formatMins(p.sunset) + geoNote;
      autoSunInfoEl.classList.remove('hidden');
    } else {
      autoSunInfoEl.classList.add('hidden');
    }
  }
  if (autoThemeStateEl) {
    if (!autoTheme) {
      autoThemeStateEl.textContent = 'تم خودکار خاموش است؛ تم دستی انتخاب‌شده فعال می‌ماند.';
    } else {
      const p = autoPeriod(new Date());
      const themeName = buildTheme(effectiveThemeId(), customColors).name;
      autoThemeStateEl.textContent = 'تم خودکار روشن است؛ الان ' + (p.isDay ? 'روز' : 'شب') +
        ' است و «' + themeName + '» فعال است.';
    }
  }
}

function refreshAutoThemeUi() {
  if (prefAutoThemeEl) prefAutoThemeEl.checked = autoTheme;
  if (autoDaySelect) autoDaySelect.value = autoDayTheme;
  if (autoNightSelect) autoNightSelect.value = autoNightTheme;
  const sunMode = autoSchedule === 'sun';
  if (autoModeSunBtn) {
    autoModeSunBtn.classList.toggle('active-soft', sunMode);
    autoModeSunBtn.setAttribute('aria-pressed', sunMode ? 'true' : 'false');
  }
  if (autoModeCustomBtn) {
    autoModeCustomBtn.classList.toggle('active-soft', !sunMode);
    autoModeCustomBtn.setAttribute('aria-pressed', !sunMode ? 'true' : 'false');
  }
  if (autoCustomTimesEl) autoCustomTimesEl.classList.toggle('hidden', sunMode);
  if (autoDayStartEl) autoDayStartEl.value = autoDayStart;
  if (autoNightStartEl) autoNightStartEl.value = autoNightStart;
  updateAutoThemeStatus();
}

// ---------- themes & colours ----------

let themeTileBtns = new Map();

function fillCustomInputs() {
  const cu = customColors || defaultCustomColors();
  if (!tcBg) return;
  tcBg.value = cu.bg || '#05060c';
  tcPanel.value = cu.panel || '#0e101c';
  tcInk.value = cu.ink || '#f4ecdd';
  tcAccent.value = cu.accent || '#ffc678';
  tcReason.value = cu.reason || '#ffcc82';
  tcSpecA.value = cu.specA || '#ff5c3c';
  tcSpecB.value = cu.specB || '#e8c4ff';
}

function readCustomInputs() {
  return {
    bg: tcBg.value || '#05060c',
    panel: tcPanel.value || '#0e101c',
    ink: tcInk.value || '#f4ecdd',
    accent: tcAccent.value || '#ffc678',
    reason: tcReason.value || '#ffcc82',
    specA: tcSpecA.value || '#ff5c3c',
    specB: tcSpecB.value || '#e8c4ff',
  };
}

function refreshThemeTiles() {
  const activeId = effectiveThemeId();
  for (const [id, btn] of themeTileBtns) {
    btn.classList.toggle('active', id === activeId);
    btn.setAttribute('aria-pressed', id === activeId ? 'true' : 'false');
  }
}

function applyThemeState() {
  const activeId = effectiveThemeId();
  appliedThemeId = activeId;
  themeObj = buildTheme(activeId, customColors);
  applyThemeVars(themeObj);
  cv.setTheme(themeObj.canvas);
  actionWorld.setLights(lights);
  intentions.setLights(lights);
  today.refresh();
  progress.setLights(lights);
  weekly.refresh();
  archive.setLights(lights);
  calendar.refresh();
  achievements.refresh();
  const sel = cv.getSelection();
  if (sel) showToolbar(sel);
  refreshThemeTiles();
  refreshAutoThemeUi();
  savePrefs();
  cv.requestRender();
}

function applyThemeById(id) {
  themeId = THEME_ORDER.includes(id) ? id : 'amber';
  if (themeId === 'custom' && !customColors) customColors = defaultCustomColors();
  if (autoTheme) {
    savePrefs();
    refreshThemeTiles();
    refreshAutoThemeUi();
    toast('تم خودکار روشن است؛ تم دستی وقتی خاموشش کنی اعمال می‌شود');
    return;
  }
  applyThemeState();
}

function buildThemeList() {
  if (!themeListEl) return;
  themeListEl.textContent = '';
  themeTileBtns = new Map();
  const activeId = effectiveThemeId();
  for (const id of THEME_ORDER) {
    const t = buildTheme(id, id === 'custom' ? customColors : null);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-tile' + (id === activeId ? ' active' : '');
    btn.setAttribute('aria-pressed', id === activeId ? 'true' : 'false');
    btn.dataset.theme = id;

    const sw = document.createElement('span');
    sw.className = 'theme-swatches';
    const c = t.c;
    for (const col of [c.bg, c.accent, c.reason, c.link]) {
      const d = document.createElement('span');
      d.className = 'theme-swatch';
      d.style.background = rgbToHex(col);
      sw.append(d);
    }
    const name = document.createElement('span');
    name.className = 'theme-name';
    name.textContent = t.name;
    const desc = document.createElement('span');
    desc.className = 'theme-desc';
    desc.textContent = t.desc;

    btn.append(sw, name, desc);
    btn.addEventListener('click', () => {
      if (id === 'custom') {
        if (!customColors) customColors = defaultCustomColors();
        fillCustomInputs();
      }
      applyThemeById(id);
    });
    themeTileBtns.set(id, btn);
    themeListEl.append(btn);
  }
}

function onCustomColorInput() {
  customColors = readCustomInputs();
  themeId = 'custom';
  buildAutoThemeSelects();
  applyThemeState();
}

for (const input of [tcBg, tcPanel, tcInk, tcAccent, tcReason, tcSpecA, tcSpecB]) {
  if (input) input.addEventListener('input', onCustomColorInput);
}

if (prefAutoThemeEl) {
  prefAutoThemeEl.checked = autoTheme;
  prefAutoThemeEl.addEventListener('change', () => {
    autoTheme = prefAutoThemeEl.checked;
    if (autoTheme && autoSchedule === 'sun' && !autoGeo) requestAutoGeo();
    applyThemeState();
    toast(autoTheme ? 'تم خودکار روز و شب روشن شد' : 'تم خودکار خاموش شد؛ تم دستی برگشت');
  });
}

if (autoDaySelect) {
  autoDaySelect.addEventListener('change', () => {
    const id = autoDaySelect.value;
    if (!THEME_ORDER.includes(id)) return;
    autoDayTheme = id;
    applyThemeState();
  });
}

if (autoNightSelect) {
  autoNightSelect.addEventListener('change', () => {
    const id = autoNightSelect.value;
    if (!THEME_ORDER.includes(id)) return;
    autoNightTheme = id;
    applyThemeState();
  });
}

if (autoModeSunBtn) {
  autoModeSunBtn.addEventListener('click', () => {
    autoSchedule = 'sun';
    if (autoTheme && !autoGeo) requestAutoGeo();
    applyThemeState();
  });
}

if (autoModeCustomBtn) {
  autoModeCustomBtn.addEventListener('click', () => {
    autoSchedule = 'custom';
    applyThemeState();
  });
}

function onAutoTimeChange(which) {
  if (which === 'day' && autoDayStartEl) {
    const v = normHM(autoDayStartEl.value);
    if (v) autoDayStart = v;
  } else if (which === 'night' && autoNightStartEl) {
    const v = normHM(autoNightStartEl.value);
    if (v) autoNightStart = v;
  }
  applyThemeState();
}

if (autoDayStartEl) autoDayStartEl.addEventListener('change', () => onAutoTimeChange('day'));
if (autoNightStartEl) autoNightStartEl.addEventListener('change', () => onAutoTimeChange('night'));

if (lockPinInput) {
  lockPinInput.addEventListener('input', () => {
    const clean = normalizeDigits(lockPinInput.value).replace(/[^\d]/g, '').slice(0, 4);
    if (lockPinInput.value !== clean) lockPinInput.value = clean;
  });
}

if (lockSaveBtn) {
  lockSaveBtn.addEventListener('click', () => {
    const pin = normalizeDigits(lockPinInput ? lockPinInput.value : '').replace(/[^\d]/g, '');
    if (pin.length !== 4) {
      toast('رمز باید چهار رقم باشد');
      try { if (lockPinInput) lockPinInput.focus(); } catch (err) { /* ignore */ }
      return;
    }
    const wasOn = !!(lockEnabled && lockHash);
    lockEnabled = true;
    lockHash = hashPin(pin);
    savePrefs();
    if (lockPinInput) lockPinInput.value = '';
    refreshLockSettingsUi();
    toast(wasOn ? 'رمز عوض شد' : 'قفل روشن شد');
  });
}

if (lockOffBtn) {
  lockOffBtn.addEventListener('click', () => {
    lockEnabled = false;
    lockHash = '';
    savePrefs();
    lock.clearSession();
    if (lockPinInput) lockPinInput.value = '';
    refreshLockSettingsUi();
    toast('قفل خاموش شد');
  });
}

if (prefAutoLockEl) {
  prefAutoLockEl.value = String(autoLockMinutes);
  prefAutoLockEl.addEventListener('change', () => {
    const v = Number(prefAutoLockEl.value);
    autoLockMinutes = AUTO_LOCK_VALUES.includes(v) ? v : 0;
    prefAutoLockEl.value = String(autoLockMinutes);
    lastActivityAt = Date.now();
    savePrefs();
    if (autoLockMinutes > 0) toast('قفل خودکار روی ' + store.faNum(autoLockMinutes) + ' دقیقه بی‌کاری تنظیم شد');
    else toast('قفل خودکار خاموش شد');
  });
}

// ---------- settings & sync ----------

function normalizeDigits(value) {
  return String(value || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function hashPin(pin) {
  let h = 2166136261;
  const text = 'belief-lock:' + String(pin || '');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function refreshLockSettingsUi() {
  const on = !!(lockEnabled && lockHash);
  if (lockStatusEl) {
    lockStatusEl.textContent = on
      ? 'قفل روشن است؛ با هر بار باز شدن برنامه رمز پرسیده می‌شود.'
      : 'قفل خاموش است.';
  }
  if (lockSaveBtn) lockSaveBtn.textContent = on ? 'عوض کردن رمز' : 'روشن کردن قفل';
  if (lockOffBtn) lockOffBtn.classList.toggle('hidden', !on);
  if (lockPinInput) lockPinInput.placeholder = on ? 'رمز تازه' : 'مثلاً ۱۲۳۴';
  if (prefAutoLockEl) prefAutoLockEl.value = String(autoLockMinutes);
}

function refreshSyncUi() {
  const cfg = sync.getConfig();
  const on = !!(cfg.key && cfg.binId);
  $('sync-setup').classList.toggle('hidden', on);
  $('sync-on').classList.toggle('hidden', !on);
  if (on) {
    $('sync-bin-code').textContent = cfg.binId;
    $('sync-key').value = cfg.key;
  }
}

function openSettings() {
  refreshSyncUi();
  prefShowFullEl.checked = showFull;
  if (prefSmoothEl) prefSmoothEl.checked = smooth;
  if (prefMinimapEl) prefMinimapEl.checked = minimapEnabled;
  if (prefDailyGoalEl) prefDailyGoalEl.value = String(dailyGoal);
  if (prefWeeklyGoalEl) prefWeeklyGoalEl.value = String(weeklyGoal);
  refreshCurveBtns();
  buildAutoThemeSelects();
  refreshAutoThemeUi();
  refreshLockSettingsUi();
  if (lockPinInput) lockPinInput.value = '';
  refreshThemeTiles();
  fillCustomInputs();
  settingsEl.classList.remove('hidden');
  const panel = settingsEl.querySelector('.sheet-panel');
  if (panel) panel.scrollTop = 0;
}

function closeSettings() {
  settingsEl.classList.add('hidden');
}

async function withBusy(btn, label, fn) {
  if (btn.disabled) return;
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  try {
    await fn();
  } catch (err) {
    toast((err && err.message) || 'انجام نشد');
  } finally {
    btn.disabled = false;
    btn.textContent = prev;
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) { /* try the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (err) {
    return false;
  }
}

sync.onStatus((st) => {
  const dot = $('sync-dot');
  dot.classList.remove('off', 'idle', 'syncing', 'synced', 'error');
  let cls = 'off';
  let label = 'همگام‌سازی خاموش است';
  if (st.state === 'idle') { cls = 'idle'; label = 'همگام‌سازی روشن است، هنوز همگام نشده'; }
  else if (st.state === 'syncing') { cls = 'syncing'; label = 'در حال همگام‌سازی…'; }
  else if (st.state === 'synced') { cls = 'synced'; label = 'همگام است'; }
  else if (st.state === 'error') { cls = 'error'; label = st.message || 'خطای همگام‌سازی'; }
  dot.classList.add(cls);
  dot.title = label;
  dot.setAttribute('aria-label', label);
  const stateEl = $('sync-state');
  if (stateEl) stateEl.textContent = st.state === 'off' ? '' : label;
});

prefShowFullEl.checked = showFull;
prefShowFullEl.addEventListener('change', () => {
  showFull = prefShowFullEl.checked;
  savePrefs();
  cv.setShowFull(showFull);
  toast(showFull ? 'نمایش کامل روشن شد' : 'نمایش کامل خاموش شد');
});

if (prefSmoothEl) {
  prefSmoothEl.checked = smooth;
  prefSmoothEl.addEventListener('change', () => {
    smooth = prefSmoothEl.checked;
    savePrefs();
    cv.setSmooth(smooth);
    toast(smooth ? 'حرکت نرم روشن شد' : 'حرکت نرم خاموش شد');
  });
}

if (prefMinimapEl) {
  prefMinimapEl.checked = minimapEnabled;
  prefMinimapEl.addEventListener('change', () => {
    minimapEnabled = prefMinimapEl.checked;
    savePrefs();
    if (!minimapEnabled) setMinimapOpen(false);
    syncZoomHudVisibility();
    toast(minimapEnabled ? 'نقشهٔ کوچک روشن شد' : 'نقشهٔ کوچک خاموش شد');
  });
}

if (prefDailyGoalEl) {
  prefDailyGoalEl.value = String(dailyGoal);
  prefDailyGoalEl.addEventListener('change', () => {
    const n = Math.round(Number(prefDailyGoalEl.value));
    if (!Number.isFinite(n)) {
      prefDailyGoalEl.value = String(dailyGoal);
      return;
    }
    dailyGoal = Math.max(1, Math.min(20, n));
    prefDailyGoalEl.value = String(dailyGoal);
    savePrefs();
    today.refresh();
    calendar.refresh();
  });
}

if (prefWeeklyGoalEl) {
  prefWeeklyGoalEl.value = String(weeklyGoal);
  prefWeeklyGoalEl.addEventListener('change', () => {
    const n = Math.round(Number(prefWeeklyGoalEl.value));
    if (!Number.isFinite(n)) {
      prefWeeklyGoalEl.value = String(weeklyGoal);
      return;
    }
    weeklyGoal = Math.max(1, Math.min(7, n));
    prefWeeklyGoalEl.value = String(weeklyGoal);
    savePrefs();
    today.refresh();
    calendar.refresh();
    progress.refresh();
  });
}

const curveBtns = curveRowEl ? [...curveRowEl.querySelectorAll('[data-curve]')] : [];
function refreshCurveBtns() {
  for (const b of curveBtns) {
    const on = Number(b.dataset.curve) === curveScale;
    b.classList.toggle('active-soft', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}
for (const b of curveBtns) {
  b.addEventListener('click', () => {
    const v = Number(b.dataset.curve);
    if (!CURVE_SCALES.includes(v)) return;
    curveScale = v;
    savePrefs();
    cv.setCurveScale(curveScale);
    refreshCurveBtns();
    toast('انحنای طبیعی خطوط: ' + b.textContent.trim());
  });
}
refreshCurveBtns();

$('btn-settings').addEventListener('click', openSettings);
$('sync-dot').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', closeSettings);
settingsEl.addEventListener('click', (e) => { if (e.target === settingsEl) closeSettings(); });

$('sync-create').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  withBusy(btn, 'در حال ساخت…', async () => {
    await sync.createBin($('sync-key').value);
    refreshSyncUi();
    toast('همگام‌سازی روشن شد');
  });
});

$('sync-connect').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  withBusy(btn, 'در حال اتصال…', async () => {
    await sync.connectBin($('sync-key').value, $('sync-bin').value);
    refreshSyncUi();
    toast('به مخزن وصل شد و داده‌ها ادغام شد');
  });
});

$('sync-now').addEventListener('click', (e) => {
  const btn = e.currentTarget;
  withBusy(btn, 'در حال همگام‌سازی…', async () => {
    const ok = await sync.pullNow();
    if (!ok) {
      const st = sync.getStatus();
      if (st.state === 'error') throw new Error(st.message || 'همگام‌سازی ناموفق بود');
      return;
    }
    toast('همگام شد');
  });
});

$('sync-off').addEventListener('click', async () => {
  if (!(await confirmDialog('همگام‌سازی قطع شود؟ داده‌های همین دستگاه می‌ماند.', 'قطع کن'))) return;
  sync.disconnect();
  refreshSyncUi();
  toast('همگام‌سازی قطع شد');
});

$('sync-copy').addEventListener('click', async () => {
  const code = $('sync-bin-code').textContent || '';
  const ok = await copyText(code);
  toast(ok ? 'کپی شد' : 'کپی نشد؛ دستی انتخابش کن');
});

function fileStamp() {
  const d = new Date();
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function canvasToPngBlob(canvas) {
  if (!canvas) return null;
  try {
    const url = canvas.toDataURL('image/png');
    if (!url || url.indexOf('data:image/png') !== 0) return null;
    const bin = atob(url.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  } catch (err) {
    return null;
  }
}

function exportCurrentViewImage() {
  if (mode !== 'beliefs' && mode !== 'action') setMode('beliefs');
  const blob = canvasToPngBlob(cv.exportPngCanvas());
  if (!blob) { toast('ساخت تصویر ناموفق بود'); return; }
  const name = 'belief-light-view-' + fileStamp() + '.png';
  shareOrDownloadImage(blob, name, { title: 'نور باورها' }).then((res) => {
    if (res === 'downloaded') toast('تصویر نمای بوم ذخیره شد');
    else if (res === 'failed') toast('ساخت تصویر ناموفق بود');
  }).catch(() => toast('ساخت تصویر ناموفق بود'));
}

function exportBeliefCard(beliefId) {
  const belief = store.getBelief(beliefId);
  if (!belief) { toast('این باور پیدا نشد'); return; }
  const info = lights.get(beliefId) || null;
  const blob = canvasToPngBlob(buildBeliefCardCanvas(belief, info, themeObj));
  if (!blob) { toast('ساخت کارت ناموفق بود'); return; }
  const name = 'belief-light-card-' + fileStamp() + '.png';
  shareOrDownloadImage(blob, name, { title: 'نور باورها' }).then((res) => {
    if (res === 'downloaded') toast('کارت تصویری ذخیره شد');
    else if (res === 'failed') toast('ساخت کارت ناموفق بود');
  }).catch(() => toast('ساخت کارت ناموفق بود'));
}

function exportCalendarImage() {
  let canvas = null;
  try {
    canvas = buildCalendarCardCanvas(themeObj, { dailyGoal });
  } catch (err) {
    console.error(err);
    canvas = null;
  }
  const blob = canvasToPngBlob(canvas);
  if (!blob) { toast('ساخت تصویر تقویم ناموفق بود'); return; }
  const name = 'belief-light-calendar-' + fileStamp() + '.png';
  shareOrDownloadImage(blob, name, { title: 'نور باورها' }).then((res) => {
    if (res === 'downloaded') toast('تصویر تقویم تمرین ذخیره شد');
    else if (res === 'failed') toast('ساخت تصویر تقویم ناموفق بود');
  }).catch(() => toast('ساخت تصویر تقویم ناموفق بود'));
}

function exportBookletPdf() {
  let blob = null;
  try {
    blob = buildBookletPdf(themeObj, lights);
  } catch (err) {
    console.error(err);
    blob = null;
  }
  if (!blob) { toast('ساخت PDF ناموفق بود'); return; }
  const name = 'belief-light-booklet-' + fileStamp() + '.pdf';
  shareOrDownloadImage(blob, name, { title: 'نور باورها', mime: 'application/pdf' }).then((res) => {
    if (res === 'downloaded') toast('دفترچهٔ PDF ذخیره شد');
    else if (res === 'failed') toast('ساخت PDF ناموفق بود');
  }).catch(() => toast('ساخت PDF ناموفق بود'));
}

function exportMarkdownBooklet() {
  let text = '';
  try {
    text = buildBookletMarkdown(lights);
  } catch (err) {
    console.error(err);
    text = '';
  }
  if (!text) { toast('ساخت خروجی Markdown ناموفق بود'); return; }
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const name = 'belief-light-booklet-' + fileStamp() + '.md';
  shareOrDownloadImage(blob, name, { title: 'نور باورها', mime: 'text/plain' }).then((res) => {
    if (res === 'downloaded') toast('دفترچهٔ Markdown ذخیره شد');
    else if (res === 'failed') toast('ساخت خروجی Markdown ناموفق بود');
  }).catch(() => toast('ساخت خروجی Markdown ناموفق بود'));
}

function openReframe(id) {
  const belief = store.getBelief(id);
  if (!belief) return;
  reframe.open(id);
  setMode('reframe');
}

function openTimeline(id) {
  const belief = store.getBelief(id);
  if (!belief) return;
  timeline.open(id);
  setMode('timeline');
}

function archiveBeliefFromToolbar(id) {
  const belief = store.getBelief(id);
  if (!belief) return;
  if (!store.archiveBelief(id, true)) return;
  cv.clearSelection();
  setMode('archive');
  toast('باور به قفسهٔ بایگانی رفت');
}

function selectionIsArchived(sel) {
  if (!sel) return false;
  if (sel.kind === 'belief') {
    const b = store.getBelief(sel.id);
    return !!(b && b.archived);
  }
  if (sel.kind === 'reason' || sel.kind === 'task') {
    const e = store.getEntity(sel.kind, sel.id);
    if (!e) return false;
    const b = store.getBelief(e.beliefId);
    return !!(b && b.archived);
  }
  return false;
}

$('export-view-image').addEventListener('click', exportCurrentViewImage);
$('export-pdf-booklet').addEventListener('click', exportBookletPdf);
$('export-md-booklet').addEventListener('click', exportMarkdownBooklet);
$('open-archive-shelf').addEventListener('click', () => {
  closeSettings();
  setMode('archive');
});

$('progress-weekly-btn').addEventListener('click', () => setMode('weekly'));
$('progress-journey-btn').addEventListener('click', () => journey.open());
$('progress-calendar-btn').addEventListener('click', () => setMode('calendar'));
$('progress-achievements-btn').addEventListener('click', () => setMode('achievements'));
$('calendar-export-btn').addEventListener('click', exportCalendarImage);
$('today-review-btn').addEventListener('click', () => setMode('review'));

$('export-json').addEventListener('click', () => {
  try {
    const blob = new Blob([store.serialize()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const stamp = d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
    a.href = url;
    a.download = 'belief-light-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('فایل پشتیبان ساخته شد');
  } catch (err) {
    toast('ساخت فایل ناموفق بود');
  }
});

$('import-json').addEventListener('change', async (e) => {
  const input = e.currentTarget;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    store.importJson(text);
    sync.pushSoon(600);
    toast('پشتیبان وارد و با داده‌های فعلی ادغام شد');
  } catch (err) {
    toast((err && err.message) || 'فایل خوانده نشد');
  }
});

// ---------- canvas buttons & keyboard ----------

fabEl.addEventListener('click', () => {
  const view = store.getView();
  openComposer({
    type: 'new-belief',
    world: { x: view.x, y: view.y },
    label: 'باور یا احساس تازه',
    placeholder: 'مثلاً: من می‌توانم…',
    submitLabel: 'بساز',
  });
});

$('link-cancel').addEventListener('click', () => { cv.cancelLink(); });

composerOk.addEventListener('click', submitComposer);
composerCancel.addEventListener('click', () => closeComposer(true));
composerInput.addEventListener('input', () => {
  autoGrowComposer();
  positionFloating();
});
composerInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    submitComposer();
  }
});

let spaceHeld = false;

function isTypingTarget(t) {
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  if (lock.isOpen()) return;
  const typing = isTypingTarget(e.target);
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.altKey && !typing &&
      settingsEl.classList.contains('hidden') &&
      confirmEl.classList.contains('hidden') &&
      !searchOpen && !focus.isOpen() &&
      (mode === 'beliefs' || mode === 'action' || actionWorld.isOpen()) &&
      (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ')) {
    e.preventDefault();
    applyHistory(e.shiftKey ? 'redo' : 'undo');
    return;
  }
  const canvasShortcuts = (mode === 'beliefs' || mode === 'action') &&
    !typing &&
    settingsEl.classList.contains('hidden') &&
    confirmEl.classList.contains('hidden') &&
    !actionWorld.isOpen() && !focus.isOpen() &&
    !e.ctrlKey && !e.metaKey && !e.altKey;
  if (canvasShortcuts) {
    const code = e.code || '';
    if (e.key === '/' || code === 'Slash') {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key === ' ' || code === 'Space') {
      e.preventDefault();
      if (!spaceHeld) { spaceHeld = true; cv.setSpacePan(true); }
      return;
    }
    if (code === 'Equal' || code === 'NumpadAdd' || e.key === '+' || e.key === '=') {
      e.preventDefault();
      cv.zoomStep(1.25);
      return;
    }
    if (code === 'Minus' || code === 'NumpadSubtract' || e.key === '-' || e.key === '_') {
      e.preventDefault();
      cv.zoomStep(1 / 1.25);
      return;
    }
    if (!e.shiftKey && (code === 'Digit0' || code === 'Numpad0' || e.key === '0')) {
      e.preventDefault();
      cv.zoomTo(1);
      return;
    }
    if (e.shiftKey && (code === 'Digit1' || e.key === '!')) {
      e.preventDefault();
      fitViewToBeliefs();
      return;
    }
    if (e.shiftKey && (code === 'Digit2' || e.key === '@')) {
      e.preventDefault();
      if (!cv.zoomToSelection()) toast('چیزی انتخاب نشده');
      return;
    }
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (mode !== 'beliefs' && mode !== 'action') return;
    if (!confirmEl.classList.contains('hidden')) return;
    if (voice.isOpen()) return;
    if (focus.isOpen()) return;
    const sel = cv.getSelection();
    if (!sel) return;
    e.preventDefault();
    if (sel.kind === 'belief') {
      askDelete('این باور و همهٔ دلیل‌ها و کارهایش حذف شود؟', () => store.deleteBelief(sel.id));
    } else if (sel.kind === 'reason') {
      askDelete('این دلیل و دلیل‌های زیرش حذف شود؟', () => store.deleteReason(sel.id));
    } else if (sel.kind === 'task') {
      hideToolbar();
      store.deleteTask(sel.id);
    } else if (sel.kind === 'link') {
      askDelete('این اتصال حذف شود؟', () => store.deleteLink(sel.id));
    }
    return;
  }
  if (e.key !== 'Escape') return;
  if (!confirmEl.classList.contains('hidden')) { settleConfirm(false); return; }
  if (voice.isOpen()) { voice.closeRecorder(); return; }
  if (beliefTagDialogId) { closeBeliefTagDialog(); return; }
  if (journey.isOpen()) { journey.close(); return; }
  if (focus.isOpen()) { focus.close(); return; }
  if (searchOpen) { closeSearch(); return; }
  if (!settingsEl.classList.contains('hidden')) { closeSettings(); return; }
  if (mode === 'notes' && notes.closeTransient()) return;
  if (mode === 'intention' && intentions.closeTransient()) return;
  if (sheetBeliefId) { closeReasonSheet(); return; }
  if (tagPickerId) { closeTagPicker(); return; }
  if (readerId) { closeReader(true); return; }
  if (actionWorld.isOpen()) { actionWorld.close(); return; }
  if (composerState) { closeComposer(true); return; }
  if (!linkHintEl.classList.contains('hidden')) { cv.cancelLink(); return; }
  cv.clearSelection();
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.key === ' ') {
    if (spaceHeld) {
      spaceHeld = false;
      cv.setSpacePan(false);
    }
  }
});

window.addEventListener('blur', () => {
  if (spaceHeld) {
    spaceHeld = false;
    cv.setSpacePan(false);
  }
});

function checkDailyReset() {
  updateReviewBadge();
  if (!store.resetDailyTasks()) return;
  actionWorld.refresh();
  today.refresh();
  focus.refresh();
}

function checkAutoTheme() {
  if (!autoTheme) return;
  if (effectiveThemeId() !== appliedThemeId) {
    applyThemeState();
    return;
  }
  if (!settingsEl.classList.contains('hidden')) updateAutoThemeStatus();
}

function markActivity() {
  if (lock.isOpen()) return;
  lastActivityAt = Date.now();
}

function engageAutoLock() {
  if (!lockEnabled || !lockHash || lock.isOpen()) return;
  lock.clearSession();
  document.documentElement.classList.add('lock-pending');
  lock.show();
}

function checkAutoLock() {
  if (!lockEnabled || !lockHash || !autoLockMinutes) return;
  if (lock.isOpen()) return;
  if (Date.now() - lastActivityAt >= autoLockMinutes * 60 * 1000) engageAutoLock();
}

for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'input']) {
  window.addEventListener(ev, markActivity, { passive: true, capture: true });
}

window.addEventListener('resize', () => { positionFloating(); });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => { positionFloating(); });
}
window.addEventListener('pagehide', () => { store.flushSave(); });
window.addEventListener('focus', checkAutoLock);
window.addEventListener('focus', checkDailyReset);
window.addEventListener('focus', checkAutoTheme);
setInterval(checkAutoLock, 10 * 1000);
setInterval(checkDailyReset, 60 * 1000);
setInterval(checkAutoTheme, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flushSave();
  else {
    checkAutoLock();
    checkDailyReset();
    checkAutoTheme();
  }
});

// ---------- start ----------

if (!customColors) customColors = defaultCustomColors();
buildAutoThemeSelects();
themeObj = buildTheme(effectiveThemeId(), customColors);
appliedThemeId = themeObj.id;
applyThemeVars(themeObj);
cv.setTheme(themeObj.canvas);
buildThemeList();
refreshAutoThemeUi();
updateReviewBadge();
cv.setShowFull(showFull);
cv.setSmooth(smooth);
cv.setCurveScale(curveScale);
syncZoomHudVisibility();
cv.setLights(lights);
actionWorld.setLights(lights);
intentions.setLights(lights);
today.setLights(lights);
progress.setLights(lights);
focus.setLights(lights);
archive.setLights(lights);
updateIntro();
if (lockEnabled && lockHash && !lock.isSessionUnlocked()) {
  lock.show();
} else {
  lock.hide();
  document.documentElement.classList.remove('lock-pending');
}
sync.attach();
