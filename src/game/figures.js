// People and cars as small cached pictures (0.9.12). Each one is drawn once (when first needed) into its own little canvas and
// then drawn with a single drawImage per frame, the same cost as a car was before, and less than the four shapes a person used to
// take. People face the way they walk (front or back, left or right), swing their arms and legs through four steps, and dress for
// the season and the weather. Cars have four directions (so you can tell the front from the back), several shapes, wheels,
// windows and lights. `mode` is the light: 0 day, 1 dusk, 2 night (the same dimming as the rest of the drawn art).
const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hash = (a, b, c = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
const dim = (mode) => (mode === 2 ? 0.5 : mode === 1 ? 0.85 : 1);
const shade = (hex, f, d = 1) => { const [r, g, b] = hex3(hex); return `rgb(${Math.min(255, r * f * d) | 0},${Math.min(255, g * f * d) | 0},${Math.min(255, b * f * d) | 0})`; };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };

// ---------------------------------------------------------------- people
export const SKIN = ['#5c3a21', '#8d5524', '#b07442', '#c68642', '#e0ac69', '#f1c27d', '#e8bea0'];
const SHIRTS = ['#e0483f', '#3a7bd5', '#f4c542', '#8e44ad', '#27ae60', '#e67e22', '#34495e', '#e86f9b', '#f2f2f2', '#16a085'];
const PANTS = ['#2f3340', '#3d4b6b', '#5b4a3a', '#6b7280', '#1f2937', '#7c6f57'];
const HAIR = ['#1b1512', '#2c1d12', '#4a3020', '#8a5a2b', '#c9a66b', '#9a3f20', '#b8b8b8'];
export const PEOPLE = 40;
// what one person looks like, from a number 0..PEOPLE-1
export function look(n) {
  return {
    skin: SKIN[Math.floor(hash(n, 1, 21) * SKIN.length)], shirt: SHIRTS[Math.floor(hash(n, 2, 22) * SHIRTS.length)], pants: PANTS[Math.floor(hash(n, 3, 23) * PANTS.length)],
    hair: HAIR[Math.floor(hash(n, 4, 24) * HAIR.length)], style: Math.floor(hash(n, 5, 25) * 5), acc: hash(n, 6, 26) < 0.28 ? 1 : hash(n, 6, 26) < 0.45 ? 2 : 0,
    accent: SHIRTS[Math.floor(hash(n, 7, 27) * SHIRTS.length)],
  };
}
const PS = 5;                                            // pixels per unit inside the little picture
// dir: 0 front-right, 1 front-left, 2 back-right, 3 back-left; step 0..3; season 0 summer, 1 autumn, 2 winter, 3 spring; rain: umbrella up; mode: light
export function makePerson(n, dir, step, season, rain, mode) {
  const L = look(n), d = dim(mode), back = dir >= 2, fx = dir % 2 === 0 ? 1 : -1;
  const W = 11, H = 17, ox = W / 2, oy = 14.2, c = mk(W * PS, H * PS), g = c.getContext('2d');
  g.scale(PS, PS); g.translate(ox, oy);
  const winter = season === 2, summer = season === 0;             // the game's seasons: 0 summer, 1 autumn, 2 winter, 3 spring
  const ph = [0, 1, 0, -1][step];                        // which leg is forward
  const F = (col, f = 1) => shade(col, f, d);
  const rr = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.fill(); };
  const el = (x, y, rx, ry, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.3); g.fill(); };
  // a soft shadow on the ground
  el(0, 0.15, 2.5, 0.95, 'rgba(0,0,0,0.2)');
  const coat = winter ? F(L.accent, 0.95) : null, top = winter ? coat : F(L.shirt), topDark = winter ? F(L.accent, 0.72) : F(L.shirt, 0.74);
  const hipY = -3.5, legLen = 3.5;
  // long hair hangs behind the shoulders
  if (L.style === 1) rr(-1.7, -9.9, 3.4, 4.6, 1.1, F(L.hair, 0.95));
  // arms behind (the far arm), then legs
  const arm = (side, swing, behind) => {
    const x = side * 2.0, y0 = -7.0, y1 = -4.1 + swing;
    const sleeve = summer ? 0.9 : 1.55;                   // short sleeves in summer, long otherwise
    g.fillStyle = behind ? topDark : top; g.beginPath(); g.moveTo(x - 0.55, y0); g.lineTo(x + 0.55, y0); g.lineTo(x + 0.5 + (side * swing * 0.05), y0 + sleeve + 1.2); g.lineTo(x - 0.5 + (side * swing * 0.05), y0 + sleeve + 1.2); g.closePath(); g.fill();
    g.fillStyle = F(L.skin, behind ? 0.85 : 1); g.beginPath(); g.moveTo(x - 0.45, y0 + sleeve + 1.1); g.lineTo(x + 0.45, y0 + sleeve + 1.1); g.lineTo(x + 0.4, y1 + 0.2); g.lineTo(x - 0.4, y1 + 0.2); g.closePath(); g.fill();
    el(x, y1 + 0.35, 0.5, 0.55, F(L.skin, behind ? 0.85 : 1));
  };
  const farSide = -fx, nearSide = fx;
  if (!rain) arm(farSide, -ph * 0.7, true);
  const leg = (x, lift, near) => {
    const y1 = -lift * 0.7, sx = fx * lift * 0.5;
    const short = summer;                                // shorts in summer
    g.fillStyle = F(L.pants, near ? 1 : 0.85); g.fillRect(x - 0.58 + sx, hipY, 1.16, (short ? 2.0 : legLen) + y1);
    if (short) { g.fillStyle = F(L.skin, near ? 1 : 0.85); g.fillRect(x - 0.5 + sx, hipY + 2.0 + y1, 1.0, legLen - 2.0); }
    el(x + sx + fx * 0.2, y1 + 0.05, 0.95, 0.5, F('#1d1d22', near ? 1 : 0.9));       // shoe
  };
  leg(-0.7 * fx - 0.05, -ph, false); leg(0.7 * fx + 0.05, ph, true);
  // torso (a longer coat in winter)
  const ty = winter ? -2.7 : -3.6, tw = winter ? 3.5 : 3.2;
  const grad = g.createLinearGradient(-tw / 2, 0, tw / 2, 0); grad.addColorStop(fx > 0 ? 0 : 1, top); grad.addColorStop(fx > 0 ? 1 : 0, topDark);
  rr(-tw / 2, -7.5, tw, ty + 7.5, 0.9, grad);
  if (winter) { g.fillStyle = F('#ffffff', 0.55); g.fillRect(-tw / 2 + 0.2, -7.2, tw - 0.4, 0.7); }                // a scarf
  // a backpack (seen from behind) or its straps (from the front); a shoulder bag
  if (L.acc === 1) { if (back) rr(-1.5, -7.0, 3.0, 3.6, 0.7, F(L.accent, 0.8)); else { g.fillStyle = F(L.accent, 0.8); g.fillRect(-1.2, -7.4, 0.5, 3.2); g.fillRect(0.7, -7.4, 0.5, 3.2); } }
  if (L.acc === 2) { g.strokeStyle = F(L.accent, 0.8); g.lineWidth = 0.4; g.beginPath(); g.moveTo(-1.4 * fx, -7.4); g.lineTo(1.5 * fx, -4.2); g.stroke(); rr(1.0 * fx - 0.9, -4.7, 1.8, 1.7, 0.4, F(L.accent, 0.8)); }
  if (!rain) arm(nearSide, ph * 0.7, false);
  // head and hair
  const hx = fx * 0.12, hy = -9.1;
  el(hx, -7.7, 0.7, 0.5, F(L.skin, 0.9));                                                           // neck
  if (L.style === 4) el(hx, hy - 0.2, 2.0, 1.95, F(L.hair));                                         // curly or afro
  el(hx, hy, 1.55, 1.6, back ? F(L.hair) : F(L.skin));
  if (!back) {                                                                                      // a fringe over the forehead, hair down the sides
    g.fillStyle = F(L.hair); g.beginPath(); g.ellipse(hx, hy - 0.15, 1.6, 1.65, 0, Math.PI * 1.05, Math.PI * 1.95); g.closePath(); g.fill();
    if (L.style !== 3) { g.fillRect(hx - 1.6, hy - 0.4, 0.45, 1.2); g.fillRect(hx + 1.15, hy - 0.4, 0.45, 1.2); }
    el(hx - 0.55 * 1, hy + 0.15, 0.2, 0.22, F('#2a2a30')); el(hx + 0.55, hy + 0.15, 0.2, 0.22, F('#2a2a30'));        // eyes
  } else if (L.style === 1) el(hx, hy + 0.5, 1.6, 1.3, F(L.hair));
  if (L.style === 2) el(hx, hy - 1.75, 0.85, 0.85, F(L.hair));                                        // a bun
  if (L.style === 3 && !winter) {                                                                    // a cap
    g.fillStyle = F(L.accent); g.beginPath(); g.ellipse(hx, hy - 0.3, 1.65, 1.35, 0, Math.PI, 6.28); g.closePath(); g.fill(); if (!back) { g.fillRect(hx + (fx > 0 ? 0.2 : -2.2), hy - 0.45, 2.0, 0.45); }
  }
  if (winter) { g.fillStyle = F(L.accent, 1.1); g.beginPath(); g.ellipse(hx, hy - 0.45, 1.72, 1.3, 0, Math.PI, 6.28); g.closePath(); g.fill(); el(hx, hy - 1.7, 0.45, 0.45, F('#ffffff', 0.9)); }   // a woolly hat
  // an umbrella in the rain: the near arm holds it up
  if (rain) {
    const uc = F(L.accent, 1.05);
    g.strokeStyle = F('#333', 1); g.lineWidth = 0.28; g.beginPath(); g.moveTo(fx * 1.5, -4.7); g.lineTo(fx * 0.3, -11.2); g.stroke();
    g.fillStyle = F(L.skin); g.beginPath(); g.arc(fx * 1.5, -4.6, 0.55, 0, 6.3); g.fill();
    g.fillStyle = uc; g.beginPath(); g.moveTo(-4.4 + fx * 0.3, -10.9); g.quadraticCurveTo(fx * 0.3, -14.6, 4.4 + fx * 0.3, -10.9); g.quadraticCurveTo(fx * 0.3 + 2.2, -11.6, fx * 0.3, -10.9); g.quadraticCurveTo(fx * 0.3 - 2.2, -11.6, -4.4 + fx * 0.3, -10.9); g.fill();
  }
  return { c, ox: ox * PS / PS, oy, S: PS };
}

