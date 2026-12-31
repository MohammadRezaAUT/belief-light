// Belief Light — optional AI spelling/grammar correction with review-before-apply.
// The API key and provider settings stay in this device's localStorage only.

const SPELL_KEY = 'belief-light:spellcheck';
const DEFAULT_BASE = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const BASETEN_URL = 'https://index.trygravity.com/go/e7b9b3a6-329a-4c0a-ae2b-b093859497ee';
const OPENAI_KEYS_URL = 'https://platform.openai.com/api-keys';

let openModal = null;
let openModalClose = null;

function closeActiveModal() {
  if (openModalClose) {
    const fn = openModalClose;
    openModalClose = null;
    fn();
  }
  if (openModal) {
    openModal.remove();
    openModal = null;
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !openModal) return;
  e.preventDefault();
  e.stopPropagation();
  closeActiveModal();
}, true);

export function getSpellConfig() {
  const cfg = { key: '', baseUrl: DEFAULT_BASE, model: DEFAULT_MODEL };
  try {
    const raw = localStorage.getItem(SPELL_KEY);
    if (!raw) return cfg;
    const p = JSON.parse(raw);
    if (p && typeof p === 'object') {
      if (typeof p.key === 'string') cfg.key = p.key;
      if (typeof p.baseUrl === 'string' && p.baseUrl.trim()) cfg.baseUrl = p.baseUrl.trim();
      if (typeof p.model === 'string' && p.model.trim()) cfg.model = p.model.trim();
    }
  } catch (err) { /* ignore */ }
  return cfg;
}

export function saveSpellConfig(next) {
  const cur = getSpellConfig();
  const cfg = {
    key: typeof next.key === 'string' ? next.key.trim() : cur.key,
    baseUrl: (typeof next.baseUrl === 'string' ? next.baseUrl.trim() : cur.baseUrl) || DEFAULT_BASE,
    model: (typeof next.model === 'string' ? next.model.trim() : cur.model) || DEFAULT_MODEL,
  };
  try { localStorage.setItem(SPELL_KEY, JSON.stringify(cfg)); } catch (err) { /* ignore */ }
  return cfg;
}

export function isSpellConfigured() {
  const cfg = getSpellConfig();
  return !!(cfg.key && cfg.baseUrl && cfg.model);
}

function createModal(titleText) {
  closeActiveModal();
  const overlay = document.createElement('div');
  overlay.className = 'spell-modal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', titleText);
  const box = document.createElement('div');
  box.className = 'spell-box';
  const head = document.createElement('div');
  head.className = 'spell-head';
  const h = document.createElement('h2');
  h.className = 'spell-title';
  h.textContent = titleText;
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'btn small';
  x.textContent = 'بستن';
  x.addEventListener('click', closeActiveModal);
  head.append(h, x);
  const body = document.createElement('div');
  body.className = 'spell-body';
  box.append(head, body);
  overlay.append(box);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeActiveModal(); });
  document.body.append(overlay);
  openModal = overlay;
  openModalClose = closeActiveModal;
  return { overlay, body };
}

