import { hash } from './util.js';
import { rhythm } from './rhythm.js';
import { LINE_COLS, WALK_R } from './metro.js';
import { N, T, TERRAIN } from './world.js';
import { useSeason } from './sprites.js';
import { makePerson, makeCar, makeBig, modelOf, PEOPLE } from './figures.js';
import { lightWeights, fixedWeights } from './daylight.js';
// how each look relates to the day look (the same maths as tint() in util.js): colour * LOOK_A[m] + LOOK_B[m]
const LOOK_A = [1, 0.64, 0.34], LOOK_B = [[0, 0, 0], [0.16, 0.0866, 0.0383], [0.0362, 0.0673, 0.176]];
import { TileFx, SFX, tileSeason, seasonIdx, catOf } from './tilefx.js';
import { SVC_FLAGS, getSeason, spriteBudget, buildingSprite, parkSprite, zoneSprite, terrainSprite, treeSprite, roadSprite, serviceSprite, mip, bridgeUnder, bridgeTop, tilePack, tileAverage } from './sprites.js';
import { tint } from './util.js';
import { BT } from './buildings.js';
import { drawConstruction, siteBox } from './construction.js';
import { drawSmoke, SMOKE } from './smoke.js';
import { WF_SMOKE } from './waterfront.js';
import { junctionType, light, greenShare, SIGNAL, PRI_V } from './traffic.js';
import { DISTRICT, DISTRICTS } from './flow.js';
import { CityCache, FAR } from './citycache.js';
import { junctionType as jType } from './traffic.js';
import { createContext, touched } from './gl2d.js';
// Which vertical strips of a w x d building picture belong to which of its tiles: each half-tile column goes to the
// frontmost footprint tile it crosses; the picture's side margins go to the outermost columns. Cached per size.
const SLICES = new Map();
function sliceOf(fw, fd) {
  const key = fw * 8 + fd; if (SLICES.has(key)) return SLICES.get(key);
  const own = [];
  for (let k = -fd; k <= fw - 1; k++) { let best = null; for (let j = 0; j < fd; j++) for (let i = 0; i < fw; i++) if ((k === i - j - 1 || k === i - j) && (!best || i + j > best[0] + best[1])) best = [i, j]; own.push([k, best[1] * fw + best[0]]); }
  const out = Array.from({ length: fw * fd }, () => []);
  for (let n = 0; n < own.length; n++) {
    const [k, t] = own[n], k0 = n === 0 ? -1e4 : k, k1 = n === own.length - 1 ? 1e4 : k + 1, r = out[t], prev = r[r.length - 1];
    if (prev && prev[1] === k0) prev[1] = k1; else r.push([k0, k1]);
  }
  SLICES.set(key, out); return out;
}
const D4R = [[0, -1], [1, 0], [0, 1], [-1, 0]];
// harbor ship colours: hulls, containers, and the loads barges carry (sand, coal, gravel, clay, rubble)
const HULL = [[38, 52, 78], [128, 44, 36], [34, 78, 62], [42, 42, 48], [26, 92, 120]];
const BOX = [[196, 70, 52], [52, 110, 176], [222, 168, 52], [64, 148, 96], [200, 200, 205], [150, 74, 140]];
const CARGO = [[214, 190, 140], [70, 66, 64], [168, 150, 128], [190, 120, 80], [120, 130, 110]];

const BG = [['#2a78a8', '#6fb4d6'], ['#3a4f86', '#c98a78'], ['#050a1f', '#14204a']];
// people of every skin tone (0.8.11; everyone had the same one before)
const SKIN = [[92, 58, 33], [141, 85, 36], [176, 116, 66], [198, 134, 66], [224, 172, 105], [241, 194, 125], [232, 190, 160]];
const skinRGB = (k, d) => { const s = SKIN[k % SKIN.length]; return `rgb(${(s[0] * d) | 0},${(s[1] * d) | 0},${(s[2] * d) | 0})`; };
const CAR_COLS = ['#e0b43a', '#4a7fc7', '#c9372c', '#7a5bd0', '#4aa36a', '#f2f2f2', '#e67e22', '#2c3e50'];

const BADGE_H = [0, 34, 60, 100, 190];
// Water colors from the shoreline (0 tiles from land) out to deep water.
const WATER_RAMP = [[0, '#93dccb'], [0.7, '#6cc9cc'], [1.6, '#4fb2cf'], [3, '#3e98c8'], [5, '#3283bb'], [8, '#296fa8'], [12, '#235f95']];
const FOAM_A = [1, 0.85, 0.5];
// colour and strength of the glints on the water: white sun, orange sunset, faint blue moonlight
const SUN = [[1, 0.97, 0.88, 0.9], [1, 0.6, 0.28, 1], [0.7, 0.8, 1, 0.35]];
// the sky colour mirrored by far water, and how much of it
const SKY = [[0.82, 0.92, 1, 0.12], [1, 0.62, 0.4, 0.38], [0.1, 0.14, 0.3, 0.22]];
const GP = 24;            // ground cache: texels per tile edge (the cache is drawn in tile space and skewed into place)
const WQ = 8;             // water texture: texels per tile edge
const SQ = 32;            // water shimmer pattern: texels per tile edge