// ---------------------------------------------------------------- cars
export const CAR_COLS = ['#e0b43a', '#4a7fc7', '#c9372c', '#7a5bd0', '#4aa36a', '#f2f2f2', '#e67e22', '#2c3e50'];
// shapes: 0 saloon, 1 hatchback, 2 SUV, 3 pickup, 4 taxi
export const MODELS = 5;
export const modelOf = (col, a, b) => { const r = hash(col * 7 + a, b, 81); return r < 0.34 ? 0 : r < 0.6 ? 1 : r < 0.8 ? 2 : r < 0.9 ? 3 : 4; };
export const ANGLES = 16;                                // a car can face any of 16 directions (a full turn in 22.5 degree steps)
const CS = 4;
const SPEC = [                                           // length, width (tiles), body top, cabin length share, cabin height, where the cabin sits (-1 rear .. 1 front)
  { l: 0.32, w: 0.15, hb: 2.8, cl: 0.5, ch: 2.1, cp: -0.25 },
  { l: 0.27, w: 0.15, hb: 2.9, cl: 0.7, ch: 2.3, cp: -0.2 },
  { l: 0.31, w: 0.16, hb: 3.6, cl: 0.74, ch: 2.4, cp: -0.1 },
  { l: 0.36, w: 0.16, hb: 3.2, cl: 0.36, ch: 2.3, cp: 0.95 },
  { l: 0.32, w: 0.15, hb: 2.8, cl: 0.5, ch: 2.1, cp: -0.25 },
];
// kind: 'car' | 'van' | 'police'; k = 0..15: it faces k * 22.5 degrees from +x (the way tile x grows), which is how lane.js
// measures a heading. It is all built from oriented boxes, so every direction is drawn the same way.
export function makeCar(model, col, k, mode, kind) {
  const d = dim(mode), th = k * Math.PI / (ANGLES / 2), fx = Math.cos(th), fy = Math.sin(th), rx = -fy, ry = fx;
  const sp = kind === 'van' ? { l: 0.34, w: 0.16, hb: 5.6, cl: 0.3, ch: 1.0, cp: 1 } : kind === 'police' ? SPEC[0] : SPEC[model];
  const base = kind === 'police' ? '#f4f4f2' : model === 4 && kind === 'car' ? '#f2c21b' : CAR_COLS[col % CAR_COLS.length];
  const hl = sp.l / 2, hw = sp.w / 2, hb = sp.hb, vis = (nx, ny) => nx + ny > 0.001;      // a face is seen when it faces down-screen
  const P = (px, py, h = 0) => [(px - py) * 32, (px + py) * 16 - h];
  const polys = [], quad = (a, b, c, e, fill) => polys.push([[a, b, c, e], fill]);
  const at = (a, b) => [fx * a + rx * b, fy * a + ry * b];                 // a point on the car: a along it, b across it
  const prism = (a0, l2, w2, h0, h1, colr) => {                            // an oriented box: its visible sides, then its top
    const c = [at(a0 - l2, -w2), at(a0 + l2, -w2), at(a0 + l2, w2), at(a0 - l2, w2)], ns = [[-rx, -ry], [fx, fy], [rx, ry], [-fx, -fy]];
    for (let e = 0; e < 4; e++) {
      const [nx, ny] = ns[e]; if (!vis(nx, ny)) continue;
      const u = c[e], v = c[(e + 1) % 4], f = Math.max(0.7, Math.min(1, 0.88 + 0.12 * (ny - nx)));
      quad(P(u[0], u[1], h0), P(v[0], v[1], h0), P(v[0], v[1], h1), P(u[0], u[1], h1), shade(colr, f, d));
    }
    quad(P(c[0][0], c[0][1], h1), P(c[1][0], c[1][1], h1), P(c[2][0], c[2][1], h1), P(c[3][0], c[3][1], h1), shade(colr, 1.1, d));
  };
  // a flat patch lying on a face with outward normal n, centred (a, b), half-size wa, from height g0 to g1; across=true runs it across the car
  const patch = (n, a, b, wa, g0, g1, colr, across) => {
    if (!vis(n[0], n[1])) return;
    const c = at(a, b), tx = across ? rx : fx, ty = across ? ry : fy;
    quad(P(c[0] - tx * wa, c[1] - ty * wa, g0), P(c[0] + tx * wa, c[1] + ty * wa, g0), P(c[0] + tx * wa, c[1] + ty * wa, g1), P(c[0] - tx * wa, c[1] - ty * wa, g1), colr);
  };
  const sides = [[rx, ry, 1], [-rx, -ry, -1]], F = [fx, fy], B = [-fx, -fy];
  { const pts = []; for (let q = 0; q < 14; q++) { const a = q / 14 * 6.2832, p2 = at(Math.cos(a) * (hl + 0.05), Math.sin(a) * (hw + 0.05)); pts.push(P(p2[0], p2[1], 0)); } polys.push([pts, 'rgba(0,0,0,0.2)']); }
  // the body, and the cabin on top of it
  let hc, cabA, cabL = hl * sp.cl, cabW = hw * 0.86;
  if (kind === 'van') {
    prism(0, hl, hw, 0.8, hb + 2.2, base); cabA = hl * 0.64; cabL = hl * 0.34; hc = hb + 3.2;
    prism(cabA, cabL, hw * 0.96, hb + 2.2, hc, '#9fc4d8'); prism(-hl * 0.34, hl * 0.6, hw * 0.9, hb + 2.2, hb + 4.9, '#c8965a');
  } else {
    prism(0, hl, hw, 0.8, hb, base); hc = hb + sp.ch; cabA = sp.cp * (hl - cabL);
    prism(cabA, cabL, cabW, hb, hc, base);
    if (model === 3 && kind === 'car') {                                    // a pickup: an open bed behind the cab
      const bedA = -hl * 0.5, bl = hl * 0.46, q = [at(bedA - bl, -hw * 0.88), at(bedA + bl, -hw * 0.88), at(bedA + bl, hw * 0.88), at(bedA - bl, hw * 0.88)];
      quad(P(q[0][0], q[0][1], hb + 0.1), P(q[1][0], q[1][1], hb + 0.1), P(q[2][0], q[2][1], hb + 0.1), P(q[3][0], q[3][1], hb + 0.1), shade('#3a3d44', 1, d));
    }
    if (model === 4 && kind === 'car') prism(cabA, cabL * 0.4, cabW * 0.45, hc, hc + 1.1, '#fff8dc');    // the taxi sign
  }
  // windows: dark glass on the sides and at the front and back of the cabin, with a pale streak
  if (kind !== 'van') {
    const gl = shade('#1f2c38', 1, d), sh2 = shade('#6f9fba', 1, d), g0 = hb + 0.35, g1 = hc - 0.35;
    for (const [nx, ny, sg] of sides) { patch([nx, ny], cabA, sg * cabW, cabL * 0.84, g0, g1, gl, false); patch([nx, ny], cabA + cabL * 0.35, sg * cabW, cabL * 0.12, g0 + 0.2, g1 - 0.1, sh2, false); }
    patch(F, cabA + cabL, 0, cabW * 0.82, g0, g1, gl, true); patch(B, cabA - cabL, 0, cabW * 0.82, g0, g1, gl, true);
  } else patch(F, hl * 0.64 + hl * 0.34, 0, hw * 0.8, hb + 2.4, hb + 3.0, shade('#1f2c38', 1, d), true);
  // doors, wheels, bumpers and lights
  for (const [nx, ny, sg] of sides) {
    patch([nx, ny], 0, sg * hw, 0.005, 1.2, hb - 0.2, shade(base, 0.62, d), false);
    if (!vis(nx, ny)) continue;
    for (const a of [0.58 * hl, -0.58 * hl]) {                              // a wheel on the side we can see
      const c = at(a, sg * hw), w1 = [], w2 = [];
      for (let q = 0; q < 12; q++) { const t = q / 12 * 6.2832, u = Math.cos(t) * 0.04, v = Math.sin(t); w1.push(P(c[0] + fx * u, c[1] + fy * u, 1.0 + v * 1.0)); w2.push(P(c[0] + fx * u * 0.4, c[1] + fy * u * 0.4, 1.0 + v * 0.4)); }
      polys.push([w1, shade('#16181d', 1, d)]); polys.push([w2, shade('#8a8f98', 1, d)]);
    }
  }
  const lamp = mode === 2 ? 1 : d, front = shade('#fff2b8', 1, 1) , rear = shade('#e8312a', 1, 1);
  for (const [nx, ny, sg] of [[fx, fy, 1], [-fx, -fy, -1]]) {
    patch([nx, ny], sg * hl, 0, hw * 0.95, 0.8, 1.5, shade('#2a2c32', 1, d), true);                                     // the bumper
    for (const b of [-0.66 * hw, 0.66 * hw]) patch([nx, ny], sg * hl, b, 0.02, kind === 'van' ? 1.8 : 1.7, kind === 'van' ? 2.8 : 2.7, sg > 0 ? (mode === 2 ? '#fff6c8' : shade('#fff2b8', 1, d)) : (mode === 2 ? '#ff4a3d' : shade('#e8312a', 1, d)), true);
  }
  if (kind === 'police') {
    const blue = shade('#1f3f8f', 1, d);
    for (const [nx, ny, sg] of sides) patch([nx, ny], 0, sg * hw, hl * 0.96, 1.6, 3.0, blue, false);
    prism(cabA + cabL * 0.18, cabL * 0.14, cabW * 0.9, hc, hc + 1.2, '#d9312a'); prism(cabA - cabL * 0.18, cabL * 0.14, cabW * 0.9, hc, hc + 1.2, '#3d6fd9');
  }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [pts] of polys) for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  const ox2 = 1 - x0, oy2 = 1 - y0, c = mk((x1 - x0 + 2) * CS, (y1 - y0 + 2) * CS), g = c.getContext('2d'); g.scale(CS, CS); g.translate(ox2, oy2);
  for (const [pts, f] of polys) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = f; g.fill(); }
  return { c, ox: ox2, oy: oy2, S: CS };
}

