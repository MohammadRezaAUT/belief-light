// Belief Light — Jalali (Shamsi) calendar helpers, working offline

export const J_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

const BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210,
  1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178,
];

function div(a, b) { return ~~(a / b); }
function mod(a, b) { return a - ~~(a / b) * b; }

function jalCal(jy, withoutLeap) {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  if (jy < jp || jy >= BREAKS[bl - 1]) throw new Error('سال شمسی بیرون از بازه است');
  for (let i = 1; i < bl; i += 1) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (withoutLeap) return { leap: 0, gy, march };
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
    + div(153 * mod(gm + 9, 12) + 2, 5)
    + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy, jm, jd) {
  const r = jalCal(jy, true);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy, false);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function toJalali(gy, gm, gd) {
  try {
    return d2j(g2d(gy, gm, gd));
  } catch (err) {
    return null;
  }
}

export function fromJalali(jy, jm, jd) {
  try {
    return d2g(j2d(jy, jm, jd));
  } catch (err) {
    return null;
  }
}

export function dateToJalaliParts(date) {
  const j = toJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  if (!j) return null;
  return { jy: j.jy, jm: j.jm, jd: j.jd, h: date.getHours(), mi: date.getMinutes() };
}

export function msToJalaliParts(ms) {
  return dateToJalaliParts(new Date(ms));
}

export function msFromJalaliParts(p) {
  const g = fromJalali(p.jy, p.jm, p.jd);
  if (!g) return null;
  const d = new Date(g.gy, g.gm - 1, g.gd, Number(p.h) || 0, Number(p.mi) || 0, 0, 0);
  return d.getTime();
}

export function todayJalaliParts() {
  return dateToJalaliParts(new Date());
}

export function validJalaliParts(p) {
  if (!p) return false;
  const jy = Number(p.jy), jm = Number(p.jm), jd = Number(p.jd);
  const h = Number(p.h), mi = Number(p.mi);
  if (!Number.isInteger(jy) || jy < 1200 || jy > 1600) return false;
  if (!Number.isInteger(jm) || jm < 1 || jm > 12) return false;
  if (!Number.isInteger(jd) || jd < 1 || jd > 31) return false;
  if (!Number.isInteger(h) || h < 0 || h > 23) return false;
  if (!Number.isInteger(mi) || mi < 0 || mi > 59) return false;
  const g = fromJalali(jy, jm, jd);
  if (!g) return false;
  const back = toJalali(g.gy, g.gm, g.gd);
  return !!back && back.jy === jy && back.jm === jm && back.jd === jd;
}
