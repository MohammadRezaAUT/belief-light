// Belief Light — complete themes: every colour family changes together

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function mixc(a, b, t) {
  const u = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
}

function css(c) { return `${c[0]}, ${c[1]}, ${c[2]}`; }

function luminance(c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }

export function rgbToHex(c) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return '#' + h(c[0]) + h(c[1]) + h(c[2]);
}

export function hexToRgb(hex) {
  if (Array.isArray(hex)) return [Number(hex[0]) || 0, Number(hex[1]) || 0, Number(hex[2]) || 0];
  const s = String(hex || '').trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(s);
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const SPECTRUM_AMBER = [
  [255, 92, 60], [255, 128, 44], [255, 170, 48], [255, 214, 72], [196, 240, 94],
  [96, 232, 156], [70, 224, 224], [92, 180, 255], [140, 132, 255], [232, 196, 255],
];

// رنگ‌های پایهٔ هر تم
const RAW = {
  amber: {
    name: 'شب کهربایی',
    desc: 'تاریک و گرم؛ طلاییِ پیش‌فرض',
    c: {
      bg: [5, 6, 12], panel: [14, 16, 28], panel2: [8, 10, 20],
      ink: [244, 236, 221], muted: [169, 164, 148],
      accent: [255, 198, 120], accent2: [255, 226, 166],
      link: [140, 216, 255], link2: [90, 200, 180],
      glow: [255, 190, 110], danger: [255, 138, 122],
      border: [255, 255, 255], page: [4, 6, 14],
      worldBg: [3, 16, 15], worldInk: [217, 255, 242], worldAccent: [124, 240, 204],
      reason: [255, 204, 130], reasonHi: [255, 232, 180],
      task: [120, 236, 200], taskHi: [196, 255, 236], aura: [88, 232, 196],
      priority: [255, 226, 130], spectrum: SPECTRUM_AMBER,
    },
  },
  sea: {
    name: 'دریای آرام',
    desc: 'آبیِ عمیق با فیروزه و مروارید',
    c: {
      bg: [3, 8, 18], panel: [10, 20, 36], panel2: [6, 14, 28],
      ink: [226, 240, 252], muted: [132, 158, 180],
      accent: [86, 208, 236], accent2: [154, 236, 252],
      link: [96, 190, 255], link2: [110, 220, 210],
      glow: [70, 190, 230], danger: [255, 138, 122],
      border: [200, 230, 255], page: [3, 10, 22],
      worldBg: [2, 14, 24], worldInk: [220, 246, 255], worldAccent: [110, 226, 244],
      reason: [120, 212, 236], reasonHi: [182, 238, 252],
      task: [86, 206, 220], taskHi: [178, 244, 250], aura: [70, 170, 230],
      priority: [255, 226, 130],
      spectrum: [
        [82, 150, 255], [76, 178, 246], [70, 204, 234], [84, 226, 208], [122, 240, 180],
        [182, 240, 150], [246, 224, 130], [255, 188, 112], [255, 146, 146], [226, 190, 255],
      ],
    },
  },
  garden: {
    name: 'باغ سپیده',
    desc: 'بنفشِ سحر با صورتیِ ملایم',
    c: {
      bg: [12, 6, 20], panel: [24, 14, 38], panel2: [18, 10, 30],
      ink: [246, 232, 248], muted: [176, 152, 182],
      accent: [255, 150, 196], accent2: [255, 200, 226],
      link: [196, 168, 255], link2: [255, 178, 214],
      glow: [230, 140, 200], danger: [255, 138, 122],
      border: [240, 220, 255], page: [14, 8, 24],
      worldBg: [16, 8, 24], worldInk: [250, 234, 250], worldAccent: [240, 170, 230],
      reason: [255, 164, 200], reasonHi: [255, 210, 232],
      task: [196, 172, 255], taskHi: [230, 212, 255], aura: [180, 130, 240],
      priority: [255, 232, 150],
      spectrum: [
        [255, 136, 178], [255, 160, 148], [255, 192, 136], [255, 220, 138], [232, 240, 150],
        [190, 236, 180], [160, 224, 232], [174, 190, 255], [196, 158, 255], [236, 194, 255],
      ],
    },
  },
  forest: {
    name: 'جنگل مه‌آلود',
    desc: 'سبزِ مخملی با لیموییِ مه',
    c: {
      bg: [4, 12, 8], panel: [12, 26, 18], panel2: [8, 18, 12],
      ink: [232, 246, 234], muted: [146, 168, 150],
      accent: [150, 220, 130], accent2: [198, 242, 170],
      link: [120, 220, 200], link2: [176, 235, 130],
      glow: [120, 210, 130], danger: [255, 138, 122],
      border: [220, 240, 220], page: [4, 14, 10],
      worldBg: [4, 16, 12], worldInk: [228, 250, 234], worldAccent: [160, 236, 150],
      reason: [160, 216, 130], reasonHi: [210, 242, 178],
      task: [120, 214, 180], taskHi: [188, 244, 216], aura: [94, 200, 140],
      priority: [250, 232, 140],
      spectrum: [
        [246, 206, 110], [240, 220, 110], [226, 232, 112], [196, 236, 112], [156, 232, 112],
        [118, 224, 140], [96, 216, 180], [86, 200, 218], [104, 176, 240], [150, 150, 246],
      ],
    },
  },
  copper: {
    name: 'کوزهٔ مسی',
    desc: 'قرمزِ مسی با کهرباییِ تند',
    c: {
      bg: [14, 6, 5], panel: [30, 14, 10], panel2: [22, 10, 8],
      ink: [252, 234, 222], muted: [186, 152, 136],
      accent: [255, 138, 80], accent2: [255, 186, 130],
      link: [255, 170, 120], link2: [255, 206, 140],
      glow: [255, 130, 70], danger: [255, 110, 96],
      border: [255, 225, 210], page: [16, 8, 6],
      worldBg: [20, 9, 7], worldInk: [255, 238, 226], worldAccent: [255, 176, 124],
      reason: [255, 150, 96], reasonHi: [255, 202, 152],
      task: [255, 190, 120], taskHi: [255, 230, 178], aura: [240, 120, 70],
      priority: [255, 238, 150],
      spectrum: [
        [255, 106, 86], [255, 134, 78], [255, 168, 86], [255, 200, 108], [255, 226, 138],
        [244, 228, 168], [224, 202, 180], [224, 172, 190], [232, 150, 210], [242, 172, 242],
      ],
    },
  },
  neon: {
    name: 'شب نئون',
    desc: 'ماژنتا و آبیِ برقی',
    c: {
      bg: [6, 4, 14], panel: [16, 12, 34], panel2: [10, 8, 24],
      ink: [238, 232, 255], muted: [160, 150, 190],
      accent: [255, 96, 220], accent2: [255, 164, 236],
      link: [96, 196, 255], link2: [120, 255, 236],
      glow: [230, 80, 220], danger: [255, 110, 120],
      border: [235, 225, 255], page: [8, 6, 20],
      worldBg: [8, 6, 20], worldInk: [240, 234, 255], worldAccent: [150, 236, 255],
      reason: [255, 110, 220], reasonHi: [255, 184, 242],
      task: [90, 210, 255], taskHi: [172, 240, 255], aura: [90, 140, 255],
      priority: [255, 236, 140],
      spectrum: [
        [255, 86, 200], [255, 118, 170], [255, 148, 140], [255, 190, 130], [255, 225, 140],
        [200, 240, 170], [140, 240, 220], [110, 220, 250], [140, 170, 255], [192, 150, 255],
      ],
    },
  },
  paper: {
    name: 'کاغذ و مرکب',
    desc: 'روشن، کاغذی با مرکب تیره',
    light: true,
    c: {
      bg: [244, 238, 226], panel: [252, 247, 238], panel2: [248, 242, 231],
      ink: [40, 34, 28], muted: [130, 118, 100],
      accent: [166, 92, 44], accent2: [120, 64, 28],
      link: [52, 112, 132], link2: [38, 96, 112],
      glow: [170, 110, 60], danger: [186, 70, 60],
      border: [60, 48, 36], page: [246, 240, 228],
      worldBg: [248, 242, 231], worldInk: [44, 36, 28], worldAccent: [150, 90, 40],
      reason: [176, 100, 52], reasonHi: [212, 148, 96],
      task: [52, 118, 130], taskHi: [112, 170, 178], aura: [170, 110, 60],
      priority: [206, 140, 44],
      spectrum: [
        [150, 60, 44], [176, 92, 40], [196, 126, 44], [210, 160, 52], [188, 178, 64],
        [140, 168, 80], [96, 150, 120], [70, 126, 150], [92, 106, 170], [128, 104, 176],
      ],
    },
  },
};

export const THEME_ORDER = ['amber', 'sea', 'garden', 'forest', 'copper', 'neon', 'paper', 'custom'];

function expand(c) {
  const light = !!c.light;
  const ink = c.ink;
  const bg = c.bg;
  return {
    ...c,
    light,
    actionBg: c.actionBg || mixc(c.bg, c.worldBg, 0.55),
    star: c.star || (light ? mixc(c.bg, ink, 0.38) : mixc(ink, [180, 200, 255], 0.6)),
    starAction: c.starAction || mixc(c.worldAccent, light ? c.bg : [255, 255, 255], light ? 0.4 : 0.55),
    pillBg: c.pillBg || (light ? mixc(c.panel, [255, 255, 255], 0.3) : mixc(bg, c.panel, 0.35)),
    pillText: c.pillText || (light ? ink : mixc(ink, [255, 255, 255], 0.25)),
    cardBg: c.cardBg || (light ? mixc(c.panel, [255, 255, 255], 0.35) : mixc(c.panel, [255, 255, 255], 0.07)),
    cardMid: c.cardMid || mixc(c.panel, bg, 0.25),
    cardBot: c.cardBot || (light ? mixc(c.panel, bg, 0.45) : mixc(bg, [0, 0, 0], 0.2)),
    cardText: c.cardText || (light ? [34, 28, 24] : [255, 244, 228]),
    beliefBody: c.beliefBody || (light ? mixc(c.panel, [255, 255, 255], 0.4) : mixc(c.panel, bg, 0.15)),
    beliefMid: c.beliefMid || (light ? mixc(c.panel, bg, 0.2) : mixc(bg, c.panel, 0.45)),
    beliefEdge: c.beliefEdge || (light ? mixc(c.panel, bg, 0.35) : mixc(bg, [0, 0, 0], 0.3)),
    beliefText: c.beliefText || (light ? [30, 26, 22] : [255, 247, 232]),
    rimMix: c.rimMix || (light ? ink : [255, 255, 255]),
    branchMix: c.branchMix || (light ? ink : [255, 255, 255]),
    edge: c.edge || (light ? [48, 36, 28] : [4, 16, 16]),
    auroraA: c.auroraA || c.worldAccent,
    auroraB: c.auroraB || c.link,
  };
}

function finalize(id, name, desc, c) {
  const vars = {
    '--th-bg': css(c.bg),
    '--th-panel': css(c.panel),
    '--th-panel2': css(c.panel2),
    '--th-ink': css(c.ink),
    '--th-muted': css(c.muted),
    '--th-accent': css(c.accent),
    '--th-accent2': css(c.accent2),
    '--th-link': css(c.link),
    '--th-link2': css(c.link2),
    '--th-glow': css(c.glow),
    '--th-danger': css(c.danger),
    '--th-border': css(c.border),
    '--th-page': css(c.page),
    '--th-world-bg': css(c.worldBg),
    '--th-world-ink': css(c.worldInk),
    '--th-world-accent': css(c.worldAccent),
    '--th-reason': css(c.reason),
    '--th-reason2': css(c.reasonHi),
    '--th-task': css(c.task),
    '--th-task2': css(c.taskHi),
  };
  const canvas = {
    id,
    light: !!c.light,
    bg: c.bg,
    actionBg: c.actionBg,
    star: c.star,
    starAction: c.starAction,
    reason: c.reason,
    reasonHi: c.reasonHi,
    task: c.task,
    taskHi: c.taskHi,
    aura: c.aura,
    priority: c.priority,
    accent: c.link,
    spectrum: c.spectrum,
    pillBg: c.pillBg,
    pillText: c.pillText,
    cardBg: c.cardBg,
    cardMid: c.cardMid,
    cardBot: c.cardBot,
    cardText: c.cardText,
    beliefBody: c.beliefBody,
    beliefMid: c.beliefMid,
    beliefEdge: c.beliefEdge,
    beliefText: c.beliefText,
    rimMix: c.rimMix,
    branchMix: c.branchMix,
    edge: c.edge,
    auroraA: c.auroraA,
    auroraB: c.auroraB,
  };
  return { id, name, desc, vars, canvas, c };
}

export function buildTheme(id, custom) {
  if (id === 'custom') return buildCustom(custom);
  const raw = RAW[id] || RAW.amber;
  return finalize(id, raw.name, raw.desc, expand(raw.c));
}

export function buildCustom(custom) {
  const cu = custom || {};
  const bg = hexToRgb(cu.bg) || [5, 6, 12];
  const light = luminance(bg) > 0.56;
  const panel = hexToRgb(cu.panel) || mixc(bg, [255, 255, 255], light ? 0.55 : 0.08);
  const ink = hexToRgb(cu.ink) || (light ? [34, 28, 24] : [244, 236, 221]);
  const accent = hexToRgb(cu.accent) || (light ? [166, 92, 44] : [255, 198, 120]);
  const reason = hexToRgb(cu.reason) || (light ? [176, 100, 52] : [255, 204, 130]);
  const specA = hexToRgb(cu.specA) || (light ? [150, 60, 44] : [255, 92, 60]);
  const specB = hexToRgb(cu.specB) || (light ? [128, 104, 176] : [232, 196, 255]);
  const spectrum = [];
  for (let i = 0; i < 10; i++) spectrum.push(mixc(specA, specB, i / 9));
  const worldAccent = mixc(reason, accent, 0.5);
  const c = expand({
    light,
    bg, panel,
    panel2: mixc(panel, bg, 0.35),
    ink,
    muted: mixc(ink, bg, 0.5),
    accent,
    accent2: mixc(accent, [255, 255, 255], 0.34),
    link: mixc(accent, [120, 200, 255], 0.5),
    link2: mixc(accent, [140, 240, 210], 0.55),
    glow: accent,
    danger: [255, 126, 110],
    border: light ? [70, 54, 40] : [255, 255, 255],
    page: mixc(bg, panel, 0.35),
    worldBg: mixc(bg, reason, 0.1),
    worldInk: light ? ink : mixc(ink, [255, 255, 255], 0.15),
    worldAccent,
    reason,
    reasonHi: mixc(reason, [255, 255, 255], 0.4),
    task: mixc(reason, [100, 230, 200], 0.55),
    taskHi: mixc(mixc(reason, [100, 230, 200], 0.55), [255, 255, 255], 0.42),
    aura: mixc(reason, [255, 255, 255], 0.14),
    priority: [255, 226, 130],
    spectrum,
  });
  return finalize('custom', 'شخصی‌سازی خودم', 'رنگ‌هایی که خودت انتخاب کردی', c);
}

export function defaultCustomColors() {
  const t = buildTheme('amber');
  return {
    bg: rgbToHex(t.c.bg),
    panel: rgbToHex(t.c.panel),
    ink: rgbToHex(t.c.ink),
    accent: rgbToHex(t.c.accent),
    reason: rgbToHex(t.c.reason),
    specA: rgbToHex(t.c.spectrum[0]),
    specB: rgbToHex(t.c.spectrum[t.c.spectrum.length - 1]),
  };
}