// ---------------------------------------------------------------- buses and lorries
// kind 'bus' (o.body = the line colour) or 'truck' (o.body, o.cab; o.amb an ambulance, o.fire a fire engine); k = 0..15 as for cars.
export function makeBig(kind, o, k, mode) {
  const d = dim(mode), th = k * Math.PI / (ANGLES / 2), fx = Math.cos(th), fy = Math.sin(th), rx = -fy, ry = fx, vis = (nx, ny) => nx + ny > 0.001;
  const P = (px, py, h = 0) => [(px - py) * 32, (px + py) * 16 - h];
  const polys = [], quad = (a, b, c, e, fill) => polys.push([[a, b, c, e], fill]);
  const at = (a, b) => [fx * a + rx * b, fy * a + ry * b];
  const prism = (a0, l2, w2, h0, h1, colr, topCol) => {
    const c = [at(a0 - l2, -w2), at(a0 + l2, -w2), at(a0 + l2, w2), at(a0 - l2, w2)], ns = [[-rx, -ry], [fx, fy], [rx, ry], [-fx, -fy]];
    for (let e = 0; e < 4; e++) {
      const [nx, ny] = ns[e]; if (!vis(nx, ny)) continue;
      const u = c[e], v = c[(e + 1) % 4], f = Math.max(0.7, Math.min(1, 0.88 + 0.12 * (ny - nx)));
      quad(P(u[0], u[1], h0), P(v[0], v[1], h0), P(v[0], v[1], h1), P(u[0], u[1], h1), shade(colr, f, d));
    }
    quad(P(c[0][0], c[0][1], h1), P(c[1][0], c[1][1], h1), P(c[2][0], c[2][1], h1), P(c[3][0], c[3][1], h1), shade(topCol || colr, topCol ? 1 : 1.1, d));
  };
  const patch = (n, a, b, wa, g0, g1, colr, across) => {
    if (!vis(n[0], n[1])) return;
    const c = at(a, b), tx = across ? rx : fx, ty = across ? ry : fy;
    quad(P(c[0] - tx * wa, c[1] - ty * wa, g0), P(c[0] + tx * wa, c[1] + ty * wa, g0), P(c[0] + tx * wa, c[1] + ty * wa, g1), P(c[0] - tx * wa, c[1] - ty * wa, g1), colr);
  };
  const F = [fx, fy], B = [-fx, -fy], sides = [[rx, ry, 1], [-rx, -ry, -1]];
  const wheels = (list, hw, rad) => {
    for (const [nx, ny, sg] of sides) { if (!vis(nx, ny)) continue; for (const a of list) {
      const c = at(a, sg * hw), w1 = [], w2 = []; for (let q = 0; q < 12; q++) { const t = q / 12 * 6.2832, u = Math.cos(t) * 0.04; w1.push(P(c[0] + fx * u, c[1] + fy * u, rad + Math.sin(t) * rad)); w2.push(P(c[0] + fx * u * 0.4, c[1] + fy * u * 0.4, rad + Math.sin(t) * rad * 0.4)); }
      polys.push([w1, shade('#16181d', 1, d)]); polys.push([w2, shade('#8a8f98', 1, d)]);
    } }
  };
  const lamps = (aFront, aRear, hw, g0, g1) => {
    for (const [n, a, front] of [[F, aFront, true], [B, aRear, false]]) for (const b of [-0.66 * hw, 0.66 * hw]) patch(n, a, b, 0.02, g0, g1, front ? (mode === 2 ? '#fff6c8' : shade('#fff2b8', 1, d)) : (mode === 2 ? '#ff4a3d' : shade('#e8312a', 1, d)), true);
  };
  if (kind === 'bus') {
    const hl = 0.32, hw = 0.095, col = o.body || '#3b82c4', win = mode === 2 ? '#ffe9a8' : '#cfe6f3';
    { const pts = []; for (let q = 0; q < 16; q++) { const a = q / 16 * 6.2832, p2 = at(Math.cos(a) * (hl + 0.05), Math.sin(a) * (hw + 0.05)); pts.push(P(p2[0], p2[1], 0)); } polys.push([pts, 'rgba(0,0,0,0.2)']); }
    prism(0, hl, hw, 1, 10.5, col, '#dfe3e8');
    for (const [nx, ny, sg] of sides) { patch([nx, ny], -0.04, sg * hw, hl * 0.84, 5, 9.4, shade(win, 1, mode === 2 ? 1 : d), false); patch([nx, ny], hl * 0.62, sg * hw, 0.045, 1.6, 8.6, shade(col, 0.55, d), false); }
    patch(F, hl, 0, hw * 0.82, 4.6, 9.4, shade('#1f2c38', 1, d), true); patch(B, -hl, 0, hw * 0.7, 5.6, 9.2, shade('#1f2c38', 1, d), true);
    patch(F, hl, 0, hw * 0.95, 1, 1.9, shade('#2a2c32', 1, d), true); patch(B, -hl, 0, hw * 0.95, 1, 1.9, shade('#2a2c32', 1, d), true);
    wheels([0.6 * hl, -0.5 * hl], hw, 1.4); lamps(hl, -hl, hw, 2.3, 3.6);
  } else {
    const hw = 0.085, body = o.body || (o.fire ? '#cf3a2e' : '#3f8f5a'), cab = o.cab || '#f1f1ee', glass = shade('#1f2c38', 1, d);
    { const pts = []; for (let q = 0; q < 16; q++) { const a = q / 16 * 6.2832, p2 = at(-0.01 + Math.cos(a) * 0.3, Math.sin(a) * (hw + 0.05)); pts.push(P(p2[0], p2[1], 0)); } polys.push([pts, 'rgba(0,0,0,0.2)']); }
    prism(-0.07, 0.15, hw, 1, 8, body);                                         // the load or the body
    if (o.amb) for (const [nx, ny, sg] of sides) patch([nx, ny], -0.07, sg * hw, 0.14, 3.6, 5, shade('#d9312a', 1, d), false);
    if (o.fire) prism(-0.07, 0.13, 0.022, 8, 8.9, '#cfd4da');                   // a ladder on the roof
    prism(0.18, 0.07, hw, 1, 6, cab);                                           // the cab
    for (const [nx, ny, sg] of sides) patch([nx, ny], 0.18, sg * hw, 0.05, 3.2, 5.4, glass, false);
    patch(F, 0.25, 0, hw * 0.8, 3.2, 5.4, glass, true);
    patch(F, 0.25, 0, hw * 0.95, 1, 1.9, shade('#2a2c32', 1, d), true); patch(B, -0.22, 0, hw * 0.95, 1, 1.9, shade('#2a2c32', 1, d), true);
    wheels([0.2, -0.02, -0.17], hw, 1.3); lamps(0.25, -0.22, hw, 2, 3);
  }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [pts] of polys) for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  const ox2 = 1 - x0, oy2 = 1 - y0, c = mk((x1 - x0 + 2) * CS, (y1 - y0 + 2) * CS), g = c.getContext('2d'); g.scale(CS, CS); g.translate(ox2, oy2);
  for (const [pts, f] of polys) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = f; g.fill(); }
  return { c, ox: ox2, oy: oy2, S: CS };
}
