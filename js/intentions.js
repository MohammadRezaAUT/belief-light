// Belief Light — the intention tables: a letter with a wavy halo over
// a table of intents (thoughts) on the right and feelings on the left.

import {
  listTables, addTable, findTableByLetter, deleteTable, getTable,
  listIntents, addIntent, deleteIntent, deleteIntentByText,
  listNowItems, addNowItem, deleteNowItem, setNowItemText,
  listTableBeliefs, addTableBelief, deleteTableBelief,
  listBeliefs, getBelief, rankColor, rankLabel, faNum,
} from './store.js';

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

export function createIntentions({ onOpenBelief, onConfirm }) {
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
      cell.append(btn);
      lettersEl.append(cell);
    }
  }

  // ---------- the table board ----------

  function intentRow(it) {
    const li = document.createElement('li');
    li.className = 'intent-row';
    li.dataset.id = it.id;

    const dot = document.createElement('span');
    dot.className = 'intent-dot';
    dot.setAttribute('aria-hidden', 'true');

    const text = document.createElement('div');
    text.className = 'intent-text';
    text.contentEditable = 'true';
    text.spellcheck = false;
    text.setAttribute('role', 'textbox');
    text.setAttribute('aria-multiline', 'true');
    text.setAttribute('data-placeholder', 'نیت…');
    text.textContent = it.text || '';
    text.addEventListener('input', () => {
      deleteIntentByText(it.id, text.innerText.replace(/\n$/, ''));
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'row-del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'حذف این نیت');
    del.addEventListener('click', () => {
      deleteIntent(it.id);
      li.remove();
      updateCounts();
    });

    li.append(dot, text, del);
    return li;
  }

  function nowRow(item) {
    const li = document.createElement('li');
    li.className = 'intent-row now-row';
    li.dataset.id = item.id;

    const dot = document.createElement('span');
    dot.className = 'intent-dot now-dot';
    dot.setAttribute('aria-hidden', 'true');

    const text = document.createElement('div');
    text.className = 'intent-text';
    text.contentEditable = 'true';
    text.spellcheck = false;
    text.setAttribute('role', 'textbox');
    text.setAttribute('aria-multiline', 'true');
    text.setAttribute('data-placeholder', 'همین حالا…');
    text.textContent = item.text || '';
    text.addEventListener('input', () => {
      setNowItemText(item.id, text.innerText.replace(/\n$/, ''));
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'row-del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'حذف این مورد');
    del.addEventListener('click', () => {
      deleteNowItem(item.id);
      li.remove();
      updateCounts();
    });

    li.append(dot, text, del);
    return li;
  }

  function feelingRow(tb) {
    const belief = getBelief(tb.beliefId);
    const li = document.createElement('li');
    li.className = 'feeling-row';
    if (!belief) return li;

    const info = lightsMap.get(belief.id);
    const rank = info ? info.rank : 0;
    const col = rankColor(rank);

    const dot = document.createElement('span');
    dot.className = 'feeling-dot';
    dot.style.background = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
    dot.style.boxShadow = `0 0 10px rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.6)`;
    dot.setAttribute('aria-hidden', 'true');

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

    body.append(name, chip);
    body.addEventListener('click', () => {
      if (onOpenBelief) onOpenBelief(belief.id);
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'row-del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'برداشتن این احساس از جدول');
    del.addEventListener('click', () => {
      deleteTableBelief(tb.id);
      li.remove();
      updateCounts();
    });

    li.append(dot, body, del);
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

    head.append(back, med, delTable);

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
  }

  function openBoard(tableId) {
    const table = getTable(tableId);
    if (!table) return;
    boardId = tableId;
    renderBoard();
    lettersEl.classList.add('hidden');
    root.scrollTop = 0;
  }

  function closeBoard() {
    boardId = null;
    boardRefs = null;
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
          renderPicker();
          renderFeelings();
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
    boardEl.classList.add('hidden');
    while (boardEl.firstChild) boardEl.removeChild(boardEl.firstChild);
    lettersEl.classList.remove('hidden');
  }

  return {
    setLights(map) {
      lightsMap = map || new Map();
      if (boardId && !boardEl.classList.contains('hidden')) renderFeelings();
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
      return false;
    },
  };
}