export class Renderer {
  constructor(canvas, game) {
    this.cv = canvas; this.ctx = createContext(canvas); this.game = game; this.engine = this.ctx.engine;
    this.dpr = 1; this.W = 0; this.H = 0;
    this.rain = null; this.glow = null; this.foam = []; this.shore = null; this.dist = null; this.shoreFor = null; this.wtex = []; this.shim = null; this.gc = null; this.gc2 = null;
    this.fx = new TileFx(this);                    // 0.9.2: fades for changes on the map, seasons tile by tile, bulldozing
    this.resize();
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    // Pretty draws sharper than the screen's basic resolution: 1.5x on tablets, 1.25x on phones, where more is hard to see
    // but costs the GPU (and heat). Smooth draws at 1x.
    const small = Math.min(r.width, r.height) < 500;
    this.dpr = Math.min(this.game && this.game.fast ? 1 : small ? 1.25 : 1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    this.W = Math.max(1, r.width | 0); this.H = Math.max(1, r.height | 0);
    this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr;
  }
  glowSprite() {
    if (this.glow) return this.glow;
    const c = document.createElement('canvas'); c.width = 96; c.height = 48;
    const x = c.getContext('2d'), g = x.createRadialGradient(48, 24, 0, 48, 24, 46);
    g.addColorStop(0, 'rgba(255,217,140,.55)'); g.addColorStop(1, 'rgba(255,217,140,0)');
    x.save(); x.scale(1, 0.5); x.translate(0, 24); x.fillStyle = g; x.fillRect(0, -48, 96, 96); x.restore();
    return (this.glow = c);
  }
  // A soft warm pool of light on the ground (lamps, lit buildings at night).
  poolSprite() {
    if (this.pool) return this.pool;
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 32, 0, 64, 32, 62);
    g.addColorStop(0, 'rgba(255,206,130,.62)'); g.addColorStop(0.45, 'rgba(255,180,100,.24)'); g.addColorStop(1, 'rgba(255,170,90,0)');
    x.save(); x.translate(0, 16); x.scale(1, 0.5); x.fillStyle = g; x.fillRect(0, -32, 128, 128); x.restore();
    return (this.pool = c);
  }
  // A headlight beam: bright at the lamp (left), spreading and fading ahead (right).
  beamSprite() {
    if (this.beam) return this.beam;
    const c = document.createElement('canvas'); c.width = 128; c.height = 48;
    const x = c.getContext('2d');
    for (let i = 0; i < 6; i++) {
      const sp = 6 + i * 3.4, a = 0.12 - i * 0.015;
      const g = x.createLinearGradient(4, 0, 124, 0); g.addColorStop(0, `rgba(255,244,210,${a * 2})`); g.addColorStop(1, 'rgba(255,240,200,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(4, 24 - 2); x.lineTo(124, 24 - sp * 1.8); x.lineTo(124, 24 + sp * 1.8); x.lineTo(4, 24 + 2); x.closePath(); x.fill();
    }
    return (this.beam = c);
  }
  headlights(ctx, c, z, cx, cy, mode, front) {
    const ux = c.ang !== undefined ? Math.cos(c.ang) : c.dx, uy = c.ang !== undefined ? Math.sin(c.ang) : c.dy;     // 0.9.17: the beam follows the heading round a corner
    const k = mode === 2 ? 1 : 0.45, hx = c.px + ux * front, hy = c.py + uy * front, px = (hx - hy) * 32 * z + cx, py = (hx + hy) * 16 * z + cy;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (ctx.gpu && !this.game.fast) {
      const ang = Math.atan2((ux + uy) * 16, (ux - uy) * 32);
      ctx.globalAlpha = k; ctx.translate(px, py - 2 * z); ctx.rotate(ang);
      ctx.drawImage(this.beamSprite(), 0, -9 * z, 46 * z, 18 * z);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const bx = c.px - ux * front * 0.9, by = c.py - uy * front * 0.9, qx = (bx - by) * 32 * z + cx, qy = (bx + by) * 16 * z + cy;
      ctx.fillStyle = 'rgba(255,40,30,.55)'; ctx.beginPath(); ctx.ellipse(qx, qy - 2 * z, 2.2 * z, 1.2 * z, 0, 0, 6.3); ctx.fill();   // tail lights
    } else if (mode === 2) ctx.drawImage(this.glowSprite(), px - 18 * z, py - 8 * z, 36 * z, 18 * z);
    ctx.restore();
  }
  // Buildings and trees by the water, mirrored into it. Drawn right after the water and before the land,
  // so the land tiles cover whatever doesn't fall on water. Rippled and faded by the GPU shader.
  reflections(ctx, g, w, z, cx, cy, mode, lvl, top, mX) {
    const W = this.W, H = this.H, a = mode === 2 ? 0.5 : mode === 1 ? 0.4 : 0.36, tint = mode === 2 ? [0.85, 0.9, 1] : mode === 1 ? [1, 0.86, 0.78] : [0.8, 0.9, 1];
    if (this.reflFor !== w || !this.reflList || performance.now() - this.reflT > 3000) {   // the waterfront lots, in painter order (not every tile every frame)
      this.reflFor = w; this.reflT = performance.now(); const L = this.reflList = [];
      for (let s = 0; s < 2 * N - 1; s++) for (let x = Math.max(0, s - N + 1); x <= Math.min(s, N - 1); x++) { const i = (s - x) * N + x; if (w.shore[i]) L.push(i); }
    }
    for (const i of this.reflList) {
      const x = i % N, y = (i / N) | 0;
      const X = (x - y) * 32 * z + cx, Y = (x + y) * 16 * z + cy;
      if (X < -mX * 3 || X > W + mX * 3 || Y < top || Y > H + 200 * z) continue;
      const k = w.kind[i]; let sp = null;
      if (SFX.active) useSeason(tileSeason(i, catOf(k)));
      if (k === T.EMPTY && w.tree[i]) sp = treeSprite(w.tree[i], mode);
      else if ((k === T.RES || k === T.COM || k === T.IND) && w.level[i] && !g.sites.has(i)) sp = buildingSprite(k, w.level[i], (w.variant[i] & 63), mode, g.sim.pw[i] === 1, w.shore[i]);
      else if (k === T.PARK) sp = parkSprite(w.variant[i] % 4, mode);
      sp = mip(sp, lvl); if (!sp) continue;
      const hh = (sp.c.height / sp.S) * z, ww = (sp.c.width / sp.S) * z, top0 = Y - sp.oy * z, cut = Y + 10 * z, mirror = Y + 26 * z;
      const keep = cut - top0; if (keep <= 2) continue;
      ctx.drawMirror(sp.c, 0, 0, sp.c.width, sp.c.height * keep / hh, X - sp.ox * z, 2 * mirror - cut, ww, keep, a, 0, tint[0], tint[1], tint[2]);
    }
    useSeason(SFX.to);
  }
  draw(t) {
    if (!this.rain) this.rain = this.game.ambient.drops;
    const g = this.game, w = g.world, ctx = this.ctx, z = g.cam.zoom, W = this.W, H = this.H;
    // 0.9.1: draw in the light that is on screen. When the game's light changes, this frame is still drawn in the old
    // light and copied (lightFade below), then the new light fades in under the copy instead of cutting.
    if (this.shownFor !== w || this.shownMode === undefined) { this.shownFor = w; this.shownMode = g.mode; this.xf = null; this.lw = null; }
    this.morph = !!(ctx.setAffine && g.smoothLight !== false);          // 0.9.18: one continuous light (GPU only; Menu can switch it off)
    if (this.morph) this.lightMorph(g, ctx, performance.now()); else this.mw = null;
    const mode = this.shownMode;
    if (this.fx.world !== w) this.fx.reset(w);
    this.fx.prune(performance.now()); useSeason(SFX.to);
    const busy = this.fx.busy() || this.morphing;   // fading, bulldozing, a change of season or of light under way: no still view
    if (this.fxWasBusy && !busy) this.layerKey = null; this.fxWasBusy = busy;
    if (ctx.begin) ctx.begin();
    this.pk = 0;
    if (this.morph && this.morphing) ctx.setAffine(this.aff[0], this.aff[1]); else { if (ctx.clearAffine) ctx.clearAffine(); if (ctx.setTint) ctx.setTint(mode); }
    if (ctx.glowK !== undefined) ctx.glowK = this.morph ? this.glowK : 1;                // 0.9.8: daytime pictures standing in for this light are tinted on the GPU
    // new pictures: a little per frame while the map moves, more when it is still (see spriteBudget in sprites.js)
    const camKey = `${g.cam.x | 0},${g.cam.y | 0},${g.cam.zoom}`;
    if (camKey !== this.camKey) { this.camKey = camKey; this.stillF = 0; } else this.stillF = (this.stillF || 0) + 1;
    const still = this.stillF > 12;
    spriteBudget.left = still ? 14 : 3;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, BG[mode][0]); bg.addColorStop(1, BG[mode][1]);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const cx = g.cam.x, cy = g.cam.y;
    const sx = (x, y) => (x - y) * 32 * z + cx, sy = (x, y, h = 0) => (x + y) * 16 * z + cy - h * z;
    this.drawSlab(ctx, z, cx, cy, mode);
    const mX = 40 * z, top = -340 * z;

    // ground pass: one continuous water surface, then land, roads and empty lots on top
    if (this.shoreFor !== w) this.shoreMask(w);
    const zd = z * this.dpr, lvl = zd <= 0.5 ? 2 : zd <= 1 ? 1 : 0;      // smaller sprite copies when zoomed out
    this.lvlLast = lvl;
    const hi = zd > 2.2 && !g.fast;                                        // close up: sharper copies of buildings
    { // wet roads after rain (dry slowly), and windows that light up one by one after dark and go out late at night
      const now = performance.now(), dt = Math.min(0.2, ((now - (this.wetT || now)) / 1000)); this.wetT = now;
      this.bladePh = ((this.bladePh || 0) + dt * 1.8 * (0.2 + (g.sim.windK ?? 0.6) * 1.2)) % 6283;   // turbines turn with the wind (0.9.0)
      const rain = g.ambient.weather.k, want = rain > 0.15 ? Math.min(0.75, rain) : 0; this.rainK = rain;
      this.wet = (this.wet || 0) + (want - (this.wet || 0)) * Math.min(1, dt * (want > (this.wet || 0) ? 0.5 : 0.025));
      const wantP = rain > 0.2 && getSeason() !== 2 ? Math.min(1, rain * 1.4) : 0;           // 0.9.19: puddles collect while it rains and dry out slowly
      this.pud = (this.pud || 0) + (wantP - (this.pud || 0)) * Math.min(1, dt * (wantP > (this.pud || 0) ? 0.2 : 0.012));
      const ph = (g.clock / 180) % 1;
      this.litFrac = g.timeSetting !== 'auto' ? 1 : ph < 0.62 || ph > 0.9 ? 1 : ph < 0.67 ? 0.2 + (ph - 0.62) / 0.05 * 0.8 : ph > 0.84 ? 1 - (ph - 0.84) / 0.06 * 0.5 : 1;
      // 0.8.11: each kind of building keeps its own hours after dark (rhythm.js): homes light up through the evening and go
      // dark one by one, offices empty out after work, shops close, factories keep a night shift. And car parks fill and
      // empty: by shops and offices in the day, outside homes in the evening. In steps of 5%, so the still view is only
      // redrawn when a step changes.
      const r = g.rhy || rhythm(g), q = (v) => Math.round(Math.min(1, v) * 20) / 20, fix = g.timeSetting !== 'auto';
      const ramp = ph >= 0.62 && ph < 0.66 ? 0.35 + (ph - 0.62) / 0.04 * 0.65 : 1;            // the first minutes of night: lights still coming on
      this.litK = fix ? null : [q(r.homeLit * ramp), q(r.shopLit * ramp), q(r.officeLit * ramp), q(r.indLit)];
      this.parkK = [q(0.12 + r.home * 0.45), q(0.08 + r.shop * 0.6), q(0.06 + r.work * 0.6), q(0.12 + r.work * 0.5)];   // homes, shops, offices, industry
      this.rhySig = (this.litK ? this.litK.join('') : '') + this.parkK.join('');
    }
    this.drawWater(ctx, w, z, cx, cy, t, mode);
    { // 0.9.0: water fouled by untreated sewage, murky brown-green
      const dl = g.sim.dirtyList, dw = g.sim.dirtyWater;
      if (dl && dl.length) { const d = mode === 2 ? 0.45 : mode === 1 ? 0.8 : 1; for (const i of dl) { const x = i % N, y = (i / N) | 0, X = (x - y) * 32 * z + cx, Y = (x + y) * 16 * z + cy; if (X < -40 * z || X > this.W + 40 * z || Y < -40 * z || Y > this.H + 10) continue; ctx.fillStyle = `rgba(${(118 * d) | 0},${(104 * d) | 0},${(54 * d) | 0},${(0.62 * Math.min(1, dw[i] * 1.2)).toFixed(3)})`; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + 32 * z, Y + 16 * z); ctx.lineTo(X, Y + 32 * z); ctx.lineTo(X - 32 * z, Y + 16 * z); ctx.closePath(); ctx.fill(); } }
    }
    if (ctx.gpu && !g.fast && zd >= 0.5) this.reflections(ctx, g, w, z, cx, cy, mode, lvl, top, mX);   // land drawn next hides what isn't over water
    // far out: the whole city is one cached picture (citycache.js); nearer, the ground alone is cached
    let farOk = false;
    if (zd <= FAR && !g.overlay && !this.noCity) { this.city = this.city || new CityCache(this); farOk = this.city.update(g, mode); }
    const groundPass = () => {
    if (zd <= 0.7 && this.updateGround(w, mode)) this.drawGroundCache(ctx, z, cx, cy, zd);   // zoomed out: the whole ground is one cached image
    else { this.fx.beginGround(mode); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = sx(x, y), Y = sy(x, y);
      if (X < -mX || X > W + mX || Y < -34 * z || Y > H) continue;
      this.groundTile(ctx, w, x, y, X, Y, z, mode, lvl);
      { const i = y * N + x; this.fx.gnd(i, this.gK, this.gS1, this.gS2); if (this.fx.gGhosts.size) this.fx.drawGround(ctx, i, X, Y, z, lvl); }   // 0.9.2: the old ground fades out
      if (this.wet > 0.03 && w.kind[y * N + x] === T.ROAD && w.terrain[y * N + x] !== TERRAIN.WATER) { ctx.globalAlpha = this.wet; ctx.drawImage(this.wetSprite(mode), X - 32 * z, Y, 64 * z, 32 * z); ctx.globalAlpha = 1; }
      if (this.pud > 0.06 && w.kind[y * N + x] === T.ROAD && w.terrain[y * N + x] !== TERRAIN.WATER) {      // 0.9.19: puddles on the road
        const hh = hash(x, y, 37); if (hh < 0.42) {
          const ox = (hash(x, y, 38) - 0.5) * 26, oy = (hash(x, y, 39) - 0.5) * 9, v = (hh * 7 | 0) % 3, a = Math.min(1, this.pud * 1.25) * (0.55 + 0.45 * hash(x, y, 40));
          ctx.globalAlpha = a; ctx.drawImage(this.puddleSprite(mode, v), X - 16 * z + ox * z, Y + 16 * z - 6 * z + oy * z, 32 * z, 12 * z); ctx.globalAlpha = 1;
        }
      }
      const zb = this.zebra ? this.zebra[y * N + x] : 0;
      if (zb) for (let s2 = 0; s2 < 4; s2++) if (zb & (1 << s2)) ctx.drawImage(this.zebraSprite(s2, mode), X - 32 * z, Y, 64 * z, 32 * z);
    } }
    useSeason(SFX.to);
    };
    if (!farOk && zd > 0.7) this.zebraScan(g, w);
    // Still view (0.8.3): when the camera hasn't moved for a few frames, the ground and everything that doesn't move are
    // drawn once into a screen-sized layer and shown from there every frame; only moving things (cars, people, ships,
    // building sites, traffic lights, fires, flags) are drawn live, each followed by whatever stands in front of it.
    // The layer is redrawn when anything in view changes (see viewSig). Moving the map uses the normal drawing.
    let layer = false, rebuild = false;
    if (!farOk && ctx.layerBegin && this.stillF > 6 && !g.preview && !this.noLayer && !busy) {
      const key = this.viewSig(g, w, z, cx, cy, mode, zd, hi, lvl, W, H, top, mX);
      layer = true;
      // A busy city changes something in view every few frames (a building grows, a badge, a traffic pass), and each
      // change meant redrawing the whole layer, so the layer saved nothing when the most was happening. Since 0.8.7 a
      // change in the city is taken up at most every half second; the camera, the light or your own building and
      // bulldozing still redraw it at once.
      const hs = g.history, now = performance.now();
      const vk = `${cx | 0},${cy | 0},${z},${mode},${getSeason()},${g.fast ? 1 : 0},${W},${H},${this.dpr},${hi ? 1 : 0},${lvl},${w.seed},${hs.length ? hs[hs.length - 1].t : 0},${g.overlay || ''}`;
      const urgent = vk !== this.layerVK || !this.layerKey, due = this.stillF - (this.layerF || 0) >= 15 && now - (this.layerAt || 0) > 400;
      if ((key !== this.layerKey && (urgent || due)) || (this.layerMiss && this.stillF % 12 === 0)) { rebuild = true; this.layerKey = key; this.layerVK = vk; this.layerAt = now; this.layerF = this.stillF; }
    }
    if (!farOk && !layer) groundPass();
    if (!farOk && z >= 0.5 && !g.fast) this.waves(ctx, w, z, cx, cy, t, mode);
    // life on the water, then the objects pass in painter order
    this.boats(ctx, g, z, cx, cy, t, mode);
    if (farOk) this.city.draw(ctx, z, cx, cy);
    const badges = [], smokeList = [], neon = [], wind = 0.7 + 0.5 * Math.sin(t * 0.07);
    // vehicles and people sorted into their tiles with two reusable arrays (no new lists or maps every frame)
    const cars = this.carsL || (this.carsL = []); cars.length = 0;
    for (const Lst of [g.traffic.cars, g.agents.drivers, g.transit.buses, g.movers.vans, g.people, g.garbage.trucks, g.disasters.responders, g.life ? g.life.people : [], g.services ? g.services.list : []]) for (let jx = 0; jx < Lst.length; jx++) cars.push(Lst[jx]);
    const bh = this.bHead || (this.bHead = new Int32Array(N * N).fill(-1)); if (!this.bNext || this.bNext.length < cars.length) this.bNext = new Int32Array(cars.length * 2 + 64); const bn = this.bNext, bt = this.bTouched || (this.bTouched = []);
    for (const q of bt) bh[q] = -1; bt.length = 0;
    for (let jx = cars.length - 1; jx >= 0; jx--) { const c = cars[jx], key = Math.max(0, Math.min(N - 1, Math.floor(c.py))) * N + Math.max(0, Math.min(N - 1, Math.floor(c.px))); if (bh[key] < 0) bt.push(key); bn[jx] = bh[key]; bh[key] = jx; }
    const shipB = new Map();                         // harbor ships are big, so they go in painter order with the buildings
    if (g.ships) for (const sh of g.ships.list) { const key = Math.max(0, Math.min(N - 1, Math.floor(sh.y))) * N + Math.max(0, Math.min(N - 1, Math.floor(sh.x))); (shipB.get(key) || shipB.set(key, []).get(key)).push(sh); }

    const L = rebuild;                               // building the layer: draw only what stands still, note what moves
    const live = L ? (this.layerLive = new Map()) : null, addLive = (i, item) => { (live.get(i) || live.set(i, []).get(i)).push(item); };
    if (L) this.layerMiss = false;
    const fx = this.fx;
    const objectPass = () => { fx.beginPass(mode, hi); for (let s = 0; s < 2 * N - 1; s++) {
      const Yd = s * 16 * z + cy; if (Yd < top || Yd > H + 360 * z) continue;           // the whole diagonal is off screen (tall buildings below the edge still reach up into it)
      const xa = Math.max(Math.max(0, s - N + 1), Math.floor((s + (-mX * 3 - cx) / (32 * z)) / 2)), xb = Math.min(Math.min(s, N - 1), Math.ceil((s + (W + mX * 3 - cx) / (32 * z)) / 2));
      for (let x = xa; x <= xb; x++) {
        const y = s - x, X = sx(x, y), Y = sy(x, y);
        if (X < -mX * 3 || X > W + mX * 3 || Y < top) continue;
        const i = y * N + x, k = w.kind[i];
        if (SFX.active) useSeason(tileSeason(seasonIdx(w, i), catOf(k)));   // 0.9.2: each tile in its own season while it changes
        let ob = -2;                                       // what stands here for TileFx (-2: not looked at, -3: not ready)
        if (Y > H + 60 * z) {                              // 0.8.7: standing below the bottom edge, only a tall building's upper part can show
          this.lowTall(g, w, ctx, x, y, X, Y, z, mode, lvl, hi, sx, sy, H);
          continue;
        }
        if (k === T.EMPTY && w.tree[i]) {
          const tb = treeSprite(w.tree[i], mode), sp = mip(tb, lvl), rainK = g.ambient.weather.k, sw = z < 0.6 ? 0 : Math.sin(t * (1.3 + rainK * 1.2) + x * 0.7 + y * 1.3) * (0.022 + rainK * 0.03) * (0.6 + wind * 0.5);
          if (!sp) { this.layerMiss = true; ob = -3; }
          else {
            ob = 0; const fa = fx.obj(i, 1 | (w.tree[i] << 3) | ((SFX.active ? tileSeason(i, 1) : SFX.to) << 12), tb, x, y); ctx.globalAlpha = fa;
            if (z >= 0.6 && !L) { ctx.save(); ctx.translate(X, Y + 16 * z); ctx.rotate(sw); ctx.drawImage(sp.c, -sp.ox * z, -sp.oy * z - 16 * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); ctx.restore(); }
            else ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z);   // too small to see the sway
            ctx.globalAlpha = 1;
          }
        }
        else if (k === T.PARK) {
          const pb = parkSprite(w.variant[i] % 4, mode), sp = mip(pb, lvl), site = g.sites.get(i);
          if (!sp) { this.layerMiss = true; ob = -3; }
          else if (site) { ob = 0; fx.obj(i, 5, null, x, y); if (L) addLive(i, 'site'); else drawConstruction(ctx, site, X, Y, z, mode, t, sp, null); }
          else { ob = 0; const fa = fx.obj(i, 2 | ((w.variant[i] % 4) << 3) | ((SFX.active ? tileSeason(i, 1) : SFX.to) << 12), pb, x, y); ctx.globalAlpha = fa; ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); ctx.globalAlpha = 1; }
        }
        else if ((k === T.RES || k === T.COM || k === T.IND) && w.level[i]) {
          const emp = g.sim.aband[i];                       // standing empty (0.8.6): dark windows, no smoke or signs, a boarded-up badge
          const shr = w.shore[i], bb0 = buildingSprite(k, w.level[i], (w.variant[i] & 63), mode, !emp && g.sim.pw[i] === 1 && (mode !== 2 || hash(x, y, 17) < this.litOf(k, w.level[i])), shr, hi), sp = mip(bb0, lvl);
          const site = g.sites.get(i), lv = w.level[i];
          if (mode === 2 && ctx.gpu && !g.fast && g.sim.pw[i] === 1 && !site && !emp) {
            const r = (40 + lv * 10) * z; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.2 + lv * 0.03;
            ctx.drawImage(this.poolSprite(), X - r, Y + 16 * z - r * 0.5, r * 2, r); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
          }
          if (!sp) { this.layerMiss = true; ob = -3; }
          else if (site) { ob = 0; fx.obj(i, 5, null, x, y); if (L) addLive(i, 'site'); else { const so = site.from > 0 ? mip(buildingSprite(k, site.from, (site.pv & 63), mode, g.sim.pw[i] === 1, shr), lvl) : null; drawConstruction(ctx, site, X, Y, z, mode, t, sp, so); } }
          else {                                            // 0.9.2: what it is, without the lights that come and go after dark
            const farm = k === T.IND && ((w.variant[i] >> 4) & 3) === 1, se = SFX.active ? tileSeason(i, 2) : SFX.to;
            ob = 0; const fa = fx.obj(i, 3 | (k << 3) | (lv << 6) | ((w.variant[i] & 63) << 9) | ((shr & 3) << 15) | ((g.sim.pw[i] === 1 ? 1 : 0) << 17) | ((emp ? 1 : 0) << 18) | ((farm ? se : se === 2 ? 2 : 0) << 19), bb0, x, y);
            ctx.globalAlpha = fa; ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); ctx.globalAlpha = 1;
          }
          if (!site && !emp) {
            const sm = bb0 && bb0.pack ? bb0.smoke : shr ? WF_SMOKE[`${shr}${k}${lv}`] : SMOKE[`${k}${lv}`];   // 0.9.5: rendered pictures carry their own chimneys
            if (sm && (k !== T.IND || g.sim.pw[i]) && (k !== T.RES || ((mode >= 1 || getSeason() === 2) && hash(x, y, 9) > 0.35))) smokeList.push([sm, X, Y, hash(x, y, 4)]);
            if (k === T.COM && mode === 2 && g.sim.pw[i] && !(bb0 && bb0.pack)) neon.push([X, Y + 16 * z, lv, x, y]);   // rendered shops have their own lit signs
          }
          if (site) { /* no status badges while building */ }
          else if (emp) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'empty']);
          else if (!g.sim.pw[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'bolt']);
          else if (!g.sim.wt[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'drop']);
          else if (lv >= 2 && !g.sim.ts[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'trash']);
        } else if (k === T.SVC) {
          const bt = w.bt[i], def = BT[bt], dx = w.bo[i] & 3, dy = w.bo[i] >> 2, multi = def.w * def.d > 1, last = dx === def.w - 1 && dy === def.d - 1;
          // A building bigger than one tile is drawn in slices, each with the tile in front of it, so a neighbour standing
          // in front (a warehouse beside a landfill, say) covers it instead of the whole picture being painted over the neighbour.
          if (multi && !g.sites.has((y - dy) * N + (x - dx))) {
            const ax = x - dx, ay = y - dy, sp = mip(serviceSprite(bt, mode, def.power ? true : g.sim.pw[ay * N + ax] === 1, def.reach ? w.variant[ay * N + ax] : 0, hi), lvl);
            if (sp) this.slices(ctx, sp, sx(ax, ay), sy(ax, ay), z, sliceOf(def.w, def.d)[dy * def.w + dx]); else this.layerMiss = true;
          }
          if (last) {
            const ax = x - dx, ay = y - dy, AX = sx(ax, ay), AY = sy(ax, ay), sp = mip(serviceSprite(bt, mode, def.power ? true : g.sim.pw[ay * N + ax] === 1, def.reach ? w.variant[ay * N + ax] : 0, hi), lvl);
            const site = g.sites.get(ay * N + ax);
            if (!sp) { this.layerMiss = true; ob = -3; }
            else if (site) { ob = 0; fx.obj(i, 5, null, ax, ay); if (L) addLive(i, 'site'); else drawConstruction(ctx, site, AX, AY, z, mode, t, sp, null); }
            else {
              const a = ay * N + ax, se = SFX.active ? tileSeason(a, 2) : SFX.to;
              ob = 0; const fa = fx.obj(i, 4 | ((bt & 255) << 3) | ((def.power || g.sim.pw[a] === 1 ? 1 : 0) << 11) | ((def.reach ? w.variant[a] & 63 : 0) << 12) | (se << 18), serviceSprite(bt, mode, def.power ? true : g.sim.pw[a] === 1, def.reach ? w.variant[a] : 0, hi), ax, ay);
              if (!multi) { ctx.globalAlpha = fa; ctx.drawImage(sp.c, AX - sp.ox * z, AY - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); ctx.globalAlpha = 1; }
            }
            if (!site) { const sm = sp && sp.pack ? sp.smoke : SMOKE['s' + bt]; if (sm && (def.power || bt === 16 || g.sim.pw[ay * N + ax] === 1)) smokeList.push([sm, AX, AY, hash(ax, ay, 4)]); }
            if (L && ((!site && SVC_FLAGS[bt] && z >= 0.4) || bt === 2)) addLive(i, 'svcLive');
            else if (!site && SVC_FLAGS[bt] && z >= 0.4) for (const f of SVC_FLAGS[bt]) this.flag(ctx, sx(ax + f[0], ay + f[1]), sy(ax + f[0], ay + f[1], f[2]), z, t, mode, f[3], g.fast, hash(ax, ay, f[0] * 7));
            if (!L && bt === 2 && (!site || site.t / site.dur > 0.93)) this.blades(ctx, sx(ax + 0.5, ay + 0.5), sy(ax + 0.5, ay + 0.5, 74), z, t, mode);
            if (!site && g.sim.closed(def)) badges.push([sx(ax + def.w / 2, ay + def.d / 2), sy(ax + def.w / 2, ay + def.d / 2, 66), 'closed']);
            else if (!site && def.use && !g.sim.pw[ay * N + ax]) badges.push([sx(ax + def.w / 2, ay + def.d / 2), sy(ax + def.w / 2, ay + def.d / 2, 66), 'bolt']);
          }
        } else if (k === T.ROAD && mode === 2 && hash(x, y, 3) > 0.72 && g.sim.powerMap[i] === 3) {
          const gs = this.glowSprite(); ctx.globalCompositeOperation = 'lighter';
          if (ctx.gpu && !g.fast) { ctx.globalAlpha = 0.75; ctx.drawImage(this.poolSprite(), X - 50 * z, Y - 9 * z, 100 * z, 50 * z); ctx.globalAlpha = 1; ctx.drawImage(gs, X - 9 * z, Y - 5 * z, 18 * z, 9 * z); }
          else ctx.drawImage(gs, X - 48 * z * 0.8, Y - 8 * z, 96 * z * 0.8, 48 * z * 0.8);
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#3a3d44'; ctx.lineWidth = 1.4 * z; ctx.beginPath(); ctx.moveTo(X, Y + 16 * z); ctx.lineTo(X, Y + 16 * z - 16 * z); ctx.stroke();
          ctx.fillStyle = '#fff2b8'; ctx.beginPath(); ctx.arc(X, Y + 16 * z - 17 * z, 2 * z, 0, 6.3); ctx.fill();
        }
        if (z >= 0.5 && k === T.ROAD && !w.hw[i] && w.terrain[i] !== TERRAIN.WATER) this.street(ctx, w, x, y, X, Y, z, mode, lvl);
        if (z >= 0.5 && k === T.ROAD) {                                     // lights where busy roads meet, give-way lines elsewhere
          const jt = junctionType(w, x, y);
          if (jt === SIGNAL) { if (L) addLive(i, 'sig'); else this.signal(ctx, x, y, X, Y, z, g.clock, mode, greenShare(w, x, y)); }
          else if (jt) { const m = w.roadMask(x, y); this.giveWay(ctx, X, Y, z, mode, jt === PRI_V ? m & 10 : m & 5); }
        }
        if (k === T.ROAD && w.edgeOpen(x, y)) this.highwaySign(ctx, X, Y, z, mode);
        if (z >= 0.45) {                                   // dirt tracks along this tile's front sides (they belong to the tile behind them)
          const sm = g.sim, M = N + 1;
          if (sm.trackX[(y + 1) * M + x]) { const sp = this.trackSprite(0, mode, this.wet > 0.3); ctx.drawImage(sp, X - 32 * z, Y, 64 * z, 32 * z); }
          if (sm.trackY[y * M + x + 1]) { const sp = this.trackSprite(1, mode, this.wet > 0.3); ctx.drawImage(sp, X - 32 * z, Y, 64 * z, 32 * z); }
        }
        const rub = g.disasters.rubble.get(i);
        if (rub !== undefined && (k === T.EMPTY || (k >= 2 && k <= 4 && !w.level[i]))) this.rubble(ctx, i, X, Y, z, rub, mode);
        const fire = g.disasters.fires.get(i);
        if (fire && !L) this.fire(ctx, fire, X, Y, z, t, mode, k === T.SVC ? 56 : [30, 54, 94, 180][Math.max(0, w.level[i] - 1)] || 40);
        if (z >= 0.5 && w.pipe[i] && (x + y) % 3 === 0 && !w.tree[i] && (k === T.EMPTY || k === T.ROAD || k === T.PARK)) this.manhole(ctx, X, Y, z, mode);
        if (z >= 0.45 && w.wire[i] === 1) this.pole(ctx, w, x, y, X, Y, z, mode);
        const sb = shipB.size ? shipB.get(i) : null;
        if (sb && !L) for (const sh of sb) this.ship(ctx, sh, w, z, cx, cy, t, mode);
        // 0.9.2: nothing standing here (or only part of a bigger building): note it, so a change shows as a fade
        if (ob === -2 && !(k === T.SVC)) fx.obj(i, 0, null, x, y);
        if (fx.ghosts.size) fx.drawGhost(ctx, i, z, lvl, sx, sy);
        if (fx.demos.size) { const de = fx.demos.get(i); if (de) this.demolition(ctx, de, z, lvl, sx, sy, mode, t, i); }
        if (!L) for (let jj = bh[y * N + x]; jj >= 0; jj = bn[jj]) { const c = cars[jj]; if (c.ped) { if (z >= 0.5) this.person(ctx, c, z, cx, cy, mode, t); } else if (c.truck) this.truck(ctx, c, z, cx, cy, mode, t); else if (c.bus) this.bus(ctx, c, z, cx, cy, mode); else this.carF(ctx, c, z, cx, cy, mode); }
      }
    } useSeason(SFX.to); };
    if (farOk) this.farLive(g, w, ctx, z, cx, cy, t, mode, lvl, badges, cars, bh, bn, shipB, top);
    else if (layer) {
      if (rebuild && ctx.layerBegin()) {
        try { groundPass(); objectPass(); }
        catch (e) { this.layerKey = null; this.layerFails = (this.layerFails || 0) + 1; if (this.layerFails > 3) this.noLayer = true; this.softErr('layer', e); }      // 0.9.16: a half-built layer is never kept, and the screen is never left drawing into it
        finally { ctx.layerEnd(); }
        this.layerLists = { badges: badges.slice(), smoke: smokeList.slice(), neon: neon.slice() };
      } else if (rebuild) { this.layerKey = null; }
      ctx.drawLayer();
      const LL = this.layerLists; if (LL && !rebuild) { for (const b of LL.badges) badges.push(b); for (const m of LL.smoke) smokeList.push(m); for (const n of LL.neon) neon.push(n); }
      this.liveLayer(g, w, ctx, z, cx, cy, t, mode, lvl, hi, cars, bh, bn, bt, shipB, sx, sy);
    } else objectPass();
    if (z >= 0.35) for (const [list, X, Y, seed] of smokeList) drawSmoke(ctx, list, X, Y, z, t, mode, seed, wind);
    if (neon.length) this.neon(ctx, neon, z, t);
    if (z >= 0.4) this.birds(ctx, g, z, cx, cy, t, mode);
    if (z >= 0.45 && !g.fast && g.ships) this.gulls(ctx, g, z, cx, cy, t, mode);
    if (g.disasters.tornado) this.tornado(ctx, g.disasters.tornado, z, cx, cy, t, mode);
    if (g.disasters.ufo) this.ufo(ctx, g.disasters.ufo, z, cx, cy, t, mode);
    if (ctx.worldTint) ctx.worldTint(false);
    this.lightFade(ctx, g, z, cx, cy);
    if (g.overlay) this.overlay(ctx, g, z, cx, cy);
    for (const b of badges) this.badge(ctx, b[0], b[1] - Math.sin(t * 3 + b[0]) * 1.5 * z, z, b[2]);
    if (g.sel) this.selection(ctx, g.sel, z, cx, cy, t);
    if (g.person && g.person.a.px !== undefined) {                      // 0.9.11: a ring under the tapped citizen
      const a = g.person.a, X = (a.px - a.py) * 32 * z + cx, Y = (a.px + a.py) * 16 * z + cy, r = (8 + Math.sin(t * 5) * 1.2) * Math.max(z, 0.7);
      ctx.strokeStyle = 'rgba(242,184,75,.95)'; ctx.lineWidth = 2 * Math.max(z, 0.7); ctx.beginPath(); ctx.ellipse(X, Y, r * 1.5, r * 0.75, 0, 0, 6.3); ctx.stroke();
    }
    // preview
    if (g.preview) {
      for (const p of g.preview.tiles) {
        const X = sx(p.x, p.y), Y = sy(p.x, p.y);
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + 32 * z, Y + 16 * z); ctx.lineTo(X, Y + 32 * z); ctx.lineTo(X - 32 * z, Y + 16 * z); ctx.closePath();
        ctx.fillStyle = p.ok ? 'rgba(242,184,75,.38)' : 'rgba(239,111,94,.42)'; ctx.fill();
        ctx.strokeStyle = p.ok ? 'rgba(242,184,75,.95)' : 'rgba(239,111,94,.95)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
      const rg = g.preview.ring;                                  // a new metro station: the area people walk from (0.8.12)
      if (rg) { const X = (rg.x - rg.y) * 32 * z + cx, Y = (rg.x + rg.y) * 16 * z + cy; ctx.strokeStyle = 'rgba(242,184,75,.9)'; ctx.lineWidth = 2 * z; ctx.setLineDash([6 * z, 5 * z]); ctx.beginPath(); ctx.ellipse(X, Y, 45.25 * rg.r * z, 22.6 * rg.r * z, 0, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); }
    }
    this.weather(ctx, g, t, mode);
    if (!g.fast) { this.clouds(ctx, g, z, cx, cy, t, mode); this.mist(ctx, g, w, z, cx, cy, t); this.grade(ctx, mode, g); }
    this.vignette(ctx, mode);
    { // the water for the coming light, a few rows a frame, so it switches together with the land instead of a moment later
      const nl = g.nextLight && g.nextLight();
      if (nl && nl.in < 20 * Math.max(1, g.speed || 1) && nl.mode !== mode && this.wtex && this.wtex[mode] && !this.wtex[nl.mode] && this.waterRegions && this.waterRegions.length) this.waterTex(nl.mode);
    }
    if (still || this.stillF > 3 || (g.nextLight && g.nextLight())) {      // 0.9.8: also while the map moves, shortly before a change; get pictures ready; shortly before the light changes, for the coming light
      const nl = g.nextLight && g.nextLight();
      if (this.morph && this.pend !== undefined && this.pend !== mode) { this.warm(g, w, this.pend, lvl, z, true); if (this.wtex && !this.wtex[this.pend] && this.waterRegions && this.waterRegions.length) this.waterTex(this.pend); }
      else if (nl && nl.in < 24 * Math.max(1, g.speed || 1) && nl.mode !== mode && (this.warmDone === `${mode},${lvl}` || !still)) this.warm(g, w, nl.mode, lvl, z, true);
      else if (this.warmDone === `${mode},${lvl}` && this.warmSeason(g, w, mode, lvl, z)) { /* the coming season's pictures are being made */ }
      else if (still) this.warm(g, w, mode, lvl, z);
    }
    if (ctx.end) ctx.end();
  }
  // 0.9.19: shortly before the calendar turns the season, make its pictures (trees, parks, buildings) around the view, so that when the change
  // sweeps across the map every tile switches to a picture that is ready, instead of popping in late. Returns true while it has work.
  warmSeason(g, w, mode, lvl, z) {
    const ns = g.nextSeason && g.nextSeason(); if (!ns || SFX.active || ns.days > 24 * Math.max(1, g.speed || 1)) return false;
    const key = `${ns.season},${mode},${lvl}`; if (this.seasonDone === key) return false;
    const keep = getSeason(); useSeason(ns.season);
    this.tagDone = false;
    try { this.warm(g, w, mode, lvl, z, true, 'season'); } finally { useSeason(keep); }
    if (this.tagDone) { this.seasonDone = key; this.tagDone = false; return false; }
    return true;
  }
  // While the map is still, get the pictures around the view ready (made and sent to the GPU) a few at a time,
  // so that dragging the map later shows them at once instead of making them mid-drag.
  warm(g, w, mode, lvl, z, ahead, tag) {
    const t0 = performance.now(), W = this.W, H = this.H, cx = g.cam.x, cy = g.cam.y, ctx = this.ctx;
    if (ahead) spriteBudget.left = Math.max(spriteBudget.left, this.stillF > 6 ? 4 : 2);      // the coming light: a few pictures every frame
    const inv = (X, Y) => { const u = (X - cx) / (32 * z), v = (Y - cy) / (16 * z); return [(u + v) / 2, (v - u) / 2]; };
    const cs = [inv(-W * 0.6, -H * 0.6), inv(W * 1.6, -H * 0.6), inv(-W * 0.6, H * 1.6), inv(W * 1.6, H * 1.6)];
    const x0 = Math.max(0, Math.floor(Math.min(...cs.map((c) => c[0])))), x1 = Math.min(N - 1, Math.ceil(Math.max(...cs.map((c) => c[0]))));
    const y0 = Math.max(0, Math.floor(Math.min(...cs.map((c) => c[1])))), y1 = Math.min(N - 1, Math.ceil(Math.max(...cs.map((c) => c[1]))));
    const span = (x1 - x0 + 1) * (y1 - y0 + 1); if (span <= 0) return;
    const key = `${x0},${y0},${x1},${y1},${mode},${lvl},${tag || ''}`;
    if (key !== this.warmKey) { this.warmKey = key; this.warmI = 0; }
    if (this.warmI >= span) { if (!ahead) this.warmDone = `${mode},${lvl}`; else if (!tag) this.aheadDone = `${mode},${lvl}`; else this.tagDone = true; return; }
    const send = (sp) => { if (sp && ctx.entry && ctx.canWarm()) ctx.entry(sp.c); };
    while (this.warmI < span && performance.now() - t0 < 1.5 && spriteBudget.left > 0) {
      const x = x0 + (this.warmI % (x1 - x0 + 1)), y = y0 + Math.floor(this.warmI / (x1 - x0 + 1)); this.warmI++;
      const i = y * N + x, k = w.kind[i];
      if (k === T.EMPTY && w.tree[i]) send(mip(treeSprite(w.tree[i], mode), lvl));
      else if (k === T.PARK) send(mip(parkSprite(w.variant[i] % 4, mode), lvl));
      else if ((k === T.RES || k === T.COM || k === T.IND) && w.level[i]) { send(mip(buildingSprite(k, w.level[i], (w.variant[i] & 63), mode, g.sim.pw[i] === 1, w.shore[i]), lvl)); if (mode === 2 && ahead) send(mip(buildingSprite(k, w.level[i], (w.variant[i] & 63), mode, false, w.shore[i]), lvl)); }   // at night both the lit and the dark picture
      else if (k === T.SVC && w.bo[i] === 0) { const def = BT[w.bt[i]]; send(mip(serviceSprite(w.bt[i], mode, def.power ? true : g.sim.pw[i] === 1, def.reach ? w.variant[i] : 0), lvl)); }
    }
  }
  // Everything the still layer depends on, as one string: the view, the light, and every tile in view that can look
  // different (its lot, building, look, tree, power and water, garbage, lit windows at night, building site, rubble).
  viewSig(g, w, z, cx, cy, mode, zd, hi, lvl, W, H, top, mX) {
    const sim = g.sim;
    let h = 0;
    for (let s = 0; s < 2 * N - 1; s++) {
      const Yd = s * 16 * z + cy; if (Yd < top || Yd > H + 360 * z) continue;
      const xa = Math.max(Math.max(0, s - N + 1), Math.floor((s + (-mX * 3 - cx) / (32 * z)) / 2)), xb = Math.min(Math.min(s, N - 1), Math.ceil((s + (W + mX * 3 - cx) / (32 * z)) / 2));
      for (let x = xa; x <= xb; x++) {
        const y = s - x, i = y * N + x, k = w.kind[i];
        let v = k + (w.level[i] << 3) + ((w.variant[i] & 63) << 6) + (w.tree[i] << 12) + (w.bt[i] << 16) + (w.bo[i] << 24);
        if (k >= 2) { v ^= (sim.pw[i] << 28) ^ (sim.wt[i] << 29) ^ (sim.ts[i] << 30) ^ (sim.aband[i] ? 0x13579 : 0); if (mode === 2 && sim.pw[i] && hash(x, y, 17) < this.litOf(k, w.level[i])) v ^= 1 << 27; }
        if (w.wire[i] || w.pipe[i]) v ^= (w.wire[i] * 0x9e3) ^ (w.pipe[i] * 0x3c5a7);       // 0.8.7: new lines and pipes show at once
        if (w.tun && w.tun[i]) v ^= 0x2b5d1;                                             // 0.8.12: grates over a new tunnel
        if (k === T.ROAD && w.wear) v ^= ((w.wear[i] >> 4) * 0x1f3) ^ (w.fix[i] * 0x7a1d);   // 0.9.0: cracks, potholes and road works
        if (k === T.ROAD && z >= 0.5) v ^= junctionType(w, x, y) * 0x51ed27;                 // and a junction's lights or give-way signs
        if (g.sites.has(i)) v ^= 0x55555;
        if (g.disasters.rubble.has(i)) v ^= 0x2a2a2;
        h = (Math.imul(h, 31) + v) | 0;
      }
    }
    const gv = this.gc ? (this.gc._v | 0) + (this.gJob ? 1e6 : 0) : 0;
    return `${h},${cx | 0},${cy | 0},${z},${mode},${getSeason()},${g.fast ? 1 : 0},${W},${H},${this.dpr},${hi ? 1 : 0},${lvl},${sim.flowM.version},${sim.trackVer},${this.zebraV | 0},${Math.round((this.wet || 0) * 20)},${Math.round((this.pud || 0) * 10)},${gv},${w.seed},${this.rhySig || ''}`;
  }
  // The live pass over the still layer, in painter order: what moves (or animates) on each tile, then the still
  // pictures of later tiles that stand in front of it, so a car behind a tower stays hidden behind it.
  liveLayer(g, w, ctx, z, cx, cy, t, mode, lvl, hi, cars, bh, bn, bt, shipB, sx, sy) {
    const tiles = this.liveT || (this.liveT = []); tiles.length = 0;
    const seen = this.liveSeen || (this.liveSeen = new Uint8Array(N * N)), add = (i) => { if (!seen[i]) { seen[i] = 1; tiles.push(i); } };
    if (this.layerLive) for (const i of this.layerLive.keys()) add(i);
    for (const i of bt) add(i);
    for (const i of shipB.keys()) add(i);
    for (const i of g.disasters.fires.keys()) add(i);
    tiles.sort((a, b) => { const sa = (a % N) + ((a / N) | 0), sb = (b % N) + ((b / N) | 0); return sa - sb || (a % N) - (b % N); });
    const W = this.W, H = this.H, bb = [0, 0, 0, 0];
    const grow = (x0, y0, x1, y1) => { if (x0 < bb[0]) bb[0] = x0; if (y0 < bb[1]) bb[1] = y0; if (x1 > bb[2]) bb[2] = x1; if (y1 > bb[3]) bb[3] = y1; };
    for (const i of tiles) {
      seen[i] = 0;
      const x = i % N, y = (i / N) | 0, X = sx(x, y), Y = sy(x, y), k = w.kind[i];
      if (X < -200 * z || X > W + 200 * z || Y < -360 * z || Y > H + 80 * z) continue;
      bb[0] = 1e9; bb[1] = 1e9; bb[2] = -1e9; bb[3] = -1e9;
      const items = this.layerLive && this.layerLive.get(i);
      if (items) for (const it of items) {
        if (it === 'site') {
          if (k === T.PARK) { const sp = mip(parkSprite(w.variant[i] % 4, mode), lvl), site = g.sites.get(i); if (sp && site) { drawConstruction(ctx, site, X, Y, z, mode, t, sp, null); grow(X - sp.ox * z, Y - sp.oy * z, X + 60 * z, Y + 40 * z); const sb = siteBox(site, X, Y, z); grow(sb[0], sb[1], sb[2], sb[3]); } else if (sp) { ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); grow(X - sp.ox * z, Y - sp.oy * z, X - sp.ox * z + (sp.c.width / sp.S) * z, Y - sp.oy * z + (sp.c.height / sp.S) * z); } }
          else if (k === T.RES || k === T.COM || k === T.IND) {
            const site = g.sites.get(i);
            if (!site) { const sp = this.staticPic(g, w, x, y, mode, lvl, hi, {}, sx, sy); if (sp) { ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); grow(X - sp.ox * z, Y - sp.oy * z, X - sp.ox * z + (sp.c.width / sp.S) * z, Y - sp.oy * z + (sp.c.height / sp.S) * z); } continue; }   // finished since the layer was made
            const sp = mip(buildingSprite(k, w.level[i], w.variant[i] & 63, mode, g.sim.pw[i] === 1, w.shore[i], hi), lvl), so = site.from > 0 ? mip(buildingSprite(k, site.from, site.pv & 63, mode, g.sim.pw[i] === 1, w.shore[i]), lvl) : null;
            if (sp) { drawConstruction(ctx, site, X, Y, z, mode, t, sp, so); const sb = siteBox(site, X, Y, z); grow(sb[0], sb[1], sb[2], sb[3]); grow(X - sp.ox * z, Y - sp.oy * z, X - sp.ox * z + (sp.c.width / sp.S) * z, Y - sp.oy * z + (sp.c.height / sp.S) * z); }
          } else if (k === T.SVC) {
            const def = BT[w.bt[i]], dx = w.bo[i] & 3, dy = w.bo[i] >> 2, ax = x - dx, ay = y - dy, site = g.sites.get(ay * N + ax); if (!def) continue;
            const sp = mip(serviceSprite(w.bt[i], mode, def.power ? true : g.sim.pw[ay * N + ax] === 1, def.reach ? w.variant[ay * N + ax] : 0, hi), lvl);
            if (sp) { const AX = sx(ax, ay), AY = sy(ax, ay); if (site) { drawConstruction(ctx, site, AX, AY, z, mode, t, sp, null); const sb = siteBox(site, AX, AY, z); grow(sb[0], sb[1], sb[2], sb[3]); } else ctx.drawImage(sp.c, AX - sp.ox * z, AY - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); grow(AX - sp.ox * z, AY - sp.oy * z, AX - sp.ox * z + (sp.c.width / sp.S) * z, AY - sp.oy * z + (sp.c.height / sp.S) * z); }
          }
        } else if (it === 'sig') { this.signal(ctx, x, y, X, Y, z, g.clock, mode, greenShare(w, x, y)); grow(X - 32 * z, Y - 34 * z, X + 32 * z, Y + 32 * z); }
        else if (it === 'svcLive') {
          const bty = w.bt[i], def = BT[bty], dx = w.bo[i] & 3, dy = w.bo[i] >> 2, ax = x - dx, ay = y - dy, site = g.sites.get(ay * N + ax);
          // 0.9.2: the box grows around flags and blades too, so buildings standing in front are drawn again over them
          // (before, flags showed through the building in front whenever the view was still)
          if (!site && SVC_FLAGS[bty] && z >= 0.4) for (const f of SVC_FLAGS[bty]) { const FX = sx(ax + f[0], ay + f[1]), FY = sy(ax + f[0], ay + f[1], f[2]); this.flag(ctx, FX, FY, z, t, mode, f[3], g.fast, hash(ax, ay, f[0] * 7)); grow(FX - 1 * z, FY - 3 * z, FX + 12 * z, FY + 10 * z); }
          if (bty === 2 && (!site || site.t / site.dur > 0.93)) { const BX = sx(ax + 0.5, ay + 0.5), BY = sy(ax + 0.5, ay + 0.5, 74); this.blades(ctx, BX, BY, z, t, mode); grow(BX - 27 * z, BY - 25 * z, BX + 27 * z, BY + 25 * z); }
        }
      }
      const fire = g.disasters.fires.get(i);
      if (fire) this.fire(ctx, fire, X, Y, z, t, mode, k === T.SVC ? 56 : [30, 54, 94, 180][Math.max(0, w.level[i] - 1)] || 40);
      const sb = shipB.size ? shipB.get(i) : null;
      if (sb) for (const sh of sb) { this.ship(ctx, sh, w, z, cx, cy, t, mode); const SX = (sh.x - sh.y) * 32 * z + cx, SY = (sh.x + sh.y) * 16 * z + cy; grow(SX - 90 * z, SY - 90 * z, SX + 90 * z, SY + 40 * z); }
      for (let jj = bh[i]; jj >= 0; jj = bn[jj]) {
        const c = cars[jj];
        if (c.ped) { if (z < 0.5) continue; this.person(ctx, c, z, cx, cy, mode, t); }
        else if (c.truck) this.truck(ctx, c, z, cx, cy, mode, t); else if (c.bus) this.bus(ctx, c, z, cx, cy, mode); else this.carF(ctx, c, z, cx, cy, mode);
        const CX = (c.px - c.py) * 32 * z + cx, CY = (c.px + c.py) * 16 * z + cy, r = mode !== 0 && !c.ped ? 50 * z : c.bus || c.truck ? 34 * z : 24 * z;   // headlight beams reach ~46 ahead
        grow(CX - r, CY - Math.max(28 * z, r * 0.6), CX + r, CY + Math.max(14 * z, r * 0.6));
      }
      if (bb[0] < bb[2]) {
        // Redraw what stands in front, but only inside this box. Whole pictures redrawn outside it would land on top of
        // buildings further forward that were in the layer (a house painted over the block in front of it).
        bb[0] -= 1; bb[1] -= 1; bb[2] += 1; bb[3] += 1;
        // (0.8.7: clipped on the CPU with clipBox, which keeps everything in one batch; scissor ended the batch twice per tile)
        const soft = !!ctx.clipBox, cut = soft ? ctx.clipBox(bb[0], bb[1], bb[2], bb[3]) : ctx.scissor ? ctx.scissor(bb[0], bb[1], bb[2], bb[3]) : false;
        this.occluders(g, w, ctx, x, y, bb, z, cx, cy, mode, lvl, hi, sx, sy);
        if (cut) { if (soft) ctx.noClipBox(); else ctx.noScissor(); }
      }
    }
  }
  // Redraw the still pictures of tiles after (x, y) in painter order whose pictures reach into the box bb.
  occluders(g, w, ctx, x0, y0, bb, z, cx, cy, mode, lvl, hi, sx, sy) {
    const s0 = x0 + y0, H = this.H;
    for (let s = s0; s <= Math.min(2 * N - 2, s0 + 26); s++) {
      const Ys = s * 16 * z + cy;
      if (Ys + 40 * z < bb[1]) continue;                    // its pictures end above the box
      if (Ys - 360 * z > bb[3]) break;                      // and every later diagonal starts below it
      const d0 = Math.ceil((bb[0] - 210 * z - cx) / (32 * z)), d1 = Math.floor((bb[2] + 210 * z - cx) / (32 * z));
      for (let d = d0; d <= d1; d++) {
        if (((s + d) & 1) !== 0) continue;
        const x = (s + d) / 2, y = (s - d) / 2; if (x < 0 || y < 0 || x >= N || y >= N) continue;
        if (s === s0 && x <= x0) continue;
        this.staticObj(g, w, ctx, x, y, sx(x, y), sy(x, y), z, mode, lvl, hi, bb, sx, sy);
      }
    }
  }
  // The still picture standing on one tile (no sway, no site), drawn if it reaches into bb.
  staticObj(g, w, ctx, x, y, X, Y, z, mode, lvl, hi, bb, sx, sy) {
    const i = y * N + x;
    // what stands on each tile is looked up once per layer and kept (picture and box), so checking is just numbers
    const C = this.stC || (this.stC = new Array(N * N)), stamp = this.layerKey;
    let e = C[i];
    if (!e || e.k !== stamp || (e.again && !e.sp)) {
      e = C[i] = { k: stamp, sp: null, x0: 0, y0: 0, x1: 0, y1: 0, AX: X, AY: Y, rng: null, again: false };
      const sp = this.staticPic(g, w, x, y, mode, lvl, hi, e, sx, sy);
      if (sp) { e.sp = sp; e.x0 = e.AX - sp.ox * z; e.y0 = e.AY - sp.oy * z; e.x1 = e.x0 + (sp.c.width / sp.S) * z; e.y1 = e.y0 + (sp.c.height / sp.S) * z; }
      else {
        // 0.8.7: a picture that wasn't ready yet (frame budget) used to be remembered as "nothing here" until the layer was
        // redrawn, so cars, people and building sites behind it showed through. Look again next time.
        const k = w.kind[i]; e.again = (k === T.EMPTY && w.tree[i] > 0) || k === T.PARK || k === T.SVC || ((k === T.RES || k === T.COM || k === T.IND) && w.level[i] > 0);
      }
    }
    if (e.sp && !(e.x1 <= bb[0] || e.x0 >= bb[2] || e.y1 <= bb[1] || e.y0 >= bb[3])) {
      const sp = e.sp;
      if (e.rng) this.slices(ctx, sp, e.AX, e.AY, z, e.rng);
      else ctx.drawImage(sp.c, e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0);
    }
    // 0.8.7: the things standing on the tile besides its picture (street trees, parked cars, benches, give-way signs,
    // power poles and wires) are redrawn too. Before, the buildings redrawn behind a passing car covered them, so they
    // blinked out around traffic whenever the view came to rest.
    if (e.ex === undefined) { const k = w.kind[i]; e.ex = (k === T.ROAD && z >= 0.5) || (w.wire[i] === 1 && z >= 0.45); }
    if (e.ex && !(X + 48 * z <= bb[0] || X - 48 * z >= bb[2] || Y + 44 * z <= bb[1] || Y - 50 * z >= bb[3])) this.staticExtras(g, w, ctx, x, y, X, Y, z, mode, lvl);
  }
  staticExtras(g, w, ctx, x, y, X, Y, z, mode, lvl) {
    const i = y * N + x, k = w.kind[i];
    if (z >= 0.5 && k === T.ROAD && !w.hw[i] && w.terrain[i] !== TERRAIN.WATER) this.street(ctx, w, x, y, X, Y, z, mode, lvl);
    if (z >= 0.5 && k === T.ROAD) { const jt = junctionType(w, x, y); if (jt && jt !== SIGNAL) { const m = w.roadMask(x, y); this.giveWay(ctx, X, Y, z, mode, jt === PRI_V ? m & 10 : m & 5); } }
    if (z >= 0.45 && w.wire[i] === 1) this.pole(ctx, w, x, y, X, Y, z, mode);
  }
  // A building standing just below the bottom edge of the screen: its base is out of view but a tower can reach up into
  // it. Before 0.8.7 these were skipped, so tall buildings popped in at the bottom edge (and showed only in patches
  // around passing cars with the still view). Only the still picture is drawn: nothing else on the tile can be seen.
  lowTall(g, w, ctx, x, y, X, Y, z, mode, lvl, hi, sx, sy, H) {
    const i = y * N + x, k = w.kind[i];
    if (!((k === T.RES || k === T.COM || k === T.IND) && w.level[i]) && k !== T.SVC) return;
    const e = this.lowE || (this.lowE = { AX: 0, AY: 0, rng: null });
    e.AX = X; e.AY = Y; e.rng = null;
    const sp = this.staticPic(g, w, x, y, mode, lvl, hi, e, sx, sy);
    if (!sp || e.AY - sp.oy * z > H) return;
    if (e.rng) this.slices(ctx, sp, e.AX, e.AY, z, e.rng);
    else if (k !== T.SVC || (w.bo[i] & 3) === BT[w.bt[i]].w - 1 && (w.bo[i] >> 2) === BT[w.bt[i]].d - 1) ctx.drawImage(sp.c, e.AX - sp.ox * z, e.AY - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z);
  }
  staticPic(g, w, x, y, mode, lvl, hi, e, sx, sy) {
    const i = y * N + x, k = w.kind[i];
    if (k === T.EMPTY && w.tree[i]) return mip(treeSprite(w.tree[i], mode), lvl);
    if (k === T.PARK) return g.sites.has(i) ? null : mip(parkSprite(w.variant[i] % 4, mode), lvl);
    if ((k === T.RES || k === T.COM || k === T.IND) && w.level[i]) return g.sites.has(i) ? null : mip(buildingSprite(k, w.level[i], w.variant[i] & 63, mode, !g.sim.aband[i] && g.sim.pw[i] === 1 && (mode !== 2 || hash(x, y, 17) < this.litOf(k, w.level[i])), w.shore[i], hi), lvl);
    if (k === T.SVC) {
      const def = BT[w.bt[i]]; if (!def) return null; const dx = w.bo[i] & 3, dy = w.bo[i] >> 2, ax = x - dx, ay = y - dy, a = ay * N + ax;
      if (g.sites.has(a)) return null;
      const sp = mip(serviceSprite(w.bt[i], mode, def.power ? true : g.sim.pw[a] === 1, def.reach ? w.variant[a] : 0, hi), lvl); if (!sp) return null;
      e.AX = sx(ax, ay); e.AY = sy(ax, ay); if (def.w * def.d > 1) e.rng = sliceOf(def.w, def.d)[dy * def.w + dx];
      return sp;
    }
    return null;
  }
  // Morning mist: a pale veil over the view and soft banks drifting over the water and low ground, from first light
  // until the sun is up, thinner in rain. Off on Smooth.
  mist(ctx, g, w, z, cx, cy, t) {
    if (g.timeSetting !== 'auto') return;
    const ph = (g.clock / 180) % 1, sf = [0.55, 1.25, 1.7, 1.0][getSeason()];      // 0.9.19: fog hangs longer and thicker on cold mornings, hardly at all in summer
    const m = Math.min(1.4, (ph < 0.2 * sf ** 0.5 ? 1 - ph / (0.2 * sf ** 0.5) : ph > 0.94 ? (ph - 0.94) / 0.06 : 0) * sf) * (1 - Math.min(0.8, g.ambient.weather.k));
    if (m <= 0.02) return;
    const W = this.W, H = this.H;
    ctx.fillStyle = `rgba(226,232,238,${(0.16 * m).toFixed(3)})`; ctx.fillRect(0, 0, W, H);
    if (!this.mistPts || this.mistFor !== w) {             // where the banks sit: every few water tiles, and some open ground
      this.mistFor = w; this.mistPts = [];
      for (let y = 2; y < N; y += 5) for (let x = 2; x < N; x += 5) { const i = y * N + x; if (w.terrain[i] === TERRAIN.WATER || ((x * 7 + y * 3) % 4 === 0 && w.kind[i] === T.EMPTY)) this.mistPts.push([x + 0.5, y + 0.5]); }
    }
    let sp = this.mistS; if (!sp) { sp = this.mistS = document.createElement('canvas'); sp.width = 128; sp.height = 64; const x = sp.getContext('2d'); const gr = x.createRadialGradient(64, 32, 4, 64, 32, 62); gr.addColorStop(0, 'rgba(240,244,248,.9)'); gr.addColorStop(1, 'rgba(240,244,248,0)'); x.fillStyle = gr; x.setTransform(1, 0, 0, 0.5, 0, 16); x.fillRect(0, -32, 128, 128); }
    ctx.globalAlpha = 0.42 * m;
    for (const [px, py] of this.mistPts) {
      const dx = Math.sin(t * 0.05 + px) * 1.5, X = (px + dx - py) * 32 * z + cx, Y = (px + dx + py) * 16 * z + cy, r = 150 * z;
      if (X < -r || X > W + r || Y < -r || Y > H + r) continue;
      ctx.drawImage(sp, X - r, Y - r * 0.5, r * 2, r);
    }
    ctx.globalAlpha = 1;
  }
  // Zebra crossings on the approaches to junctions where people cross: next to shops, schools, parks and other places
  // people walk to. Worked out every couple of seconds; drawn with the road when the ground isn't cached.
  zebraScan(g, w) {
    const now = performance.now(); if (this.zebraT && now - this.zebraT < 2000 && this.zebraFor === w) return;
    this.zebraT = now; this.zebraFor = w; const z = this.zebra || (this.zebra = new Uint8Array(N * N)); z.fill(0);
    const busy = (x, y) => { if (x < 0 || y < 0 || x >= N || y >= N) return false; const q = y * N + x, k = w.kind[q]; return (k === T.COM && w.level[q]) || k === T.PARK || (k === T.SVC && BT[w.bt[q]] && (BT[w.bt[q]].cat === 'fun' || BT[w.bt[q]].cat === 'svc')); };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x; if (w.kind[i] !== T.ROAD || w.hw[i] || w.terrain[i] === TERRAIN.WATER) continue;
      let near = false; for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1; k++) if (busy(x + k, y + j)) { near = true; break; }
      if (!near) continue;
      for (let s2 = 0; s2 < 4; s2++) { const nx = x + D4R[s2][0], ny = y + D4R[s2][1]; if (nx >= 0 && ny >= 0 && nx < N && ny < N && jType(w, nx, ny) && !jType(w, x, y)) z[i] |= 1 << s2; }
    }
    let h = 0; for (let i = 0; i < N * N; i++) if (z[i]) h = (h * 31 + i * 16 + z[i]) | 0;
    if (h !== this.zebraH) { this.zebraH = h; this.zebraV = (this.zebraV | 0) + 1; }
  }
  // stripes across the road at the edge toward side s2 (0 up -y, 1 right +x, 2 down +y, 3 left -x)
  zebraSprite(s2, mode) {
    const key = s2 * 4 + mode; this.zbC = this.zbC || {}; if (this.zbC[key]) return this.zbC[key];
    const c = this.zbC[key] = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.scale(2, 2);
    const P = (u, v) => [32 + (u - v) * 32, (u + v) * 16], d = mode === 2 ? 0.55 : mode === 1 ? 0.85 : 1;
    x.fillStyle = `rgba(${246 * d | 0},${246 * d | 0},${240 * d | 0},.85)`;
    for (let k = 0; k < 6; k++) {
      const a = 0.17 + k * 0.115, b = a + 0.06, n0 = 0.8, n1 = 0.95;   // bars across the road, near the junction edge
      const q = s2 === 1 ? [[n0, a], [n1, a], [n1, b], [n0, b]] : s2 === 3 ? [[1 - n1, a], [1 - n0, a], [1 - n0, b], [1 - n1, b]] : s2 === 2 ? [[a, n0], [b, n0], [b, n1], [a, n1]] : [[a, 1 - n1], [b, 1 - n1], [b, 1 - n0], [a, 1 - n0]];
      x.beginPath(); q.forEach((p, j) => { const pp = P(p[0], p[1]); if (j) x.lineTo(pp[0], pp[1]); else x.moveTo(pp[0], pp[1]); }); x.closePath(); x.fill();
    }
    return c;
  }
  // Waves rolling onto sand: on water tiles next to a beach, a white line comes in from the open water and fades at the
  // edge, each tile on its own beat.
  waves(ctx, w, z, cx, cy, t, mode) {
    if (!this.waveList || this.waveFor !== w || this.waveV !== this.shoreFor) {
      this.waveFor = w; this.waveV = this.shoreFor; this.waveList = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (w.terrain[i] !== TERRAIN.WATER || w.kind[i] === T.ROAD) continue; for (let s2 = 0; s2 < 4; s2++) { const nx = x + D4R[s2][0], ny = y + D4R[s2][1]; if (nx >= 0 && ny >= 0 && nx < N && ny < N && w.terrain[ny * N + nx] === TERRAIN.SAND) this.waveList.push([x, y, s2]); } }
    }
    if (!this.waveList.length) return;
    const W = this.W, H = this.H, col = mode === 2 ? '200,214,232' : '255,255,255';
    ctx.lineWidth = 1.2 * z; ctx.lineCap = 'round';
    for (const [x, y, s2] of this.waveList) {
      const X0 = (x - y) * 32 * z + cx, Y0 = (x + y) * 16 * z + cy; if (X0 < -40 * z || X0 > W + 40 * z || Y0 < -40 * z || Y0 > H) continue;
      const ph = ((t * 0.28 + ((x * 13 + y * 7) % 10) * 0.1) % 1), off = 0.42 * (1 - ph), a = Math.sin(ph * Math.PI) * (mode === 2 ? 0.35 : 0.6);
      const [ex, ey] = D4R[s2], L = (u, v) => [X0 + (u - v) * 32 * z, Y0 + (u + v) * 16 * z];
      // the line runs along the sand edge, `off` of a tile out from it
      let p1, p2; if (ex) { const u = ex > 0 ? 1 - off : off; p1 = L(u, 0.12); p2 = L(u, 0.88); } else { const v = ey > 0 ? 1 - off : off; p1 = L(0.12, v); p2 = L(0.88, v); }
      ctx.strokeStyle = `rgba(${col},${a.toFixed(3)})`; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.quadraticCurveTo((p1[0] + p2[0]) / 2 + (ex - ey) * 2 * z, (p1[1] + p2[1]) / 2 - 1.5 * z, p2[0], p2[1]); ctx.stroke();
    }
  }
  // Far zoom: the city picture is already drawn; add what moves or changes often, in painter order.
  farLive(g, w, ctx, z, cx, cy, t, mode, lvl, badges, cars, bh, bn, shipB, top) {
    const W = this.W, H = this.H;
    for (let s = 0; s < 2 * N - 1; s++) {
      const Yd = s * 16 * z + cy; if (Yd < top || Yd > H + 60 * z) continue;
      for (let x = Math.max(0, s - N + 1); x <= Math.min(s, N - 1); x++) {
        const y = s - x, X = (x - y) * 32 * z + cx, Y = (x + y) * 16 * z + cy; if (X < -120 * z || X > W + 120 * z) continue;
        const i = y * N + x, k = w.kind[i], site = g.sites.get(i);
        if (site) {
          if (k === T.PARK) { const sp = mip(parkSprite(w.variant[i] % 4, mode), lvl); if (sp) drawConstruction(ctx, site, X, Y, z, mode, t, sp, null); }
          else if (k === T.RES || k === T.COM || k === T.IND) { const sp = mip(buildingSprite(k, w.level[i], w.variant[i] & 63, mode, g.sim.pw[i] === 1, w.shore[i]), lvl), so = site.from > 0 ? mip(buildingSprite(k, site.from, site.pv & 63, mode, g.sim.pw[i] === 1, w.shore[i]), lvl) : null; if (sp) drawConstruction(ctx, site, X, Y, z, mode, t, sp, so); }
          else if (k === T.SVC) { const def = BT[w.bt[i]], sp = def && mip(serviceSprite(w.bt[i], mode, true, def.reach ? w.variant[i] : 0), lvl); if (sp) drawConstruction(ctx, site, X, Y, z, mode, t, sp, null); }
        } else if ((k === T.RES || k === T.COM || k === T.IND) && w.level[i]) {
          const lv = w.level[i];
          if (g.sim.aband[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'empty']); else if (!g.sim.pw[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'bolt']); else if (!g.sim.wt[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'drop']); else if (lv >= 2 && !g.sim.ts[i]) badges.push([X, Y + 16 * z - BADGE_H[lv] * z, 'trash']);
        }
        const fire = g.disasters.fires.get(i); if (fire) this.fire(ctx, fire, X, Y, z, t, mode, k === T.SVC ? 56 : [30, 54, 94, 180][Math.max(0, w.level[i] - 1)] || 40);
        const sb = shipB.size ? shipB.get(i) : null; if (sb) for (const sh of sb) this.ship(ctx, sh, w, z, cx, cy, t, mode);
        for (let jj = bh[i]; jj >= 0; jj = bn[jj]) { const c = cars[jj]; if (c.ped) continue; if (c.truck) this.truck(ctx, c, z, cx, cy, mode, t); else if (c.bus) this.bus(ctx, c, z, cx, cy, mode); else this.carF(ctx, c, z, cx, cy, mode); }
      }
    }
  }
  // ---------- one continuous light (0.9.18) ----------
  // Before, day, dusk and night were three sets of pictures swapped one for another with a fade between them. Now the look
  // being drawn (shownMode) stays put while the light changes, and the graphics chip transforms it, continuously, toward what the
  // clock calls for: colour * A + B, the same maths that makes a dusk or night picture from a day one (LOOK_A, LOOK_B). Nothing
  // is swapped, so nothing stalls or pops. The look drawn only changes when the light is wholly one of the three: to a darker look at
  // once (a picture not made yet is drawn from its daytime one, tinted the same way), to a lighter one when its pictures are ready.
  lightMorph(g, ctx, now) {
    const dt = Math.min(0.2, (now - (this.mAt || now)) / 1000); this.mAt = now;
    const tw = g.timeSetting === 'auto' ? lightWeights((g.clock / 180) % 1) : fixedWeights(g.mode);
    let dom = 0; for (let i = 1; i < 3; i++) if (tw[i] > tw[dom]) dom = i;
    if (!this.mw || this.mwFor !== this.shownFor) { this.mw = tw.slice(); this.mwFor = this.shownFor; this.shownMode = dom; this.artWant = dom; this.xf = null; this.pend = undefined; }
    if (g.timeSetting === 'auto') this.mw = tw.slice();
    else { const k = 1 - Math.exp(-dt / 0.7); for (let i = 0; i < 3; i++) this.mw[i] += (tw[i] - this.mw[i]) * k; }       // a chosen light takes about 2.5 s
    const mw = this.mw; dom = 0; for (let i = 1; i < 3; i++) if (mw[i] > mw[dom]) dom = i;
    this.artWant = this.shownMode;
    if (mw[dom] > 0.985 && dom !== this.shownMode) {
      if (LOOK_A[dom] < LOOK_A[this.shownMode]) { this.artWant = dom; this.pend = undefined; }                       // darker: at once
      else {                                                                                                          // lighter: when its pictures are ready
        if (this.pend !== dom) { this.pend = dom; this.pendAt = now; }
        if (this.aheadDone === `${dom},${this.lvlLast}` || now - this.pendAt > 8000) { this.artWant = dom; this.pend = undefined; }
      }
    } else if (mw[dom] <= 0.985) this.pend = undefined;
    // the transform from the look drawn to the light wanted: a = Aw / Am, b = Bw - a * Bm
    const m = this.shownMode; let Aw = 0; const Bw = [0, 0, 0];
    for (let i = 0; i < 3; i++) { Aw += mw[i] * LOOK_A[i]; for (let c = 0; c < 3; c++) Bw[c] += mw[i] * LOOK_B[i][c]; }
    const a = Aw / LOOK_A[m], b = Bw.map((v, c) => v - a * LOOK_B[m][c]);
    this.morphing = Math.abs(a - 1) > 0.004 || b.some((v) => Math.abs(v) > 0.003);
    this.aff = [[a, a, a], b];
    // glows (lamps, headlights, lit windows) fade in after the look turns dusk or night, and out as the day returns
    const since = (now - (this.swapAt || 0)) / 2500;
    this.glowK = Math.max(0, Math.min(1, since)) * (1 - mw[0]);
    if (m === 0) this.glowK = 0;
  }
  // ---------- smooth change of light (0.9.1) ----------
  // How much of day, dusk and night is on screen right now, as three weights adding up to 1. Steady light is one of
  // them; while the light changes they slide from the old to the new over the same time as the picture fades.
  lightW() {
    if (this.morph && this.mw) return this.mw;
    const one = [0, 0, 0]; one[this.shownMode ?? this.game.mode] = 1;
    const f = this.xf; if (!f) return one;
    const e = f.e; return [0, 1, 2].map((k) => f.from[k] + (one[k] - f.from[k]) * e);
  }
  // Called once a frame after the city is drawn, before badges, selection, weather and the colour grade (those follow
  // the clock or are drawn fresh, so they don't need to fade). While a change is under way, the copy of the old light
  // is laid over the new one and fades out; it moves and scales with the camera, so panning and zooming stay clean.
  // When the game's light has just changed, this frame (still in the old light) is copied and the fade starts.
  lightFade(ctx, g, z, cx, cy) {
    const now = performance.now(), f = this.xf;
    if (f) {
      // still making pictures for the new light this frame (no time left in the budget)? hold the fade a moment, so
      // they appear under the old light instead of popping in after it has gone (at most 2.5 s)
      if (!this.morph && spriteBudget.left <= 0 && now - f.born < (ctx.gpu ? 600 : 2500)) f.t0 += now - f.last;   // 0.9.8: on the GPU a missing picture is drawn tinted from its daytime one, so the hold is short
      f.last = now;
      const p = Math.min(1, Math.max(0, (now - f.t0) / f.dur)); f.e = p * p * (3 - 2 * p);             // ease in and out
      if (p >= 1) this.xf = null;
      else {
        const k = z / f.z, x = cx - f.cx * k, y = cy - f.cy * k;
        // 0.9.7: the copy of the old light only covers what was on screen when the light changed. If the map moves
        // during the fade, newly shown ground would appear in the new light with a hard edge against the copy (day
        // below, night above). So once the view has moved, the rest of the fade is done in 0.3 s.
        if (!f.hurry && Math.abs(x) + Math.abs(y) + Math.abs(k - 1) * f.W > 6) {
          f.hurry = true; const pn = Math.min(0.999, (now - f.t0) / f.dur); f.dur = 600 / (1 - pn); f.t0 = now - pn * f.dur;
        }
        const a = 1 - f.e;
        if (ctx.gpu) ctx.drawSnap(x, y, f.W * k, f.H * k, a, 90 * this.dpr);   // 0.9.8: soft edges
        else if (this.snapC) { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(this.snapC, x, y, f.W * k, f.H * k); ctx.restore(); }
      }
    }
    const want = this.morph ? this.artWant : g.mode;
    if (want === undefined || want === this.shownMode) return;
    const from = this.morph ? [0, 0, 0] : this.lightW();                    // a change during a change starts from the blend on screen now
    let ok = false;
    if (ctx.gpu) ok = ctx.snapTake();
    else {
      try {
        const cv = this.cv; if (!this.snapC) this.snapC = document.createElement('canvas');
        if (this.snapC.width !== cv.width || this.snapC.height !== cv.height) { this.snapC.width = cv.width; this.snapC.height = cv.height; }
        this.snapC.getContext('2d').drawImage(cv, 0, 0); ok = true;
      } catch (e) { ok = false; }
    }
    this.shownMode = want; this.swapAt = now;
    if (!ok) { this.xf = null; return; }           // no copy: change at once, as before
    // About 4.5 s at normal speed, quicker when time runs faster (dusk is short then); a chosen light takes 2.5 s.
    const sp = g.speed || 1, dur = this.morph ? 800 : g.timeSetting === 'auto' ? Math.max(2200, Math.min(4500, 4500 / sp)) : 2500;      // 0.9.18: with the continuous light the change of look is only a short dissolve
    this.xf = { t0: now, born: now, last: now, dur, e: 0, from, cx, cy, z, W: this.W, H: this.H };
  }
  // Color grading: aerial haze toward the far (upper) part of the view and a soft sunlight wash.
  grade(ctx, mode, g) {
    const W = this.W, H = this.H;
    { // the colour of the time of day over everything: pink-blue dawn, clear day, golden late afternoon, blue night
      const K = [[0, 255, 168, 186, 0.13], [0.08, 255, 222, 206, 0.05], [0.18, 255, 255, 255, 0], [0.38, 255, 240, 214, 0.03], [0.48, 255, 176, 84, 0.13], [0.56, 238, 112, 92, 0.12], [0.64, 46, 66, 150, 0.12], [0.9, 46, 66, 150, 0.12], [1, 255, 168, 186, 0.13]];
      const at = (ph) => {
        let j = 0; while (j < K.length - 2 && ph > K[j + 1][0]) j++;
        const A = K[j], B = K[j + 1], f = Math.max(0, Math.min(1, (ph - A[0]) / (B[0] - A[0] || 1)));
        return [1, 2, 3, 4].map((n) => A[n] + (B[n] - A[n]) * f);
      };
      let c;
      if (g.timeSetting === 'auto') c = at((g.clock / 180) % 1);
      else {                                                  // a chosen light: blend the washes while it fades (0.9.1)
        const L = this.lightW(); c = [0, 0, 0, 0];
        for (let k = 0; k < 3; k++) if (L[k] > 0.001) { const v = at([0.25, 0.53, 0.75][k]); for (let n = 0; n < 4; n++) c[n] += v[n] * L[k]; }
      }
      const a = c[3]; if (a > 0.004) { ctx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
    }
    const L = this.lightW(), HZ = [[208, 228, 248, 0.13], [255, 186, 140, 0.1], [24, 34, 80, 0.16]], hc = [0, 0, 0, 0];
    for (let k = 0; k < 3; k++) for (let n = 0; n < 4; n++) hc[n] += HZ[k][n] * L[k];      // haze in the blended light (0.9.1)
    const haze = `rgba(${hc[0] | 0},${hc[1] | 0},${hc[2] | 0},`;
    const hz = ctx.createLinearGradient(0, 0, 0, H * 0.55);
    hz.addColorStop(0, haze + hc[3].toFixed(3) + ')'); hz.addColorStop(1, haze + '0)');
    ctx.fillStyle = hz; ctx.fillRect(0, 0, W, H * 0.55);
    const sun = L[1];
    if (sun > 0.01 && ctx.gpu) {                              // low sun from the upper right: warm light raking across the city
      const s = ctx.createLinearGradient(W, 0, W * 0.25, H);
      s.addColorStop(0, `rgba(255,150,70,${(0.26 * sun).toFixed(3)})`); s.addColorStop(0.55, `rgba(255,120,60,${(0.08 * sun).toFixed(3)})`); s.addColorStop(1, 'rgba(255,120,60,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = s; ctx.fillRect(0, 0, W, H); ctx.restore();
    }
  }
  signal(ctx, x, y, X, Y, z, sigT, mode, share) {
    const stV = light(sigT, x, y, true, share), stH = light(sigT, x, y, false, share), key = stV + stH + mode;
    this.sigC = this.sigC || {}; let c = this.sigC[key];
    if (!c) { c = this.sigC[key] = document.createElement('canvas'); c.width = 128; c.height = 76; const x2 = c.getContext('2d'); x2.scale(2, 2); this.signalPaint(x2, 32, 20, 1, stV, stH, mode); }
    ctx.drawImage(c, X - 32 * z, Y - 20 * z, 64 * z, 38 * z);
    if (mode > 0 || stV === 'r' || stH === 'r') {                       // the lit lamps glow
      ctx.globalCompositeOperation = 'lighter'; const gs = this.glowSprite();
      for (const [lx, ly, st] of [[0.94, 0.07, stV], [0.07, 0.94, stH]]) {
        if (mode === 0 && st !== 'r') continue;
        const dy = st === 'r' ? 2.4 : st === 'y' ? 6.6 : 10.8, gx = X + (lx - ly) * 32 * z, gy = Y + (lx + ly) * 16 * z - 26 * z - 3 * z + dy * z * 0.95;
        ctx.globalAlpha = mode === 2 ? 0.9 : 0.55; ctx.drawImage(gs, gx - 8 * z, gy - 4 * z, 16 * z, 8 * z);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
  }
  // A priority junction: give-way triangles across the side roads where they meet the major road, and a small
  // give-way sign at the kerb. `minor` holds the side roads' bits (1 up, 2 right, 4 down, 8 left). Cached per layout.
  giveWay(ctx, X, Y, z, mode, minor) {
    if (!minor) return;
    const key = minor * 4 + mode; this.gwC = this.gwC || {}; let c = this.gwC[key];
    if (!c) {
      c = this.gwC[key] = document.createElement('canvas'); c.width = 128; c.height = 112; const x = c.getContext('2d'); x.scale(2, 2);
      const P = (lx, ly, h = 0) => [32 + (lx - ly) * 32, 22 + (lx + ly) * 16 - h], d = mode === 2 ? 0.62 : mode === 1 ? 0.88 : 1;
      const paint = `rgba(${242 * d | 0},${242 * d | 0},${236 * d | 0},.88)`;
      for (const [bit, ax, ay] of [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]]) {
        if (!(minor & bit)) continue;
        const sx = ay, sy = -ax, L = (along, side) => P(0.5 + ax * along + sx * side, 0.5 + ay * along + sy * side);
        x.fillStyle = paint;
        for (let u = 0.07; u < 0.46; u += 0.095) {                 // shark's teeth, pointing at the drivers who must wait
          const a = L(0.38, u - 0.035), b = L(0.38, u + 0.035), t = L(0.47, u);
          x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(t[0], t[1]); x.closePath(); x.fill();
        }
        const foot = L(0.47, 0.49), top = [foot[0], foot[1] - 13];   // the sign on its post at the kerb
        x.strokeStyle = `rgb(${86 * d | 0},${90 * d | 0},${98 * d | 0})`; x.lineWidth = 0.9; x.beginPath(); x.moveTo(foot[0], foot[1]); x.lineTo(top[0], top[1]); x.stroke();
        x.beginPath(); x.moveTo(top[0] - 3.2, top[1] - 2.6); x.lineTo(top[0] + 3.2, top[1] - 2.6); x.lineTo(top[0], top[1] + 2.4); x.closePath();
        x.fillStyle = `rgb(${226 * d | 0},${52 * d | 0},${46 * d | 0})`; x.fill();
        x.beginPath(); x.moveTo(top[0] - 1.7, top[1] - 1.7); x.lineTo(top[0] + 1.7, top[1] - 1.7); x.lineTo(top[0], top[1] + 0.9); x.closePath();
        x.fillStyle = `rgb(${245 * d | 0},${245 * d | 0},${240 * d | 0})`; x.fill();
      }
    }
    ctx.drawImage(c, X - 32 * z, Y - 22 * z, 64 * z, 56 * z);
  }
  // A dirt track along one side of a tile, inside the tile: axis 0 along its front-left side (toward +y), 1 along its
  // front-right side (toward +x). Two wheel ruts with grass between; browner in autumn, snowy in winter, dark when wet.
  trackSprite(axis, mode, wet) {
    const se = getSeason(), key = axis * 100 + mode * 10 + se * 2 + (wet ? 1 : 0); this.trkC = this.trkC || {}; let c = this.trkC[key];
    if (c) return c;
    c = this.trkC[key] = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.scale(2, 2);
    const P = (u, v) => [32 + (u - v) * 32, (u + v) * 16];
    const Q = axis === 0 ? (s, t) => P(s, 0.78 + t * 0.22) : (s, t) => P(0.78 + t * 0.22, s);   // s along the side, t across it (0 inner, 1 edge)
    const d = mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1, rgb = (r, g, b, a = 1) => `rgba(${r * d | 0},${g * d | 0},${b * d | 0},${a})`;
    const base = se === 2 ? rgb(196, 182, 160) : wet ? rgb(118, 92, 66) : se === 1 ? rgb(166, 128, 88) : rgb(178, 146, 104);
    const rut = se === 2 ? rgb(128, 104, 80) : wet ? rgb(84, 64, 46) : rgb(132, 102, 70);
    const mid = se === 2 ? rgb(240, 242, 238) : se === 1 ? rgb(170, 160, 92) : rgb(132, 170, 96);
    const quad = (t0, t1, f) => { const a = Q(0, t0), b = Q(1, t0), e = Q(1, t1), f2 = Q(0, t1); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(e[0], e[1]); x.lineTo(f2[0], f2[1]); x.closePath(); x.fillStyle = f; x.fill(); };
    quad(0, 1, base); quad(0.12, 0.3, rut); quad(0.7, 0.88, rut); quad(0.42, 0.58, mid);
    if (wet && se !== 2) for (let i = 0; i < 3; i++) { const p = Q(0.2 + i * 0.3, 0.2); x.fillStyle = 'rgba(170,190,210,.35)'; x.beginPath(); x.ellipse(p[0], p[1], 2.4, 0.8, 0, 0, 6.3); x.fill(); }   // puddles
    return c;
  }
  signalPaint(ctx, X, Y, z, stV, stH, mode) {
    const P = (lx, ly, h = 0) => [X + (lx - ly) * 32 * z, Y + (lx + ly) * 16 * z - h * z];
    const heads = [[0.94, 0.07, true], [0.07, 0.94, false]], d = mode === 2 ? 0.6 : 1;
    for (const [lx, ly, vertical] of heads) {
      const b = P(lx, ly), t = P(lx, ly, 26), st = vertical ? stV : stH;
      ctx.strokeStyle = `rgb(${70 * d | 0},${74 * d | 0},${82 * d | 0})`; ctx.lineWidth = 1.5 * z; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(t[0], t[1]); ctx.stroke();
      ctx.fillStyle = `rgb(${34 * d | 0},${37 * d | 0},${44 * d | 0})`; ctx.fillRect(t[0] - 2.6 * z, t[1] - 3 * z, 5.2 * z, 12 * z);
      const cols = [['r', '#ff4b3e', 2.4], ['y', '#ffc93a', 6.6], ['g', '#3ddc6a', 10.8]];
      for (const [k, c, dy] of cols) {
        const on = st === k; ctx.fillStyle = on ? c : `rgba(70,74,84,${0.9})`; ctx.beginPath(); ctx.arc(t[0], t[1] - 3 * z + dy * z * 0.95, 1.5 * z, 0, 6.3); ctx.fill();
      }
    }
  }
  bus(ctx, c, z, cx, cy, mode) { try { return this.bus0(ctx, c, z, cx, cy, mode); } catch (e) { this.softErr('bus', e); } }
  // 0.9.17: buses and lorries are cached pictures too, in 16 directions, so they turn through a corner like the cars; the old
  // polygon drawing (busOld, truckOld) is the stand-in while a picture is being made
  bigPic(kind, o, c, mode) {
    const ang = c.ang !== undefined ? c.ang : Math.atan2(c.dy || 0, c.dx || 1), k = ((Math.round(ang / (Math.PI / 8)) % 16) + 16) % 16;
    const key = kind + '|' + o.body + '|' + (o.cab || '') + '|' + (o.amb ? 1 : 0) + (o.fire ? 1 : 0) + '|' + k + '|' + mode, cc = this.bigC || (this.bigC = new Map());
    if (this.bigSt !== mode || cc.size > 300) { this.bigSt = mode; cc.clear(); }
    let np = cc.get(key);
    if (!np && spriteBudget.left > 0) { const t0 = performance.now(); np = makeBig(kind, o, k, mode); cc.set(key, np); spriteBudget.left -= performance.now() - t0; spriteBudget.made++; }
    return np || null;
  }
  drawBig(ctx, np, c, z, cx, cy) {
    const X = (c.px - c.py) * 32 * z + cx, Y = (c.px + c.py) * 16 * z + cy, zd = z * this.dpr, ms = mip(np, zd <= 1 ? 2 : zd <= 2 ? 1 : 0);
    ctx.drawImage(ms.c, X - ms.ox * z, Y - ms.oy * z, (ms.c.width / ms.S) * z, (ms.c.height / ms.S) * z);
  }
  bus0(ctx, c, z, cx, cy, mode) {
    const np = this.bigPic('bus', { body: c.col }, c, mode); if (!np) return this.busOld(ctx, c, z, cx, cy, mode);
    this.drawBig(ctx, np, c, z, cx, cy);
    if (mode === 2 || (mode === 1 && ctx.gpu)) this.headlights(ctx, c, z, cx, cy, mode, 0.34);
  }
  busOld(ctx, c, z, cx, cy, mode) {
    const P = (x, y, h = 0) => [(x - y) * 32 * z + cx, (x + y) * 16 * z + cy - h * z], d = mode === 2 ? 0.45 : mode === 1 ? 0.85 : 1;
    const sh = (hex, f) => { const h = parseInt(hex.slice(1), 16); return `rgb(${Math.min(255, ((h >> 16) & 255) * f * d) | 0},${Math.min(255, ((h >> 8) & 255) * f * d) | 0},${Math.min(255, (h & 255) * f * d) | 0})`; };
    const poly = (a, f) => { ctx.beginPath(); ctx.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) ctx.lineTo(a[i][0], a[i][1]); ctx.closePath(); ctx.fillStyle = f; ctx.fill(); };
    const horiz = c.dx !== 0, l = 0.64, wd = 0.19, bw = horiz ? l : wd, bd = horiz ? wd : l, x = c.px - bw / 2, y = c.py - bd / 2, h1 = 10.5, col = c.col;
    poly([P(x, y + bd, 1), P(x + bw, y + bd, 1), P(x + bw, y + bd, h1), P(x, y + bd, h1)], sh(col, 1));
    poly([P(x + bw, y, 1), P(x + bw, y + bd, 1), P(x + bw, y + bd, h1), P(x + bw, y, h1)], sh(col, 0.76));
    poly([P(x, y, h1), P(x + bw, y, h1), P(x + bw, y + bd, h1), P(x, y + bd, h1)], sh('#dfe3e8', 1));
    const win = mode === 2 ? '#ffe9a8' : '#cfe6f3';
    if (horiz) poly([P(x + 0.04, y + bd, 5), P(x + bw - 0.04, y + bd, 5), P(x + bw - 0.04, y + bd, 9.4), P(x + 0.04, y + bd, 9.4)], sh(win, 1));
    else poly([P(x + bw, y + 0.04, 5), P(x + bw, y + bd - 0.04, 5), P(x + bw, y + bd - 0.04, 9.4), P(x + bw, y + 0.04, 9.4)], sh(win, 0.9));
    ctx.fillStyle = sh('#2b2e36', 1); const q = P(c.px - c.dx * 0.2, c.py - c.dy * 0.2); ctx.beginPath(); ctx.ellipse(q[0], q[1], 2.6 * z, 1.3 * z, 0, 0, 6.3); ctx.fill();
    if (mode === 2 || (mode === 1 && ctx.gpu)) this.headlights(ctx, c, z, cx, cy, mode, 0.34);
  }
  // Boats of every kind, with wakes behind them and small lights at night. A boat under a bridge is hidden by the deck.
  boats(ctx, g, z, cx, cy, t, mode) {
    const d = mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1, w = g.world;
    const rgb = (r, gg, b) => `rgb(${(r * d) | 0},${(gg * d) | 0},${(b * d) | 0})`;
    const ell = (x, y, rx, ry, f) => { ctx.fillStyle = f; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.3); ctx.fill(); };
    for (const b of g.fleet.boats) {
      const X = (b.x - b.y) * 32 * z + cx, Y = (b.x + b.y) * 16 * z + cy;
      if (X < -80 || X > this.W + 80 || Y < -80 || Y > this.H + 80) continue;
      const under = (px, py) => { const xx = Math.floor(px), yy = Math.floor(py); return xx >= 0 && yy >= 0 && xx < N && yy < N && w.kind[yy * N + xx] === T.ROAD; };
      if (under(b.x, b.y) || under(b.x - 0.35, b.y) || under(b.x, b.y - 0.35)) continue;   // passing under a bridge
      if (b.type === 'duck' && z < 0.45) continue;
      const ang = Math.atan2((Math.cos(b.a) + Math.sin(b.a)) * 16, (Math.cos(b.a) - Math.sin(b.a)) * 32), ca = Math.cos(ang), sa = Math.sin(ang);
      const bob = Math.sin(t * 2 + b.col) * 0.6 * z;
      ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, b.fade)); ctx.translate(X, Y + bob);
      if (b.type === 'duck') {                                // a duck with ducklings in a line behind
        for (let j = b.n; j >= 0; j--) {
          const s = j ? 0.65 : 1, bx = -ca * (3.2 + j * 2.6) * z * (j ? 1 : 0), by = -sa * (3.2 + j * 2.6) * z * 0.5 * (j ? 1 : 0) + Math.sin(t * 3 + j) * 0.3 * z;
          ell(bx, by, 1.9 * s * z, 1.1 * s * z, j ? rgb(196, 170, 120) : rgb(120, 96, 70));
          ell(bx + ca * 1.4 * s * z, by - 0.9 * s * z, 0.8 * s * z, 0.8 * s * z, j ? rgb(205, 180, 125) : rgb(40, 110, 70));
        }
        ctx.restore(); continue;
      }
      const L = { row: 5, pedal: 4.5, fish: 9, sail: 8, motor: 7.5 }[b.type], Wd = { row: 1.9, pedal: 2.6, fish: 3.2, sail: 3, motor: 2.6 }[b.type];
      if (b.moving) {                                       // wake: a soft trail and a V of foam behind the boat
        const k = b.type === 'motor' ? 2.2 : b.type === 'sail' ? 1.3 : 0.8;
        ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.ellipse(-ca * (L + 5 * k) * z, -sa * (L + 5 * k) * z, (5 + 6 * k) * z, (1.6 + k) * z, ang, 0, 6.3); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 0.8 * z; ctx.beginPath();
        for (const sgn of [-1, 1]) { ctx.moveTo(-ca * L * 0.6 * z, -sa * L * 0.6 * z); ctx.lineTo((-ca * (L + 12 * k) - sa * sgn * 4 * k) * z, (-sa * (L + 12 * k) + ca * sgn * 4 * k) * z); }
        ctx.stroke();
      }
      ctx.rotate(ang);
      if (b.type === 'row') {
        ell(0, 0, L * z, Wd * z, rgb(139, 94, 52)); ell(0, 0, (L - 1) * z, (Wd - 0.6) * z, rgb(178, 132, 84));
        ctx.strokeStyle = rgb(110, 80, 50); ctx.lineWidth = 0.6 * z; ctx.beginPath(); const oar = Math.sin(t * 2.4 + b.col) * 1.5 * z;
        ctx.moveTo(-0.5 * z, 0); ctx.lineTo(-2 * z + oar, -5.5 * z); ctx.moveTo(-0.5 * z, 0); ctx.lineTo(-2 * z + oar, 5.5 * z); ctx.stroke();
        ctx.rotate(-ang); ell(0, -1.6 * z, 1.1 * z, 1.4 * z, rgb([220, 60, 60, 200, 240][b.col] || 200, [70, 120, 160, 80, 190][b.col] || 80, [60, 200, 70, 190, 60][b.col] || 60));
        ell(0, -3.2 * z, 0.8 * z, 0.8 * z, rgb(224, 180, 140));
      } else if (b.type === 'pedal') {
        const c = [[240, 120, 150], [90, 170, 230], [250, 200, 70], [120, 210, 140], [240, 240, 240]][b.col];
        ell(0, 0, L * z, Wd * z, rgb(...c)); ell(0, 0, (L - 1.2) * z, (Wd - 0.8) * z, rgb(250, 250, 250));
        ctx.rotate(-ang); ctx.fillStyle = rgb(...c); ctx.fillRect(-2.4 * z, -5.6 * z, 4.8 * z, 1.3 * z);
        ctx.strokeStyle = rgb(230, 230, 230); ctx.lineWidth = 0.5 * z; ctx.beginPath(); ctx.moveTo(-2 * z, -4.3 * z); ctx.lineTo(-2 * z, -0.5 * z); ctx.moveTo(2 * z, -4.3 * z); ctx.lineTo(2 * z, -0.5 * z); ctx.stroke();
      } else if (b.type === 'fish') {
        ell(0, 0, L * z, Wd * z, rgb(...[[44, 82, 130], [160, 50, 45], [40, 110, 90], [60, 60, 70], [200, 120, 40]][b.col])); ell(0.5 * z, 0, (L - 1.4) * z, (Wd - 1) * z, rgb(200, 190, 170));
        ctx.rotate(-ang); ctx.fillStyle = rgb(240, 240, 235); ctx.fillRect(-ca * 3 * z - 2.2 * z, -sa * 3 * z - 5.5 * z, 4.4 * z, 4.5 * z);
        ctx.fillStyle = rgb(80, 120, 150); ctx.fillRect(-ca * 3 * z - 1.6 * z, -sa * 3 * z - 4.6 * z, 3.2 * z, 1.4 * z);
        ctx.strokeStyle = rgb(70, 60, 50); ctx.lineWidth = 0.6 * z; ctx.beginPath(); ctx.moveTo(ca * 3 * z, sa * 3 * z); ctx.lineTo(ca * 3 * z, sa * 3 * z - 11 * z); ctx.lineTo(ca * 6 * z, sa * 6 * z - 2 * z); ctx.stroke();
      } else if (b.type === 'motor') {
        ell(0, 0, L * z, Wd * z, rgb(245, 245, 245)); ell(-0.6 * z, 0, (L - 1.6) * z, (Wd - 0.9) * z, rgb(...[[200, 60, 50], [40, 90, 170], [30, 30, 40], [230, 160, 40], [30, 140, 140]][b.col]));
        ctx.fillStyle = rgb(160, 210, 235); ctx.fillRect(1 * z, -1.4 * z, 1.4 * z, 2.8 * z);
      } else {                                              // sailboat
        ell(0, 0, L * z, Wd * z, b.col % 2 ? rgb(235, 235, 230) : rgb(60, 90, 140)); ctx.fillStyle = rgb(120, 80, 50); ctx.fillRect(-4 * z, -1 * z, 8 * z, 1.2 * z);
        ctx.rotate(-ang); ctx.fillStyle = rgb(250, 250, 250); ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 0.6 * z;
        ctx.beginPath(); ctx.moveTo(0, -2 * z); ctx.lineTo(0, -17 * z); ctx.lineTo(8 * z * (ca >= 0 ? 1 : -1), -4 * z); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      if (mode === 2 && b.type !== 'row' && b.type !== 'pedal') {   // running light
        ctx.save(); ctx.globalAlpha = b.fade; ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(this.glowSprite(), X - 9 * z, Y - 6 * z, 18 * z, 9 * z); ctx.restore();
        ctx.fillStyle = 'rgba(255,240,190,.95)'; ctx.fillRect(X - 0.8 * z, Y - 3 * z + bob, 1.6 * z, 1.6 * z);
      }
    }
  }

  // Harbor ships: cargo ships from the open sea (bigger at bigger harbors) and barges pushed by a small tug on inland water.
  ship(ctx, s, w, z, cx, cy, t, mode) {
    const d = mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1;
    const rgb = (r, gg, b) => `rgb(${(r * d) | 0},${(gg * d) | 0},${(b * d) | 0})`;
    const ell = (x, y, rx, ry, f) => { ctx.fillStyle = f; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.3); ctx.fill(); };
    {
      const X = (s.x - s.y) * 32 * z + cx, Y = (s.x + s.y) * 16 * z + cy;
      if (X < -160 * z || X > this.W + 160 * z || Y < -120 * z || Y > this.H + 120 * z) return;
      const ang = Math.atan2((Math.cos(s.a) + Math.sin(s.a)) * 16, (Math.cos(s.a) - Math.sin(s.a)) * 32), ca = Math.cos(ang), sa = Math.sin(ang);
      const bob = Math.sin(t * 1.3 + s.col) * 0.35 * z, cargo = s.kind === 'cargo', yacht = s.kind === 'yacht', ferry = s.kind === 'ferry';
      const L = cargo ? [13, 13, 13, 17, 21][s.size] : yacht ? 6 : ferry ? 9 : 11, Wd = cargo ? [3.4, 3.4, 3.4, 4, 4.6][s.size] : yacht ? 2 : ferry ? 3.3 : 3.2;
      ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, s.fade)); ctx.translate(X, Y + bob);
      if (s.moving) {                                      // wake: a long soft trail and a V of foam
        ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.ellipse(-ca * (L + 10) * z, -sa * (L + 10) * z, (12 + L * 0.4) * z, (2.4 + Wd * 0.3) * z, ang, 0, 6.3); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 0.9 * z; ctx.beginPath();
        for (const sgn of [-1, 1]) { ctx.moveTo(ca * L * 0.7 * z, sa * L * 0.7 * z); ctx.lineTo((-ca * (L + 16) - sa * sgn * 7) * z, (-sa * (L + 16) + ca * sgn * 7) * z); }
        ctx.stroke();
      }
      ctx.save(); ctx.rotate(ang);
      if (yacht || ferry) {                                 // a white hull, pointed at the bow
        ctx.fillStyle = rgb(244, 244, 240); ctx.beginPath(); ctx.moveTo(-L * z, -Wd * z); ctx.lineTo(L * 0.55 * z, -Wd * z); ctx.quadraticCurveTo(L * z, -Wd * 0.4 * z, L * 1.08 * z, 0);
        ctx.quadraticCurveTo(L * z, Wd * 0.4 * z, L * 0.55 * z, Wd * z); ctx.lineTo(-L * z, Wd * z); ctx.closePath(); ctx.fill();
        ctx.fillStyle = ferry ? rgb(47, 111, 168) : rgb(...HULL[s.col]); ctx.fillRect(-L * z, (Wd - 0.6) * z, L * 1.5 * z, 0.6 * z);
        if (yacht) { ctx.fillStyle = rgb(196, 160, 110); ctx.fillRect(-L * 0.8 * z, -(Wd - 0.6) * z, L * 0.7 * z, (Wd - 0.6) * 2 * z); }
        else { ctx.fillStyle = rgb(236, 238, 240); ctx.fillRect(-L * 0.75 * z, -(Wd - 0.6) * z, L * 1.35 * z, (Wd - 0.6) * 2 * z); }
      } else if (cargo) {
        const hc = HULL[s.col];
        ctx.fillStyle = rgb(...hc); ctx.beginPath();
        ctx.moveTo(-L * z, -Wd * z); ctx.lineTo(L * 0.62 * z, -Wd * z); ctx.quadraticCurveTo(L * z, -Wd * 0.5 * z, L * 1.05 * z, 0);
        ctx.quadraticCurveTo(L * z, Wd * 0.5 * z, L * 0.62 * z, Wd * z); ctx.lineTo(-L * z, Wd * z); ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgb(176, 58, 46); ctx.fillRect(-L * z, (Wd - 0.7) * z, L * 1.6 * z, 0.7 * z);       // red waterline
        ctx.fillStyle = rgb(150, 150, 146); ctx.fillRect(-(L - 1) * z, -(Wd - 0.8) * z, (L * 1.55) * z, (Wd - 0.8) * 2 * z);   // deck
        if (s.load) {                                      // containers in rows from the bridge to the bow
          const n = Math.max(2, Math.floor((L * 1.2) / 3.1)), bw = (Wd - 1) * 2;
          for (let j = 0; j < n; j++) {
            const bx = (-L * 0.5 + j * 3.1) * z;
            for (let r = 0; r < 2; r++) { const c = BOX[(s.col * 3 + j * 2 + r * 5) % BOX.length]; ctx.fillStyle = rgb(...c); ctx.fillRect(bx, (-(Wd - 1) + r * bw / 2) * z, 2.7 * z, (bw / 2 - 0.25) * z); }
          }
        }
      } else {                                             // barge with a heap of sand, gravel or coal, and the tug that pushes it
        ell(-(L + 3.4) * z, 0, 3.6 * z, 2.1 * z, rgb(...[[200, 60, 50], [240, 240, 235], [50, 90, 150], [230, 160, 40], [40, 120, 90]][s.col]));
        ctx.fillStyle = rgb(70, 62, 56); ctx.fillRect(-L * z, -Wd * z, L * 2 * z, Wd * 2 * z);
        ctx.fillStyle = rgb(96, 86, 76); ctx.fillRect(-(L - 0.8) * z, -(Wd - 0.7) * z, (L * 2 - 1.6) * z, (Wd - 0.7) * 2 * z);
        if (s.load) { const c = CARGO[s.col]; for (let j = 0; j < 3; j++) ell((-L * 0.55 + j * L * 0.55) * z, 0, L * 0.3 * z, (Wd - 1) * z, rgb(...c)); }
      }
      ctx.restore();
      // superstructure stands upright: the bridge at the stern of a cargo ship, the tug's cabin behind a barge
      if (yacht) {                                          // mast and a furled sail, or the sail set when under way
        ctx.strokeStyle = rgb(220, 220, 220); ctx.lineWidth = 0.8 * z; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -16 * z); ctx.stroke();
        if (s.moving) { ctx.fillStyle = rgb(250, 250, 250); ctx.beginPath(); ctx.moveTo(0, -2 * z); ctx.lineTo(0, -15 * z); ctx.lineTo(6 * z * (ca >= 0 ? 1 : -1), -3 * z); ctx.closePath(); ctx.fill(); }
      } else if (ferry) {                                   // two decks of windows and a blue funnel
        ctx.fillStyle = rgb(240, 242, 244); ctx.fillRect(-5 * z, -6 * z, 10 * z, 5.5 * z);
        ctx.fillStyle = mode === 2 ? '#ffe7a0' : rgb(60, 95, 130); ctx.fillRect(-4.4 * z, -5.2 * z, 8.8 * z, 1.2 * z); ctx.fillRect(-4.4 * z, -2.8 * z, 8.8 * z, 1.2 * z);
        ctx.fillStyle = rgb(47, 111, 168); ctx.fillRect(-0.9 * z, -8.6 * z, 1.8 * z, 2.7 * z);
      } else if (cargo) {
        const px = -ca * L * 0.78 * z, py = -sa * L * 0.78 * z, bh = (4 + s.size) * z;
        ctx.fillStyle = rgb(236, 236, 230); ctx.fillRect(px - 2.6 * z, py - bh, 5.2 * z, bh);
        ctx.fillStyle = mode === 2 ? '#ffe7a0' : rgb(70, 110, 140); ctx.fillRect(px - 2.2 * z, py - bh + 0.8 * z, 4.4 * z, 1.1 * z);
        ctx.fillStyle = rgb(196, 62, 48); ctx.fillRect(px - 0.8 * z, py - bh - 2.2 * z, 1.6 * z, 2.3 * z);    // funnel
        if (s.size >= 3) { ctx.fillStyle = rgb(236, 236, 230); ctx.fillRect(px - 1.8 * z, py - bh - 0.6 * z, 3.6 * z, 0.7 * z); }
      } else {
        const px = -ca * (L + 3.8) * z, py = -sa * (L + 3.8) * z;
        ctx.fillStyle = rgb(240, 240, 232); ctx.fillRect(px - 1.4 * z, py - 3.6 * z, 2.8 * z, 3.2 * z);
        ctx.fillStyle = mode === 2 ? '#ffe7a0' : rgb(70, 110, 140); ctx.fillRect(px - 1.1 * z, py - 3 * z, 2.2 * z, 0.9 * z);
      }
      ctx.restore();
      if (mode >= 1) {                                     // running lights at dusk and night: a white masthead light and a warm glow
        const k = mode === 2 ? 1 : 0.5, back = cargo ? L * 0.78 : yacht || ferry ? 0 : L + 3.8, hx = X - ca * back * z, hy = Y + bob - sa * back * z;
        ctx.save(); ctx.globalAlpha = s.fade * k; ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(this.glowSprite(), hx - 12 * z, hy - 9 * z, 24 * z, 12 * z);
        ctx.drawImage(this.glowSprite(), X + ca * L * z - 6 * z, Y + bob + sa * L * z - 4 * z, 12 * z, 6 * z); ctx.restore();
        ctx.fillStyle = `rgba(255,244,210,${0.95 * s.fade * k})`; ctx.fillRect(hx - 0.8 * z, hy - (cargo ? 8 + s.size : yacht ? 17 : ferry ? 10 : 5) * z, 1.6 * z, 1.6 * z);
      }
    }
  }

  // A band of the neighbour's ground (sand or grass) feathered in from one edge of a tile, with a few ragged blobs.
  edgeSprite(nt, side, mode, season) {
    const key = nt * 64 + side * 16 + mode * 4 + season; this.edges = this.edges || new Map(); let c = this.edges.get(key); if (c) return c;
    c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
    x.beginPath(); x.moveTo(64, 0); x.lineTo(128, 32); x.lineTo(64, 64); x.lineTo(0, 32); x.closePath(); x.clip();
    const E = [[[64, 0], [128, 32]], [[128, 32], [64, 64]], [[64, 64], [0, 32]], [[0, 32], [64, 0]]][side], mx = (E[0][0] + E[1][0]) / 2, my = (E[0][1] + E[1][1]) / 2;
    const avg = tileAverage(nt, mode);              // 0.9.5: with rendered ground, blend in the neighbour's real colour (already lit)
    const col = avg || (nt === TERRAIN.SAND ? (season === 2 ? [235, 227, 200] : [227, 211, 158]) : season === 2 ? [200, 212, 196] : season === 1 ? [184, 186, 110] : [150, 196, 112]);
    const dk = avg ? 1 : mode === 2 ? 0.5 : mode === 1 ? 0.88 : 1, rgb = (a) => `rgba(${(col[0] * dk) | 0},${(col[1] * dk) | 0},${(col[2] * dk) | 0},${a})`;
    const g = x.createLinearGradient(mx, my, 64, 32); g.addColorStop(0, rgb(0.85)); g.addColorStop(0.45, rgb(0)); x.fillStyle = g; x.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 6; i++) { const u = 0.1 + i * 0.16, px = E[0][0] + (E[1][0] - E[0][0]) * u, py = E[0][1] + (E[1][1] - E[0][1]) * u; x.fillStyle = rgb(0.55); x.beginPath(); x.ellipse(px + (64 - px) * 0.08, py + (32 - py) * 0.08, 7 + (i % 3) * 3, 3 + (i % 2) * 1.5, 0, 0, 6.3); x.fill(); }
    if (avg || !(nt === TERRAIN.SAND ? tilePack.sand : tilePack.grass)) this.edges.set(key, c);   // keep the stand-in only until the rendered tile is in
    return c;
  }
  // Street life on a road tile: trees along the pavement in front of homes, cars parked at the kerb by shops and offices,
  // benches and bins by parks. Placed by a hash of the tile, so they stay put.
  street(ctx, w, x, y, X, Y, z, mode, lvl) { try { return this.street0(ctx, w, x, y, X, Y, z, mode, lvl); } catch (e) { this.softErr('street', e); } }
  street0(ctx, w, x, y, X, Y, z, mode, lvl) {
    if (w.wear) { const i0 = y * N + x, wr = w.wear[i0]; if (wr >= 60 && !w.fix[i0]) ctx.drawImage(this.crackSprite(wr >= 85 ? 1 : 0, (x * 7 + y * 3) & 3, mode), X - 32 * z, Y, 64 * z, 32 * z); if (w.fix[i0]) this.roadWork(ctx, w, x, y, X, Y, z, mode, w.fix[i0]); }
    if (w.tun && w.tun[y * N + x] && hash(x, y, 77) < 0.45) {   // a metro tunnel below: a ventilation grate in the road (0.8.12)
      const u = 0.18 + hash(x, y, 78) * 0.3, v = 0.5 + (hash(x, y, 79) - 0.5) * 0.3, GX = X + (u - v) * 32 * z, GY = Y + (u + v) * 16 * z;
      ctx.drawImage(this.grateSprite(mode), GX - 9 * z, GY - 5 * z, 18 * z, 10 * z);
    }
    const cxT = X, cyT = Y + 16 * z;
    for (let s = 0; s < 4; s++) {
      const [dx, dy] = D4R[s], nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const q = ny * N + nx, nk = w.kind[q]; if (!(nk === T.PARK || ((nk === T.RES || nk === T.COM || nk === T.IND) && w.level[q]))) continue;
      const r = hash(x * 4 + s, y, 61), side = (hash(x, y * 4 + s, 62) - 0.5) * 0.5;
      const px = dx * 0.4 + (dy ? side : 0), py = dy * 0.4 + (dx ? side : 0), PX = cxT + (px - py) * 32 * z, PY = cyT + (px + py) * 16 * z;
      if (nk === T.RES && r < 0.55) {
        // 0.8.7: the trunk stands on the pavement strip (0.43 of a tile out, the road surface ends at 0.36). Before, the
        // picture's corner was put there instead of the trunk, so trees on the far side of a road stood in the traffic
        // lane; and only single-tree pictures are used (the paired ones put the second tree on the road)
        const sp = mip(treeSprite([1, 3, 1, 3][Math.floor(r * 40) % 4], mode), lvl);
        if (sp) { const sc = 0.62, TX = cxT + (dx - dy) * 0.43 * 32 * z + ((dy ? side : 0) - (dx ? side : 0)) * 32 * z, TY = cyT + (dx + dy) * 0.43 * 16 * z + ((dy ? side : 0) + (dx ? side : 0)) * 16 * z;
          ctx.drawImage(sp.c, TX - sp.ox * z * sc, TY - (sp.oy + 16) * z * sc, (sp.c.width / sp.S) * z * sc, (sp.c.height / sp.S) * z * sc); }
      } else if ((nk === T.COM || nk === T.IND || nk === T.RES) && this.parkedHere(nk, w.level[q], r, hash(x * 4 + s, y, 63))) {
        // 0.9.15: cars park only along a plain straight street: not on an avenue (its lanes and median were where they stood), and
        // not at a junction or a bend. They use the same car pictures as the moving cars.
        const rm = w.roadMask(x, y); if ((rm !== 5 && rm !== 10) || w.level[y * N + x] === 1) continue;
        const qx = dx * 0.34 + (dy ? side : 0), qy = dy * 0.34 + (dx ? side : 0), pcol = Math.floor(r * 50) % 8, flip = hash(x, y, 64) < 0.5 ? 1 : 0;
        const np = this.carPic(0, modelOf(pcol, x, y) === 4 ? 0 : modelOf(pcol, x, y), pcol, (dx !== 0 ? 4 : 0) + flip * 8, mode, true);
        if (np) { const ms = mip(np, z * this.dpr <= 1 ? 2 : z * this.dpr <= 2 ? 1 : 0); ctx.drawImage(ms.c, cxT + (qx - qy) * 32 * z - ms.ox * z, cyT + (qx + qy) * 16 * z - ms.oy * z, (ms.c.width / ms.S) * z, (ms.c.height / ms.S) * z); }
        else { const pc = this.parkedSprite(pcol % 6, dx !== 0 ? 1 : 0, mode); ctx.drawImage(pc, cxT + (qx - qy) * 32 * z - 9 * z, cyT + (qx + qy) * 16 * z - 9 * z, 18 * z, 13 * z); }
      } else if (nk === T.PARK && r < 0.4) ctx.drawImage(this.benchSprite(mode), PX - 7 * z, PY - 7 * z, 14 * z, 10 * z);
    }
  }
  // 0.9.15: a cached car picture (the same set the moving cars use); null while the budget for new pictures is used up
  carPic(kind, mdl, col, dir, mode, parked) {
    const key = ((((kind * 5 + mdl) * 8 + col) * 16 + dir) * 3 + mode), cc = this.carC2 || (this.carC2 = new Map());
    let np = cc.get(key);
    if (!np && spriteBudget.left > 0 && !(parked && (this.pk = (this.pk || 0) + 1) > 2)) { const t0 = performance.now(); np = makeCar(mdl, col, dir, mode, kind === 2 ? 'police' : kind === 1 ? 'van' : 'car'); cc.set(key, np); spriteBudget.left -= performance.now() - t0; spriteBudget.made++; }
    return np || null;
  }
  // A car parked at the kerb in front of this lot right now? Shops and offices fill up in the day and empty at night,
  // homes the other way round (0.8.11). Before, the cars by shops and offices stood there day and night. `r` picks the
  // spot (homes keep their street tree below 0.55), `u` decides whether this spot is taken at the moment.
  parkedHere(k, l, r, u) {
    const P = this.parkK || [0.4, 0.5, 0.5, 0.5];
    if (k === T.RES) return r >= 0.55 && u < P[0] * 1.6;
    if (r >= 0.62) return false;
    return u < (k === T.IND ? P[3] : l <= 1 ? P[1] : P[2]) * 1.4;
  }
  // Worn roads (0.9.0): thin cracks, then potholes. One cached picture per look (2 levels, 4 variants, 3 lights).
  crackSprite(lv, v, mode) {
    const key = lv * 12 + v * 3 + mode; this.cracks = this.cracks || []; if (this.cracks[key]) return this.cracks[key];
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.scale(2, 2);
    const P = (u, w2) => [32 + (u - w2) * 32, (u + w2) * 16], r = (k) => hash(v * 13 + k, lv, 31), d = mode === 2 ? 0.55 : mode === 1 ? 0.8 : 1;
    x.strokeStyle = `rgba(${(22 * d) | 0},${(24 * d) | 0},${(28 * d) | 0},.75)`; x.lineWidth = 0.7; x.lineCap = 'round';
    for (let k = 0; k < 3 + lv * 2; k++) {
      let u = 0.25 + r(k) * 0.5, w2 = 0.25 + r(k + 9) * 0.5; x.beginPath(); x.moveTo(...P(u, w2));
      for (let s2 = 0; s2 < 4; s2++) { u += (r(k * 5 + s2) - 0.5) * 0.16; w2 += (r(k * 7 + s2 + 3) - 0.5) * 0.16; x.lineTo(...P(Math.max(0.2, Math.min(0.8, u)), Math.max(0.2, Math.min(0.8, w2)))); }
      x.stroke();
    }
    if (lv) for (let k = 0; k < 3; k++) { const p = P(0.3 + r(k + 20) * 0.4, 0.3 + r(k + 30) * 0.4); x.fillStyle = `rgba(${(34 * d) | 0},${(32 * d) | 0},${(30 * d) | 0},.85)`; x.beginPath(); x.ellipse(p[0], p[1], 2.6 + r(k) * 1.6, 1.3 + r(k + 1) * 0.8, 0, 0, 6.3); x.fill(); x.fillStyle = `rgba(${(90 * d) | 0},${(85 * d) | 0},${(78 * d) | 0},.6)`; x.beginPath(); x.ellipse(p[0] - 0.6, p[1] - 0.4, 1.2, 0.6, 0, 0, 6.3); x.fill(); }
    return (this.cracks[key] = c);
  }
  // Road works (0.9.0): cones along the closed lane, or barriers across a closed road with a digger and a worker.
  roadWork(ctx, w, x, y, X, Y, z, mode, fx) {
    const m = w.roadMask(x, y), alongX = (m & 10) || !(m & 5), d = mode === 2 ? 0.55 : mode === 1 ? 0.85 : 1;
    const S = (u, v) => [X + (u - v) * 32 * z, Y + (u + v) * 16 * z], at = (a, b) => (alongX ? S(a, b) : S(b, a));
    const cone = (p) => { ctx.fillStyle = `rgb(${(240 * d) | 0},${(120 * d) | 0},${(30 * d) | 0})`; ctx.beginPath(); ctx.moveTo(p[0], p[1] - 6 * z); ctx.lineTo(p[0] + 2 * z, p[1]); ctx.lineTo(p[0] - 2 * z, p[1]); ctx.closePath(); ctx.fill(); ctx.fillStyle = `rgb(${(245 * d) | 0},${(245 * d) | 0},${(240 * d) | 0})`; ctx.fillRect(p[0] - 1.2 * z, p[1] - 3.6 * z, 2.4 * z, 1 * z); };
    if (fx === 1) {
      for (let k = 0; k < 5; k++) cone(at(0.1 + k * 0.2, 0.5));
      const pv = at(0.45, 0.68); ctx.fillStyle = `rgb(${(70 * d) | 0},${(70 * d) | 0},${(74 * d) | 0})`; ctx.fillRect(pv[0] - 7 * z, pv[1] - 2 * z, 14 * z, 4 * z);   // the patch being laid
      this.worker(ctx, at(0.62, 0.72), z, d);
    } else {
      for (const a of [0.08, 0.92]) { const p0 = at(a, 0.15), p1 = at(a, 0.85); ctx.strokeStyle = `rgb(${(200 * d) | 0},${(40 * d) | 0},${(40 * d) | 0})`; ctx.lineWidth = 2.2 * z; ctx.setLineDash([3 * z, 3 * z]); ctx.beginPath(); ctx.moveTo(p0[0], p0[1] - 4 * z); ctx.lineTo(p1[0], p1[1] - 4 * z); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = `rgb(${(240 * d) | 0},${(240 * d) | 0},${(235 * d) | 0})`; ctx.lineWidth = 0.8 * z; for (const p of [p0, p1]) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - 5 * z); ctx.stroke(); } }
      const h = at(0.5, 0.5); ctx.fillStyle = `rgb(${(92 * d) | 0},${(72 * d) | 0},${(52 * d) | 0})`; ctx.beginPath(); ctx.ellipse(h[0], h[1], 14 * z, 6 * z, 0, 0, 6.3); ctx.fill();   // the road dug up
      const dg = at(0.32, 0.4); ctx.fillStyle = `rgb(${(230 * d) | 0},${(178 * d) | 0},${(40 * d) | 0})`; ctx.fillRect(dg[0] - 6 * z, dg[1] - 7 * z, 12 * z, 5 * z); ctx.fillRect(dg[0] - 2 * z, dg[1] - 11 * z, 5 * z, 4 * z);
      ctx.strokeStyle = `rgb(${(200 * d) | 0},${(150 * d) | 0},${(30 * d) | 0})`; ctx.lineWidth = 1.6 * z; ctx.beginPath(); ctx.moveTo(dg[0] + 4 * z, dg[1] - 9 * z); ctx.lineTo(dg[0] + 11 * z, dg[1] - 13 * z); ctx.lineTo(dg[0] + 14 * z, dg[1] - 6 * z); ctx.stroke();
      ctx.fillStyle = `rgb(${(40 * d) | 0},${(40 * d) | 0},${(44 * d) | 0})`; ctx.fillRect(dg[0] - 6 * z, dg[1] - 2 * z, 12 * z, 2 * z);
      this.worker(ctx, at(0.68, 0.62), z, d);
    }
  }
  worker(ctx, p, z, d) {                                   // a road worker in a hi-vis vest and a hard hat
    ctx.fillStyle = `rgb(${(47 * d) | 0},${(51 * d) | 0},${(64 * d) | 0})`; ctx.fillRect(p[0] - 1.1 * z, p[1] - 1.8 * z, 0.9 * z, 1.8 * z); ctx.fillRect(p[0] + 0.2 * z, p[1] - 1.8 * z, 0.9 * z, 1.8 * z);
    ctx.fillStyle = `rgb(${(250 * d) | 0},${(190 * d) | 0},${(30 * d) | 0})`; ctx.fillRect(p[0] - 1.4 * z, p[1] - 6.2 * z, 2.8 * z, 4.6 * z);
    ctx.fillStyle = skinRGB(1, d); ctx.beginPath(); ctx.arc(p[0], p[1] - 7.6 * z, 1.5 * z, 0, 6.3); ctx.fill();
    ctx.fillStyle = `rgb(${(250 * d) | 0},${(250 * d) | 0},${(245 * d) | 0})`; ctx.fillRect(p[0] - 1.7 * z, p[1] - 9.2 * z, 3.4 * z, 1.1 * z);
  }
  grateSprite(mode) {
    this.grate = this.grate || []; if (this.grate[mode]) return this.grate[mode];
    const c = document.createElement('canvas'); c.width = 36; c.height = 20; const x = c.getContext('2d'); x.scale(2, 2);
    const d = mode === 2 ? 0.5 : mode === 1 ? 0.8 : 1, g = (v) => `rgb(${(v * d) | 0},${(v * d) | 0},${((v + 6) * d) | 0})`, P = (u, v) => [9 + (u - v) * 7, 5 + (u + v) * 3.5];
    const quad = (a, f) => { x.beginPath(); x.moveTo(...a[0]); for (const p of a.slice(1)) x.lineTo(...p); x.closePath(); x.fillStyle = f; x.fill(); };
    quad([P(-0.62, -0.62), P(0.62, -0.62), P(0.62, 0.62), P(-0.62, 0.62)], g(150));
    quad([P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)], g(48));
    x.strokeStyle = g(120); x.lineWidth = 0.7; for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(...P(k * 0.2, -0.5)); x.lineTo(...P(k * 0.2, 0.5)); x.stroke(); }
    return (this.grate[mode] = c);
  }
  parkedSprite(col, axis, mode) {
    const key = col * 8 + axis * 4 + mode; this.parked = this.parked || new Map(); let c = this.parked.get(key); if (c) return c;
    c = document.createElement('canvas'); c.width = 36; c.height = 26; const x = c.getContext('2d'); x.scale(2, 2);
    const base = ['#d9534a', '#3d6fb0', '#f2f2f2', '#2c3440', '#e0b526', '#4f9a6a'][col], d = mode === 2 ? 0.55 : mode === 1 ? 0.85 : 1;
    const sh = (hx, f) => { const n = parseInt(hx.slice(1), 16); return `rgb(${(((n >> 16) & 255) * f * d) | 0},${(((n >> 8) & 255) * f * d) | 0},${((n & 255) * f * d) | 0})`; };
    const P = (u, v, h = 0) => [9 + (u - v) * 8, 6 + (u + v) * 4 - h];
    const L = axis ? 0.85 : 0.4, Wd = axis ? 0.4 : 0.85, u0 = -L / 2, v0 = -Wd / 2;
    const poly = (a, f) => { x.beginPath(); x.moveTo(a[0][0], a[0][1]); for (const p of a.slice(1)) x.lineTo(p[0], p[1]); x.closePath(); x.fillStyle = f; x.fill(); };
    const box = (a, b, c2, dd, h0, h1, f) => { poly([P(a, b + dd, h0), P(a + c2, b + dd, h0), P(a + c2, b + dd, h1), P(a, b + dd, h1)], sh(f, 1)); poly([P(a + c2, b, h0), P(a + c2, b + dd, h0), P(a + c2, b + dd, h1), P(a + c2, b, h1)], sh(f, 0.75)); poly([P(a, b, h1), P(a + c2, b, h1), P(a + c2, b + dd, h1), P(a, b + dd, h1)], sh(f, 1.12)); };
    box(u0, v0, L, Wd, 0.6, 2.6, base);
    box(u0 + (axis ? 0.2 : 0.06), v0 + (axis ? 0.06 : 0.2), axis ? L * 0.5 : L - 0.12, axis ? Wd - 0.12 : Wd * 0.5, 2.6, 4.4, base);
    poly([P(u0 + (axis ? 0.2 : 0.06), v0 + (axis ? 0.06 : 0.2) + (axis ? Wd - 0.12 : Wd * 0.5), 2.8), P(u0 + (axis ? 0.2 + L * 0.5 : L - 0.06), v0 + (axis ? 0.06 : 0.2) + (axis ? Wd - 0.12 : Wd * 0.5), 2.8), P(u0 + (axis ? 0.2 + L * 0.5 : L - 0.06), v0 + (axis ? 0.06 : 0.2) + (axis ? Wd - 0.12 : Wd * 0.5), 4.1), P(u0 + (axis ? 0.2 : 0.06), v0 + (axis ? 0.06 : 0.2) + (axis ? Wd - 0.12 : Wd * 0.5), 4.1)], mode === 2 ? 'rgb(40,52,80)' : 'rgb(120,160,190)');
    this.parked.set(key, c); return c;
  }
  benchSprite(mode) {
    this.bench = this.bench || []; if (this.bench[mode]) return this.bench[mode];
    const c = document.createElement('canvas'); c.width = 28; c.height = 20; const x = c.getContext('2d'); x.scale(2, 2);
    const d = mode === 2 ? 0.55 : mode === 1 ? 0.85 : 1, wood = `rgb(${(150 * d) | 0},${(102 * d) | 0},${(60 * d) | 0})`;
    x.strokeStyle = `rgb(${(60 * d) | 0},${(64 * d) | 0},${(72 * d) | 0})`; x.lineWidth = 0.8; x.beginPath(); x.moveTo(3, 7); x.lineTo(3, 4.5); x.moveTo(11, 7); x.lineTo(11, 4.5); x.stroke();
    x.fillStyle = wood; x.fillRect(2, 3.6, 10, 1.4); x.fillRect(2, 1.4, 10, 1.1);
    x.fillStyle = `rgb(${(70 * d) | 0},${(110 * d) | 0},${(70 * d) | 0})`; x.fillRect(12.4, 4, 1.4, 3);       // a bin
    return (this.bench[mode] = c);
  }
  // A wet road: a darker surface with pale streaks of sky reflected in it.
  // 0.9.19: a puddle: a soft ellipse that reflects the sky of the hour, with a darker rim; three shapes
  puddleSprite(mode, v) {
    this.pdS = this.pdS || {}; const key = mode * 3 + v; if (this.pdS[key]) return this.pdS[key];
    const c = document.createElement('canvas'); c.width = 128; c.height = 48; const x = c.getContext('2d');
    const rx = [54, 46, 58][v], ry = [17, 18, 14][v], cx = 64, cy = 24;
    const sky = mode === 2 ? ['rgba(70,84,128,.55)', 'rgba(20,28,56,.5)'] : mode === 1 ? ['rgba(255,196,150,.6)', 'rgba(150,110,110,.5)'] : ['rgba(214,232,248,.62)', 'rgba(120,150,184,.5)'];
    x.save(); x.translate(cx, cy); x.scale(1, ry / rx);
    const g = x.createRadialGradient(0, -rx * 0.18, 2, 0, 0, rx); g.addColorStop(0, sky[0]); g.addColorStop(0.72, sky[1]); g.addColorStop(1, mode === 2 ? 'rgba(6,10,22,.0)' : 'rgba(40,52,72,.0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, 6.3); x.fill();
    x.lineWidth = 3; x.strokeStyle = mode === 2 ? 'rgba(8,12,26,.35)' : 'rgba(46,58,80,.28)'; x.beginPath(); x.arc(0, 0, rx * 0.96, 0, 6.3); x.stroke();
    x.restore();
    if (mode === 2) { x.fillStyle = 'rgba(255,214,150,.22)'; x.beginPath(); x.ellipse(cx - 12, cy - 3, 14, 2.4, 0, 0, 6.3); x.fill(); }          // a lamp's glow in it
    return (this.pdS[key] = c);
  }
  wetSprite(mode) {
    this.wetS = this.wetS || []; if (this.wetS[mode]) return this.wetS[mode];
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
    x.beginPath(); x.moveTo(64, 0); x.lineTo(128, 32); x.lineTo(64, 64); x.lineTo(0, 32); x.closePath(); x.clip();
    x.fillStyle = mode === 2 ? 'rgba(10,16,30,.35)' : 'rgba(20,30,48,.28)'; x.fillRect(0, 0, 128, 64);
    const hi = mode === 2 ? 'rgba(255,214,150,.22)' : mode === 1 ? 'rgba(255,200,150,.25)' : 'rgba(210,228,245,.3)';
    for (let i = 0; i < 7; i++) { const yy = 8 + i * 8 + (i % 2) * 3, xx = 20 + ((i * 37) % 70); x.fillStyle = hi; x.beginPath(); x.ellipse(xx, yy, 14 + (i % 3) * 6, 1.4, 0, 0, 6.3); x.fill(); }
    return (this.wetS[mode] = c);
  }
  // Draw the vertical strips [k0, k1) of a picture (in half-tile columns from the anchor's corner, 32 units each).
  slices(ctx, sp, AX, AY, z, ranges) {
    const Wu = sp.c.width / sp.S, Hu = sp.c.height / sp.S;
    for (const [k0, k1] of ranges) {
      const u0 = Math.max(0, sp.ox + k0 * 32), u1 = Math.min(Wu, sp.ox + k1 * 32); if (u1 <= u0) continue;
      ctx.drawImage(sp.c, u0 * sp.S, 0, (u1 - u0) * sp.S, sp.c.height, AX + (u0 - sp.ox) * z, AY - sp.oy * z, (u1 - u0) * z, Hu * z);
    }
  }
  // A flag waving in the wind: three bands that ripple along the cloth. Smooth graphics draws it still.
  flag(ctx, X, Y, z, t, mode, col, still, ph) {
    const L = 11 * z, H = 7 * z, n = 6;
    const wv = (i) => (still ? 0 : Math.sin(t * 5 + ph * 6 + i * 1.1) * (i / n) * 1.6 * z);
    ctx.fillStyle = tint(col, mode); ctx.beginPath(); ctx.moveTo(X, Y);
    for (let i = 1; i <= n; i++) ctx.lineTo(X + (L * i) / n, Y + (3 * z * i) / n + wv(i));
    for (let i = n; i >= 0; i--) ctx.lineTo(X + (L * i) / n, Y + H - (1.5 * z * i) / n + wv(i));
    ctx.closePath(); ctx.fill();
  }
  // Gulls circling over harbors, piers, beaches and marinas (where boats and people are), over the water.
  gulls(ctx, g, z, cx, cy, t, mode) {
    if (!this.gullT || t - this.gullT > 5) {                  // where they gather is looked up every few seconds, not every frame
      this.gullT = t; const spots = [];
      for (const h of g.ships.harbors.values()) spots.push(h.dock);
      const w = g.world; for (let i = 0; i < N * N && spots.length < 24; i++) if (w.kind[i] === T.SVC && w.bo[i] === 0 && (w.bt[i] === 23 || w.bt[i] === 24 || w.bt[i] === 16)) spots.push(w.bt[i] === 16 ? i + N + 1 : i);
      this.gullSpots = spots;
    }
    const col = mode === 2 ? 'rgba(220,225,235,.8)' : '#f7f7f2';
    for (let s = 0; s < this.gullSpots.length; s++) {
      const q = this.gullSpots[s], qx = q % N + 0.5, qy = ((q / N) | 0) + 0.5;
      for (let j = 0; j < 3; j++) {
        const ph = hash(q, j, 5) * 6.28, r = 0.9 + hash(q, j, 6) * 1.4, sp = (0.25 + hash(q, j, 7) * 0.2) * (j % 2 ? 1 : -1), a = t * sp + ph;
        const bx = qx + Math.cos(a) * r, by = qy + Math.sin(a) * r * 0.8, hgt = 34 + hash(q, j, 8) * 18 + Math.sin(t * 0.7 + ph) * 4;
        const X = (bx - by) * 32 * z + cx, Y = (bx + by) * 16 * z + cy;
        if (X < -20 || X > this.W + 20 || Y < -60 || Y > this.H + 20) continue;
        const flap = Math.sin(t * 9 + ph * 3) > 0.6 ? 2.4 : 0.6, yy = Y - hgt * z;   // mostly gliding, a few wingbeats
        ctx.strokeStyle = col; ctx.lineWidth = 1.1 * z; ctx.lineCap = 'round'; ctx.beginPath();
        ctx.moveTo(X - 4.5 * z, yy - flap * z); ctx.quadraticCurveTo(X - 2 * z, yy - 1.6 * z, X, yy); ctx.quadraticCurveTo(X + 2 * z, yy - 1.6 * z, X + 4.5 * z, yy - flap * z); ctx.stroke();
      }
    }
  }
  birds(ctx, g, z, cx, cy, t, mode) {
    for (const f of g.ambient.birds) {
      for (let k = 0; k < f.n; k++) {
        const row = Math.ceil(k / 2) * (k % 2 ? 1 : -1), bx = f.x - f.vx * 0.12 * Math.abs(row) + f.vy * 0.1 * row, by = f.y - f.vy * 0.12 * Math.abs(row) - f.vx * 0.1 * row;
        const X = (bx - by) * 32 * z + cx, Y = (bx + by) * 16 * z + cy - (f.h + Math.sin(t + k) * 3) * z, fl = Math.sin(t * 11 + k * 1.7 + f.seed) * 3.2 * z;
        ctx.strokeStyle = mode === 2 ? '#aab' : '#2b2e36'; ctx.lineWidth = 1.2 * z; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(X - 5 * z, Y - fl); ctx.lineTo(X, Y); ctx.lineTo(X + 5 * z, Y - fl); ctx.stroke();
      }
    }
  }
  // 0.9.19: shadows of clouds drifting over the city: soft, irregular patches (they were flat ellipses and not drawn at all)
  clouds(ctx, g, z, cx, cy, t, mode) {
    if (mode === 2 || z < 0.3) return;
    const k = g.ambient.weather.k, a = (mode === 0 ? 0.3 : 0.2) * (0.55 + 0.9 * Math.min(1, k * 1.5 + (getSeason() === 2 ? 0.2 : 0)));
    let sp = this.cloudS; if (!sp) {
      sp = this.cloudS = document.createElement('canvas'); sp.width = 256; sp.height = 128; const x = sp.getContext('2d');
      for (const [px, py, r] of [[128, 64, 60], [86, 70, 40], [170, 58, 44], [120, 40, 34], [150, 86, 36], [66, 54, 28], [190, 76, 30]]) {
        const gr = x.createRadialGradient(px, py, 2, px, py, r); gr.addColorStop(0, 'rgba(14,28,50,.5)'); gr.addColorStop(0.6, 'rgba(14,28,50,.26)'); gr.addColorStop(1, 'rgba(14,28,50,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 128);
      }
    }
    ctx.globalAlpha = a;
    for (let i = 0; i < 7; i++) {
      const wx = (((i * 37 + t * 0.32) % (N + 60)) - 30), wy = (i * 29.7 + Math.sin(i * 1.7) * 9) % N, X = (wx - wy) * 32 * z + cx, Y = (wx + wy) * 16 * z + cy, r = (210 + i * 30) * z;
      if (X < -r || X > this.W + r || Y < -r || Y > this.H + r) continue;
      ctx.drawImage(sp, X - r, Y - r * 0.5, r * 2, r);
    }
    ctx.globalAlpha = 1;
  }
  neon(ctx, list, z, t) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const cols = ['255,79,163', '79,209,255', '255,210,79', '120,255,160'];
    for (const [X, Y, lv, x, y] of list) {
      const c = cols[(x * 3 + y) % 4], fl = 0.7 + 0.3 * Math.sin(t * 3.1 + x * 1.7 + y), hh = [20, 36, 60, 84][lv - 1] * z, r = (13 + lv * 4) * z;
      const gl = ctx.createRadialGradient(X + 8 * z, Y - hh * 0.4 + 8 * z, 0, X + 8 * z, Y - hh * 0.4 + 8 * z, r); gl.addColorStop(0, `rgba(${c},${0.42 * fl})`); gl.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = gl; ctx.fillRect(X + 8 * z - r, Y - hh * 0.4 + 8 * z - r, r * 2, r * 2);
    }
    ctx.restore();
  }
  weather(ctx, g, t, mode) {
    const wt = g.ambient.weather, k = wt.k, W = this.W, H = this.H;
    if (k > 0.01 && getSeason() === 2) {                // winter: snow falls instead of rain, slowly and drifting
      ctx.fillStyle = `rgba(200,210,226,${0.16 * k})`; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(255,255,255,${0.85 * Math.min(1, k * 1.3)})`;
      const n = Math.floor(this.rain.length * Math.min(1, k * 1.2));
      for (let i = 0; i < n; i++) { const d = this.rain[i], sz = 1 + d.v * 1.6, x = ((d.x * W + Math.sin(t * 0.9 + d.y * 12) * 14 + t * 9 * d.v) % (W + 20) + W + 20) % (W + 20) - 10, y = ((d.y + t * 0.07 * d.v) % 1) * H; ctx.fillRect(x, y, sz, sz); }
    } else if (k > 0.01) {
      ctx.fillStyle = `rgba(28,40,62,${0.24 * k})`; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = `rgba(196,214,238,${0.4 * k})`; ctx.lineWidth = 1; ctx.beginPath();
      const n = Math.floor(this.rain.length * Math.min(1, k * 1.2));
      for (let i = 0; i < n; i++) { const d = this.rain[i], x = ((d.x * W + t * 40 * d.v) % (W + 40)) - 10, y = ((d.y + t * 1.35 * d.v) % 1) * H; ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 13 * d.v); }
      ctx.stroke();
    }
    if (wt.flash > 0.02) { ctx.fillStyle = `rgba(235,240,255,${0.42 * wt.flash})`; ctx.fillRect(0, 0, W, H); }
  }
  vignette(ctx, mode) {
    const W = this.W, H = this.H, L = this.lightW(), a = 0.15 * L[0] + 0.28 * L[1] + 0.42 * L[2];
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,12,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  manhole(ctx, X, Y, z, mode) {
    const cx = X, cy = Y + 16 * z, d = mode === 2 ? 0.55 : 1;
    ctx.fillStyle = `rgba(${60 * d | 0},${66 * d | 0},${76 * d | 0},.95)`; ctx.beginPath(); ctx.ellipse(cx, cy, 4.2 * z, 2.1 * z, 0, 0, 6.3); ctx.fill();
    ctx.strokeStyle = `rgba(${160 * d | 0},${168 * d | 0},${180 * d | 0},.9)`; ctx.lineWidth = 0.8 * z; ctx.beginPath(); ctx.ellipse(cx, cy, 4.2 * z, 2.1 * z, 0, 0, 6.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 2.6 * z, cy); ctx.lineTo(cx + 2.6 * z, cy); ctx.moveTo(cx, cy - 1.2 * z); ctx.lineTo(cx, cy + 1.2 * z); ctx.stroke();
  }
  fire(ctx, f, X, Y, z, t, mode, hb) {
    const cx = X, cy = Y + 16 * z, n = 3 + Math.min(5, Math.floor(f.dmg / 4)), dim = mode === 2 ? 1 : 0.9;
    ctx.save();
    for (let k = 0; k < n; k++) {
      const h1 = ((Math.sin(f.ph * 7 + k * 12.9) * 43758.5) % 1 + 1) % 1, h2 = ((Math.sin(f.ph * 3 + k * 78.2) * 24634.6) % 1 + 1) % 1, h3 = ((Math.sin(f.ph * 5 + k * 31.7) * 9871.3) % 1 + 1) % 1;
      const x = cx + (h1 - 0.5) * 36 * z, y = cy + (h2 - 0.5) * 14 * z - h3 * hb * 0.75 * z, fl = Math.sin(t * 9 + f.ph + k * 1.7), w = (4.5 + h1 * 3) * z, hgt = (11 + h3 * 6 + fl * 3) * z;
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y - hgt * 0.4, 0, x, y - hgt * 0.4, hgt * 1.6); g.addColorStop(0, 'rgba(255,140,40,.35)'); g.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = g; ctx.fillRect(x - hgt * 1.6, y - hgt * 2, hgt * 3.2, hgt * 3.2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ff6a1a'; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 1.1, y - hgt * 0.6, x + fl * z, y - hgt); ctx.quadraticCurveTo(x + w * 1.1, y - hgt * 0.6, x + w, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffc93a'; ctx.beginPath(); ctx.moveTo(x - w * 0.55, y); ctx.quadraticCurveTo(x - w * 0.6, y - hgt * 0.45, x + fl * 0.5 * z, y - hgt * 0.72); ctx.quadraticCurveTo(x + w * 0.6, y - hgt * 0.45, x + w * 0.55, y); ctx.closePath(); ctx.fill();
    }
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.5 + k / 3 + f.ph) % 1;
      ctx.fillStyle = `rgba(40,40,46,${(1 - ph) * 0.42 * dim})`; ctx.beginPath(); ctx.arc(cx + ph * 12 * z + Math.sin(ph * 6 + k) * 3 * z, cy - hb * 0.8 * z - ph * 34 * z, (4 + ph * 9) * z, 0, 6.3); ctx.fill();
    }
    ctx.restore();
  }
  // ---------- bulldozing (0.9.2) ----------
  // A soft round puff of dust (or snow), cached per light.
  dustSprite(mode, snow) {
    const key = mode * 2 + (snow ? 1 : 0); this.dustC = this.dustC || []; if (this.dustC[key]) return this.dustC[key];
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const col = snow ? [222, 218, 210] : [198, 184, 162], d = mode === 2 ? 0.5 : mode === 1 ? 0.86 : 1, tw = mode === 1 ? [1.04, 0.9, 0.82] : [1, 1, 1];
    const rgb = col.map((v, k) => Math.min(255, Math.round(v * d * tw[k])));
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 31);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.45, `rgba(${rgb},.7)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (this.dustC[key] = c);
  }
  // One bulldozed thing, drawn in painter order at its front tile: until its turn it still stands; a building then shakes,
  // sinks and crumbles into a rubble pile while dust rolls out and drifts with the wind and bits fall; the pile clears
  // after a few seconds. Trees tip over, parks fade, roads and lots give a small puff (the ground itself fades in TileFx).
  demolition(ctx, e, z, lvl, sx, sy, mode, t, i) {
    const el = (this.fx.now - e.t0) / 1000, sp = e.sp ? mip(e.sp, lvl) : null;
    const AX = sx(e.tx, e.ty), AY = sy(e.tx, e.ty);
    const img = (a, dx = 0, dy = 0, hk = 1) => { if (!sp || a <= 0) return; const w0 = (sp.c.width / sp.S) * z, h0 = (sp.c.height / sp.S) * z; ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sp.c, AX - sp.ox * z + dx, AY - sp.oy * z + dy + h0 * (1 - hk), w0, h0 * hk); ctx.globalAlpha = 1; };
    if (el < 0) { if (e.type !== 'flat') img(1); return; }                  // waiting its turn along the drag
    const R = (k, n) => { const v = Math.sin((e.seed + 1) * 12.9898 + k * 78.233 + n * 37.719) * 43758.5453; return v - Math.floor(v); };
    const fw = e.fw || 1, fd = e.fd || 1, GX = sx(e.tx + fw / 2, e.ty + fd / 2), GY = sy(e.tx + fw / 2, e.ty + fd / 2);
    const big = e.big || 1, sb = Math.sqrt(big), snow = SFX.to === 2 && !SFX.active, wind = Math.sin(t * 0.07) * 0.5 + 0.7;
    if (e.type === 'bld') {
      // the rubble pile under it, building up as it falls and clearing at the end
      const ra = Math.min(1, Math.max(0, (el - 0.35) / 0.45)) * (el > 2.9 ? Math.max(0, 1 - (el - 2.9) / 1.1) : 1);
      if (ra > 0) for (let dy = 0; dy < fd; dy++) for (let dx = 0; dx < fw; dx++) this.rubble(ctx, e.seed * 9 + dy * 3 + dx, sx(e.tx + dx, e.ty + dy), sy(e.tx + dx, e.ty + dy), z, 6 * ra, mode);
      if (el < 1.15) {                                   // shake, then sink and crumble
        const q = Math.min(1, el / 1.05), s2 = q * q, jit = Math.sin(el * 58 + e.seed) * 1.4 * z * (1 - s2);
        img((1 - s2 * s2) * (q < 0.9 ? 1 : (1 - q) * 10), jit, 0, 1 - 0.78 * s2);
      }
      if (el < 1.1) {                                     // bits falling off
        const d = mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1, cols = ['#8b7d6b', '#6e6355', '#b0a08a', '#a05a3c', '#5b5248'];
        const h0 = sp ? (sp.oy - 16) * z * 0.8 : 30 * z * (e.lv || 1);
        for (let k = 0; k < Math.min(16, 6 + 3 * big); k++) {
          const st = R(k, 1) * 0.5, a = el - st; if (a < 0) continue;
          const x0 = GX + (R(k, 2) - 0.5) * 40 * z * sb, y0 = GY - R(k, 3) * h0, vx = (R(k, 4) - 0.5) * 30 * z;
          const yy = Math.min(GY + (R(k, 5) - 0.3) * 10 * z, y0 + 420 * z * a * a), xx = x0 + vx * a, sz = (1.2 + R(k, 6) * 2.2) * z;
          ctx.fillStyle = cols[k % 5]; ctx.globalAlpha = Math.max(0, 1 - Math.max(0, a - 0.6) / 0.4) * (0.4 + 0.6 * d);
          ctx.fillRect(xx - sz, yy - sz * 0.7, sz * 2, sz * 1.4); ctx.globalAlpha = 1;
        }
      }
    } else if (e.type === 'tree') {
      if (sp && el < 0.95) {                              // tips over and fades
        const q = Math.min(1, el / 0.8), dir = R(0, 7) > 0.5 ? 1 : -1, X = sx(e.tx, e.ty), Y = sy(e.tx, e.ty);
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - Math.max(0, el - 0.45) / 0.45); ctx.translate(X, Y + 16 * z); ctx.rotate(dir * 1.35 * q * q);
        ctx.drawImage(sp.c, -sp.ox * z, -sp.oy * z - 16 * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z); ctx.restore();
      }
    } else if (e.type === 'park') img(1 - el / 0.7);
    else if (el < 0.8) {                                  // a road, a lot or a line: a few chunks hop up
      const cols = ['#5b5d63', '#7a7c82', '#8b7d6b'];
      for (let k = 0; k < 5; k++) { const a = el - R(k, 1) * 0.2; if (a < 0) continue; const xx = GX + (R(k, 2) - 0.5) * 34 * z + (R(k, 4) - 0.5) * 20 * z * a, yy = GY + (R(k, 3) - 0.5) * 14 * z - (60 * a - 150 * a * a) * z, sz = (1 + R(k, 5) * 1.6) * z; ctx.fillStyle = cols[k % 3]; ctx.globalAlpha = Math.max(0, 1 - a / 0.7); ctx.fillRect(xx - sz, yy - sz * 0.6, sz * 2, sz * 1.2); }
      ctx.globalAlpha = 1;
    }
    // dust rolling out from the base, rising and drifting with the wind
    const ds = this.dustSprite(mode, snow || (SFX.active && SFX.to === 2) || SFX.to === 2), n = e.type === 'bld' ? Math.min(26, 9 + 5 * big) : e.type === 'flat' ? 4 : 6;
    // tall buildings throw up more dust, higher: the cloud follows the height of the picture that fell
    const tall = e.type === 'bld' ? Math.max(30, sp ? sp.oy - 16 : 26 + 14 * (e.lv || 2)) : 10, hk = e.type === 'bld' ? Math.min(2.2, Math.sqrt(tall / 40)) : 1;
    const nn = e.type === 'bld' ? Math.min(40, Math.round(n * hk)) : n;
    for (let k = 0; k < nn; k++) {
      // a few puffs start high up and roll down the falling building; the rest billow out from the base
      const high = e.type === 'bld' && k % 3 === 0, dl = high ? R(k, 8) * 0.6 : R(k, 8) * (e.type === 'bld' ? 0.45 : 0.15);
      const L = (e.type === 'bld' ? 2.4 + 0.5 * hk : 1.3) + R(k, 9) * 0.9, a = el - dl; if (a < 0 || a > L) continue;
      const p = a / L, out = 1 - (1 - p) * (1 - p), ang = R(k, 10) * Math.PI * 2;
      const rad = (e.type === 'bld' ? (12 + R(k, 11) * 12) * hk : 6 + R(k, 11) * 5) * z * (0.6 + 1.5 * p) * Math.sqrt(sb);
      const RR = (e.type === 'bld' ? 18 + 12 * sb + 6 * hk : 10) * z * (0.25 + out);
      const lift = high ? tall * (0.9 - 0.6 * Math.min(1, a / 1.1)) * (0.5 + 0.5 * R(k, 12)) : R(k, 12) * Math.min(tall, 60) * 0.6 * out;
      const xx = GX + Math.cos(ang) * RR + wind * a * 7 * z, yy = GY + Math.sin(ang) * RR * 0.5 - lift * z - 4 * z;
      ctx.globalAlpha = (e.type === 'bld' ? 0.72 : 0.5) * Math.pow(1 - p, 1.3) * Math.min(1, a / 0.12);
      ctx.drawImage(ds, xx - rad, yy - rad * 0.72, rad * 2, rad * 1.44);
    }
    ctx.globalAlpha = 1;
  }
  rubble(ctx, i, X, Y, z, left, mode) {
    const a = Math.min(1, left / 6), cx = X, cy = Y + 16 * z, d = mode === 2 ? 0.5 : 1;
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = `rgba(${90 * d | 0},${78 * d | 0},${66 * d | 0},.85)`; ctx.beginPath(); ctx.moveTo(cx, cy - 11 * z); ctx.lineTo(cx + 24 * z, cy); ctx.lineTo(cx, cy + 11 * z); ctx.lineTo(cx - 24 * z, cy); ctx.closePath(); ctx.fill();
    const cols = ['#8b7d6b', '#6e6355', '#b0a08a', '#a05a3c', '#5b5248'];
    for (let k = 0; k < 11; k++) {
      const h1 = ((Math.sin(i * 12.9 + k * 78.2) * 43758.5) % 1 + 1) % 1, h2 = ((Math.sin(i * 4.1 + k * 31.7) * 24634.6) % 1 + 1) % 1;
      const x = cx + (h1 - 0.5) * 38 * z, y = cy + (h2 - 0.5) * 16 * z, w = (2.5 + h1 * 4) * z, hh = (1.6 + h2 * 3.5) * z;
      ctx.fillStyle = cols[k % 5]; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x - w * 0.4, y - hh); ctx.lineTo(x + w, y - hh * 0.6); ctx.lineTo(x + w * 0.7, y + hh * 0.3); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#4a3f33'; ctx.lineWidth = 1.2 * z; for (let k = 0; k < 3; k++) { const x = cx + (k - 1) * 9 * z; ctx.beginPath(); ctx.moveTo(x, cy + 2 * z); ctx.lineTo(x + (k - 1) * 5 * z, cy - 8 * z); ctx.stroke(); }
    ctx.restore();
  }
  tornado(ctx, t0, z, cx, cy, t, mode) {
    const bx = (t0.x - t0.y) * 32 * z + cx, by = (t0.x + t0.y) * 16 * z + cy + 16 * z, H = 120 * z, d = mode === 2 ? 0.55 : 1;
    ctx.save();
    for (let k = 0; k <= 16; k++) {
      const u = k / 16, y = by - u * H, rx = (5 + 30 * u * u) * z + Math.sin(t * 3 + k) * 1.5 * z, ox = Math.sin(t * 1.3 + u * 3.2) * 10 * u * z;
      const sh = (80 + 40 * ((k + Math.floor(t * 10)) % 2)) * d | 0;
      ctx.fillStyle = `rgba(${sh},${sh + 4},${sh + 12},${0.62 - 0.12 * u})`; ctx.beginPath(); ctx.ellipse(bx + ox, y, rx, rx * 0.34, 0, 0, 6.3); ctx.fill();
    }
    for (let k = 0; k < 5; k++) { ctx.fillStyle = `rgba(${52 * d | 0},${56 * d | 0},${64 * d | 0},.88)`; ctx.beginPath(); ctx.ellipse(bx + Math.sin(t + k * 1.9) * 16 * z, by - H - 4 * z + k * 2 * z, (34 - k * 3) * z, (11 - k) * z, 0, 0, 6.3); ctx.fill(); }
    for (let k = 0; k < 20; k++) {
      const a = t * (3 + (k % 4)) + k * 1.3, u = ((k * 0.137 + t * 0.2) % 1), r = (7 + u * 28) * z, y = by - u * H * 0.9;
      ctx.fillStyle = k % 3 ? `rgba(${70 * d | 0},${58 * d | 0},${44 * d | 0},.95)` : `rgba(${150 * d | 0},${130 * d | 0},${100 * d | 0},.95)`;
      ctx.fillRect(bx + Math.cos(a) * r - z, y + Math.sin(a) * r * 0.34 - z, (2 + (k % 3)) * z, (1.4 + (k % 2)) * z);
    }
    ctx.fillStyle = 'rgba(190,170,140,.38)'; for (let k = 0; k < 5; k++) { const a = t * 2 + k * 1.26; ctx.beginPath(); ctx.ellipse(bx + Math.cos(a) * 22 * z, by + Math.sin(a) * 8 * z, 9 * z, 4 * z, 0, 0, 6.3); ctx.fill(); }
    ctx.restore();
  }
  ufo(ctx, u, z, cx, cy, t, mode) {
    const bx = (u.x - u.y) * 32 * z + cx, by = (u.x + u.y) * 16 * z + cy + 16 * z, sy = by - u.h * z, d = mode === 2 ? 0.7 : 1;
    ctx.save();
    if (u.beam) {
      const tx = (u.beam.i % N - (u.beam.i / N | 0)) * 32 * z + cx, ty = ((u.beam.i % N) + (u.beam.i / N | 0)) * 16 * z + cy + 16 * z, k = Math.min(1, u.beam.t / 1.3), fl = 0.5 + 0.5 * Math.sin(t * 24);
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(0, sy, 0, ty); g.addColorStop(0, `rgba(150,255,170,${0.5 + 0.2 * fl})`); g.addColorStop(1, `rgba(90,255,150,${0.16 + 0.3 * k})`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx - 9 * z, sy + 4 * z); ctx.lineTo(bx + 9 * z, sy + 4 * z); ctx.lineTo(tx + (14 + 6 * k) * z, ty + 4 * z); ctx.lineTo(tx - (14 + 6 * k) * z, ty + 4 * z); ctx.closePath(); ctx.fill();
      const gl = ctx.createRadialGradient(tx, ty, 0, tx, ty, (30 + 20 * k) * z); gl.addColorStop(0, `rgba(160,255,190,${0.35 + 0.4 * k})`); gl.addColorStop(1, 'rgba(160,255,190,0)'); ctx.fillStyle = gl; ctx.fillRect(tx - 60 * z, ty - 40 * z, 120 * z, 80 * z);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = `rgb(${96 * d | 0},${104 * d | 0},${118 * d | 0})`; ctx.beginPath(); ctx.ellipse(bx, sy + 3 * z, 22 * z, 7 * z, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = `rgb(${150 * d | 0},${160 * d | 0},${176 * d | 0})`; ctx.beginPath(); ctx.ellipse(bx, sy, 22 * z, 7 * z, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = `rgba(${120 * d | 0},${230 * d | 0},${255 * d | 0},.8)`; ctx.beginPath(); ctx.ellipse(bx, sy - 3 * z, 9 * z, 8 * z, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = `rgb(${190 * d | 0},${200 * d | 0},${215 * d | 0})`; ctx.beginPath(); ctx.ellipse(bx, sy - 1 * z, 22 * z, 6 * z, 0, 0, Math.PI); ctx.fill();
    for (let k = 0; k < 7; k++) { const a = u.spin * 3 + k * 0.9, lx = bx + Math.cos(a) * 17 * z, ly = sy + 1.5 * z + Math.sin(a) * 4.5 * z; if (Math.sin(a) < -0.2) continue; ctx.fillStyle = ['#ffd34d', '#ff6a6a', '#7dffa0', '#79c0ff'][k % 4]; ctx.beginPath(); ctx.arc(lx, ly, 1.6 * z, 0, 6.3); ctx.fill(); }
    ctx.globalCompositeOperation = 'lighter'; const g2 = ctx.createRadialGradient(bx, sy, 0, bx, sy, 36 * z); g2.addColorStop(0, 'rgba(140,255,200,.28)'); g2.addColorStop(1, 'rgba(140,255,200,0)'); ctx.fillStyle = g2; ctx.fillRect(bx - 40 * z, sy - 40 * z, 80 * z, 80 * z);
    ctx.restore();
  }
  // A power pole with its wires to the next poles, as a cached picture (0.8.7). As a picture it can be clipped on the CPU
  // like everything else the still view redraws in front of a passing car; drawn as lines, the wires near cars were
  // painted over by the buildings redrawn behind them and blinked out whenever the view came to rest.
  pole(ctx, w, x, y, X, Y, z, mode) {
    const links = (w.inb(x + 1, y) && w.wire[y * N + x + 1] === 1 ? 1 : 0) | (w.inb(x, y + 1) && w.wire[(y + 1) * N + x] === 1 ? 2 : 0);
    const sp = this.poleSprite(mode, links);
    ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z);
  }
  poleSprite(mode, links) {
    const key = mode * 4 + links, C = this.poleC || (this.poleC = {}); if (C[key]) return C[key];
    const S = 2, ox = 42, oy = 16, c = document.createElement('canvas'); c.width = 84 * S; c.height = 40 * S;
    const ctx = c.getContext('2d'); ctx.scale(S, S);
    const bx = ox, by = oy + 16, tx = bx, ty = by - 26;
    ctx.lineCap = 'round';
    ctx.strokeStyle = mode === 2 ? '#2a2118' : '#6b5844'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(tx - 6, ty + 2.5); ctx.lineTo(tx + 6, ty - 2.5); ctx.stroke();
    ctx.fillStyle = mode === 2 ? '#4a4f5a' : '#dfe3e8'; ctx.beginPath(); ctx.arc(tx - 6, ty + 2.5, 1.1, 0, 6.3); ctx.arc(tx + 6, ty - 2.5, 1.1, 0, 6.3); ctx.fill();
    ctx.strokeStyle = mode === 2 ? '#0e1016' : '#2b2e36'; ctx.lineWidth = 0.9;
    const link = (dx, dy) => {
      const ex = tx + dx * 32, ey = ty + dy * 16, mx = (tx + ex) / 2, my = (ty + ey) / 2 + 5;
      for (const o of [-1, 1]) { ctx.beginPath(); ctx.moveTo(tx + o * 5, ty - o * 2); ctx.quadraticCurveTo(mx + o * 5, my - o * 2, ex + o * 5, ey - o * 2); ctx.stroke(); }
    };
    if (links & 1) link(1, 1); if (links & 2) link(-1, 1);
    return (C[key] = { c, ox, oy, S });
  }
  truck(ctx, c, z, cx, cy, mode, now) { try { return this.truck0(ctx, c, z, cx, cy, mode, now); } catch (e) { this.softErr('truck', e); } }
  truck0(ctx, c, z, cx, cy, mode, now) {
    const np = this.bigPic('truck', { body: c.body || (c.fire ? '#cf3a2e' : '#3f8f5a'), cab: c.cab || '#f1f1ee', amb: !!c.amb, fire: !!c.fire }, c, mode);
    if (!np) return this.truckOld(ctx, c, z, cx, cy, mode, now);
    this.drawBig(ctx, np, c, z, cx, cy);
    const ux = c.ang !== undefined ? Math.cos(c.ang) : c.dx, uy = c.ang !== undefined ? Math.sin(c.ang) : c.dy;
    if ((c.fire && !c.quiet) || c.siren) { const p = [((c.px + ux * 0.16) - (c.py + uy * 0.16)) * 32 * z + cx, ((c.px + ux * 0.16) + (c.py + uy * 0.16)) * 16 * z + cy - 8 * z]; this.beacon(ctx, p[0], p[1], z, now); }
    if (mode === 2 || (mode === 1 && ctx.gpu)) this.headlights(ctx, c, z, cx, cy, mode, 0.32);
  }
  truckOld(ctx, c, z, cx, cy, mode, now) {
    const P = (x, y, h = 0) => [(x - y) * 32 * z + cx, (x + y) * 16 * z + cy - h * z];
    const d = mode === 2 ? 0.45 : mode === 1 ? 0.85 : 1;
    const sh = (hex, f) => { const h = parseInt(hex.slice(1), 16); return `rgb(${Math.min(255, ((h >> 16) & 255) * f * d) | 0},${Math.min(255, ((h >> 8) & 255) * f * d) | 0},${Math.min(255, (h & 255) * f * d) | 0})`; };
    const poly = (a, f) => { ctx.beginPath(); ctx.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) ctx.lineTo(a[i][0], a[i][1]); ctx.closePath(); ctx.fillStyle = f; ctx.fill(); };
    const boxAt = (px, py, l, wd, z0, z1, col, noTop) => {
      const horiz = c.dx !== 0, bw = horiz ? l : wd, bd = horiz ? wd : l, x = px - bw / 2, y = py - bd / 2;
      poly([P(x, y + bd, z0), P(x + bw, y + bd, z0), P(x + bw, y + bd, z1), P(x, y + bd, z1)], sh(col, 1));
      poly([P(x + bw, y, z0), P(x + bw, y + bd, z0), P(x + bw, y + bd, z1), P(x + bw, y, z1)], sh(col, 0.76));
      if (!noTop) poly([P(x, y, z1), P(x + bw, y, z1), P(x + bw, y + bd, z1), P(x, y + bd, z1)], sh(col, 1.1));
    };
    const fx = c.dx > 0 || c.dy > 0 ? 1 : -1;      // screen-order: draw the part behind first
    const parts = [[c.px - c.dx * 0.07, c.py - c.dy * 0.07, 0.3, 0.17, 1, 8, c.body || (c.fire ? '#cf3a2e' : '#3f8f5a')], [c.px + c.dx * 0.18, c.py + c.dy * 0.18, 0.14, 0.17, 1, 6, c.cab || '#f1f1ee']];
    const band = c.amb ? [c.px - c.dx * 0.07, c.py - c.dy * 0.07, 0.305, 0.175, 3.6, 5, '#d9312a'] : null;   // the ambulance's red band
    for (const q of (fx > 0 ? parts : parts.slice().reverse())) { boxAt(...q.slice(0, 4), q[4], q[5], q[6]); if (band && q === parts[0]) boxAt(...band.slice(0, 4), band[4], band[5], band[6], true); }
    if (c.crash) { const p = P(c.px, c.py, 6); if (Math.floor(now * 2.4) % 2) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g2 = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 8 * z); g2.addColorStop(0, 'rgba(255,170,40,.95)'); g2.addColorStop(1, 'rgba(255,170,40,0)'); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(p[0], p[1], 8 * z, 0, 6.3); ctx.fill(); ctx.restore(); } }   // 0.9.11: hazard lights
    if ((c.fire && !c.quiet) || c.siren) { const p = P(c.px + c.dx * 0.16, c.py + c.dy * 0.16, 8); this.beacon(ctx, p[0], p[1], z, now); }
    if (mode === 2 || (mode === 1 && ctx.gpu)) this.headlights(ctx, c, z, cx, cy, mode, 0.32);
  }
  // the share of buildings of this kind and level with their lights on after dark (litK from the daily rhythm)
  litOf(k, l) {
    const L = this.litK; if (!L) return this.litFrac;
    return k === T.RES ? L[0] : k === T.COM ? (l <= 1 ? L[1] : L[2]) : k === T.IND ? L[3] : this.litFrac;
  }
  // flashing red and blue lights (fire engines, ambulances, police on a call)
  beacon(ctx, X, Y, z, now) {
    const on = Math.floor(now * 6) % 2;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [o, col] of [[-3, on ? 'rgba(255,50,40,.9)' : 'rgba(255,50,40,.15)'], [3, on ? 'rgba(60,120,255,.15)' : 'rgba(60,120,255,.9)']]) { const g2 = ctx.createRadialGradient(X + o * z, Y, 0, X + o * z, Y, 9 * z); g2.addColorStop(0, col); g2.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g2; ctx.fillRect(X + o * z - 9 * z, Y - 9 * z, 18 * z, 18 * z); }
    ctx.restore();
  }
  blades(ctx, X, Y, z, t, mode) {
    const a0 = this.bladePh ?? t * 1.8, L = 25 * z;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = a0 + (i * 2 * Math.PI) / 3, ex = X + Math.cos(a) * L, ey = Y + Math.sin(a) * L * 0.9;
      ctx.strokeStyle = mode === 2 ? '#7b8296' : '#f4f6f8'; ctx.lineWidth = 2.6 * z; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.fillStyle = mode === 2 ? '#7b8296' : '#cfd4da'; ctx.beginPath(); ctx.arc(X, Y, 3 * z, 0, 6.3); ctx.fill();
  }
  badge(ctx, X, Y, z, type) {
    if (z < 0.6) return;
    this.badgeC = this.badgeC || {}; let c = this.badgeC[type];
    if (!c) { c = this.badgeC[type] = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.scale(2, 2); this.badgeShape(x, 16, 16, 1, type); }   // drawn once, then copied
    ctx.drawImage(c, X - 16 * z, Y - 16 * z, 32 * z, 32 * z);
  }
  badgeShape(ctx, X, Y, z, type) {
    const r = 8 * z;
    ctx.fillStyle = type === 'bolt' ? '#ef6f5e' : type === 'trash' ? '#a0703c' : type === 'closed' || type === 'empty' ? '#6b7280' : '#3d8bd9'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4 * z;
    ctx.beginPath(); ctx.arc(X, Y, r, 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath();
    if (type === 'bolt') { ctx.moveTo(X + 1.5 * z, Y - 5 * z); ctx.lineTo(X - 3 * z, Y + 1 * z); ctx.lineTo(X, Y + 1 * z); ctx.lineTo(X - 1.5 * z, Y + 5 * z); ctx.lineTo(X + 3 * z, Y - 1.2 * z); ctx.lineTo(X + 0.2 * z, Y - 1.2 * z); ctx.closePath(); }
    else if (type === 'closed') { ctx.rect(X - 4 * z, Y - 1 * z, 8 * z, 6 * z); ctx.fill(); ctx.beginPath(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6 * z; ctx.arc(X, Y - 1.5 * z, 2.6 * z, Math.PI, 0); ctx.stroke(); return; }
    else if (type === 'empty') {                         // a boarded-up window: two planks across a dark frame
      ctx.fillStyle = '#374151'; ctx.fillRect(X - 4.5 * z, Y - 4 * z, 9 * z, 8 * z); ctx.fillStyle = '#d6b37a';
      ctx.save(); ctx.translate(X, Y); ctx.rotate(0.45); ctx.fillRect(-6 * z, -1.2 * z, 12 * z, 2.4 * z); ctx.rotate(-0.9); ctx.fillRect(-6 * z, -1.2 * z, 12 * z, 2.4 * z); ctx.restore(); return;
    }
    else if (type === 'trash') { ctx.rect(X - 3 * z, Y - 2 * z, 6 * z, 7 * z); ctx.rect(X - 4 * z, Y - 4 * z, 8 * z, 1.6 * z); ctx.rect(X - 1.5 * z, Y - 5.6 * z, 3 * z, 1.4 * z); }
    else { ctx.moveTo(X, Y - 5 * z); ctx.quadraticCurveTo(X + 5 * z, Y + 1 * z, X, Y + 5 * z); ctx.quadraticCurveTo(X - 5 * z, Y + 1 * z, X, Y - 5 * z); }
    ctx.fill();
  }
  selection(ctx, s, z, cx, cy, t) {
    const P = (x, y) => [(x - y) * 32 * z + cx, (x + y) * 16 * z + cy];
    const a = P(s.x, s.y), b = P(s.x + s.w, s.y), c = P(s.x + s.w, s.y + s.d), d = P(s.x, s.y + s.d);
    ctx.save(); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
    ctx.fillStyle = 'rgba(242,184,75,.18)'; ctx.fill();
    ctx.setLineDash([6 * z, 4 * z]); ctx.lineDashOffset = -t * 18 * z; ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 2.2 * z; ctx.stroke(); ctx.restore();
  }
  highwaySign(ctx, X, Y, z, mode) {
    if (z < 0.4) return;
    const dim = mode === 2 ? 0.55 : mode === 1 ? 0.85 : 1, bx = X + 18 * z, by = Y + 16 * z;
    ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 1.6 * z;
    ctx.beginPath(); ctx.moveTo(bx - 9 * z, by); ctx.lineTo(bx - 9 * z, by - 30 * z); ctx.moveTo(bx + 9 * z, by); ctx.lineTo(bx + 9 * z, by - 30 * z); ctx.stroke();
    ctx.fillStyle = `rgb(${(31 * dim) | 0},${(122 * dim) | 0},${(74 * dim) | 0})`; ctx.fillRect(bx - 15 * z, by - 42 * z, 30 * z, 15 * z);
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 0.8 * z; ctx.strokeRect(bx - 13.5 * z, by - 40.5 * z, 27 * z, 12 * z);
    ctx.fillStyle = '#fff'; ctx.font = `600 ${6.5 * z}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('REGION', bx, by - 34.5 * z); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
  overlay(ctx, g, z, cx, cy) {
    const w = g.world, sim = g.sim, ov = g.overlay, W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,16,30,.4)'; ctx.fillRect(0, 0, W, H);
    let pr = ov === 'trips' ? sim.flowM.pr : null;        // only for the road that is selected, once it has been traced
    if (pr && (!g.sel || pr.tile !== g.sel.y * N + g.sel.x || pr.total <= 0)) pr = null;
    const ramp = (v, a) => `hsla(${Math.round(120 * Math.max(0, Math.min(1, v)))},78%,50%,${a})`, jamK = (g.rhy || rhythm(g)).jam;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = (x - y) * 32 * z + cx, Y = (x + y) * 16 * z + cy;
      if (X < -40 * z || X > W + 40 * z || Y < -34 * z || Y > H) continue;
      const i = y * N + x; let col = null;
      if (w.terrain[i] === TERRAIN.WATER) continue;
      switch (ov) {
        case 'trips': {                                    // one road's trips: blue where they start, orange where they go
          if (!pr) break;
          const d = ((y / DISTRICT) | 0) * DISTRICTS + ((x / DISTRICT) | 0), a = pr.from[d] / pr.total, b = pr.to[d] / pr.total;
          if (a > 0.01 && b > 0.01) col = `rgba(196,128,255,${0.2 + Math.min(0.6, Math.max(a, b) * 3)})`;
          else if (a > 0.01) col = `rgba(90,150,255,${0.2 + Math.min(0.6, a * 3)})`;
          else if (b > 0.01) col = `rgba(255,150,60,${0.2 + Math.min(0.6, b * 3)})`;
          break;
        }
        case 'value': col = ramp((sim.lv[i] - 25) / 65, 0.6); break;
        case 'commute': {
          const k = w.kind[i];
          if (k === T.ROAD) col = sim.roadComp[i] >= 0 && sim.hwRoadComp && sim.hwRoadComp.has(sim.roadComp[i]) ? 'rgba(120,170,255,.55)' : 'rgba(160,170,185,.5)';
          else if (k === T.RES || k === T.COM || k === T.IND) {
            const ok = sim.hwNet[i] && (k === T.RES ? sim.jobReach[i] : sim.workReach[i]);
            col = !sim.hwNet[i] ? 'rgba(160,170,185,.75)' : ok ? 'rgba(95,211,166,.72)' : 'rgba(239,111,94,.8)';
          }
          break;
        }
        case 'crime': col = ramp(1 - sim.crime[i] / 70, 0.6); break;
        case 'pollution': if (sim.poll[i] > 2) col = ramp(1 - sim.poll[i] / 60, 0.62); break;
        case 'police': if (sim.cov.police[i] > 0.02) col = `rgba(80,140,255,${0.2 + sim.cov.police[i] * 0.5})`; break;
        case 'fire': if (sim.cov.fire[i] > 0.02) col = `rgba(255,110,70,${0.2 + sim.cov.fire[i] * 0.5})`; break;
        case 'health': if (sim.cov.health[i] > 0.02) col = `rgba(255,120,170,${0.2 + sim.cov.health[i] * 0.5})`; break;
        case 'traffic': if (w.kind[i] === T.ROAD) col = ramp(1 - Math.min(1, sim.flowM.load[i] * jamK / 1.4), 0.75); break;   // as busy as the roads are at this hour (0.8.11)
        case 'transit': if (sim.cov.transit[i] > 0.02) col = `rgba(70,200,190,${0.2 + sim.cov.transit[i] * 0.5})`; break;
        case 'metro': {                                   // 0.8.12: where a metro is needed. Homes: red no jobs in reach, orange a long trip, green fine, blue by metro. Jobs: red no workers in reach
          const k2 = w.kind[i], l2 = k2 >= 2 && k2 <= 4 ? sim.lvl(i) : 0; if (!l2) break;
          if (k2 === T.RES) col = sim.metroRide[i] ? 'rgba(80,150,255,.7)' : !sim.jobReach[i] ? 'rgba(239,90,80,.75)' : sim.commute[i] > 13 ? 'rgba(245,165,60,.6)' : 'rgba(95,211,166,.45)';
          else col = !sim.workReach[i] ? 'rgba(239,90,80,.55)' : 'rgba(95,211,166,.25)';
          break;
        }
        case 'fun': if (sim.cov.fun[i] > 0.02) col = `rgba(190,120,255,${0.2 + sim.cov.fun[i] * 0.5})`; break;
        case 'waste': { const m = sim.wasteMap[i]; col = m === 3 ? 'rgba(95,211,166,.7)' : m === 2 ? 'rgba(239,111,94,.8)' : m === 1 ? 'rgba(176,132,76,.38)' : null; break; }
        case 'edu': if (sim.cov.edu[i] > 0.02) col = `rgba(240,200,70,${0.2 + sim.cov.edu[i] * 0.5})`; break;
        case 'power': { const m = sim.powerMap[i]; col = m === 1 ? 'rgba(95,211,166,.7)' : m === 2 ? 'rgba(239,111,94,.8)' : m === 3 && w.wire[i] ? 'rgba(242,184,75,.55)' : m === 4 ? 'rgba(160,170,185,.5)' : null; break; }
        case 'water': { const m = sim.waterMap[i]; col = m === 3 ? 'rgba(95,211,166,.7)' : m === 2 ? 'rgba(239,111,94,.8)' : m === 4 ? 'rgba(80,190,255,.45)' : m === 5 ? 'rgba(160,170,185,.45)' : null; break; }
      }
      if (!col) continue;
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + 32 * z, Y + 16 * z); ctx.lineTo(X, Y + 32 * z); ctx.lineTo(X - 32 * z, Y + 16 * z); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    }
    if (ov === 'water') {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x; if (!w.pipe[i]) continue;
        const X = (x - y) * 32 * z + cx, Y = (x + y) * 16 * z + cy + 16 * z;
        if (X < -40 * z || X > W + 40 * z || Y < -34 * z || Y > H + 40 * z) continue;
        const live = sim.waterMap[i] === 4 || sim.waterMap[i] === 3; ctx.strokeStyle = live ? '#5cc8ff' : '#8a93a3'; ctx.lineWidth = 2.6 * z;
        ctx.beginPath();
        if (x + 1 < N && w.pipe[i + 1]) { ctx.moveTo(X, Y); ctx.lineTo(X + 32 * z, Y + 16 * z); }
        if (y + 1 < N && w.pipe[i + N]) { ctx.moveTo(X, Y); ctx.lineTo(X - 32 * z, Y + 16 * z); }
        ctx.stroke(); ctx.fillStyle = live ? '#5cc8ff' : '#8a93a3'; ctx.beginPath(); ctx.arc(X, Y, 3 * z, 0, 6.3); ctx.fill();
      }
    }
    if (ov === 'power') {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, wv = w.wire[i]; if (!wv) continue;
        const X = (x - y) * 32 * z + cx, Y = (x + y) * 16 * z + cy + 16 * z;
        if (X < -40 * z || X > W + 40 * z || Y < -34 * z || Y > H + 40 * z) continue;
        const live = sim.lineLive ? sim.lineLive[i] === 1 : sim.powerMap[i] === 3; ctx.strokeStyle = live ? '#ffd166' : '#8a93a3'; ctx.lineWidth = 2 * z; ctx.setLineDash(wv === 2 ? [4 * z, 3 * z] : []);
        ctx.beginPath();
        if (x + 1 < N && w.wire[i + 1]) { ctx.moveTo(X, Y); ctx.lineTo(X + 32 * z, Y + 16 * z); }
        if (y + 1 < N && w.wire[i + N]) { ctx.moveTo(X, Y); ctx.lineTo(X - 32 * z, Y + 16 * z); }
        ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = live ? '#ffd166' : '#8a93a3'; ctx.beginPath(); ctx.arc(X, Y, (wv === 2 ? 2.2 : 3) * z, 0, 6.3); ctx.fill();
      }
    }
    if (ov === 'roads') this.roadMap(ctx, g, z, cx, cy);
    if (ov === 'metro') this.metroMap(ctx, g, z, cx, cy);
  }
  // 0.9.10: Roads view, switched on by the Road and Avenue tools: every street, avenue and highway drawn on top of the
  // buildings, so a road hidden behind a tall building can still be aimed at. White streets, gold avenues, blue highway.
  roadMap(ctx, g, z, cx, cy) {
    const w = g.world, W = this.W, H = this.H, zp = Math.max(z, 0.6);
    const lv = (i) => (w.hw[i] ? 2 : w.level[i] === 1 ? 1 : 0);                        // 0 street, 1 avenue, 2 highway
    const COL = ['#f4f6f8', '#f2b84b', '#5cc8ff'], WID = [3.4, 6, 6];
    const pos = (x, y) => [(x - y) * 32 * z + cx, (x + y) * 16 * z + cy + 16 * z];
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {                                                       // dark edge first, then the colour, so lines stay readable on any roof
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x; if (w.kind[i] !== T.ROAD) continue;
        const [X, Y] = pos(x, y); if (X < -40 * z || X > W + 40 * z || Y < -40 * z || Y > H + 40 * z) continue;
        const a = lv(i); let any = false;
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
          const xx = x + dx, yy = y + dy; if (xx >= N || yy >= N) continue;
          const q = yy * N + xx; if (w.kind[q] !== T.ROAD) continue; any = true;
          const c = Math.max(a, lv(q)), [X2, Y2] = pos(xx, yy);
          ctx.strokeStyle = pass ? COL[c] : 'rgba(8,14,26,.85)'; ctx.lineWidth = (WID[c] + (pass ? 0 : 2.4)) * zp;
          ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X2, Y2); ctx.stroke();
        }
        if (!any || pass) { ctx.fillStyle = pass ? COL[a] : 'rgba(8,14,26,.85)'; ctx.beginPath(); ctx.arc(X, Y, (WID[a] * 0.5 + (pass ? 0 : 1.2)) * zp, 0, 6.3); ctx.fill(); }
      }
    }
  }
  // Views → Metro (0.8.12): arrows from homes with no jobs in reach to the jobs they could go to, the tunnels in the colour
  // of their network, the stations with their names, and the area each serves.
  metroMap(ctx, g, z, cx, cy) {
    const sim = g.sim, net = sim.metroNet, S = (x, y) => [(x - y) * 32 * z + cx, (x + y) * 16 * z + cy], zp = Math.max(z, 0.7);   // lines and stations stay readable far out
    for (const a of sim.metroArrows || []) {
      const [x0, y0] = S(a.fx + 0.5, a.fy + 0.5), [x1, y1] = S(a.tx + 0.5, a.ty + 0.5), wd = Math.max(2, Math.min(9, a.n / 60)) * zp, ang = Math.atan2(y1 - y0, x1 - x0);
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = wd; ctx.setLineDash([10 * zp, 7 * zp]); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(ang) * 10 * zp, y1 - Math.sin(ang) * 10 * zp); ctx.stroke(); ctx.setLineDash([]);
      const hl = 10 * zp + wd; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - Math.cos(ang - 0.45) * hl, y1 - Math.sin(ang - 0.45) * hl); ctx.lineTo(x1 - Math.cos(ang + 0.45) * hl, y1 - Math.sin(ang + 0.45) * hl); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(x0, y0, wd * 0.9, 0, 6.3); ctx.fill();
    }
    if (!net) return;
    const col = (st) => (st.links.length ? LINE_COLS[st.comp % LINE_COLS.length] : '#9aa3ad');
    for (const s of net.st) {                                  // walking catchment
      const [X, Y] = S(s.cx, s.cy); ctx.strokeStyle = col(s); ctx.globalAlpha = 0.5; ctx.lineWidth = 1.4 * zp; ctx.setLineDash([5 * zp, 5 * zp]);
      ctx.beginPath(); ctx.ellipse(X, Y, 45.25 * WALK_R * z, 22.6 * WALK_R * z, 0, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    for (const e of net.edges) {
      const A = net.by.get(e.a), B = net.by.get(e.b), [x0, y0] = S(A.cx, A.cy), [x1, y1] = S(B.cx, B.cy), on = A.on && B.on;
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(10,14,22,.85)'; ctx.lineWidth = 8 * zp; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = on ? col(A) : '#8a93a3'; ctx.lineWidth = 5 * zp; ctx.setLineDash(on ? [] : [6 * zp, 5 * zp]); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.textAlign = 'center'; ctx.font = `600 ${Math.max(9, Math.round(11 * Math.min(1.4, z)))}px system-ui, sans-serif`;
    for (const s of net.st) {
      const [X, Y] = S(s.cx, s.cy), big = s.links.length >= 3, r = (big ? 9 : 6.5) * zp;
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(X, Y, r, 0, 6.3); ctx.fill();
      ctx.strokeStyle = col(s); ctx.lineWidth = (big ? 3.2 : 2.6) * zp; ctx.stroke();
      if (big) { ctx.strokeStyle = 'rgba(10,14,22,.85)'; ctx.lineWidth = 1.2 * zp; ctx.beginPath(); ctx.arc(X, Y, r * 0.45, 0, 6.3); ctx.stroke(); }
      if (!s.on) { ctx.strokeStyle = '#ef6f5e'; ctx.lineWidth = 2 * zp; ctx.beginPath(); ctx.moveTo(X - r * 0.5, Y - r * 0.5); ctx.lineTo(X + r * 0.5, Y + r * 0.5); ctx.stroke(); }
      const ty = Y - r - 6 * zp, tw = ctx.measureText(s.name).width + 10;
      ctx.fillStyle = 'rgba(10,14,22,.78)'; ctx.fillRect(X - tw / 2, ty - 12, tw, 16); ctx.fillStyle = '#ffffff'; ctx.fillText(s.name, X, ty);
    }
    if (g.tool === 'tunnel' && g.tunnelFrom >= 0) {             // the station a new tunnel starts from
      const x = g.tunnelFrom % N, y = (g.tunnelFrom / N) | 0, [X, Y] = S(x + 0.5, y + 0.5), p = 1 + 0.25 * Math.sin(performance.now() / 160);
      ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 3 * z; ctx.beginPath(); ctx.arc(X, Y, 13 * z * p, 0, 6.3); ctx.stroke();
    }
  }
  drawSlab(ctx, z, cx, cy, mode) {
    const P = (x, y, h = 0) => [(x - y) * 32 * z + cx, (x + y) * 16 * z + cy - h * z];
    const tn = (c) => (mode === 2 ? '#0b1630' : c);
    const quad = (a, f) => { ctx.beginPath(); ctx.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) ctx.lineTo(a[i][0], a[i][1]); ctx.closePath(); ctx.fillStyle = f; ctx.fill(); };
    const dim = mode === 2 ? 0.35 : mode === 1 ? 0.8 : 1;
    const col = (r, g, b) => `rgb(${(r * dim) | 0},${(g * dim) | 0},${(b * dim) | 0})`;
    quad([P(0, N), P(N, N), P(N, N, -3), P(0, N, -3)], col(94, 157, 72));
    quad([P(N, 0), P(N, N), P(N, N, -3), P(N, 0, -3)], col(77, 134, 57));
    quad([P(0, N, -3), P(N, N, -3), P(N, N, -18), P(0, N, -18)], col(139, 107, 75));
    quad([P(N, 0, -3), P(N, N, -3), P(N, N, -18), P(N, 0, -18)], col(108, 81, 57));
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; ctx.beginPath();
    let a = P(0, N, -10), b = P(N, N, -10); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    a = P(N, 0, -10); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  // ---------- water and ground ----------
  // For each water tile: which sides touch land (bit 1 = north-east, 2 = south-east, 4 = south-west, 8 = north-west),
  // and every tile's distance from land, which sets the water color. Terrain doesn't change once a city exists.
  shoreMask(w) {
    const m = this.shore = new Uint8Array(N * N), d = this.dist = new Float32Array(N * N), R2 = Math.SQRT2;
    const land = (xx, yy) => xx >= 0 && yy >= 0 && xx < N && yy < N && w.terrain[yy * N + xx] !== TERRAIN.WATER;
    for (let i = 0; i < N * N; i++) d[i] = w.terrain[i] === TERRAIN.WATER ? 1e9 : 0;
    const relax = (i, xx, yy, c) => { if (xx >= 0 && yy >= 0 && xx < N && yy < N) { const v = d[yy * N + xx] + c; if (v < d[i]) d[i] = v; } };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (d[i]) { relax(i, x - 1, y, 1); relax(i, x, y - 1, 1); relax(i, x - 1, y - 1, R2); relax(i, x + 1, y - 1, R2); } }
    for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) { const i = y * N + x; if (d[i]) { relax(i, x + 1, y, 1); relax(i, x, y + 1, 1); relax(i, x + 1, y + 1, R2); relax(i, x - 1, y + 1, R2); } }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x; d[i] = Math.min(20, d[i]);
      m[i] = w.terrain[i] !== TERRAIN.WATER ? 0 : (land(x, y - 1) ? 1 : 0) | (land(x + 1, y) ? 2 : 0) | (land(x, y + 1) ? 4 : 0) | (land(x - 1, y) ? 8 : 0);
    }
    // bounding boxes of each body of water, so the water layers only cover where there is water
    const seen = new Uint8Array(N * N), regions = [], stack = [];
    for (let i0 = 0; i0 < N * N; i0++) {
      if (seen[i0] || w.terrain[i0] !== TERRAIN.WATER) continue;
      let x0 = N, y0 = N, x1 = 0, y1 = 0; seen[i0] = 1; stack.push(i0);
      while (stack.length) {
        const i = stack.pop(), x = i % N, y = (i / N) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, y > 0 ? i - N : -1, y < N - 1 ? i + N : -1]) if (q >= 0 && !seen[q] && w.terrain[q] === TERRAIN.WATER) { seen[q] = 1; stack.push(q); }
      }
      regions.push([x0, y0, x1 + 1, y1 + 1]);
    }
    for (let merged = true; merged;) {                     // join boxes that overlap, so nothing is drawn twice
      merged = false;
      for (let i = 0; i < regions.length && !merged; i++) for (let j = i + 1; j < regions.length; j++) {
        const A = regions[i], B = regions[j];
        if (A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3]) { regions[i] = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])]; regions.splice(j, 1); merged = true; break; }
      }
    }
    this.waterRegions = regions;
    this.shoreFor = w; this.wtex = []; this.wJob = null; this.gFor = null;
  }
  // The whole sea as one smooth image in tile space: color follows distance from the shore, with soft variation,
  // so it reads as one body of water instead of a grid of tiles. Made once per lighting mode.
  // Built a slice at a time over a few frames (all at once only when there is nothing to show yet).
  waterTex(mode) {
    if (this.wtex[mode]) return this.wtex[mode];
    const prev = this.wtex.find(Boolean);
    if (!this.wJob || this.wJob.mode !== mode) this.wJob = this.waterJob(mode);
    const job = this.wJob, S = N * WQ, rows = prev ? 96 : S;
    job.run(Math.min(S, job.v + rows));
    if (job.v < S) return prev;
    this.wJob = null;
    return (this.wtex[mode] = job.done());
  }
  waterJob(mode) {
    const S = N * WQ, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), img = x.createImageData(S, S), px = img.data, D = this.dist;
    const stops = WATER_RAMP.map(([at, h]) => { const v = parseInt(tint(h, mode).slice(1), 16); return [at, (v >> 16) & 255, (v >> 8) & 255, v & 255]; });
    const lattice = (step, seed) => { const n = Math.ceil((N + 2) / step) + 2, a = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = hash(i, j, seed); return { a, n, step }; };
    const noise = (L, fx, fy) => {
      const gx = (fx + 1) / L.step, gy = (fy + 1) / L.step, ix = Math.floor(gx), iy = Math.floor(gy), tx = gx - ix, ty = gy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), a = L.a, i0 = iy * L.n + ix, i1 = i0 + L.n;
      const top = a[i0] + (a[i0 + 1] - a[i0]) * sx, bot = a[i1] + (a[i1 + 1] - a[i1]) * sx;
      return top + (bot - top) * sy;
    };
    const L1 = lattice(3.2, 41), L2 = lattice(0.9, 43);
    const dAt = (xx, yy) => D[(yy < 0 ? 0 : yy >= N ? N - 1 : yy) * N + (xx < 0 ? 0 : xx >= N ? N - 1 : xx)];
    const job = { mode, v: 0 };
    job.done = () => { x.putImageData(img, 0, 0); c._solo = true; return c; };
    job.run = (vEnd) => {
    let o = job.v * S * 4;
    for (let v = job.v; v < vEnd; v++) {
      const fy = (v + 0.5) / WQ - 0.5, iy = Math.floor(fy), ty = fy - iy;
      for (let u = 0; u < S; u++, o += 4) {
        const fx = (u + 0.5) / WQ - 0.5, ix = Math.floor(fx), tx = fx - ix;
        const a0 = dAt(ix, iy), a1 = dAt(ix + 1, iy), b0 = dAt(ix, iy + 1), b1 = dAt(ix + 1, iy + 1);
        const top = a0 + (a1 - a0) * tx, bot = b0 + (b1 - b0) * tx;
        const n1 = noise(L1, fx, fy), n2 = noise(L2, fx, fy);
        let dep = top + (bot - top) * ty; dep += (n1 - 0.5) * 1.4 * Math.min(1, dep * 0.5);
        let k = 1; while (k < stops.length - 1 && dep > stops[k][0]) k++;
        const s0 = stops[k - 1], s1 = stops[k], f = Math.max(0, Math.min(1, (dep - s0[0]) / (s1[0] - s0[0])));
        const br = 1 + (n1 - 0.5) * 0.07 + (n2 - 0.5) * 0.05;
        px[o] = (s0[1] + (s1[1] - s0[1]) * f) * br; px[o + 1] = (s0[2] + (s1[2] - s0[2]) * f) * br; px[o + 2] = (s0[3] + (s1[3] - s0[3]) * f) * br; px[o + 3] = 255;
      }
    }
    job.v = vEnd;
    };
    return job;
  }
  // Ripple lines and sun glints scattered at random, repeated as a pattern. Lines run along the screen's horizontal.
  shimmer(ctx) {
    if (this.shim) return this.shim;
    const PS = 6 * SQ, c = document.createElement('canvas'); c.width = c.height = PS;
    const x = c.getContext('2d'), wrap = [[0, 0], [PS, 0], [-PS, 0], [0, PS], [0, -PS], [PS, PS], [-PS, -PS], [PS, -PS], [-PS, PS]];
    x.lineCap = 'round';
    for (let n = 0; n < 34; n++) {
      const px = hash(n, 1, 61) * PS, py = hash(n, 2, 61) * PS, L = 5 + hash(n, 3, 61) * 4;
      x.strokeStyle = `rgba(218,242,255,${0.35 + hash(n, 4, 61) * 0.45})`; x.lineWidth = 1.3 + hash(n, 5, 61) * 0.6;
      for (const [dx, dy] of wrap) { x.beginPath(); x.moveTo(px + dx - L / 2, py + dy + L / 2); x.lineTo(px + dx + L / 2, py + dy - L / 2); x.stroke(); }
    }
    x.fillStyle = 'rgba(255,255,255,.85)';
    for (let n = 0; n < 9; n++) { const px = hash(n, 6, 61) * PS, py = hash(n, 7, 61) * PS; for (const [dx, dy] of wrap) x.fillRect(px + dx, py + dy, 2.2, 2.2); }
    this.shimPS = PS;
    return (this.shim = ctx.createPattern(c, 'repeat'));
  }
  drawWater(ctx, w, z, cx, cy, t, mode) {
    // the part of the map on screen, in tile coordinates
    const W = this.W, H = this.H, inv = (X, Y) => { const u = (X - cx) / (32 * z), v = (Y - cy) / (16 * z); return [(u + v) / 2, (v - u) / 2]; };
    const cs = [inv(0, 0), inv(W, 0), inv(0, H), inv(W, H)];
    const vx0 = Math.max(0, Math.floor(Math.min(...cs.map((c) => c[0]))) - 1), vx1 = Math.min(N, Math.ceil(Math.max(...cs.map((c) => c[0]))) + 1);
    const vy0 = Math.max(0, Math.floor(Math.min(...cs.map((c) => c[1]))) - 1), vy1 = Math.min(N, Math.ceil(Math.max(...cs.map((c) => c[1]))) + 1);
    const rects = [];
    for (const [x0, y0, x1, y1] of this.waterRegions) { const a0 = Math.max(x0, vx0), b0 = Math.max(y0, vy0), a1 = Math.min(x1, vx1), b1 = Math.min(y1, vy1); if (a1 > a0 && b1 > b0) rects.push([a0, b0, a1 - a0, b1 - b0]); }
    if (!rects.length) return;
    const d = this.dpr, tex = this.waterTex(mode), day = mode === 0 ? 1 : mode === 1 ? 0.8 : 0.42;
    ctx.save(); ctx.imageSmoothingEnabled = true;
    ctx.setTransform(d * 32 * z, d * 16 * z, -d * 32 * z, d * 16 * z, d * cx, d * cy);     // one unit = one tile
    if (ctx.gpu) {                                            // GPU: waves and twinkling glints are drawn by the water shader
      const mixT = (T) => { if (!this.morph || !this.mw) return T[mode]; const r = [0, 0, 0, 0]; for (let k = 0; k < 3; k++) for (let n = 0; n < 4; n++) r[n] += T[k][n] * this.mw[k]; return r; };     // 0.9.18: the water's sun and sky follow the continuous light
      const sun = mixT(SUN);
      ctx.setLight(t, sun[0], sun[1], sun[2], z * d >= 0.45 ? sun[3] : 0, N, mixT(SKY));
      ctx.fx = 16;
      for (const [x, y, rw, rh] of rects) ctx.drawImage(tex, x * WQ, y * WQ, rw * WQ, rh * WQ, x, y, rw, rh);
      ctx.fx = 0; ctx.restore(); return;
    }
    for (const [x, y, rw, rh] of rects) ctx.drawImage(tex, x * WQ, y * WQ, rw * WQ, rh * WQ, x, y, rw, rh);
    if (z * d >= 0.45) {                                     // ripples are too small to see when zoomed far out
      // two layers of a ripple pattern drifting at different speeds and sizes, so they never line up with the tiles
      const PS = (this.shimmer(ctx), this.shimPS) / SQ, k = 1.45;
      ctx.setTransform(d * 32 * z / SQ, d * 16 * z / SQ, -d * 32 * z / SQ, d * 16 * z / SQ, d * cx, d * cy);
      ctx.scale(SQ, SQ);                                     // keep working in tiles; the pattern itself is in texels
      ctx.fillStyle = this.shim;
      const layer = (sc, ox, oy, alpha) => {
        ctx.save(); ctx.globalAlpha = alpha; ctx.scale(sc / SQ, sc / SQ); ctx.translate(ox * SQ, oy * SQ);
        for (const [x, y, rw, rh] of rects) ctx.fillRect((x / sc - ox) * SQ, (y / sc - oy) * SQ, (rw / sc) * SQ, (rh / sc) * SQ);
        ctx.restore();
      };
      layer(1, (t * 0.16) % PS, (t * 0.035) % PS, (0.6 + 0.25 * Math.sin(t * 0.8)) * day);
      if (!this.game.fast) layer(k, (t * 0.07 / k + PS * 0.37) % PS, (t * 0.09 / k + PS * 0.61) % PS, (0.42 + 0.2 * Math.cos(t * 0.6)) * day);   // Smooth keeps one layer
    }
    ctx.restore();
  }
  // Soft shoreline foam for one combination of land edges, kept inside the water tile.
  foamSprite(mask) {
    if (this.foam[mask]) return this.foam[mask];
    const c = document.createElement('canvas'); c.width = 136; c.height = 72;
    const x = c.getContext('2d'); x.scale(2, 2); x.translate(34, 2); x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(0, 0); x.lineTo(32, 16); x.lineTo(0, 32); x.lineTo(-32, 16); x.closePath(); x.clip();
    const E = [[[0, 0], [32, 16]], [[32, 16], [0, 32]], [[0, 32], [-32, 16]], [[-32, 16], [0, 0]]];
    const edges = (f) => { x.beginPath(); E.forEach(([a, b], j) => { if (!(mask & (1 << j))) return; x.moveTo(a[0] * (1 - f), a[1] + (16 - a[1]) * f); x.lineTo(b[0] * (1 - f), b[1] + (16 - b[1]) * f); }); };
    edges(0); x.strokeStyle = 'rgba(235,250,255,.22)'; x.lineWidth = 9; x.stroke();      // shallow, bright water along the shore
    edges(0); x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 2.2; x.stroke();      // the wash line
    edges(0.16); x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 1; x.stroke();    // a second, fainter wave
    return (this.foam[mask] = c);
  }
  // One ground tile: land, road or empty lot, or the foam on a water tile (the water itself is drawn separately).
  groundTile(ctx, w, x, y, X, Y, z, mode, lvl) {
    const i = y * N + x, k = w.kind[i], ter = w.terrain[i];
    this.gS2 = null;                                   // 0.9.2: what this tile's ground is (gK) and its pictures, for TileFx
    if (ter === TERRAIN.WATER) {
      const m = this.shore[i]; this.gK = k === T.ROAD ? 4 : 3; this.gS1 = null;
      if (m) { ctx.globalAlpha = FOAM_A[mode]; ctx.drawImage(this.foamSprite(m), X - 34 * z, Y - 2 * z, 68 * z, 36 * z); ctx.globalAlpha = 1; }
      if (k === T.ROAD) this.bridgeTile(ctx, w, x, y, X, Y, z, mode, lvl);
      return;
    }
    const se = SFX.active ? tileSeason(i, 0, this.fx.pq) : SFX.to; if (SFX.active) useSeason(se);   // its own season while the season changes
    const road = k === T.ROAD, mask = road ? w.roadMask(x, y) : 0, tiled = ter === TERRAIN.GRASS ? tilePack.grass : tilePack.sand;
    const tv = tiled ? (x & 3) | ((y & 3) << 2) : ter === TERRAIN.GRASS ? ((x * 7 + y * 13) % 4) : ((x + y) % 2);   // 0.9.5: rendered ground repeats every 4 x 4 tiles
    const base = road ? roadSprite(mask, mode, w.level[i] === 1) : terrainSprite(ter, tv, mode, w.tone[i]);
    this.gK = road ? 1 | (mask << 2) | ((w.level[i] === 1 ? 1 : 0) << 6) | (se << 12) : 2 | (ter << 2) | (tv << 4) | ((w.tone[i] & 15) << 8) | (se << 12); this.gS1 = base;
    const spr = mip(base, lvl);
    ctx.drawImage(spr.c, X - 32 * z - 0.3, Y - 0.3, 64 * z + 0.6, 32 * z + 0.6);
    if (k !== T.ROAD && (ter === TERRAIN.GRASS || ter === TERRAIN.SAND)) {       // soft edges where grass meets sand, instead of a hard tile line
      for (let s2 = 0; s2 < 4; s2++) {
        const nx = x + D4R[s2][0], ny = y + D4R[s2][1]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const q = ny * N + nx, nt = w.terrain[q]; if (w.kind[q] === T.ROAD || nt === ter || nt === TERRAIN.WATER) continue;
        ctx.drawImage(this.edgeSprite(nt, s2, mode, getSeason()), X - 32 * z, Y, 64 * z, 32 * z);
      }
    }
    if ((k === T.RES || k === T.COM || k === T.IND) && !w.level[i]) { const zb = zoneSprite(k, mode), zs = mip(zb, lvl); ctx.drawImage(zs.c, X - 32 * z, Y, 64 * z, 32 * z); this.gS2 = zb; this.gK |= (k << 15) | (1 << 18); }
  }
  // A road over water: the structure underneath, the road deck, then the railings.
  bridgeTile(ctx, w, x, y, X, Y, z, mode, lvl) {
    const axis = w.isRoad(x - 1, y) || w.isRoad(x + 1, y) ? 0 : 1;
    const endN = axis === 0 ? !w.isRoad(x + 1, y) : !w.isRoad(x, y + 1), endF = axis === 0 ? !w.isRoad(x - 1, y) : !w.isRoad(x, y - 1);
    const img = (sp, ox, oy) => ctx.drawImage(sp.c, X - ox * z, Y - oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z);
    img(mip(bridgeUnder(axis, (x + y) % 2 === 0 ? 1 : 0, endN ? 1 : 0, mode), lvl), 55, 0);
    const deck = mip(roadSprite(w.roadMask(x, y), mode), lvl);
    ctx.drawImage(deck.c, X - 32 * z - 0.3, Y - 0.3, 64 * z + 0.6, 32 * z + 0.6);
    img(mip(bridgeTop(axis, endN, endF, mode), lvl), 32, 5);
  }
  // Zoomed out, the ground is drawn from one cached image kept in tile space (a square per tile) and skewed into place.
  // Only tiles whose road, zone or lot changed are redrawn into it.
  // Returns true when the cache can be drawn. A full redraw (new city, or a change of day, dusk or night)
  // is spread over several frames so it never freezes the game: meanwhile the old picture, or the
  // tile-by-tile ground on the first build, is shown instead.
  updateGround(w, mode) {
    const S = N * GP, ROWS = 6;
    if (!this.gc) { this.gc = document.createElement('canvas'); this.gc.width = this.gc.height = S; this.gcx = this.gc.getContext('2d'); this.gkey = new Uint8Array(N * N); }
    const key = this.gkey, x = this.gcx;
    const kOf = (i) => { const k = w.kind[i]; return 1 + k * 2 + ((k === T.RES || k === T.COM || k === T.IND) && !w.level[i] ? 1 : 0) + (k === T.ROAD && w.level[i] ? 40 : 0) + (SFX.active ? tileSeason(i, 0) : SFX.to) * 64; };   // avenues redraw too; 0.9.2: and each tile's season, so a change of season spreads tile by tile
    const season = SFX.epoch;
    if (!this.gJob && (this.gFor !== w || this.gMode !== mode || this.gSeason !== season)) this.gJob = { w, mode, season, row: 0, fresh: this.gFor !== w };
    const job = this.gJob;
    if (job) {
      if (job.w !== w) { this.gJob = null; this.gFor = null; return false; }   // a new city replaced the one being drawn
      const r0 = job.row, r1 = Math.min(N, r0 + ROWS);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
      x.beginPath(); x.rect(0, r0 * GP, S, (r1 - r0) * GP); x.clip(); x.clearRect(0, r0 * GP, S, (r1 - r0) * GP);
      x.setTransform(GP / 64, -GP / 64, GP / 32, GP / 32, 0, 0);
      for (let yy = Math.max(0, r0 - 1); yy <= Math.min(N - 1, r1); yy++) for (let xx = 0; xx < N; xx++) this.groundTile(x, w, xx, yy, (xx - yy) * 32, (xx + yy) * 16, 1, job.mode, 1);
      x.restore(); touched(this.gc, 0, r0 * GP, S, r1 * GP);
      for (let i = r0 * N; i < r1 * N; i++) key[i] = kOf(i);
      job.row = r1; this.gc2ok = false;
      if (r1 < N) return !job.fresh;                          // still working: show the old picture unless there is none
      this.gJob = null; this.gFor = w; this.gMode = job.mode; this.gSeason = job.season;
      if (job.mode !== mode) return true;                     // the light changed again meanwhile; the next frame starts over
    }
    let regions = null;
    for (let i = 0; i < N * N; i++) {
      const k = kOf(i); if (k === key[i]) continue;
      key[i] = k; const xx = i % N, yy = (i / N) | 0;
      regions = regions || new Set(); regions.add(i);                     // a road change also changes its neighbors' junctions
      if (xx > 0) regions.add(i - 1); if (xx < N - 1) regions.add(i + 1); if (yy > 0) regions.add(i - N); if (yy < N - 1) regions.add(i + N);
    }
    if (!regions) return true;
    if (regions.size > 700) { this.gMode = -1; return true; }             // so many changes that a full redraw is quicker
    for (const r of regions) {
      const rx = r % N, ry = (r / N) | 0;
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
      x.beginPath(); x.rect(rx * GP, ry * GP, GP, GP); x.clip(); x.clearRect(rx * GP, ry * GP, GP, GP);
      x.setTransform(GP / 64, -GP / 64, GP / 32, GP / 32, 0, 0);
      for (let yy = Math.max(0, ry - 1); yy <= Math.min(N - 1, ry + 1); yy++) for (let xx = Math.max(0, rx - 1); xx <= Math.min(N - 1, rx + 1); xx++) this.groundTile(x, w, xx, yy, (xx - yy) * 32, (xx + yy) * 16, 1, mode, 1);
      x.restore(); touched(this.gc, rx * GP, ry * GP, (rx + 1) * GP, (ry + 1) * GP);
    }
    this.gc2ok = false;
    return true;
  }
  drawGroundCache(ctx, z, cx, cy, zd) {
    let img = this.gc, P = GP;
    if (zd < 0.4) {                                          // very far out: a half-size copy avoids shimmering
      if (!this.gc2) { this.gc2 = document.createElement('canvas'); this.gc2.width = this.gc2.height = N * GP / 2; }
      if (!this.gc2ok) { const x2 = this.gc2.getContext('2d'); x2.imageSmoothingEnabled = true; x2.imageSmoothingQuality = 'high'; x2.clearRect(0, 0, this.gc2.width, this.gc2.height); x2.drawImage(this.gc, 0, 0, this.gc2.width, this.gc2.height); this.gc2ok = true; touched(this.gc2); }
      img = this.gc2; P = GP / 2;
    }
    const d = this.dpr;
    ctx.save(); ctx.imageSmoothingEnabled = true;
    ctx.setTransform(d * 32 * z / P, d * 16 * z / P, -d * 32 * z / P, d * 16 * z / P, d * cx, d * cy);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
  person(ctx, c, z, cx, cy, mode, t) { try { return this.person0(ctx, c, z, cx, cy, mode, t); } catch (e) { this.softErr('person', e); } }
  person0(ctx, c, z, cx, cy, mode, t) {
    const X = (c.px - c.py) * 32 * z + cx, Y = (c.px + c.py) * 16 * z + cy;
    if (c.kid) z *= 0.72;                                                // children on the school run
    if (c.skin === undefined) c.skin = Math.floor(hash(c.col * 31 + ((c.tx * 7 + c.ty * 13) | 0), c.ty | 0, 91) * SKIN.length);
    const fade = c.alpha !== undefined && c.alpha < 1; if (fade) { if (c.alpha <= 0) return; ctx.globalAlpha = c.alpha; }
    if (c.swim) {                                                        // a swimmer: head and shoulders, and a ring of ripples
      const d = mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1, r = 2.6 + Math.sin(t * 2 + c.col) * 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 0.6 * z; ctx.beginPath(); ctx.ellipse(X, Y, r * z, r * 0.45 * z, 0, 0, 6.3); ctx.stroke();
      ctx.fillStyle = skinRGB(c.skin, d); ctx.beginPath(); ctx.arc(X, Y - 1.2 * z, 1.4 * z, 0, 6.3); ctx.fill();
      if (fade) ctx.globalAlpha = 1; return;
    }
    {                                                                    // 0.9.12: a little picture per person, facing the way they walk, four steps, dressed for the weather
      if (c.arch === undefined) c.arch = Math.floor(hash(c.col * 17 + ((c.tx * 7 + c.ty * 13) | 0), (c.ty | 0) + c.col, 93) * PEOPLE);
      if (c.dx || c.dy) { const sx = (c.dx || 0) - (c.dy || 0), sy = (c.dx || 0) + (c.dy || 0); c.fd = (sy < 0 ? 2 : 0) + (sx >= 0 ? 0 : 1); } else if (c.fd === undefined) c.fd = 1;
      const step = c.idle || c.still ? 0 : (Math.floor(t * 8 + c.col * 3) & 3), se = getSeason(); if ((this.rainK || 0) > 0.35) this.umb = 1; else if ((this.rainK || 0) < 0.2) this.umb = 0; const rn = this.umb | 0;
      const key = ((((c.arch * 4 + c.fd) * 4 + step) * 4 + se) * 2 + rn) * 3 + mode, cache = this.pplC || (this.pplC = new Map());
      const pst = se * 6 + rn * 3 + mode; if (this.pplSt !== pst) { this.pplSt = pst; cache.clear(); }       // a new season, weather or light: start the set afresh
      let sp = cache.get(key);
      if (!sp && spriteBudget.left > 0) { const t0 = performance.now(); sp = makePerson(c.arch, c.fd, step, se, rn === 1, mode); cache.set(key, sp); spriteBudget.left -= performance.now() - t0; spriteBudget.made++; if (cache.size > 3200) cache.clear(); }
      if (sp) {
        const m = mip(sp, z * this.dpr <= 1 ? 2 : z * this.dpr <= 2 ? 1 : 0), zs = z * 0.6;      // 0.9.13: about 6 px tall at zoom 1, i.e. a bit over half a building floor (a floor is ~9 px), so people match the buildings
        ctx.drawImage(m.c, X - m.ox * zs, Y - m.oy * zs, (m.c.width / m.S) * zs, (m.c.height / m.S) * zs);
        if (fade) ctx.globalAlpha = 1; return;
      }
    }
    const d = mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1, bob = c.idle || c.still ? 0 : Math.abs(Math.sin(t * 7 + c.col * 3)) * 0.8 * z;
    const cols = ['#e0483f', '#3a7bd5', '#f4c542', '#8e44ad', '#27ae60', '#e67e22', '#34495e', '#e86f9b'];
    const hex = cols[c.col % 8], h = parseInt(hex.slice(1), 16);
    const body = `rgb(${(((h >> 16) & 255) * d) | 0},${(((h >> 8) & 255) * d) | 0},${((h & 255) * d) | 0})`;
    const stride = c.idle || c.still ? 0 : Math.sin(t * 9 + c.col * 3) * 0.9 * z;                       // legs swing as they walk
    ctx.fillStyle = `rgb(${(47 * d) | 0},${(51 * d) | 0},${(64 * d) | 0})`; ctx.fillRect(X - 1.1 * z + stride * 0.5, Y - 1.6 * z - bob + Math.max(0, stride) * 0.4, 0.9 * z, 1.8 * z - Math.max(0, stride) * 0.4); ctx.fillRect(X + 0.2 * z - stride * 0.5, Y - 1.6 * z - bob + Math.max(0, -stride) * 0.4, 0.9 * z, 1.8 * z - Math.max(0, -stride) * 0.4);
    ctx.fillStyle = body; ctx.fillRect(X - 1.3 * z, Y - 6 * z - bob, 2.6 * z, 4.6 * z);
    ctx.fillStyle = skinRGB(c.skin, d); ctx.beginPath(); ctx.arc(X, Y - 7.4 * z - bob, 1.6 * z, 0, 6.3); ctx.fill();
    if (fade) ctx.globalAlpha = 1;
  }
  // A car is drawn from a small cached picture (one per color, direction and lighting) instead of six shapes every frame.
  carSprite(col, horiz, mode, van, pol) {
    const cache = this.carCache || (this.carCache = []), key = pol ? 200 + (horiz ? 3 : 0) + mode : col * 12 + (van ? 6 : 0) + (horiz ? 3 : 0) + mode;
    if (cache[key]) return cache[key];
    const P = (x, y, h = 0) => [(x - y) * 32, (x + y) * 16 - h];
    const l = 0.3, wd = 0.14, bw = horiz ? l : wd, bd = horiz ? wd : l, x = -bw / 2, y = -bd / 2;
    const sh = (hex, f) => { const h = parseInt(hex.slice(1), 16), d = mode === 2 ? 0.45 : mode === 1 ? 0.85 : 1; return `rgb(${Math.min(255, ((h >> 16) & 255) * f * d) | 0},${Math.min(255, ((h >> 8) & 255) * f * d) | 0},${Math.min(255, (h & 255) * f * d) | 0})`; };
    const hb = 4.5, cw = horiz ? bw * 0.5 : bw * 0.86, cd = horiz ? bd * 0.86 : bd * 0.5, x2 = x + (bw - cw) / 2, y2 = y + (bd - cd) / 2, h2 = hb + 3.4, base = pol ? '#f4f4f2' : CAR_COLS[col];
    const polys = [
      [[P(x, y + bd, 0), P(x + bw, y + bd, 0), P(x + bw, y + bd, hb), P(x, y + bd, hb)], sh(base, 1)],
      [[P(x + bw, y, 0), P(x + bw, y + bd, 0), P(x + bw, y + bd, hb), P(x + bw, y, hb)], sh(base, 0.76)],
      [[P(x, y, hb), P(x + bw, y, hb), P(x + bw, y + bd, hb), P(x, y + bd, hb)], sh(base, 1.1)],
      [[P(x2, y2 + cd, hb), P(x2 + cw, y2 + cd, hb), P(x2 + cw, y2 + cd, h2), P(x2, y2 + cd, h2)], sh('#d6ebf7', 1)],
      [[P(x2 + cw, y2, hb), P(x2 + cw, y2 + cd, hb), P(x2 + cw, y2 + cd, h2), P(x2 + cw, y2, h2)], sh('#9cbfd4', 1)],
      [[P(x2, y2, h2), P(x2 + cw, y2, h2), P(x2 + cw, y2 + cd, h2), P(x2, y2 + cd, h2)], sh('#e1eff7', 1)],
    ];
    if (pol) {                                              // police: a dark blue band along the doors and a light bar on the roof
      polys.splice(2, 0, [[P(x, y + bd, 1.6), P(x + bw, y + bd, 1.6), P(x + bw, y + bd, 3), P(x, y + bd, 3)], sh('#1f3f8f', 1)], [[P(x + bw, y, 1.6), P(x + bw, y + bd, 1.6), P(x + bw, y + bd, 3), P(x + bw, y, 3)], sh('#1f3f8f', 0.8)]);
      const lw = horiz ? cw * 0.3 : cw * 0.9, ld = horiz ? cd * 0.9 : cd * 0.3, lx = x2 + (cw - lw) / 2, ly = y2 + (cd - ld) / 2;
      polys.push([[P(lx, ly + ld, h2), P(lx + lw, ly + ld, h2), P(lx + lw, ly + ld, h2 + 1.2), P(lx, ly + ld, h2 + 1.2)], sh('#d9312a', 1)]);
      polys.push([[P(lx, ly, h2 + 1.2), P(lx + lw, ly, h2 + 1.2), P(lx + lw, ly + ld, h2 + 1.2), P(lx, ly + ld, h2 + 1.2)], sh('#3d6fd9', 1.1)]);
    }
    if (van) {                                              // moving day: boxes strapped to the roof
      const box = (bx, by, bw2, bd2, h0, h1, c) => {
        polys.push([[P(bx, by + bd2, h0), P(bx + bw2, by + bd2, h0), P(bx + bw2, by + bd2, h1), P(bx, by + bd2, h1)], sh(c, 0.95)]);
        polys.push([[P(bx + bw2, by, h0), P(bx + bw2, by + bd2, h0), P(bx + bw2, by + bd2, h1), P(bx + bw2, by, h1)], sh(c, 0.75)]);
        polys.push([[P(bx, by, h1), P(bx + bw2, by, h1), P(bx + bw2, by + bd2, h1), P(bx, by + bd2, h1)], sh(c, 1.12)]);
      };
      const s1 = horiz ? [cw * 0.55, cd * 0.9] : [cw * 0.9, cd * 0.55];
      box(x2, y2, s1[0], s1[1], h2, h2 + 2.6, '#c8965a');
      box(x2 + (horiz ? cw * 0.45 : 0.01), y2 + (horiz ? 0.01 : cd * 0.45), s1[0] * 0.9, s1[1] * 0.9, h2, h2 + 3.6, '#b48450');
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [pts] of polys) for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
    const S = 4, ox = 1 - x0, oy = 1 - y0, c = document.createElement('canvas'); c.width = Math.ceil((x1 - x0 + 2) * S); c.height = Math.ceil((y1 - y0 + 2) * S);
    const g = c.getContext('2d'); g.scale(S, S); g.translate(ox, oy);
    for (const [pts, f] of polys) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = f; g.fill(); }
    return (cache[key] = { c, ox, oy, S });
  }
  // 0.9.8: a car on its way out that stays in view for a long time fades away instead of being deleted (cars.js)
  // 0.9.16: errors while drawing are kept (once per kind) where the game can show them, instead of cutting the frame short
  softErr(tag, e) {
    const key = tag + ':' + (e && e.message); const E = (globalThis.__skylineErrors = globalThis.__skylineErrors || {});
    if (!E[key]) { E[key] = { n: 0, stack: String(e && e.stack).split('\n').slice(0, 4).join(' | ') }; try { console.error('[skyline] ' + key, e); } catch (x) { /* no console */ } }
    E[key].n++;
  }
  carF(ctx, c, z, cx, cy, mode) {
    if (c.fade !== undefined && c.fade < 1) { const a = ctx.globalAlpha; ctx.globalAlpha = a * Math.max(0, c.fade); this.car(ctx, c, z, cx, cy, mode); ctx.globalAlpha = a; }
    else this.car(ctx, c, z, cx, cy, mode);
  }
  car(ctx, c, z, cx, cy, mode) { try { return this.car0(ctx, c, z, cx, cy, mode); } catch (e) { this.softErr('car', e); } }
  car0(ctx, c, z, cx, cy, mode) {
    const zd = z * this.dpr;
    // 0.9.12: four directions and several shapes, with wheels, windows and lights; the old box is the stand-in while one is being made
    // c.ang is the heading (lane.js), so a car turns through a corner in 16 steps; without one, the nearest tile direction
    const ang = c.ang !== undefined ? c.ang : Math.atan2(c.dy || 0, c.dx || 1), dir = ((Math.round(ang / (Math.PI / 8)) % 16) + 16) % 16, kind = c.police ? 2 : c.van ? 1 : 0;
    if (kind === 0 && c.model === undefined) c.model = modelOf(c.col, c.tx | 0, c.ty | 0);
    const mdl = kind === 0 ? c.model : 0, ckey = ((((kind * 5 + mdl) * 8 + (c.col % 8)) * 16 + dir) * 3 + mode), cc = this.carC2 || (this.carC2 = new Map());
    if (this.carSt !== mode || cc.size > 900) { this.carSt = mode; cc.clear(); }
    let np = cc.get(ckey);
    if (!np && spriteBudget.left > 0) { const t0 = performance.now(); np = makeCar(mdl, c.col % 8, dir, mode, kind === 2 ? 'police' : kind === 1 ? 'van' : 'car'); cc.set(ckey, np); spriteBudget.left -= performance.now() - t0; spriteBudget.made++; }
    const sp = mip(np || this.carSprite(c.col % CAR_COLS.length, c.dx !== 0, mode, !!c.van, !!c.police), zd <= 1 ? 2 : zd <= 2 ? 1 : 0);
    const X = (c.px - c.py) * 32 * z + cx, Y = (c.px + c.py) * 16 * z + cy;
    const fade = c.alpha !== undefined && c.alpha < 1; if (fade) ctx.globalAlpha = Math.max(0, c.alpha);   // vans fade at the map edge
    ctx.drawImage(sp.c, X - sp.ox * z, Y - sp.oy * z, (sp.c.width / sp.S) * z, (sp.c.height / sp.S) * z);
    if (fade) ctx.globalAlpha = 1;
    if (c.siren) this.beacon(ctx, X, Y - 9 * z, z * 0.8, performance.now() / 1000);
    if (c.crash && Math.floor(performance.now() / 416) % 2) {                              // 0.9.17: hazard lights on a crashed car (they were only coded for lorries before, where they never showed)
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gl = ctx.createRadialGradient(X, Y - 5 * z, 0, X, Y - 5 * z, 8 * z); gl.addColorStop(0, 'rgba(255,170,40,.95)'); gl.addColorStop(1, 'rgba(255,170,40,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(X, Y - 5 * z, 8 * z, 0, 6.3); ctx.fill(); ctx.restore();
    }
    if (mode === 2 || (mode === 1 && ctx.gpu)) this.headlights(ctx, c, z, cx, cy, mode, 0.2);
  }

}
