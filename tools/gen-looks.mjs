// Draws a starter set of extra building looks (homes, shops, factories) into art/starter/looks/, ready for `npm run packs`.
// Each picture is a parametric isometric building (gable, hip and flat roofs, windows, awnings, balconies, tanks) with its own
// colours, proportions and details, seeded so the same command always draws the same set.
//   node tools/gen-looks.mjs [perGroup=8]      pictures: scale 2, a 1x1 lot centred on the bottom edge (see tools/pack.mjs)
import { createCanvas } from '@napi-rs/canvas';
import fs from 'fs';
import path from 'path';

const PER = +process.argv[2] || 8, OUT = path.join(new URL('..', import.meta.url).pathname, 'art', 'starter', 'looks');
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const shade = (h, f) => hex(hx(h).map((v) => v * f));
const mix = (a, b, t) => hex(hx(a).map((v, i) => v + (hx(b)[i] - v) * t));
const WALLS = ['#e8d9b8', '#d9b7a0', '#cfcabd', '#b9c9d6', '#e6cbc4', '#cddbb9', '#d6bc90', '#b3aac2', '#f0e6d0', '#c4a58f', '#a9b8a2', '#d8d2c4'];
const BRICK = ['#b5654a', '#a85a44', '#c27a5a', '#8f5240'], ROOFS = ['#8a4b3a', '#5b6b7a', '#6b4a3a', '#4a5a4a', '#7a3d3d', '#44505e', '#9a6a45', '#55606e'];
const GLASS = '#8fb6da', TRIM = '#f1ece0', AWN = [['#c8453a', '#f4f0e6'], ['#2f6f9f', '#f4f0e6'], ['#2e8b57', '#f4f0e6'], ['#d99a2b', '#f4f0e6'], ['#7b4a9a', '#f4f0e6']];

