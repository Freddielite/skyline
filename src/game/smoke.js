// Animated smoke and steam. Emitters are listed per building; puffs are drawn as soft blobs that rise, drift with the wind and fade.
import { T } from './world.js';

const cache = {};
// 0.9.17: a puff is a small cluster of overlapping soft discs, in three shapes, so a plume reads as smoke and not as a row of round
// dark dots (which looked like smudges when a plume drifted over water)
function blob(kind, v) {
  const key = kind + v; if (cache[key]) return cache[key];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const rgb = kind === 'steam' ? '246,248,252' : kind === 'night' ? '128,138,168' : '112,114,120';
  const discs = [[[32, 32, 22], [22, 38, 15], [41, 27, 16], [34, 22, 12]], [[30, 34, 21], [43, 38, 14], [20, 26, 13], [36, 44, 11]], [[34, 31, 20], [24, 24, 14], [42, 40, 15], [26, 42, 11]]][v];
  for (const [cx, cy, r] of discs) {
    const g = x.createRadialGradient(cx, cy, 1, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},.55)`); g.addColorStop(0.6, `rgba(${rgb},.25)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  return (cache[key] = c);
}

// local tile coordinates (x, y) and height h of each chimney; n = puffs in the plume, s = plume size
export const SMOKE = {
  [`${T.IND}2`]: [{ x: 0.84, y: 0.24, h: 88, n: 8, s: 1 }],
  [`${T.IND}3`]: [{ x: 0.21, y: 0.17, h: 104, n: 10, s: 1.25 }],
  [`${T.RES}1`]: [{ x: 0.64, y: 0.15, h: 38, n: 5, s: 0.4, cold: true }],
  s1: [{ x: 0.45, y: 0.3, h: 124, n: 11, s: 1.4 }, { x: 1.55, y: 0.45, h: 74, n: 11, s: 2.3, steam: true }],
  s28: [{ x: 0.7, y: 0.55, h: 126, n: 7, s: 0.9 }, { x: 1.75, y: 0.55, h: 126, n: 7, s: 0.9 }],
  s30: [{ x: 0.95, y: 0.95, h: 90, n: 12, s: 2.7, steam: true }, { x: 2.45, y: 0.95, h: 90, n: 12, s: 2.7, steam: true }],
  s18: [{ x: 0.46, y: 0.29, h: 112, n: 9, s: 1.05 }],
  s16: [{ x: 1.0, y: 1.0, h: 18, n: 4, s: 0.5, steam: true }],
};

export function drawSmoke(ctx, list, X, Y, z, t, mode, seed, wind) {
  const night = mode === 2;
  for (const e of list) {
    const kind = e.steam ? 'steam' : night ? 'night' : 'smoke';
    const cnt = Math.round(e.n * 1.7);
    const ox = X + (e.x - e.y) * 32 * z, oy = Y + (e.x + e.y) * 16 * z - e.h * z;
    for (let i = 0; i < cnt; i++) {
      const age = (t * 0.24 + i / cnt + seed) % 1, rise = age * (58 + 26 * e.s) * z, drift = wind * age * (30 + 26 * age) * z;
      const sp = blob(kind, (i + (seed * 7 | 0)) % 3);
      const r = (4.5 + age * 20 * e.s) * z, a = Math.pow(1 - age, 1.7) * (e.steam ? 0.62 : night ? 0.5 : 0.62) * (age < 0.08 ? age / 0.08 : 1);
      ctx.globalAlpha = a * (e.cold ? 0.6 : 1);
      ctx.drawImage(sp, ox + drift + Math.sin(age * 8 + i * 1.7 + seed * 5) * 2.2 * z - r, oy - rise - r * (0.9 + 0.2 * Math.sin(i * 2.3)), r * 2, r * 2 * (0.9 + 0.2 * Math.cos(i * 1.9)));
    }
  }
  ctx.globalAlpha = 1;
}
