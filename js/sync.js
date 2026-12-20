// Belief Light — optional sync between devices through JSONBin

import { getDoc, mergeDocs, applyMerged, subscribe } from './store.js';

const CONFIG_KEY = 'belief-light:sync';
const API = 'https://api.jsonbin.io/v3/b';

let config = loadConfig();
let status = { state: config.key && config.binId ? 'idle' : 'off', message: '' };
const statusListeners = new Set();

let pushTimer = 0;
let pushing = false;
let pushAgain = false;
let pulling = false;
let attached = false;

function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && typeof c.key === 'string' && typeof c.binId === 'string' && c.key && c.binId) {
        return { key: c.key, binId: c.binId };
      }
    }
  } catch (err) {
    console.warn('Could not read sync settings', err);
  }
  return { key: '', binId: '' };
}

function saveConfig() {
  try { localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); } catch (err) { console.warn('Could not save sync settings', err); }
}

export function getConfig() { return { ...config }; }
export function getStatus() { return status; }
export function isConfigured() { return !!(config.key && config.binId); }

export function onStatus(fn) {
  statusListeners.add(fn);
  try { fn(status); } catch (err) { console.error(err); }
  return () => statusListeners.delete(fn);
}

function setStatus(state, message = '') {
  status = { state, message };
  for (const fn of [...statusListeners]) {
    try { fn(status); } catch (err) { console.error(err); }
  }
}

function describeError(err) {
  const m = String((err && err.message) || err || '');
  if (/bin/i.test(m) && /(not found|not exist|does not belong|doesn't belong|invalid bin|bin id)/i.test(m)) {
    return 'کد همگام‌سازی درست نیست یا مخزن پیدا نشد';
  }
  if (/master|unauthorized|key/i.test(m)) return 'کلید JSONBin درست نیست';
  if (/exhausted|requests/i.test(m)) return 'سهمیهٔ درخواست‌های JSONBin پر شده؛ کمی بعد دوباره امتحان کن';
  if (/fetch|network|load failed/i.test(m)) return 'اینترنت وصل نیست';
  return 'خطای همگام‌سازی: ' + m;
}

async function request(path, options = {}) {
  const res = await fetch(API + path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Master-Key': config.key,
      ...(options.headers || {}),
    },
    body: options.body,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (err) { data = text; }
  if (!res.ok) {
    const msg = data && typeof data === 'object' && data.message ? data.message : 'HTTP ' + res.status;
    throw new Error(msg);
  }
  return data;
}

export async function createBin(rawKey) {
  const key = (rawKey || '').trim();
  if (!key) throw new Error('اول Master Key را وارد کن');
  const prev = { ...config };
  config = { key, binId: '' };
  setStatus('syncing');
  try {
    const data = await request('', {
      method: 'POST',
      body: JSON.stringify(getDoc()),
      headers: { 'X-Bin-Private': 'true', 'X-Bin-Name': 'Belief Light' },
    });
    const id = data && data.metadata && data.metadata.id;
    if (!id) throw new Error('ساخت مخزن ناموفق بود');
    config = { key, binId: id };
    saveConfig();
    setStatus('synced');
    return id;
  } catch (err) {
    config = prev;
    saveConfig();
    const msg = describeError(err);
    setStatus('error', msg);
    throw new Error(msg);
  }
}

export async function connectBin(rawKey, rawBin) {
  const key = (rawKey || '').trim();
  const binId = (rawBin || '').trim();
  if (!key) throw new Error('اول Master Key را وارد کن');
  if (!binId) throw new Error('کد همگام‌سازی را وارد کن');
  const prev = { ...config };
  config = { key, binId };
  const ok = await pullNow();
  if (!ok) {
    const msg = status.state === 'error' && status.message ? status.message : 'اتصال برقرار نشد';
    config = prev;
    saveConfig();
    setStatus(prev.key && prev.binId ? 'idle' : 'off');
    throw new Error(msg);
  }
  saveConfig();
  return true;
}

export function disconnect() {
  config = { key: '', binId: '' };
  saveConfig();
  if (pushTimer) { clearTimeout(pushTimer); pushTimer = 0; }
  setStatus('off');
}

export function pushSoon(delay = 2000) {
  if (!isConfigured()) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = 0; pushNow(); }, delay);
}

export async function pushNow() {
  if (!isConfigured()) return false;
  if (pushing) { pushAgain = true; return false; }
  pushing = true;
  setStatus('syncing');
  try {
    await request('/' + encodeURIComponent(config.binId), {
      method: 'PUT',
      body: JSON.stringify(getDoc()),
    });
    if (!pushAgain) setStatus('synced');
    return true;
  } catch (err) {
    setStatus('error', describeError(err));
    return false;
  } finally {
    pushing = false;
    if (pushAgain) { pushAgain = false; pushSoon(250); }
  }
}

export async function pullNow() {
  if (!isConfigured()) return false;
  if (pulling) return false;
  pulling = true;
  setStatus('syncing');
  try {
    const data = await request('/' + encodeURIComponent(config.binId) + '/latest?meta=false', { method: 'GET' });
    let remote = data;
    if (remote && typeof remote === 'object' && remote.record && remote.metadata) remote = remote.record;
    if (!remote || typeof remote !== 'object' || !remote.beliefs) throw new Error('محتوای مخزن خوانده نشد');
    const local = getDoc();
    const { doc: merged, localGains, remoteGains } = mergeDocs(local, remote);
    if (localGains) applyMerged(merged, 'merged');
    setStatus('synced');
    if (remoteGains) pushSoon(150);
    return true;
  } catch (err) {
    setStatus('error', describeError(err));
    return false;
  } finally {
    pulling = false;
  }
}

export function attach() {
  if (attached) return;
  attached = true;

  subscribe((kind, info) => {
    if (kind === 'merged' || (info && info.imported)) return;
    if (isConfigured()) pushSoon(2200);
  });

  window.addEventListener('focus', () => { if (isConfigured()) pullNow(); });
  document.addEventListener('visibilitychange', () => {
    if (!isConfigured()) return;
    if (document.visibilityState === 'visible') {
      pullNow();
    } else if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = 0;
      pushNow();
    }
  });
  window.addEventListener('pagehide', () => {
    if (isConfigured() && pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = 0;
      pushNow();
    }
  });

  if (isConfigured()) pullNow();
}
