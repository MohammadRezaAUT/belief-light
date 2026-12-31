// Belief Light — shared daily mood card, missing-day carry-forward series and stats

import { getMood, setMood, listMoods, faNum } from './store.js';
import { J_MONTHS, dateToJalaliParts } from './jalali.js';

export function dayKeyOf(d) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

export function todayDayKey() {
  return dayKeyOf(new Date());
}

export function parseDayKey(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
}

export function addDaysToKey(day, delta) {
  const d = parseDayKey(day);
  if (!d) return day;
  d.setDate(d.getDate() + delta);
  return dayKeyOf(d);
}

export function jalaliDayLabel(day) {
  const d = parseDayKey(day);
  if (!d) return String(day || '');
  const p = dateToJalaliParts(d);
  if (!p) return String(day || '');
  return faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '');
}

export function moodScoreLabel(score) {
  const n = Math.round(Number(score));
  if (!Number.isFinite(n)) return '';
  return faNum(n) + ' از ۱۰';
}

export function buildMoodSeries(days = 30, now = new Date()) {
  const count = Math.max(1, Math.round(Number(days) || 30));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  const todayKey = dayKeyOf(today);
  const startKey = addDaysToKey(todayKey, -(count - 1));
  const moods = listMoods();
  const map = new Map();
  let last = null;
  for (const m of moods) {
    map.set(m.day, m.score);
    if (m.day < startKey) last = m.score;
  }
  const series = [];
  for (let i = 0; i < count; i++) {
    const key = addDaysToKey(startKey, i);
    const raw = map.has(key) ? map.get(key) : null;
    if (raw != null) last = raw;
    series.push({
      day: key,
      recorded: raw != null,
      score: raw,
      value: raw != null ? raw : last,
      carried: raw == null && last != null,
    });
  }
  return series;
}

export function moodStats(series) {
  const values = series.map((p) => p.value).filter((v) => v != null);
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const last7 = series.slice(-7).map((p) => p.value).filter((v) => v != null);
  const prev7 = series.slice(-14, -7).map((p) => p.value).filter((v) => v != null);
  const avgLast = last7.length ? last7.reduce((a, b) => a + b, 0) / last7.length : null;
  const avgPrev = prev7.length ? prev7.reduce((a, b) => a + b, 0) / prev7.length : null;
  let delta = null;
  let trend = 'none';
  if (avgLast != null && avgPrev != null) {
    delta = avgLast - avgPrev;
    if (Math.abs(delta) < 0.05) trend = 'flat';
    else trend = delta > 0 ? 'up' : 'down';
  }
  return { avg, avgLast, avgPrev, delta, trend, count: values.length };
}

export function createMoodCard({ onChange } = {}) {
  const key = todayDayKey();
  const selected = getMood(key);
  const card = document.createElement('section');
  card.className = 'mood-card';
  card.setAttribute('aria-label', 'حال امروز');

  const head = document.createElement('div');
  head.className = 'mood-head';
  const titleWrap = document.createElement('div');
  const kicker = document.createElement('div');
  kicker.className = 'mood-kicker';
  kicker.textContent = 'حال امروز';
  const title = document.createElement('div');
  title.className = 'mood-title';
  title.textContent = 'حال امروزت از ۱ تا ۱۰ چند است؟';
  titleWrap.append(kicker, title);
  const status = document.createElement('div');
  status.className = 'mood-status' + (selected ? ' done' : '');
  status.textContent = selected ? 'امروز ثبت شد: ' + moodScoreLabel(selected) : 'عدد را بزن تا ثبت شود';
  head.append(titleWrap, status);

  const row = document.createElement('div');
  row.className = 'mood-scale';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'نمرهٔ حال امروز');
  for (let i = 1; i <= 10; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mood-btn' + (selected === i ? ' active' : '');
    b.textContent = faNum(i);
    b.setAttribute('aria-pressed', selected === i ? 'true' : 'false');
    b.setAttribute('aria-label', 'حال امروز ' + faNum(i) + ' از ۱۰');
    b.addEventListener('click', () => {
      setMood(todayDayKey(), i);
      if (onChange) onChange(i);
    });
    row.append(b);
  }
  const hint = document.createElement('p');
  hint.className = 'mood-hint';
  hint.textContent = '۱ یعنی خیلی پایین و ۱۰ یعنی خیلی بالا؛ روزهای بدون ثبت در نمودار با نمرهٔ روز قبل ادامه پیدا می‌کنند.';
  card.append(head, row, hint);
  return card;
}