export function openSpellSettings({ onSaved } = {}) {
  const cfg = getSpellConfig();
  const { body } = createModal('تنظیمات تصحیح نوشتاری');
  const intro = document.createElement('p');
  intro.className = 'spell-hint';
  intro.textContent = 'متن یادداشت فقط وقتی «بررسی نوشتاری» را بزنی به سرویس انتخاب‌شده فرستاده می‌شود و هیچ اصلاحی بدون تأیید تو اعمال نمی‌شود. کلید فقط روی همین دستگاه می‌ماند و در همگام‌سازی یا خروجی JSON نوشته نمی‌شود.';

  const field = (labelText, input, hintText) => {
    const lab = document.createElement('label');
    lab.className = 'field spell-field';
    const span = document.createElement('span');
    span.textContent = labelText;
    lab.append(span, input);
    if (hintText) {
      const hint = document.createElement('em');
      hint.className = 'spell-field-hint';
      hint.textContent = hintText;
      lab.append(hint);
    }
    return lab;
  };

  const keyInput = document.createElement('input');
  keyInput.type = 'password';
  keyInput.dir = 'ltr';
  keyInput.autocomplete = 'off';
  keyInput.autocapitalize = 'off';
  keyInput.autocorrect = 'off';
  keyInput.spellcheck = false;
  keyInput.value = cfg.key || '';
  keyInput.placeholder = 'sk-...';

  const baseInput = document.createElement('input');
  baseInput.type = 'url';
  baseInput.dir = 'ltr';
  baseInput.autocomplete = 'off';
  baseInput.autocapitalize = 'off';
  baseInput.autocorrect = 'off';
  baseInput.spellcheck = false;
  baseInput.value = cfg.baseUrl;
  baseInput.placeholder = DEFAULT_BASE;

  const modelInput = document.createElement('input');
  modelInput.type = 'text';
  modelInput.dir = 'ltr';
  modelInput.autocomplete = 'off';
  modelInput.autocapitalize = 'off';
  modelInput.autocorrect = 'off';
  modelInput.spellcheck = false;
  modelInput.value = cfg.model;
  modelInput.placeholder = DEFAULT_MODEL;

  const links = document.createElement('p');
  links.className = 'spell-links';
  links.append(document.createTextNode('کلید را از '));
  const a1 = document.createElement('a');
  a1.href = OPENAI_KEYS_URL;
  a1.target = '_blank';
  a1.rel = 'noopener';
  a1.textContent = 'OpenAI';
  links.append(a1, document.createTextNode(' یا سرویس پیشنهادی '));
  const a2 = document.createElement('a');
  a2.href = BASETEN_URL;
  a2.target = '_blank';
  a2.rel = 'noopener';
  a2.textContent = 'Baseten';
  links.append(a2, document.createTextNode(' بگیر؛ نشانی و نام مدل را متناسب با سرویس می‌توانی عوض کنی. سرویس باید با Chat Completions سازگار باشد.'));

  const actions = document.createElement('div');
  actions.className = 'spell-actions';
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'btn primary';
  save.textContent = 'ذخیرهٔ تنظیمات';
  save.addEventListener('click', () => {
    saveSpellConfig({ key: keyInput.value, baseUrl: baseInput.value, model: modelInput.value });
    closeActiveModal();
    if (onSaved) onSaved();
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn';
  cancel.textContent = 'انصراف';
  cancel.addEventListener('click', closeActiveModal);
  actions.append(save, cancel);

  body.append(
    intro,
    field('کلید API', keyInput, 'فقط در حافظهٔ محلی همین مرورگر ذخیره می‌شود.'),
    field('نشانی پایهٔ سرویس', baseInput, 'برای سرویس‌های سازگار با OpenAI قابل تغییر است.'),
    field('نام مدل', modelInput, ''),
    links,
    actions
  );
  setTimeout(() => {
    try { (cfg.key ? baseInput : keyInput).focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }, 40);
}

export async function requestCorrection(text) {
  const cfg = getSpellConfig();
  if (!cfg.key || !cfg.baseUrl || !cfg.model) throw new Error('اول در تنظیمات تصحیح نوشتاری کلید API را وارد کن');
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const url = /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 45000) : 0;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.key,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: 'متن فارسی کاربر را فقط از نظر املا، فاصله‌گذاری و نگارش تصحیح کن. معنا، لحن، ترتیب و ساختار پاراگراف‌ها را حفظ کن و چیزی به آن اضافه یا از آن کم نکن. فقط متن اصلاح‌شده را برگردان، بدون توضیح یا علامت اضافه.',
          },
          { role: 'user', content: String(text || '') },
        ],
      }),
      signal: controller ? controller.signal : undefined,
    });
  } catch (err) {
    if (timer) clearTimeout(timer);
    if (err && err.name === 'AbortError') throw new Error('سرویس تصحیح نوشتاری دیر جواب داد؛ دوباره امتحان کن');
    throw new Error('ارتباط با سرویس تصحیح نوشتاری برقرار نشد');
  }
  if (timer) clearTimeout(timer);
  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = (data && data.error && data.error.message) || (data && data.message) || '';
    } catch (err) { /* ignore */ }
    throw new Error(detail ? 'خطای سرویس: ' + detail : 'سرویس تصحیح نوشتاری خطا داد (' + res.status + ')');
  }
  let data;
  try { data = await res.json(); } catch (err) { throw new Error('پاسخ سرویس خوانده نشد'); }
  let out = '';
  if (data && data.choices && data.choices[0] && data.choices[0].message) {
    out = String(data.choices[0].message.content || '');
  } else if (data && typeof data.output_text === 'string') {
    out = data.output_text;
  }
  out = out.trim().replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```$/, '').trim();
  if (!out) throw new Error('سرویس متنی برنگرداند؛ دوباره امتحان کن');
  return out;
}

export function showSpellPreview({ original, corrected, hasColors, onApply } = {}) {
  const { body } = createModal('پیش‌نمایش تصحیح نوشتاری');
  const hint = document.createElement('p');
  hint.className = 'spell-hint';
  hint.textContent = 'متن پیشنهادی را ببین؛ تا «اعمال اصلاح» را نزنی هیچ تغییری در یادداشت نمی‌آید.';
  body.append(hint);
  if (hasColors) {
    const warn = document.createElement('p');
    warn.className = 'spell-warning';
    warn.textContent = 'این یادداشت رنگ‌آمیزی دارد؛ با اعمال این اصلاح، رنگ‌ها پاک می‌شوند و متن ساده جایگزین می‌شود.';
    body.append(warn);
  }
  const cols = document.createElement('div');
  cols.className = 'spell-cols';
  const col = (label, text, cls) => {
    const sec = document.createElement('section');
    sec.className = 'spell-col ' + cls;
    const h = document.createElement('h3');
    h.textContent = label;
    const pre = document.createElement('div');
    pre.className = 'spell-text';
    pre.textContent = text;
    sec.append(h, pre);
    return sec;
  };
  cols.append(col('متن فعلی', original, 'old'), col('متن پیشنهادی', corrected, 'new'));
  body.append(cols);
  const actions = document.createElement('div');
  actions.className = 'spell-actions';
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.className = 'btn primary';
  apply.textContent = 'اعمال اصلاح';
  apply.addEventListener('click', () => {
    closeActiveModal();
    if (onApply) onApply(corrected);
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn';
  cancel.textContent = 'لغو';
  cancel.addEventListener('click', closeActiveModal);
  actions.append(apply, cancel);
  body.append(actions);
}
