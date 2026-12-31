// Belief Light — the numeric lock curtain: four PIN dots, a numeric keypad
// and a once-per-session unlock remembered in sessionStorage.

const SESSION_KEY = 'belief-light:unlocked';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function faDigit(d) { return FA_DIGITS[Number(d)] || String(d); }

export function createLock({ verify, onUnlock } = {}) {
  const root = document.getElementById('lock-screen');
  const dotsEl = document.getElementById('lock-dots');
  const padEl = document.getElementById('lock-pad');
  const errorEl = document.getElementById('lock-error');

  let input = '';
  let shown = false;
  let unlockedMemory = false;
  let errorTimer = 0;

  try { unlockedMemory = sessionStorage.getItem(SESSION_KEY) === '1'; } catch (err) { unlockedMemory = false; }

  if (dotsEl) {
    dotsEl.textContent = '';
    for (let i = 0; i < 4; i++) {
      const dot = document.createElement('span');
      dot.className = 'lock-pin-dot';
      dotsEl.append(dot);
    }
  }

  function updateDots() {
    if (!dotsEl) return;
    const dots = dotsEl.children;
    for (let i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('filled', i < input.length);
    }
  }

  function setError(msg) {
    if (!errorEl) return;
    if (errorTimer) { clearTimeout(errorTimer); errorTimer = 0; }
    errorEl.textContent = msg || '';
    if (msg && root) {
      root.classList.remove('shake');
      void root.offsetWidth;
      root.classList.add('shake');
      errorTimer = setTimeout(() => {
        root.classList.remove('shake');
        errorTimer = 0;
      }, 600);
    }
  }

  function check() {
    const pin = input;
    let ok = false;
    try { ok = !!(verify && verify(pin)); } catch (err) { ok = false; }
    if (ok) {
      unlockedMemory = true;
      try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (err) { /* ignore */ }
      hide();
      try { document.documentElement.classList.remove('lock-pending'); } catch (err) { /* ignore */ }
      if (onUnlock) onUnlock();
    } else {
      input = '';
      updateDots();
      setError('رمز اشتباه است');
    }
  }

  function pressDigit(d) {
    if (!shown || input.length >= 4) return;
    input += d;
    if (errorEl) errorEl.textContent = '';
    updateDots();
    if (input.length === 4) check();
  }

  function backspace() {
    if (!shown || !input) return;
    input = input.slice(0, -1);
    if (errorEl) errorEl.textContent = '';
    updateDots();
  }

  function buildPad() {
    if (!padEl) return;
    padEl.textContent = '';
    const addKey = (label, cls, aria, handler) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lock-key' + (cls ? ' ' + cls : '');
      b.textContent = label;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', handler);
      padEl.append(b);
    };
    for (let d = 1; d <= 9; d++) {
      const s = String(d);
      addKey(faDigit(s), '', 'رقم ' + faDigit(s), () => pressDigit(s));
    }
    addKey('پاک', 'lock-key-del', 'پاک کردن آخرین رقم', backspace);
    addKey(faDigit('0'), '', 'رقم ' + faDigit('0'), () => pressDigit('0'));
    const blank = document.createElement('span');
    blank.className = 'lock-key-blank';
    blank.setAttribute('aria-hidden', 'true');
    padEl.append(blank);
  }

  buildPad();

  function show() {
    if (!root) return;
    input = '';
    updateDots();
    if (errorEl) errorEl.textContent = '';
    shown = true;
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    root.scrollTop = 0;
  }

  function hide() {
    if (!root) return;
    shown = false;
    input = '';
    updateDots();
    if (errorEl) errorEl.textContent = '';
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
  }

  return {
    show,
    hide,
    isOpen: () => shown,
    isSessionUnlocked: () => unlockedMemory,
    clearSession() {
      unlockedMemory = false;
      try { sessionStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
    },
  };
}
