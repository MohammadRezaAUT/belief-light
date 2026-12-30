// Belief Light — short voice messages for beliefs: recording in a small dialog
// and playing them back from the belief card and focus mode.

import {
  getBelief, getBeliefVoice, setBeliefVoice, serializedSize, faNum,
} from './store.js';

const MAX_SEC = 20;

function pad2(n) { return String(n).padStart(2, '0'); }

function voiceDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return faNum(Math.floor(s / 60)) + ':' + faNum(pad2(s % 60));
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
}

export function createBeliefVoice({ onToast, onChange } = {}) {
  const dialogEl = document.getElementById('voice-dialog');
  const beliefEl = document.getElementById('voice-belief');
  const statusEl = document.getElementById('voice-status');
  const recBtn = document.getElementById('voice-rec');
  const closeBtn = document.getElementById('voice-close');

  let openId = '';
  let rec = null;
  let recStream = null;
  let recChunks = [];
  let recTimer = 0;
  let recStart = 0;
  let recStarting = false;
  let audioEl = null;
  let audioId = null;

  function toast(msg) { if (onToast) onToast(msg); }
  function notify() { if (onChange) onChange(); }

  function stopStream() {
    if (recStream) {
      try { recStream.getTracks().forEach((t) => t.stop()); } catch (err) { /* ignore */ }
      recStream = null;
    }
  }

  // ---------- playback ----------

  function stopPlayback() {
    if (!audioEl) { audioId = null; return; }
    const el = audioEl;
    audioEl = null;
    audioId = null;
    el.onended = null;
    try { el.pause(); } catch (err) { /* ignore */ }
    notify();
  }

  function togglePlay(beliefId) {
    const id = String(beliefId || '');
    if (!id) return;
    if (audioId === id && audioEl) {
      stopPlayback();
      return;
    }
    if (audioEl) stopPlayback();
    const voice = getBeliefVoice(id);
    if (!voice || !voice.data) {
      toast('ویسی برای این باور نیست');
      return;
    }
    const audio = new Audio(voice.data);
    audioEl = audio;
    audioId = id;
    audio.onended = () => {
      if (audioEl !== audio) return;
      audioEl = null;
      audioId = null;
      notify();
    };
    audio.play().catch(() => {
      if (audioEl !== audio) return;
      audioEl = null;
      audioId = null;
      toast('پخش نشد');
      notify();
    });
    notify();
  }

  // ---------- recording dialog ----------

  function updateStatus() {
    if (!statusEl) return;
    if (recStarting) {
      statusEl.textContent = 'در حال آماده‌سازی میکروفون…';
      return;
    }
    if (rec) {
      const elapsed = Math.min(MAX_SEC, (Date.now() - recStart) / 1000);
      statusEl.textContent = 'در حال ضبط… ' + voiceDur(elapsed) + ' از ' + voiceDur(MAX_SEC);
      return;
    }
    const voice = openId ? getBeliefVoice(openId) : null;
    if (voice) statusEl.textContent = 'پیام صوتی ذخیره‌شده: ' + voiceDur(voice.duration);
    else statusEl.textContent = 'هنوز پیام صوتی برای این باور نیست؛ ضبط تا ۲۰ ثانیه.';
  }

  function updateRecUi() {
    if (recBtn) {
      recBtn.disabled = recStarting;
      if (rec) {
        recBtn.textContent = '■ پایان و ذخیره';
        recBtn.classList.add('recording');
      } else {
        recBtn.classList.remove('recording');
        const voice = openId ? getBeliefVoice(openId) : null;
        recBtn.textContent = voice ? '● ضبط دوباره' : '● شروع ضبط';
      }
    }
    updateStatus();
  }

  function hideDialog() {
    openId = '';
    if (dialogEl) {
      dialogEl.classList.add('hidden');
      dialogEl.setAttribute('aria-hidden', 'true');
    }
    updateRecUi();
  }

  function stopRecording(discard) {
    if (recTimer) { clearInterval(recTimer); recTimer = 0; }
    const r = rec;
    if (r && r.state !== 'inactive') {
      if (discard) {
        r.onstop = null;
        rec = null;
        recChunks = [];
        try { r.stop(); } catch (err) { /* ignore */ }
        stopStream();
        updateRecUi();
        return;
      }
      try { r.stop(); } catch (err) { /* ignore */ }
      return;
    }
    if (discard) {
      recChunks = [];
      rec = null;
      stopStream();
      updateRecUi();
    }
  }

  async function startRec() {
    if (rec || recStarting || !openId) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('ضبط صدا در این مرورگر پشتیبانی نمی‌شود');
      return;
    }
    const beliefId = openId;
    recStarting = true;
    updateRecUi();
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!openId || openId !== beliefId) {
        stopStream();
        return;
      }
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
      let mime = '';
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        for (const t of types) {
          if (MediaRecorder.isTypeSupported(t)) { mime = t; break; }
        }
      }
      let r;
      try {
        r = mime ? new MediaRecorder(recStream, { mimeType: mime, audioBitsPerSecond: 24000 }) : new MediaRecorder(recStream);
      } catch (err) {
        r = new MediaRecorder(recStream);
      }
      rec = r;
      recChunks = [];
      recStart = Date.now();
      r.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
      r.onstop = async () => {
        const chunks = recChunks.slice();
        const type = r.mimeType || mime || 'audio/mp4';
        const dur = Math.min(MAX_SEC, Math.max(1, Math.round((Date.now() - recStart) / 1000)));
        recChunks = [];
        if (rec === r) rec = null;
        stopStream();
        if (!chunks.length) {
          updateRecUi();
          return;
        }
        const blob = new Blob(chunks, { type });
        const data = await blobToDataUrl(blob);
        if (!data) {
          toast('ویس ذخیره نشد');
          updateRecUi();
          return;
        }
        if (getBelief(beliefId)) setBeliefVoice(beliefId, data, type, dur);
        toast('ویس ذخیره شد');
        if (serializedSize() > 92000) {
          toast('حجم داده‌ها به مرز ۱۰۰ کیلوبایت JSONBin نزدیک شد؛ اگر همگام‌سازی خطا داد، عکس یا ویس کمتری بگذار.');
        }
        if (openId === beliefId) hideDialog();
        notify();
      };
      r.start();
      updateRecUi();
      recTimer = setInterval(() => {
        const el = (Date.now() - recStart) / 1000;
        if (rec) updateStatus();
        if (el >= MAX_SEC) stopRecording(false);
      }, 250);
    } catch (err) {
      stopStream();
      rec = null;
      toast('دسترسی میکروفون داده نشد');
    } finally {
      recStarting = false;
      updateRecUi();
    }
  }

  function openRecorder(beliefId) {
    const belief = getBelief(beliefId);
    if (!belief || !dialogEl) return;
    if (openId && openId !== beliefId) closeRecorder();
    else if (rec) stopRecording(true);
    openId = beliefId;
    if (beliefEl) beliefEl.textContent = belief.text || '';
    updateRecUi();
    dialogEl.classList.remove('hidden');
    dialogEl.setAttribute('aria-hidden', 'false');
  }

  function closeRecorder() {
    if (!openId && (!dialogEl || dialogEl.classList.contains('hidden'))) return;
    stopRecording(true);
    hideDialog();
  }

  if (recBtn) {
    recBtn.addEventListener('click', () => {
      if (recStarting) return;
      if (rec) stopRecording(false);
      else startRec();
    });
  }
  if (closeBtn) closeBtn.addEventListener('click', closeRecorder);
  if (dialogEl) {
    dialogEl.addEventListener('click', (e) => {
      if (e.target === dialogEl) closeRecorder();
    });
  }

  return {
    openRecorder,
    closeRecorder,
    isOpen: () => !!openId,
    togglePlay,
    stopPlayback,
    hasVoice(beliefId) {
      const v = getBeliefVoice(beliefId);
      return !!(v && v.data);
    },
    durationOf(beliefId) {
      const v = getBeliefVoice(beliefId);
      return v ? Number(v.duration) || 0 : 0;
    },
    isPlaying(beliefId) {
      return !!beliefId && audioId === beliefId && !!audioEl;
    },
    refresh() {
      if (openId) updateRecUi();
    },
  };
}
