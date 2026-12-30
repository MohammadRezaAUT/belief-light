// Belief Light — the Markdown booklet: every belief with its reasons and tasks,
// and all notes, as a plain Markdown text file for keeping or moving elsewhere.

import { getDoc, listBeliefs, listNotes, rankLabel, faNum } from './store.js';
import { J_MONTHS, dateToJalaliParts } from './jalali.js';

function pad2(n) { return String(n).padStart(2, '0'); }

function formatJalali(p, withTime) {
  if (!p) return '';
  let s = faNum(p.jd) + ' ' + (J_MONTHS[p.jm - 1] || '') + ' ' + faNum(p.jy);
  if (withTime) s += ' · ' + faNum(pad2(Number(p.h) || 0)) + ':' + faNum(pad2(Number(p.mi) || 0));
  return s;
}

function formatMs(ms, withTime) {
  return formatJalali(dateToJalaliParts(new Date(Number(ms) || 0)), withTime);
}

function noteDate(n) {
  if (n.dateOverride) return formatJalali(n.dateOverride, true);
  return formatMs(n.createdAt, true);
}

function oneLine(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function firstLine(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  const line = s.split('\n')[0].trim();
  return line.length > 60 ? line.slice(0, 60) + '…' : line;
}

function pushItem(out, indent, prefix, text) {
  const raw = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const parts = raw ? raw.split('\n') : [''];
  out.push(indent + prefix + parts[0].trim());
  for (let i = 1; i < parts.length; i++) {
    out.push(indent + '  ' + parts[i].trim());
  }
}

function orderedReasons(doc, beliefId) {
  const all = Object.values(doc.reasons).filter((r) => !r.deleted && r.beliefId === beliefId);
  const byParent = new Map();
  for (const r of all) {
    const key = r.parentId || '';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(r);
  }
  for (const arr of byParent.values()) {
    arr.sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  }
  const out = [];
  const seen = new Set();
  const walk = (parentId, depth) => {
    for (const r of byParent.get(parentId) || []) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ r, depth });
      walk(r.id, depth + 1);
    }
  };
  walk('', 0);
  for (const r of all) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ r, depth: 0 });
  }
  return out;
}

export function buildBookletMarkdown(lightsMap) {
  const doc = getDoc();
  const lines = [];
  lines.push('# نور باورها — دفترچهٔ باورها');
  lines.push('');
  const todayText = formatMs(Date.now(), false);
  if (todayText) {
    lines.push('تاریخ: ' + todayText);
    lines.push('');
  }

  lines.push('## باورها');
  lines.push('');
  const beliefs = listBeliefs().slice().sort((a, b) =>
    ((a.createdAt || 0) - (b.createdAt || 0)) || String(a.id).localeCompare(String(b.id)));
  if (!beliefs.length) {
    lines.push('هنوز باوری ساخته نشده.');
    lines.push('');
  }
  for (const b of beliefs) {
    const info = lightsMap instanceof Map ? lightsMap.get(b.id) : null;
    const rank = info ? Number(info.rank) || 0 : 0;
    lines.push('### ' + (oneLine(b.text) || 'باور بی‌متن'));
    lines.push('');
    if (info) {
      lines.push('- ' + rankLabel(rank));
    }
    const tags = (Array.isArray(b.tags) ? b.tags : [])
      .map((t) => (t && t.name ? String(t.name) : '')).filter(Boolean);
    if (tags.length) lines.push('- برچسب‌ها: ' + tags.join('، '));
    if (info || tags.length) lines.push('');

    lines.push('#### دلیل‌ها');
    lines.push('');
    const reasons = orderedReasons(doc, b.id);
    if (!reasons.length) {
      lines.push('_هنوز دلیلی برای این باور نوشته نشده._');
    } else {
      for (const item of reasons) {
        pushItem(lines, '  '.repeat(item.depth), '- ', item.r.text || '');
      }
    }
    lines.push('');

    lines.push('#### کارها');
    lines.push('');
    const tasks = Object.values(doc.tasks)
      .filter((t) => !t.deleted && t.beliefId === b.id)
      .sort((a, c) => ((a.createdAt || 0) - (c.createdAt || 0)) || String(a.id).localeCompare(String(c.id)));
    if (!tasks.length) {
      lines.push('_هنوز کاری برای این باور نوشته نشده._');
    } else {
      for (const t of tasks) {
        pushItem(lines, '', t.done ? '- [x] ' : '- [ ] ', t.text || '');
      }
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  lines.push('## یادداشت‌ها');
  lines.push('');
  const notes = listNotes();
  if (!notes.length) {
    lines.push('هنوز یادداشتی نیست.');
    lines.push('');
  }
  for (const n of notes) {
    const title = oneLine(n.title) || oneLine(firstLine(n.body)) || 'یادداشت بی‌عنوان';
    lines.push('### ' + title);
    lines.push('');
    const when = noteDate(n);
    if (when) lines.push('- تاریخ: ' + when);
    if (n.category) lines.push('- دسته: ' + n.category);
    const tags = (Array.isArray(n.tags) ? n.tags : []).map((t) => String(t || '').trim()).filter(Boolean);
    if (tags.length) lines.push('- برچسب‌ها: ' + tags.join('، '));
    if (when || n.category || tags.length) lines.push('');
    const body = String(n.body || '').trim();
    if (body) {
      lines.push(body);
      lines.push('');
    }
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
