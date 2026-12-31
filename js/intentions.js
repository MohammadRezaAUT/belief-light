// Belief Light — the intention tables: a letter with a wavy halo, a 0..100
// percentage from capped feeling ranks, and editable intents, feelings and now-items.

import {
  listTables, addTable, findTableByLetter, deleteTable, getTable, setTableLetter,
  listIntents, addIntent, deleteIntent, setIntentText,
  listNowItems, addNowItem, deleteNowItem, setNowItemText,
  listTableBeliefs, addTableBelief, deleteTableBelief,
  listBeliefs, getBelief, setText, rankColor, rankLabel, faNum,
} from './store.js';
import { createDonut, animateNumber, faDecimal } from './charts.js';

const PALETTE = [
  [255, 206, 130],
  [200, 170, 255],
  [140, 240, 210],
  [255, 170, 180],
  [140, 214, 255],
];

function paletteFor(table) {
  let h = 0;
  const src = table.id + table.letter;
  for (let i = 0; i < src.length; i++) h = (Math.imul(h, 31) + src.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function wavyPath(cx, cy, R, amp, waves, phase) {
  const steps = 96;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = R + Math.sin(a * waves + phase) * amp;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
  }
  return d + 'Z';
}

export function createIntentions({ onOpenBelief, onConfirm, onToast }) {
  const root = document.getElementById('intentions');
  const lettersEl = document.getElementById('intent-letters');
  const boardEl = document.getElementById('intent-board');
  const addTableBtn = document.getElementById('intent-add-table');

  const letterDialog = document.getElementById('letter-dialog');
  const letterInput = document.getElementById('letter-input');
  const letterOk = document.getElementById('letter-ok');
  const letterCancel = document.getElementById('letter-cancel');

  const picker = document.getElementById('feeling-picker');
  const pickerList = document.getElementById('feeling-picker-list');
  const pickerClose = document.getElementById('feeling-picker-close');

  let lightsMap = new Map();
  let boardId = null;
  let boardRefs = null;
  let pickerFor = null;
  let letterResolve = null;
  let editingRowId = '';
  let editingFeelingId = '';
  let editingTable = false;
  const lastPct = new Map();

  function toast(msg) { if (onToast) onToast(msg); }

  function tablePercent(tableId) {
    const rows = listTableBeliefs(tableId);
    let sum = 0;
    let count = 0;
    const details = [];
    for (const tb of rows) {
      const belief = getBelief(tb.beliefId);
      if (!belief) continue;
      const info = lightsMap.get(belief.id);
      const rank = Math.max(0, Math.min(10, info ? Number(info.rank) || 0 : 0));
      const capped = Math.min(rank, 8);
      const pct = (capped / 8) * 100;
      sum += pct;
      count += 1;
      details.push({ tb, belief, rank, pct, capped: rank > 8.0001 });
    }
    return { pct: count ? sum / count : null, count, details };
  }

  function pctColor(pct) {
    const col = rankColor(Math.max(0, Math.min(10, (pct / 100) * 10)));
    return `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
  }

  function makeMiniGauge(table) {
    const tp = tablePercent(table.id);
    const pct = tp.pct;
    const wrap = document.createElement('div');
    wrap.className = 'letter-pct';
    const donut = createDonut({
      segments: pct == null ? [] : [{ value: pct, color: pctColor(pct) }],
      size: 54,
      thickness: 6,
      centerTitle: pct == null ? '—' : faDecimal(Math.round(pct), 0) + '٪',
      ariaLabel: 'درصد نیت جدول ' + table.letter + ' ' + (pct == null ? 'بدون احساس' : faDecimal(Math.round(pct), 0) + ' درصد'),
      animate: false,
      max: 100,
    });
    wrap.append(donut);
    const small = document.createElement('span');
    small.className = 'letter-pct-label';
    small.textContent = pct == null ? 'بدون احساس' : 'درصد نیت';
    wrap.append(small);
    return wrap;
  }

  // ---------- the letter medallion ----------

  function makeMedallion(table) {
    const col = paletteFor(table);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'letter';
    btn.style.setProperty('--lc', `${col[0]}, ${col[1]}, ${col[2]}`);
    btn.setAttribute('aria-label', 'جدول حرف ' + table.letter);

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'letter-halo');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('aria-hidden', 'true');

    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('class', 'wave wave-a');
    p1.setAttribute('d', wavyPath(60, 60, 50, 5.2, 5, 0));

    const p2 = document.createElementNS(svgNS, 'path');
    p2.setAttribute('class', 'wave wave-b');
    p2.setAttribute('d', wavyPath(60, 60, 42, 3.6, 8, 1.4));

    svg.append(p1, p2);

    const glyph = document.createElement('span');
    glyph.className = 'letter-glyph';
    glyph.textContent = table.letter;

    btn.append(svg, glyph);
    return btn;
  }

  // ---------- letters gallery ----------

  function renderLetters() {
    while (lettersEl.firstChild) lettersEl.removeChild(lettersEl.firstChild);
    const tables = listTables();
    if (!tables.length) {
      const empty = document.createElement('div');
      empty.className = 'int-empty';
      const h = document.createElement('p');
      h.className = 'int-empty-title';
      h.textContent = 'هنوز جدولی نساخته‌ای';
      const p = document.createElement('p');
      p.textContent = '«+ حرف تازه» را بزن؛ مثلاً حرف «د» را انتخاب کن تا دورش هالهٔ موج‌دار بگیرد و جدولش باز شود.';
      empty.append(h, p);
      lettersEl.append(empty);
      return;
    }
    for (const t of tables) {
      const cell = document.createElement('div');
      cell.className = 'letter-cell';
      const btn = makeMedallion(t);
      btn.addEventListener('click', () => openBoard(t.id));
      cell.append(btn, makeMiniGauge(t));
      lettersEl.append(cell);
    }
  }

  // ---------- the table board ----------

  function focusEditInput() {
    requestAnimationFrame(() => {
      const input = boardEl.querySelector('.row-edit-input');
      if (!input) return;
      try {
        input.focus({ preventScroll: true });
        const len = input.value.length;
        input.setSelectionRange(len, len);
      } catch (err) { /* ignore */ }
    });
  }

  function rowActions(label, onEdit, onDelete) {
    const wrap = document.createElement('div');
    wrap.className = 'row-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'row-edit';
    edit.textContent = 'ویرایش';
    edit.setAttribute('aria-label', label + ' را ویرایش کن');
    edit.addEventListener('click', onEdit);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'row-del';
    del.textContent = '×';
    del.setAttribute('aria-label', label + ' را حذف کن');
    del.addEventListener('click', onDelete);
    wrap.append(edit, del);
    return wrap;
  }

  function inlineEdit(value, placeholder, onSave, onCancel) {
    const wrap = document.createElement('div');
    wrap.className = 'row-edit-wrap';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'row-edit-input';
    input.value = value || '';
    input.placeholder = placeholder || '';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', placeholder || 'ویرایش');
    const actions = document.createElement('div');
    actions.className = 'row-edit-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn primary small';
    save.textContent = 'ذخیره';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn small';
    cancel.textContent = 'انصراف';
    const submit = () => {
      const ok = onSave(input.value, input);
      if (ok === false) { try { input.focus(); } catch (err) { /* ignore */ } }
    };
    save.addEventListener('click', submit);
    cancel.addEventListener('click', onCancel);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        submit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    });
    actions.append(save, cancel);
    wrap.append(input, actions);
    return wrap;
  }

  function intentRow(it) {
    const li = document.createElement('li');
    li.className = 'intent-row' + (editingRowId === it.id ? ' editing' : '');
    li.dataset.id = it.id;

    const dot = document.createElement('span');
    dot.className = 'intent-dot';
    dot.setAttribute('aria-hidden', 'true');

    if (editingRowId === it.id) {
      const editor = inlineEdit(it.text || '', 'نیت…', (value) => {
        if (!setIntentText(it.id, value)) {
          toast('متن نیت نمی‌تواند خالی باشد');
          return false;
        }
        editingRowId = '';
        renderBoard();
        return true;
      }, () => { editingRowId = ''; renderBoard(); });
      li.append(dot, editor);
      return li;
    }

    const text = document.createElement('div');
    text.className = 'intent-text';
    text.textContent = it.text || '';

    const actions = rowActions('این نیت', () => {
      editingFeelingId = '';
      editingRowId = it.id;
      renderBoard();
      focusEditInput();
    }, () => {
      deleteIntent(it.id);
      li.remove();
      updateCounts();
    });

    li.append(dot, text, actions);
    return li;
  }

  function nowRow(item) {
    const li = document.createElement('li');
    li.className = 'intent-row now-row' + (editingRowId === item.id ? ' editing' : '');
    li.dataset.id = item.id;

    const dot = document.createElement('span');
    dot.className = 'intent-dot now-dot';
    dot.setAttribute('aria-hidden', 'true');

    if (editingRowId === item.id) {
      const editor = inlineEdit(item.text || '', 'همین حالا…', (value) => {
        if (!setNowItemText(item.id, value)) {
          toast('این مورد نمی‌تواند خالی باشد');
          return false;
        }
        editingRowId = '';
        renderBoard();
        return true;
      }, () => { editingRowId = ''; renderBoard(); });
      li.append(dot, editor);
      return li;
    }

    const text = document.createElement('div');
    text.className = 'intent-text';
    text.textContent = item.text || '';

    const actions = rowActions('این مورد', () => {
      editingFeelingId = '';
      editingRowId = item.id;
      renderBoard();
      focusEditInput();
    }, () => {
      deleteNowItem(item.id);
      li.remove();
      updateCounts();
    });

    li.append(dot, text, actions);
    return li;
  }

  function feelingRow(tb) {
    const belief = getBelief(tb.beliefId);
    const li = document.createElement('li');
    li.className = 'feeling-row' + (editingFeelingId === tb.id ? ' editing' : '');
    if (!belief) return li;

    const info = lightsMap.get(belief.id);
    const rank = info ? info.rank : 0;
    const col = rankColor(rank);
    const cappedPct = (Math.min(rank, 8) / 8) * 100;

    const dot = document.createElement('span');
    dot.className = 'feeling-dot';
    dot.style.background = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
    dot.style.boxShadow = `0 0 10px rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.6)`;
    dot.setAttribute('aria-hidden', 'true');

    if (editingFeelingId === tb.id) {
      const editor = inlineEdit(belief.text || '', 'نام احساس…', async (value) => {
        const clean = String(value || '').trim();
        if (!clean) { toast('نام احساس نمی‌تواند خالی باشد'); return false; }
        if (clean === belief.text) {
          editingFeelingId = '';
          renderBoard();
          return true;
        }
        const ok = onConfirm
          ? await onConfirm('نام این احساس در همه‌جا (بوم، باورها و دفترچه) تغییر می‌کند. ادامه؟', 'تغییر نام')
          : true;
        if (!ok) return true;
        editingFeelingId = '';
        if (!setText('belief', belief.id, clean)) {
          toast('نام احساس نمی‌تواند خالی باشد');
          editingFeelingId = tb.id;
          renderBoard();
          focusEditInput();
          return true;
        }
        if (boardId) renderBoard();
        return true;
      }, () => { editingFeelingId = ''; renderBoard(); });
      li.append(dot, editor);
      return li;
    }

    const body = document.createElement('button');
    body.type = 'button';
    body.className = 'feeling-body';
    body.title = 'بازکردن میدان عمل';

    const name = document.createElement('span');
    name.className = 'feeling-text';
    name.textContent = belief.text;

    const chip = document.createElement('span');
    chip.className = 'feeling-rank rank-chip';
    chip.textContent = rankLabel(rank);
    chip.style.color = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
    chip.style.borderColor = `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.45)`;

    const pctChip = document.createElement('span');
    pctChip.className = 'feeling-pct';
    pctChip.textContent = faDecimal(Math.round(cappedPct), 0) + '٪';
    pctChip.title = rank > 8.0001 ? 'سقف اثر ۸ از ۱۰' : 'سهم سقف‌خورده در درصد نیت';
    if (rank > 8.0001) {
      const capMark = document.createElement('span');
      capMark.className = 'feeling-cap';
      capMark.textContent = 'سقف اثر ۸';
      pctChip.append(capMark);
    }

    body.append(name, chip, pctChip);
    body.addEventListener('click', () => {
      if (onOpenBelief) onOpenBelief(belief.id);
    });

    const actions = rowActions('این احساس', () => {
      editingRowId = '';
      editingFeelingId = tb.id;
      renderBoard();
      focusEditInput();
    }, () => {
      deleteTableBelief(tb.id);
      renderBoard();
    });

    li.append(dot, body, actions);
    return li;
  }

  function renderFeelings() {
    if (!boardId || !boardRefs) return;
    const { feelList, feelEmpty } = boardRefs;
    while (feelList.firstChild) feelList.removeChild(feelList.firstChild);
    const rows = listTableBeliefs(boardId);
    feelEmpty.classList.toggle('hidden', rows.length > 0);
    for (const tb of rows) feelList.append(feelingRow(tb));
    updateCounts();
  }

  function updateCounts() {
    if (!boardId || !boardRefs) return;
    const intents = listIntents(boardId);
    const feels = listTableBeliefs(boardId);
    const nows = listNowItems(boardId);
    if (boardRefs.intCount) boardRefs.intCount.textContent = intents.length ? faNum(intents.length) : '';
    if (boardRefs.feelCount) boardRefs.feelCount.textContent = feels.length ? faNum(feels.length) : '';
    if (boardRefs.nowCount) boardRefs.nowCount.textContent = nows.length ? faNum(nows.length) : '';
  }

  function makeBoardGauge(table) {
    const tp = tablePercent(table.id);
    const wrap = document.createElement('div');
    wrap.className = 'board-gauge';
    const donut = createDonut({
      segments: tp.pct == null ? [] : [{ value: tp.pct, color: pctColor(tp.pct) }],
      size: 78,
      thickness: 9,
      centerTitle: tp.pct == null ? '—' : faDecimal(Math.round(tp.pct), 0) + '٪',
      centerSub: 'درصد نیت',
      ariaLabel: 'درصد نیت جدول ' + table.letter + ' ' + (tp.pct == null ? 'بدون احساس' : faDecimal(Math.round(tp.pct), 0) + ' درصد'),
      animate: true,
      max: 100,
    });
    if (tp.pct != null) {
      const titleEl = donut.querySelector('.donut-title');
      const prev = lastPct.has(table.id) ? lastPct.get(table.id) : 0;
      if (titleEl) animateNumber(titleEl, prev, tp.pct, { digits: 0, suffix: '٪', duration: 650 });
      lastPct.set(table.id, tp.pct);
    } else {
      lastPct.delete(table.id);
    }
    const info = document.createElement('div');
    info.className = 'board-gauge-info';
    const title = document.createElement('div');
    title.className = 'board-gauge-title';
    title.textContent = 'درصد نیت این جدول';
    const hint = document.createElement('div');
    hint.className = 'board-gauge-hint';
    if (tp.pct == null) {
      hint.textContent = 'هنوز احساسی به این جدول وصل نیست.';
    } else {
      const anyCapped = tp.details.some((d) => d.capped);
      hint.textContent = 'میانگین احساس‌های وصل‌شده با سقف ۸ از ۱۰' + (anyCapped ? ' (نمره‌های بالای ۸ کامل حساب شده‌اند)' : '');
    }
    info.append(title, hint);
    wrap.append(donut, info);
    return wrap;
  }

  function renderBoard() {
    const table = getTable(boardId);
    if (!table) { closeBoard(); return; }
    while (boardEl.firstChild) boardEl.removeChild(boardEl.firstChild);

    const head = document.createElement('div');
    head.className = 'board-head';

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn small';
    back.textContent = 'همهٔ حروف';
    back.addEventListener('click', closeBoard);

    const med = makeMedallion(table);
    const gauge = makeBoardGauge(table);

    const headActions = document.createElement('div');
    headActions.className = 'board-head-actions';

    const editLetter = document.createElement('button');
    editLetter.type = 'button';
    editLetter.className = 'btn small';
    editLetter.textContent = 'ویرایش حرف';
    editLetter.addEventListener('click', () => {
      editingTable = true;
      editingRowId = '';
      editingFeelingId = '';
      renderBoard();
    });

    const delTable = document.createElement('button');
    delTable.type = 'button';
    delTable.className = 'btn small ghost-danger';
    delTable.textContent = 'حذف جدول';
    delTable.addEventListener('click', async () => {
      const msg = 'جدول «' + table.letter + '» با نیت‌ها و احساساتش حذف شود؟';
      const ok = onConfirm ? await onConfirm(msg, 'حذف') : true;
      if (!ok) return;
      deleteTable(table.id);
      closeBoard();
    });
    headActions.append(editLetter, delTable);
    head.append(back, med, gauge, headActions);

    if (editingTable) {
      const editor = inlineEdit(table.letter || '', 'حرف (حداکثر ۲ نویسه)', (value) => {
        const clean = String(value || '').trim().slice(0, 2);
        if (!clean) { toast('حرف جدول نمی‌تواند خالی باشد'); return false; }
        if (clean !== table.letter && findTableByLetter(clean)) {
          toast('این حرف قبلاً برای جدول دیگری استفاده شده');
          return false;
        }
        if (clean !== table.letter && !setTableLetter(table.id, clean)) {
          toast('حرف جدول عوض نشد');
          return false;
        }
        editingTable = false;
        renderBoard();
        renderLetters();
        return true;
      }, () => { editingTable = false; renderBoard(); });
      editor.classList.add('board-letter-edit');
      head.append(editor);
    }

    const grid = document.createElement('div');
    grid.className = 'board-grid';

    // intents (right column in RTL)
    const intCol = document.createElement('section');
    intCol.className = 'board-col col-intent';
    const intHead = document.createElement('h2');
    intHead.className = 'col-title';
    intHead.textContent = 'نیت (افکار)';
    const intCount = document.createElement('span');
    intCount.className = 'col-count';
    intHead.append(intCount);
    const intHint = document.createElement('p');
    intHint.className = 'col-hint';
    intHint.textContent = 'آنچه دوست دارم و می‌خواهم؛ تا جایی که می‌توانم مشخص می‌کنم.';
    const intList = document.createElement('ul');
    intList.className = 'board-list';
    const intForm = document.createElement('form');
    intForm.className = 'board-add';
    const intInput = document.createElement('input');
    intInput.type = 'text';
    intInput.className = 'board-input';
    intInput.placeholder = 'نیتی تازه… (اینتر)';
    intInput.autocomplete = 'off';
    intInput.spellcheck = false;
    intInput.setAttribute('aria-label', 'نیت تازه');
    intForm.append(intInput);
    intForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = intInput.value.trim();
      if (!text) { intInput.focus(); return; }
      const it = addIntent(table.id, text);
      if (it) intList.append(intentRow(it));
      intInput.value = '';
      updateCounts();
      intInput.focus({ preventScroll: true });
    });
    intCol.append(intHead, intHint, intList, intForm);

    // feelings (left column in RTL)
    const feelCol = document.createElement('section');
    feelCol.className = 'board-col col-feeling';
    const feelHead = document.createElement('h2');
    feelHead.className = 'col-title';
    feelHead.textContent = 'احساسات';
    const feelCount = document.createElement('span');
    feelCount.className = 'col-count';
    feelHead.append(feelCount);
    const feelHint = document.createElement('p');
    feelHint.className = 'col-hint';
    feelHint.textContent = 'اگر این نیت‌ها را همین حالا داشتم، چه احساس و باورهایی می‌داشتم؟';
    const feelEmpty = document.createElement('p');
    feelEmpty.className = 'col-empty';
    feelEmpty.textContent = 'از باورهای صفحه‌ات انتخاب کن تا این‌جا در خودت تقویتشان کنی.';
    const feelList = document.createElement('ul');
    feelList.className = 'board-list';
    const feelAdd = document.createElement('button');
    feelAdd.type = 'button';
    feelAdd.className = 'btn small';
    feelAdd.textContent = '+ از باورهایم';
    feelAdd.addEventListener('click', () => openPicker(table.id));
    feelCol.append(feelHead, feelHint, feelEmpty, feelList, feelAdd);

    // the "in your skin right now" list
    const nowCol = document.createElement('section');
    nowCol.className = 'board-col col-now';
    const nowHead = document.createElement('h2');
    nowHead.className = 'col-title';
    nowHead.textContent = 'همین حالا، در پوستت';
    const nowCount = document.createElement('span');
    nowCount.className = 'col-count';
    nowHead.append(nowCount);
    const nowHint = document.createElement('p');
    nowHint.className = 'col-hint col-question';
    nowHint.textContent = 'همین الان داری توی پوستت حسش می‌کنی؟ داریش، چه می‌کنی؟';
    const nowList = document.createElement('ul');
    nowList.className = 'board-list';
    const nowForm = document.createElement('form');
    nowForm.className = 'board-add';
    const nowInput = document.createElement('input');
    nowInput.type = 'text';
    nowInput.className = 'board-input';
    nowInput.placeholder = 'همین حالا… (اینتر)';
    nowInput.autocomplete = 'off';
    nowInput.spellcheck = false;
    nowInput.setAttribute('aria-label', 'مورد تازه برای همین حالا');
    nowForm.append(nowInput);
    nowForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = nowInput.value.trim();
      if (!text) { nowInput.focus(); return; }
      const it = addNowItem(table.id, text);
      if (it) nowList.append(nowRow(it));
      nowInput.value = '';
      updateCounts();
      nowInput.focus({ preventScroll: true });
    });
    nowCol.append(nowHead, nowHint, nowList, nowForm);

    grid.append(intCol, feelCol, nowCol);
    boardEl.append(head, grid);

    boardRefs = { intList, intInput, feelList, feelEmpty, intCount, feelCount, nowList, nowInput, nowCount };
    for (const it of listIntents(table.id)) intList.append(intentRow(it));
    for (const it of listNowItems(table.id)) nowList.append(nowRow(it));
    renderFeelings();
    updateCounts();
    boardEl.classList.remove('hidden');
    if (editingRowId || editingFeelingId || editingTable) focusEditInput();
  }

  function openBoard(tableId) {
    const table = getTable(tableId);
    if (!table) return;
    boardId = tableId;
    editingRowId = '';
    editingFeelingId = '';
    editingTable = false;
    renderBoard();
    lettersEl.classList.add('hidden');
    root.scrollTop = 0;
  }

  function closeBoard() {
    boardId = null;
    boardRefs = null;
    editingRowId = '';
    editingFeelingId = '';
    editingTable = false;
    boardEl.classList.add('hidden');
    while (boardEl.firstChild) boardEl.removeChild(boardEl.firstChild);
    lettersEl.classList.remove('hidden');
    renderLetters();
  }

  // ---------- feeling picker ----------

  function renderPicker() {
    while (pickerList.firstChild) pickerList.removeChild(pickerList.firstChild);
    const beliefs = listBeliefs();
    if (!beliefs.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = 'هنوز باور یا احساسی نساخته‌ای؛ اول در نمای «باورها» یکی بساز.';
      pickerList.append(p);
      return;
    }
    const inTable = new Set(listTableBeliefs(pickerFor).map((tb) => tb.beliefId));
    for (const b of beliefs) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'pick-row' + (inTable.has(b.id) ? ' added' : '');
      const info = lightsMap.get(b.id);
      const rank = info ? info.rank : 0;
      const col = rankColor(rank);

      const dot = document.createElement('span');
      dot.className = 'pick-dot';
      dot.style.background = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
      const name = document.createElement('span');
      name.className = 'pick-text';
      name.textContent = b.text;
      const chip = document.createElement('span');
      chip.className = 'pick-rank';
      chip.textContent = inTable.has(b.id) ? 'در جدول' : rankLabel(rank);
      chip.style.color = inTable.has(b.id) ? '#8fd9c2' : `rgb(${col[0]}, ${col[1]}, ${col[2]})`;

      row.append(dot, name, chip);
      if (inTable.has(b.id)) {
        row.disabled = true;
      } else {
        row.addEventListener('click', () => {
          addTableBelief(pickerFor, b.id);
          renderBoard();
          renderPicker();
        });
      }
      pickerList.append(row);
    }
  }

  function openPicker(tableId) {
    pickerFor = tableId;
    renderPicker();
    picker.classList.remove('hidden');
  }

  function closePicker() {
    pickerFor = null;
    picker.classList.add('hidden');
    while (pickerList.firstChild) pickerList.removeChild(pickerList.firstChild);
  }

  pickerClose.addEventListener('click', closePicker);
  picker.addEventListener('click', (e) => { if (e.target === picker) closePicker(); });

  // ---------- new letter dialog ----------

  function askLetter() {
    return new Promise((resolve) => {
      letterInput.value = '';
      letterResolve = resolve;
      letterDialog.classList.remove('hidden');
      requestAnimationFrame(() => letterInput.focus({ preventScroll: true }));
    });
  }

  function settleLetter(ok) {
    if (!letterResolve) return;
    if (ok) {
      const v = letterInput.value.trim().slice(0, 2);
      if (!v) { letterInput.focus(); return; }
      const r = letterResolve;
      letterResolve = null;
      letterDialog.classList.add('hidden');
      r(v);
      return;
    }
    const r = letterResolve;
    letterResolve = null;
    letterDialog.classList.add('hidden');
    r('');
  }

  letterOk.addEventListener('click', () => settleLetter(true));
  letterCancel.addEventListener('click', () => settleLetter(false));
  letterDialog.addEventListener('click', (e) => { if (e.target === letterDialog) settleLetter(false); });
  letterInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); settleLetter(true); }
  });

  addTableBtn.addEventListener('click', async () => {
    const letter = await askLetter();
    if (!letter) return;
    const existing = findTableByLetter(letter);
    const table = existing || addTable(letter);
    if (!table) return;
    renderLetters();
    openBoard(table.id);
  });

  // ---------- public ----------

  function resetBoardView() {
    boardId = null;
    boardRefs = null;
    editingRowId = '';
    editingFeelingId = '';
    editingTable = false;
    boardEl.classList.add('hidden');
    while (boardEl.firstChild) boardEl.removeChild(boardEl.firstChild);
    lettersEl.classList.remove('hidden');
  }

  return {
    setLights(map) {
      lightsMap = map || new Map();
      if (root.classList.contains('hidden')) return;
      if (boardId && !boardEl.classList.contains('hidden')) {
        if (editingRowId || editingFeelingId || editingTable) return;
        const activeEl = document.activeElement;
        if (activeEl && boardEl.contains(activeEl) && activeEl.classList &&
            (activeEl.classList.contains('board-input') || activeEl.classList.contains('row-edit-input'))) {
          return;
        }
        renderBoard();
      } else {
        renderLetters();
      }
    },
    activate() {
      resetBoardView();
      renderLetters();
    },
    deactivate() {
      if (letterResolve) settleLetter(false);
      closePicker();
      resetBoardView();
      root.classList.add('hidden');
    },
    refresh() {
      if (root.classList.contains('hidden')) return;
      if (boardId) {
        if (getTable(boardId)) renderBoard();
        else {
          resetBoardView();
          renderLetters();
        }
      } else {
        renderLetters();
      }
    },
    closeTransient() {
      if (letterResolve) { settleLetter(false); return true; }
      if (!picker.classList.contains('hidden')) { closePicker(); return true; }
      if (editingRowId || editingFeelingId || editingTable) {
        editingRowId = '';
        editingFeelingId = '';
        editingTable = false;
        if (boardId) renderBoard();
        return true;
      }
      return false;
    },
  };
}
