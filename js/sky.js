// Belief Light — the living sky: a real starry night with twinkle and rare meteors

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function hash2(ix, iy) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgba(c, a) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
}

export function createSky() {
  const off = document.createElement('canvas');
  const octx = off.getContext('2d');

  let W = 0, H = 0, dpr = 1;
  let mode = 'beliefs';
  let ready = false;
  const twinkles = [];

  function drawNebula(c, x, y, r, col, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(0.45, rgba(col, a * 0.42));
    g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }

  function drawMilkyWay(c, rnd) {
    c.save();
    c.translate(W * 0.52, H * 0.5);
    c.rotate(-0.62);
    const len = Math.max(W, H) * 1.45;
    const wid = Math.min(W, H) * 0.46;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, len * 0.5);
    g.addColorStop(0, 'rgba(150, 168, 236, 0.15)');
    g.addColorStop(0.35, 'rgba(126, 138, 214, 0.085)');
    g.addColorStop(0.7, 'rgba(110, 120, 196, 0.032)');
    g.addColorStop(1, 'rgba(100, 110, 190, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(0, 0, len * 0.5, wid * 0.5, 0, 0, Math.PI * 2);
    c.fill();

    for (let i = 0; i < 8; i++) {
      const px = (rnd() - 0.5) * len * 0.55;
      const py = (rnd() - 0.5) * wid * 0.42;
      const pr = 40 + rnd() * Math.min(W, H) * 0.18;
      const col = rnd() < 0.5 ? [150, 162, 232] : [176, 150, 228];
      const pg = c.createRadialGradient(px, py, 0, px, py, pr);
      pg.addColorStop(0, rgba(col, 0.07 + rnd() * 0.05));
      pg.addColorStop(1, rgba(col, 0));
      c.fillStyle = pg;
      c.beginPath();
      c.arc(px, py, pr, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawAurora(c) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.translate(W * 0.3, H * 0.16);
    c.rotate(-0.38);
    let g = c.createRadialGradient(0, 0, 0, 0, 0, Math.max(W, H) * 0.8);
    g.addColorStop(0, 'rgba(68, 232, 186, 0.13)');
    g.addColorStop(0.5, 'rgba(68, 232, 186, 0.045)');
    g.addColorStop(1, 'rgba(68, 232, 186, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(0, 0, Math.max(W, H) * 0.85, Math.min(W, H) * 0.26, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.save();
    c.globalCompositeOperation = 'lighter';
    c.translate(W * 0.82, H * 0.26);
    c.rotate(0.32);
    g = c.createRadialGradient(0, 0, 0, 0, 0, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(138, 118, 255, 0.1)');
    g.addColorStop(0.5, 'rgba(138, 118, 255, 0.032)');
    g.addColorStop(1, 'rgba(138, 118, 255, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(0, 0, Math.max(W, H) * 0.78, Math.min(W, H) * 0.24, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function build() {
    if (!W || !H) return;
    const pw = Math.max(1, Math.round(W * dpr));
    const ph = Math.max(1, Math.round(H * dpr));
    if (off.width !== pw || off.height !== ph) {
      off.width = pw;
      off.height = ph;
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, W, H);
    twinkles.length = 0;

    const action = mode === 'action';
    const rnd = mulberry32(action ? 9941 : 5177);

    // base night gradient
    const bg = octx.createLinearGradient(0, 0, 0, H);
    if (action) {
      bg.addColorStop(0, '#031310');
      bg.addColorStop(0.5, '#031014');
      bg.addColorStop(1, '#040b14');
    } else {
      bg.addColorStop(0, '#03040d');
      bg.addColorStop(0.45, '#050817');
      bg.addColorStop(1, '#060917');
    }
    octx.fillStyle = bg;
    octx.fillRect(0, 0, W, H);

    // soft nebulas
    const big = Math.max(W, H);
    drawNebula(octx, W * 0.16, H * 0.2, big * 0.62, action ? [74, 226, 192] : [64, 98, 196], action ? 0.09 : 0.1);
    drawNebula(octx, W * 0.86, H * 0.28, big * 0.56, action ? [128, 112, 255] : [128, 86, 196], 0.075);
    drawNebula(octx, W * 0.55, H * 0.86, big * 0.6, action ? [40, 160, 168] : [40, 110, 150], 0.055);

    if (action) drawAurora(octx);
    else drawMilkyWay(octx, rnd);

    // stars
    const area = W * H;
    const count = Math.round(clamp(area / 1650, 130, action ? 360 : 540));
    for (let i = 0; i < count; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const pick = rnd();
      const r = 0.35 + Math.pow(rnd(), 3) * 2.3;
      const baseA = 0.18 + Math.pow(rnd(), 1.6) * 0.78;
      let col;
      if (action) {
        col = pick < 0.5 ? [178, 240, 220] : pick < 0.8 ? [150, 215, 255] : [222, 250, 236];
      } else {
        col = pick < 0.55 ? [206, 216, 255]
          : pick < 0.8 ? [240, 242, 252]
          : pick < 0.93 ? [255, 232, 198]
          : [255, 214, 168];
      }
      const alpha = action ? baseA * 0.8 : baseA;

      if (r > 1.35) {
        const glow = octx.createRadialGradient(x, y, 0, x, y, r * 7);
        glow.addColorStop(0, rgba(col, alpha * 0.48));
        glow.addColorStop(0.4, rgba(col, alpha * 0.15));
        glow.addColorStop(1, rgba(col, 0));
        octx.fillStyle = glow;
        octx.beginPath();
        octx.arc(x, y, r * 7, 0, Math.PI * 2);
        octx.fill();

        octx.save();
        octx.strokeStyle = rgba(col, alpha * 0.68);
        octx.lineWidth = Math.max(0.6, r * 0.3);
        octx.lineCap = 'round';
        const ray = r * 4.4;
        octx.beginPath();
        octx.moveTo(x - ray, y);
        octx.lineTo(x + ray, y);
        octx.moveTo(x, y - ray);
        octx.lineTo(x, y + ray);
        octx.stroke();
        octx.restore();

        octx.fillStyle = rgba(col, Math.min(1, alpha + 0.12));
        octx.beginPath();
        octx.arc(x, y, r, 0, Math.PI * 2);
        octx.fill();
      } else {
        octx.fillStyle = rgba(col, alpha);
        octx.beginPath();
        octx.arc(x, y, r, 0, Math.PI * 2);
        octx.fill();
      }

      if (i % 5 === 0 || r > 1.1) {
        twinkles.push({
          x, y,
          r: r + 0.25,
          col,
          baseA: Math.min(0.95, alpha * 1.05),
          phase: rnd() * Math.PI * 2,
          speed: 0.55 + rnd() * 1.4,
        });
      }
    }

    // faint star dust along the milky way
    if (!action) {
      for (let i = 0; i < 95; i++) {
        const t = rnd();
        const cx = W * (0.05 + t * 0.9);
        const cy = H * (0.86 - t * 0.72);
        const spread = (rnd() - 0.5) * Math.min(W, H) * 0.22;
        const x = cx + spread * 0.9;
        const y = cy + spread * 0.5;
        octx.fillStyle = rgba(rnd() < 0.6 ? [186, 200, 255] : [208, 196, 255], 0.1 + rnd() * 0.2);
        octx.beginPath();
        octx.arc(x, y, 0.4 + rnd() * 0.7, 0, Math.PI * 2);
        octx.fill();
      }
    }

    // gentle vignette for depth
    const vg = octx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.34, W / 2, H * 0.5, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vg.addColorStop(1, 'rgba(0, 0, 0, 0.3)');
    octx.fillStyle = vg;
    octx.fillRect(0, 0, W, H);

    ready = true;
  }

  function drawMeteor(ctx, ts) {
    const PERIOD = 13000;
    const idx = Math.floor(ts / PERIOD);
    if (hash2(idx * 13 + 3, 71) < 0.42) return;
    const start = idx * PERIOD + hash2(idx, 19) * (PERIOD - 2600);
    const p = (ts - start) / 1150;
    if (p < 0 || p > 1) return;

    const dirRight = hash2(idx, 23) > 0.5;
    const x0 = dirRight
      ? W * (0.12 + hash2(idx, 29) * 0.32)
      : W * (0.58 + hash2(idx, 29) * 0.32);
    const y0 = H * (0.07 + hash2(idx, 31) * 0.26);
    const dist = Math.min(W, H) * 0.54;
    const ang = 0.42 + (hash2(idx, 37) - 0.5) * 0.25;
    const dx = (dirRight ? 1 : -1) * Math.cos(ang);
    const dy = Math.sin(ang);

    const x = x0 + dx * dist * p;
    const y = y0 + dy * dist * p;
    const tail = dist * 0.2 * Math.min(1, 0.35 + p);
    const fade = Math.min(1, p * 8) * (1 - p * p * p);
    const col = hash2(idx, 41) > 0.5 ? [236, 242, 255] : [255, 238, 206];

    const tx = x - dx * tail;
    const ty = y - dy * tail;
    const g = ctx.createLinearGradient(tx, ty, x, y);
    g.addColorStop(0, rgba(col, 0));
    g.addColorStop(0.7, rgba(col, 0.26 * fade));
    g.addColorStop(1, rgba(col, 0.85 * fade));
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.fillStyle = rgba(col, 0.9 * fade);
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba(col, 0.22 * fade);
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw(ctx, ts) {
    if (!W || !H) return;
    if (!ready) build();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(off, 0, 0);
    ctx.restore();

    if (!twinkles.length) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    const tSec = ts / 1000;
    for (const s of twinkles) {
      const k = 0.62 + 0.38 * Math.sin(tSec * s.speed + s.phase);
      const a = s.baseA * k;
      if (a < 0.04) continue;
      ctx.fillStyle = rgba(s.col, a * 0.16);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(s.col, a);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mode === 'beliefs') drawMeteor(ctx, ts);
    ctx.restore();
  }

  function resize(w, h, ratio) {
    if (!w || !h) return;
    if (w === W && h === H && ratio === dpr) return;
    W = w; H = h; dpr = ratio;
    build();
  }

  function setMode(next) {
    if (next !== 'beliefs' && next !== 'action') return;
    if (mode === next) return;
    mode = next;
    build();
  }

  return { resize, setMode, draw };
}
