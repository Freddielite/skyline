// 0.9.2: changes on the map fade in instead of popping, seasons spread tile by tile, and bulldozing knocks things down.
//
// Seasons (SFX): when the month brings a new season, the map doesn't switch all at once. Every tile gets its own moment
// (a threshold between 0 and 1, patchy on purpose: soft noise plus a little per-tile chance), and as the change runs
// (SFX.p from 0 to 1, in game time) each tile switches when p passes its threshold. Snow comes ground first, then trees,
// then roofs, while it is snowing; a thaw goes the other way. The renderer draws each tile in its own season
// (useSeason in sprites.js) and the switch itself fades through TileFx below.
//
// TileFx follows what each tile showed last time it was drawn (a number for "what" and the picture). When that changes
// between two passes in a row, the old picture is kept as a ghost and drawn over the new one, fading out; something new
// on an empty tile fades in. Your own building and bulldozing fade quickly, the city's own changes more slowly, seasons
// slowest. Building sites are left alone (they have their own animation). Changes caused by the light (day/dusk/night)
// or by zooming in close (sharper pictures) are not faded: the screen fade (renderer.lightFade) covers the light.
//
// Bulldozing (demolish): what stood on each tile is kept and drawn collapsing in place, with dust, falling debris and a
// rubble pile that clears after a few seconds. Along a drag the tiles go one after another.
import { N, T } from './world.js';
import { BT } from './buildings.js';
import { mip, useSeason, setSeason } from './sprites.js';

const NN = N * N;
const fract = (v) => v - Math.floor(v);
const rnd = (x, y, s) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
const ease = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p));

// ---------- the change of season ----------
export const SFX = { from: 0, to: 0, p: 1, active: false, epoch: 0, dur: 20, thr: null, world: null };
if (typeof window !== 'undefined') window.__sfx = SFX;          // for the browser console and tests

