// Belief Light — small, dependency-free SVG charts, donut gauges and count-up helpers

import { faNum } from './store.js';

export function prefersReducedMotion() {
  try {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (err) {
    return false;
  }
}

export function faDecimal(value, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const fixed = n.toFixed(Math.max(0, Math.min(3, digits)));
  return faNum(fixed).replace('.', '٫');
}

export function animateNumber(el, from, to, opts = {}) {
  if (!el) return;
  const digits = Math.max(0, Math.min(3, Number(opts.digits) || 0));
  const suffix = opts.suffix || '';
  const duration = Math.max(0, Number(opts.duration) || 650);
  const format = (v) => faDecimal(v, digits) + suffix;
  if (prefersReducedMotion() || duration <= 0) {
    el.textContent = format(to);
    return;
  }
  if (el._countRaf) cancelAnimationFrame(el._countRaf);
  const start = Number.isFinite(Number(from)) ? Number(from) : 0;
  const end = Number.isFinite(Number(to)) ? Number(to) : 0;
  const t0 = performance.now();
  const tick = (ts) => {
    const t = Math.min(1, (ts - t0) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(start + (end - start) * eased);
    if (t < 1) el._countRaf = requestAnimationFrame(tick);
    else { el._countRaf = 0; el.textContent = format(end); }
  };
  el._countRaf = requestAnimationFrame(tick);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createDonut({
  segments = [], size = 148, thickness = 13, centerTitle = '', centerSub = '',
  ariaLabel = '', animate = true, max = null,
} = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'donut';
  wrap.style.width = size + 'px';
  wrap.style.height = size + 'px';

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'donut-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', ariaLabel || centerTitle || 'نمودار دایره‌ای');
  const r = (size - thickness) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const C = 2 * Math.PI * r;

  const track = document.createElementNS(SVG_NS, 'circle');
  track.setAttribute('cx', String(cx));
  track.setAttribute('cy', String(cy));
  track.setAttribute('r', String(r));
  track.setAttribute('fill', 'none');
  track.setAttribute('stroke-width', String(thickness));
  track.setAttribute('class', 'donut-track');
  svg.append(track);

  const sumValues = segments.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0);
  const total = Number.isFinite(Number(max)) && Number(max) > 0 ? Math.max(sumValues, Number(max)) : sumValues;
  let offset = 0;
  const animated = [];
  if (total > 0) {
    for (const s of segments) {
      const val = Math.max(0, Number(s.value) || 0);
      if (val <= 0) continue;
      const len = (val / total) * C;
      const seg = document.createElementNS(SVG_NS, 'circle');
      seg.setAttribute('cx', String(cx));
      seg.setAttribute('cy', String(cy));
      seg.setAttribute('r', String(r));
      seg.setAttribute('fill', 'none');
      seg.setAttribute('stroke-width', String(thickness));
      seg.setAttribute('class', 'donut-seg' + (s.className ? ' ' + s.className : ''));
      if (s.color) seg.style.stroke = s.color;
      seg.setAttribute('transform', `rotate(-90 ${cx} ${cy})`);
      seg.style.strokeDashoffset = String(-offset);
      if (animate && !prefersReducedMotion()) {
        seg.style.strokeDasharray = `0 ${C}`;
        animated.push({ seg, len });
      } else {
        seg.setAttribute('stroke-dasharray', `${len} ${Math.max(0, C - len)}`);
      }
      svg.append(seg);
      offset += len;
    }
  }

  const center = document.createElement('div');
  center.className = 'donut-center';
  if (centerTitle) {
    const t = document.createElement('span');
    t.className = 'donut-title';
    t.textContent = centerTitle;
    center.append(t);
  }
  if (centerSub) {
    const s = document.createElement('span');
    s.className = 'donut-sub';
    s.textContent = centerSub;
    center.append(s);
  }
  wrap.append(svg, center);

  if (animated.length) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const { seg, len } of animated) {
          seg.style.strokeDasharray = `${len} ${Math.max(0, C - len)}`;
        }
      });
    });
  }
  return wrap;
}

export function createLegend(items = []) {
  const list = document.createElement('div');
  list.className = 'pr-legend';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'pr-legend-row';
    const dot = document.createElement('span');
    dot.className = 'pr-legend-dot';
    if (item.color) dot.style.background = item.color;
    if (item.className) dot.classList.add(item.className);
    const label = document.createElement('span');
    label.className = 'pr-legend-label';
    label.textContent = item.label || '';
    const val = document.createElement('span');
    val.className = 'pr-legend-val';
    val.textContent = item.value != null ? String(item.value) : '';
    row.append(dot, label, val);
    list.append(row);
  }
  return list;
}

export function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) el.setAttribute(k, String(v));
  }
  return el;
}