// ---------- kit ----------
function kit(HL, r) {
  const W = 160, c = createCanvas(W * 2, HL * 2), g = c.getContext('2d'); g.scale(2, 2);
  const P = (x, y, z = 0) => [80 + (x - y) * 32, HL - 32 + (x + y) * 16 - z];
  const poly = (pts, fill, stroke = 'rgba(0,0,0,.28)') => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 0.6; g.lineJoin = 'round'; g.stroke(); } };
  const line = (a, b, col, w = 1) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = col; g.lineWidth = w; g.stroke(); };
  const pick = (a) => a[Math.floor(r() * a.length)], rr = (a, b) => a + r() * (b - a);
  const k = { g, P, poly, line, pick, rr, r, HL };
  k.box = (x0, y0, x1, y1, z0, z1, col) => {                    // left face (plane y1), right face (plane x1), top
    poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], col);
    poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], shade(col, 0.76));
    poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], shade(col, 1.1));
  };
  // windows on the left face (plane y = Y, x from a to b) or the right face (plane x = X, y from a to b)
  k.wins = (side, F, a, b, z0, z1, nx, nz, skip = () => false, glass = GLASS, frame = TRIM) => {
    const cw = (b - a) / nx, ch = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (skip(i, j)) continue;
      const u0 = a + cw * (i + 0.2), u1 = a + cw * (i + 0.8), v0 = z0 + ch * (j + 0.2), v1 = z0 + ch * (j + 0.82);
      const q = side === 'L' ? [P(u0, F, v0), P(u1, F, v0), P(u1, F, v1), P(u0, F, v1)] : [P(F, u0, v0), P(F, u1, v0), P(F, u1, v1), P(F, u0, v1)];
      poly(q, side === 'L' ? glass : shade(glass, 0.78), shade(frame, side === 'L' ? 1 : 0.8));
      const m = (p1, p2) => [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]; line(m(q[0], q[3]), m(q[1], q[2]), shade(frame, 0.9), 0.5);
    }
  };
  k.gable = (x0, y0, x1, y1, h, rh, roof, wall, axis) => {
    if (axis === 'x') { const ym = (y0 + y1) / 2; poly([P(x1, y0, h), P(x1, y1, h), P(x1, ym, h + rh)], shade(wall, 0.76)); poly([P(x0, y1, h), P(x1, y1, h), P(x1, ym, h + rh), P(x0, ym, h + rh)], roof); }
    else { const xm = (x0 + x1) / 2; poly([P(x0, y1, h), P(x1, y1, h), P(xm, y1, h + rh)], wall); poly([P(x1, y0, h), P(x1, y1, h), P(xm, y1, h + rh), P(xm, y0, h + rh)], shade(roof, 0.82)); }
  };
  k.hip = (x0, y0, x1, y1, h, rh, roof, a = 0.2) => {
    const ym = (y0 + y1) / 2, xa = x0 + (x1 - x0) * a, xb = x1 - (x1 - x0) * a;
    poly([P(x1, y0, h), P(x1, y1, h), P(xb, ym, h + rh)], shade(roof, 0.8)); poly([P(x0, y1, h), P(x1, y1, h), P(xb, ym, h + rh), P(xa, ym, h + rh)], roof);
  };
  k.ground = (col, edge = 'rgba(0,0,0,.16)') => poly([P(0.03, 0.03), P(0.97, 0.03), P(0.97, 0.97), P(0.03, 0.97)], col, edge);
  k.tree = (x, y, s = 1) => { const p = P(x, y), t = pick(['#5f9e4d', '#4f8f45', '#6aa957']); line(p, [p[0], p[1] - 7 * s], '#6b4f3a', 1.6); for (const [dx, dy, rad] of [[-3, -9, 5], [3, -10, 5], [0, -14, 5.5]]) { g.beginPath(); g.arc(p[0] + dx * s, p[1] + dy * s, rad * s, 0, 6.3); g.fillStyle = t; g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(p[0] + (dx - 1.5) * s, p[1] + (dy - 1.5) * s, rad * s * 0.55, 0, 6.3); g.fill(); } };
  k.bush = (x, y) => { const p = P(x, y); g.beginPath(); g.ellipse(p[0], p[1] - 2, 5, 3.2, 0, 0, 6.3); g.fillStyle = '#58934a'; g.fill(); };
  k.door = (x0, x1, y, h, col) => poly([P(x0, y, 0), P(x1, y, 0), P(x1, y, h), P(x0, y, h)], col);
  k.awning = (x0, x1, y, z, depth, [c1, c2], n = 8) => { for (let i = 0; i < n; i++) { const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n; poly([P(a, y, z), P(b, y, z), P(b, y + depth, z - 5), P(a, y + depth, z - 5)], i % 2 ? c2 : c1, 'rgba(0,0,0,.2)'); } };
  k.chimney = (x, y, z, h = 12) => k.box(x, y, x + 0.07, y + 0.07, z, z + h, '#a8604a');
  k.ac = (x, y, z) => k.box(x, y, x + 0.12, y + 0.1, z, z + 4, '#cfd3d8');
  k.tank = (x, y, z, rad = 6, h = 12) => { const p = P(x, y, z); g.fillStyle = '#c9ccd2'; g.fillRect(p[0] - rad, p[1] - h, rad * 2, h); g.beginPath(); g.ellipse(p[0], p[1], rad, rad / 2, 0, 0, 6.3); g.fill(); g.fillStyle = '#e4e6ea'; g.beginPath(); g.ellipse(p[0], p[1] - h, rad, rad / 2, 0, 0, 6.3); g.fill(); };
  k.canvas = c; return k;
}