// Thresholds for each tile and kind (0 ground, 1 trees and parks, 2 buildings). 0.9.19: a front sweeps across the map, from one
// side to the other (the side changes with the seed), with large soft patches in it and hardly any per-tile chance. Before it was
// mostly a per-tile random speckle, so a season arrived as popcorn; now it arrives as a visible wave.
function thresholds(from, to, seed) {
  const thr = SFX.thr || (SFX.thr = new Float32Array(NN * 3)), C = 11;
  const nz = (x, y) => {                                   // smooth value noise, cells of 11 tiles
    const gx = Math.floor(x / C), gy = Math.floor(y / C), fx = ease(x / C - gx), fy = ease(y / C - gy);
    const a = rnd(gx, gy, seed), b = rnd(gx + 1, gy, seed), c = rnd(gx, gy + 1, seed), d = rnd(gx + 1, gy + 1, seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const ang = rnd(seed, 3, 5) * 6.2832, ux = Math.cos(ang), uy = Math.sin(ang), reach = N * 0.75;
  // snow: a little falling first, then ground, trees, roofs; thaw: roofs, trees, ground; others: all together
  const off = to === 2 ? [0.12, 0.2, 0.3] : from === 2 ? [0.3, 0.15, 0.04] : [0.04, 0.04, 0.04], span = to === 2 ? 0.55 : from === 2 ? 0.6 : 0.8;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const front = ((x - N / 2) * ux + (y - N / 2) * uy) / reach + 0.5;               // 0 at the near edge of the map, 1 at the far one
    const h = Math.min(1, Math.max(0, 0.6 * front + 0.32 * nz(x, y) + 0.08 * rnd(x, y, seed + 9)));
    for (let k = 0; k < 3; k++) thr[k * NN + y * N + x] = off[k] + span * h;
  }
}
// The season tile i (kind cat) is drawn in. p overrides the progress (the far-zoom picture is made in steps).
export function tileSeason(i, cat, p) {
  if (!SFX.active) return SFX.to;
  return (p ?? SFX.p) >= SFX.thr[cat * NN + i] ? SFX.to : SFX.from;
}
// Index whose season a tile's picture follows: a service building follows its anchor tile, so it changes in one piece.
export function seasonIdx(w, i) {
  if (w.kind[i] !== T.SVC) return i;
  return i - (w.bo[i] & 3) - (w.bo[i] >> 2) * N;
}
export const catOf = (k) => (k === T.EMPTY || k === T.PARK ? 1 : 2);

// Once a frame from game.update with the calendar's season. dt is game time (0 when paused).
export function seasonStep(g, want, dt) {
  if (SFX.world !== g.world) {                               // a new or loaded city: no change to watch, start in season
    SFX.world = g.world; SFX.from = SFX.to = want; SFX.p = 1; SFX.active = false; SFX.epoch++;
  } else if (want !== SFX.to) {
    SFX.from = SFX.to; SFX.to = want; SFX.p = 0; SFX.active = true;   // a change during a change starts from where it was going
    SFX.dur = want === 2 ? 26 : SFX.from === 2 ? 20 : 16;     // game seconds (a game day passes in about a second)
    thresholds(SFX.from, want, (g.sim.month * 13 + g.sim.day) % 97);
  }
  if (SFX.active && dt > 0) { SFX.p += dt / SFX.dur; if (SFX.p >= 1) { SFX.p = 1; SFX.active = false; } }
  setSeason(SFX.to);
}
export const snowFalling = () => SFX.active && SFX.to === 2;

// ---------- fades and demolition ----------
const SITE = 5;                         // the "what" number of a building site (sites animate themselves: never faded)
export class TileFx {
  constructor(r) {
    this.r = r;
    this.oKey = new Int32Array(NN).fill(-1); this.oSp = new Array(NN).fill(null); this.oPass = new Int32Array(NN); this.oTx = new Int16Array(NN); this.oTy = new Int16Array(NN);
    this.gKey = new Int32Array(NN).fill(-1); this.gA = new Array(NN).fill(null); this.gB = new Array(NN).fill(null); this.gPass = new Int32Array(NN);
    this.pass = 1; this.gp = 1; this.pMode = -1; this.pHi = null; this.gMode = -1; this.skip = true; this.gSkip = true;
    this.ghosts = new Map(); this.fins = new Map(); this.gGhosts = new Map(); this.demos = new Map(); this.user = new Map();
    this.now = 0; this.pq = null; this.world = null;
  }
  reset(w) {
    this.world = w; this.oKey.fill(-1); this.gKey.fill(-1); this.oSp.fill(null); this.gA.fill(null); this.gB.fill(null);
    this.ghosts.clear(); this.fins.clear(); this.gGhosts.clear(); this.demos.clear(); this.user.clear();
  }
  busy() { return SFX.active || this.ghosts.size > 0 || this.fins.size > 0 || this.gGhosts.size > 0 || this.demos.size > 0; }
  // drop what has finished, including on tiles that went off screen (and never got drawn to the end)
  prune(now) {
    this.now = now;
    for (const [i, e] of this.ghosts) if (now - e.t0 > e.dur) this.ghosts.delete(i);
    for (const [i, e] of this.fins) if (now - e.t0 > e.dur) this.fins.delete(i);
    for (const [i, e] of this.gGhosts) if (now - e.t0 > e.dur) this.gGhosts.delete(i);
    for (const [i, e] of this.demos) if (now > e.end) this.demos.delete(i);
    for (const [i, t] of this.user) if (now - Math.abs(t) > 3000) this.user.delete(i);
  }
  // your own changes: tiles (and their neighbours, whose roads and edges change with them) fade quickly; undo is instant
  mark(list, instant) {
    const t = this.now || performance.now(), v = instant ? -t : t;   // negative: undo, put back at once
    for (const i of list) { const x = i % N, y = (i / N) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = (y + dy) * N + x + dx; if (x + dx >= 0 && y + dy >= 0 && x + dx < N && y + dy < N) this.user.set(q, v); } }
    if (instant) { for (const i of list) { this.ghosts.delete(i); this.fins.delete(i); this.gGhosts.delete(i); } }
  }
  durFor(i) {
    const u = this.user.get(i);
    if (u !== undefined && u < 0 && this.now + u < 2500) return 0;     // undo: straight back
    if (u !== undefined && u > 0 && this.now - u < 2500) return 350;
    return SFX.active ? 2400 : 900;                             // 0.9.19: seasons dissolve over 2.4 s
  }
  beginPass(mode, hi) { this.pass++; this.skip = mode !== this.pMode || hi !== this.pHi; this.pMode = mode; this.pHi = hi; }
  beginGround(mode) { this.gp++; this.gSkip = mode !== this.gMode; this.gMode = mode; }
  // What stands on tile i this pass: key (a number for what it is), sp (its picture, before mip), (tx, ty) the tile the
  // picture is placed from. Returns the alpha to draw the new picture with (below 1 while it fades in).
  obj(i, key, sp, tx, ty) {
    const prev = this.oKey[i], seen = this.oPass[i] === this.pass - 1, psp = this.oSp[i], px = this.oTx[i], py = this.oTy[i];
    this.oPass[i] = this.pass; this.oKey[i] = key; this.oSp[i] = sp; this.oTx[i] = tx; this.oTy[i] = ty;
    if (seen && !this.skip && prev !== -1 && prev !== SITE && key !== SITE) {
      const changed = prev !== key || (SFX.active && sp && psp && sp !== psp);    // in a change of season, a late picture too
      if (changed && !(key === 0 && this.demos.has(i))) {
        const dur = this.durFor(i);
        if (dur > 0) {
          if (psp && prev !== 0) this.ghosts.set(i, { sp: psp, tx: px, ty: py, t0: this.now, dur });
          if (prev === 0 && key !== 0) this.fins.set(i, { t0: this.now, dur });
        }
      }
    }
    const f = this.fins.get(i); if (!f) return 1;
    const p = (this.now - f.t0) / f.dur; if (p >= 1) { this.fins.delete(i); return 1; }
    return Math.max(0.02, ease(p));
  }
  // the ground of tile i: key, its picture and the zone marking on it
  gnd(i, key, a, b) {
    const prev = this.gKey[i], seen = this.gPass[i] === this.gp - 1, pa = this.gA[i], pb = this.gB[i];
    this.gPass[i] = this.gp; this.gKey[i] = key; this.gA[i] = a; this.gB[i] = b;
    if (!seen || this.gSkip || prev === -1 || prev === key || !(pa || pb)) return;
    const dur = this.durFor(i); if (dur <= 0) return;
    const d = this.demos.get(i);                             // bulldozed along a drag: the road goes when its turn comes
    this.gGhosts.set(i, { a: pa, b: pb, t0: d ? Math.max(this.now, d.t0) : this.now, dur });
  }
  drawGhost(ctx, i, z, lvl, sx, sy) {
    const g = this.ghosts.get(i); if (!g) return;
    const p = (this.now - g.t0) / g.dur; if (p >= 1) { this.ghosts.delete(i); return; }
    const sp = mip(g.sp, lvl); if (!sp) return;
    const X = sx(g.tx, g.ty), Y = sy(g.tx, g.ty);
    ctx.globalAlpha = 1 - ease(p); ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); ctx.globalAlpha = 1;
  }
  drawGround(ctx, i, X, Y, z, lvl) {
    const g = this.gGhosts.get(i); if (!g) return;
    const p = (this.now - g.t0) / g.dur; if (p >= 1) { this.gGhosts.delete(i); return; }
    ctx.globalAlpha = 1 - ease(p);
    const a = g.a && mip(g.a, lvl), b = g.b && mip(g.b, lvl);
    if (a) ctx.drawImage(a.c, X - 32 * z - 0.3, Y - 0.3, 64 * z + 0.6, 32 * z + 0.6);
    if (b) ctx.drawImage(b.c, X - 32 * z, Y, 64 * z, 32 * z);
    ctx.globalAlpha = 1;
  }

  // ---------- bulldozing ----------
  // What stands on tile i, read just before it is cleared (null if nothing worth showing). The game adds it with
  // addDemo once the bulldozer really cleared it.
  prepDemo(g, i) {
    const w = g.world, k = w.kind[i], x = i % N, y = (i / N) | 0;
    let e = null, at = i;
    if (k === T.SVC) {
      const def = BT[w.bt[i]]; if (!def) return null;
      const ax = x - (w.bo[i] & 3), ay = y - (w.bo[i] >> 2); at = (ay + def.d - 1) * N + ax + def.w - 1;   // drawn with its front tile
      e = { type: 'bld', tx: ax, ty: ay, fw: def.w, fd: def.d, big: def.w * def.d, lv: 2 };
    } else if ((k === T.RES || k === T.COM || k === T.IND) && w.level[i]) e = { type: 'bld', tx: x, ty: y, fw: 1, fd: 1, big: 1, lv: w.level[i] };
    else if (k === T.EMPTY && w.tree[i]) e = { type: 'tree', tx: x, ty: y };
    else if (k === T.PARK) e = { type: 'park', tx: x, ty: y };
    else if (k === T.ROAD || k === T.RES || k === T.COM || k === T.IND || w.wire[i] || w.pipe[i]) e = { type: 'flat', tx: x, ty: y };
    if (!e) return null;
    e.at = at;
    const fresh = this.oPass[at] >= this.pass - 1 && this.oKey[at] > 0 && this.oKey[at] !== SITE;
    e.sp = e.type !== 'flat' && fresh ? this.oSp[at] : null;
    e.seed = (x * 31 + y * 17) % 997;
    return e;
  }
  addDemo(e, order) {
    const now = this.now || performance.now(), delay = Math.min(order * 70, 1400);
    e.t0 = now + delay; e.end = e.t0 + (e.type === 'bld' ? 4200 : 2200);
    this.demos.set(e.at, e); this.mark([e.tx * 1 + e.ty * N, e.at], false);
  }
  cancelAll() { this.demos.clear(); this.ghosts.clear(); this.fins.clear(); this.gGhosts.clear(); }
}