// ---------- archetypes ----------
const GR = ['#9cc77f', '#a5cc86', '#94bf78'], PAV = ['#cfccc3', '#c4c1b6', '#d3d0c6'];
function cottage(k) {                                            // res.1: gable cottage with chimney
  const { box, wins, gable, pick, rr, r } = k, wall = pick(WALLS), roof = pick(ROOFS), ax = r() < 0.5 ? 'x' : 'y';
  const x0 = rr(0.2, 0.28), x1 = rr(0.72, 0.8), y0 = rr(0.24, 0.3), y1 = rr(0.7, 0.76), h = 15 + r() * 5, rh = 9 + r() * 6;
  k.ground(pick(GR)); k.tree(0.2, 0.84); k.bush(0.82, 0.86); k.bush(0.15, 0.2);
  box(x0, y0, x1, y1, 0, h, wall);
  const dn = 2 + (r() < 0.5 ? 1 : 0), di = Math.floor(r() * dn);
  wins('L', y1, x0 + 0.04, x1 - 0.04, 3, h - 3, dn, 1, (i) => i === di); k.door(x0 + 0.04 + (x1 - x0 - 0.08) / dn * (di + 0.3), x0 + 0.04 + (x1 - x0 - 0.08) / dn * (di + 0.75), y1, 10, shade(pick(ROOFS), 0.9));
  wins('R', x1, y0 + 0.05, y1 - 0.05, 3, h - 3, 2, 1);
  gable(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, h, rh, roof, wall, ax);
  k.chimney(x0 + 0.1, y0 + 0.08, h + rh * 0.4, 12);
}
function bungalow(k) {                                           // res.1: hip roof bungalow with a garage
  const { box, wins, hip, pick, rr, r } = k, wall = pick(WALLS), roof = pick(ROOFS);
  const x0 = 0.18, x1 = rr(0.6, 0.68), y0 = 0.26, y1 = 0.72, h = 13 + r() * 4;
  k.ground(pick(GR)); k.tree(0.84, 0.8, 0.9); k.bush(0.2, 0.84);
  box(0.66, 0.4, 0.88, 0.72, 0, 10, shade(wall, 0.96));                     // garage
  k.door(0.69, 0.85, 0.72, 8, '#d9d6cf'); k.poly([k.P(0.64, 0.4, 10), k.P(0.9, 0.4, 10), k.P(0.9, 0.74, 10), k.P(0.64, 0.74, 10)], shade(roof, 0.95));
  box(x0, y0, x1, y1, 0, h, wall); wins('L', y1, x0 + 0.04, x1 - 0.03, 3, h - 3, 2, 1, (i) => i === 1); k.door(x0 + 0.04 + (x1 - x0 - 0.07) * 0.55, x0 + 0.04 + (x1 - x0 - 0.07) * 0.8, y1, 9, '#6a4a3a');
  wins('R', x1, y0 + 0.05, y1 - 0.05, 3, h - 3, 2, 1); hip(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.03, h, 10, roof, 0.22);
}
function modern(k) {                                             // res.1: flat-roof modern house, big glass
  const { box, wins, pick, rr, r } = k, wall = pick(['#e9e6df', '#d7d9dc', '#cfd3c8', '#dcd3c3']), acc = pick(['#4b3a2e', '#35566b', '#7a4a32', '#2f3e46']);
  const h1 = 15 + r() * 4, h2 = h1 + 9;
  k.ground(pick(GR)); k.tree(0.84, 0.18, 0.9); k.bush(0.14, 0.84);
  box(0.2, 0.3, 0.8, 0.72, 0, h1, wall); box(0.2, 0.3, 0.52, 0.68, h1, h2, shade(wall, 0.97));
  wins('L', 0.72, 0.24, 0.76, 3, h1 - 2, 3, 1, (i) => i === 2, '#7fa6c8'); k.door(0.62, 0.72, 0.72, 11, acc);
  wins('R', 0.8, 0.34, 0.68, 3, h1 - 2, 2, 1); wins('L', 0.68, 0.25, 0.5, h1 + 2, h2 - 2, 2, 1, () => false, '#7fa6c8');
  box(0.17, 0.27, 0.83, 0.75, h1 - 0.5 + (h2 - h1) * 0 + 0, h1 + 1.5, acc);
}
function terrace(k) {                                            // res.1/res.2: two joined gables, different colours
  const { box, wins, gable, pick, rr, r } = k, w1 = pick(WALLS), w2 = pick(WALLS), roof = pick(ROOFS), h = 15 + r() * 4, rh = 9 + r() * 4;
  k.ground(pick(PAV)); k.tree(0.84, 0.2, 0.85); k.bush(0.16, 0.84);
  box(0.16, 0.28, 0.5, 0.74, 0, h, w1); box(0.5, 0.28, 0.84, 0.74, 0, h, w2);
  wins('L', 0.74, 0.19, 0.47, 3, h - 3, 1, 1); wins('L', 0.74, 0.53, 0.81, 3, h - 3, 1, 1); k.door(0.3, 0.38, 0.74, 9, '#6a4a3a'); k.door(0.62, 0.7, 0.74, 9, '#3a5a6a');
  wins('R', 0.84, 0.34, 0.68, 3, h - 3, 2, 1); k.gable(0.14, 0.26, 0.86, 0.76, h, rh, roof, w2, 'y');
}
function walkup(k) {                                             // res.2: 3-4 floor walk-up with balconies
  const { box, wins, gable, pick, rr, r } = k, wall = pick([...WALLS, ...BRICK]), fl = 3 + (r() < 0.5 ? 1 : 0), h = fl * 12 + 4;
  k.ground(pick(PAV)); k.tree(0.15, 0.86, 0.9);
  box(0.16, 0.2, 0.84, 0.78, 0, h, wall);
  wins('L', 0.78, 0.2, 0.8, 4, h - 2, 4, fl, (i, j) => j === 0 && i === 1);
  k.door(0.4, 0.52, 0.78, 10, '#4a3a2e'); wins('R', 0.84, 0.25, 0.75, 4, h - 2, 3, fl);
  for (let j = 1; j < fl; j++) for (const i of [0, 2]) { const bx = 0.22 + i * 0.16; box(bx, 0.78, bx + 0.12, 0.84, j * 12 + 2, j * 12 + 4, '#d8d4c8'); k.line(k.P(bx, 0.84, j * 12 + 4), k.P(bx + 0.12, 0.84, j * 12 + 4), '#6b7280', 0.6); }
  if (r() < 0.5) k.gable(0.14, 0.18, 0.86, 0.8, h, 12, pick(ROOFS), wall, 'x'); else { box(0.12, 0.16, 0.88, 0.82, h, h + 2.5, shade(wall, 1.05)); k.ac(0.3, 0.3, h + 2.5); k.ac(0.55, 0.45, h + 2.5); box(0.7, 0.24, 0.82, 0.36, h + 2.5, h + 10, '#b9bec6'); }
}
function midrise(k) {                                            // res.3 / com.3: slab with a setback and rooftop plant
  const { box, wins, pick, rr, r } = k, glass = k.glassMode, wall = glass ? pick(['#9db4c6', '#a9c2c0', '#b6b9c9']) : pick([...WALLS, ...BRICK]), fl = k.floors || 7, h = fl * 11 + 4;
  k.ground(pick(PAV)); k.tree(0.14, 0.86, 0.85);
  box(0.14, 0.18, 0.86, 0.82, 0, 14, shade(wall, 1.04));                    // podium
  wins('L', 0.82, 0.16, 0.84, 3, 12, 5, 1, (i) => i === 2, glass ? '#6f93b3' : GLASS); k.door(0.46, 0.54, 0.82, 10, '#2f3e46');
  box(0.2, 0.22, 0.8, 0.74, 14, h, wall);
  wins('L', 0.74, 0.22, 0.78, 16, h - 2, glass ? 6 : 5, fl - 1, () => false, glass ? '#6f93b3' : GLASS, glass ? shade(wall, 0.9) : TRIM);
  wins('R', 0.8, 0.24, 0.72, 16, h - 2, glass ? 5 : 4, fl - 1, () => false, glass ? '#6f93b3' : GLASS, glass ? shade(wall, 0.9) : TRIM);
  box(0.32, 0.32, 0.6, 0.6, h, h + 8, shade(wall, 0.92)); k.ac(0.64, 0.3, h); k.tank(0.3, 0.64, h, 5, 9);
}
function shopfront(k) {                                          // com.1: one-storey shop with awning and sign
  const { box, wins, awning, pick, rr, r } = k, wall = pick([...WALLS, ...BRICK]), aw = pick(AWN), h = 19 + r() * 4;
  k.ground(pick(PAV)); k.tree(0.84, 0.2, 0.85);
  box(0.16, 0.24, 0.84, 0.72, 0, h, wall);
  wins('L', 0.72, 0.22, 0.78, 3, 13, 2, 1, () => false, '#a8d0e8'); k.door(0.62, 0.74, 0.72, 13, '#35566b');
  awning(0.2, 0.8, 0.72, 17, 0.1, aw, 8);
  k.poly([k.P(0.16, 0.72, h + 0.5), k.P(0.84, 0.72, h + 0.5), k.P(0.84, 0.72, h + 7), k.P(0.16, 0.72, h + 7)], mix(pick(['#2f3e46', '#7a3d3d', '#35566b', '#3d6a4f']), '#ffffff', 0.05));
  wins('R', 0.84, 0.3, 0.66, 4, 14, 2, 1); k.ac(0.5, 0.4, h); k.ac(0.3, 0.34, h);
}
function mixeduse(k) {                                           // com.2: shop below, flats above, cornice
  const { box, wins, awning, pick, rr, r } = k, wall = pick([...WALLS, ...BRICK]), aw = pick(AWN), fl = 2 + (r() < 0.5 ? 1 : 0), h = 14 + fl * 12;
  k.ground(pick(PAV)); k.tree(0.15, 0.86, 0.85);
  box(0.16, 0.22, 0.84, 0.76, 0, h, wall);
  wins('L', 0.76, 0.2, 0.8, 3, 14, 2, 1, () => false, '#a8d0e8'); wins('L', 0.76, 0.2, 0.8, 17, h - 3, 4, fl, () => false); k.door(0.7, 0.8, 0.76, 13, '#35566b');
  awning(0.2, 0.62, 0.76, 15, 0.1, aw, 6); wins('R', 0.84, 0.28, 0.72, 4, h - 3, 3, fl + 1);
  box(0.14, 0.2, 0.86, 0.78, h, h + 3, shade(wall, 1.12)); k.ac(0.4, 0.34, h + 3); box(0.64, 0.28, 0.78, 0.42, h + 3, h + 9, '#b9bec6');
}
function warehouse(k) {                                          // ind.1: shed with roller doors and a tank
  const { box, wins, gable, pick, rr, r } = k, wall = pick(['#c9c4b8', '#b9bec6', '#d2c8b0', '#a8b0b8', '#c8b8a0']), roof = pick(['#7a8794', '#8a8f98', '#6e7a86']), h = 17 + r() * 5;
  k.ground(pick(['#bdb9ac', '#b5b2a6', '#c2beb0']));
  box(0.14, 0.2, 0.74, 0.78, 0, h, wall);
  for (const i of [0, 1]) { const a = 0.2 + i * 0.26; k.door(a, a + 0.18, 0.78, 12, '#5d6b78'); for (let z = 3; z < 12; z += 3) k.line(k.P(a, 0.78, z), k.P(a + 0.18, 0.78, z), 'rgba(0,0,0,.2)', 0.5); }
  wins('R', 0.74, 0.28, 0.7, h - 8, h - 3, 3, 1, () => false, '#9fb8c8'); gable(0.12, 0.18, 0.76, 0.8, h, 6, roof, wall, 'x');
  k.tank(0.84, 0.3, 0, 7, 22); k.tank(0.84, 0.56, 0, 6, 16); box(0.78, 0.7, 0.92, 0.86, 0, 6, '#8a8f98');
}
function factory(k) {                                            // ind.1: sawtooth roof factory with a stack
  const { box, wins, pick, rr, r } = k, wall = pick(['#b9a99a', '#a9b0b8', '#c4b8a8', '#9aa6a0']), h = 18 + r() * 4;
  k.ground(pick(['#bdb9ac', '#b5b2a6']));
  box(0.14, 0.24, 0.8, 0.76, 0, h, wall);
  wins('L', 0.76, 0.18, 0.78, 6, 14, 5, 1, () => false, '#9fb8c8'); wins('R', 0.8, 0.3, 0.7, 6, 14, 3, 1, () => false, '#9fb8c8');
  for (let i = 0; i < 3; i++) { const xa = 0.14 + i * 0.22; k.poly([k.P(xa, 0.76, h), k.P(xa + 0.22, 0.76, h), k.P(xa + 0.22, 0.76, h + 9), k.P(xa + 0.1, 0.76, h)], shade(wall, 0.9)); k.poly([k.P(xa + 0.1, 0.24, h), k.P(xa + 0.22, 0.24, h + 9), k.P(xa + 0.22, 0.76, h + 9), k.P(xa + 0.1, 0.76, h)], '#7a8794'); }
  k.tank(0.88, 0.2, 0, 4, 36); k.poly([k.P(0.86, 0.18, 36), k.P(0.9, 0.18, 36), k.P(0.9, 0.22, 36), k.P(0.86, 0.22, 36)], '#3a3a3a', null);
}

const GROUPS = {
  'res.1': { H: 120, make: [cottage, bungalow, modern, terrace] },
  'res.2': { H: 140, make: [walkup, walkup, terrace, walkup] },
  'res.3': { H: 190, make: [midrise], opts: { floors: 7 } },
  'com.1': { H: 125, make: [shopfront] },
  'com.2': { H: 150, make: [mixeduse] },
  'com.3': { H: 220, make: [midrise], opts: { floors: 9, glass: true } },
  'ind.1': { H: 125, make: [warehouse, factory] },
};
let n = 0;
for (const [group, G] of Object.entries(GROUPS)) {
  const dir = path.join(OUT, group); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < PER; i++) {
    const seed = 1000 + [...group].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 9000 + i * 97, r = mulberry(seed);
    const k = kit(G.H, r); k.glassMode = !!(G.opts && G.opts.glass); k.floors = G.opts && G.opts.floors ? G.opts.floors + Math.floor(r() * 3) : 0;
    G.make[i % G.make.length](k);
    fs.writeFileSync(path.join(dir, `look-${String(i + 1).padStart(2, '0')}.png`), k.canvas.toBuffer('image/png')); n++;
  }
}
console.log(`drew ${n} looks into art/starter/looks/`);
