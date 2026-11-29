// Content packs: add buildings and pictures with files only, no code.
//   public/content/pack.json lists them (and may include more pack files); every picture is a PNG, loose or in an atlas.
//   Make packs from folders of PNGs with `npm run packs` (tools/pack.mjs). See "Art at scale" in CLAUDE.md.
// Loaded once at start (before the interface draws). A missing or broken pack is skipped, so the game never fails to start.
// Pictures for buildings you can place load at start; the extra looks for homes, shops and factories load when first needed.
import { BT, BY_KEY } from './buildings.js';
import { UNLOCK } from './rules.js';
import { SVC_H } from './construction.js';
import { T } from './world.js';
import { registerSprite, registerPool, registerTile, atlasRef, loadAtlas } from './sprites.js';
import { TOOL_COST } from './game.js';

const KINDS = { res: T.RES, com: T.COM, ind: T.IND };
export const EXTRA_TOOLS = [];      // { id, label, icon, cost, cat } for the build menu (App.jsx adds them)
export const report = { packs: 0, buildings: 0, looks: 0, replaced: 0, skipped: 0 };
let uid = 0;
const dirOf = (u) => u.slice(0, u.lastIndexOf('/') + 1);
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture missing: ' + src)); i.src = src; });

// A picture spec: { file } or { atlas, frame: [x, y, w, h] }, plus scale (default 2) and optionally ox/oy (picture pixels).
// ox/oy mark the footprint's back corner. Default: footprint centred, resting on the picture's bottom edge.
function entry(base, atl, p, w, d, eager) {
  const S = p.scale || 2, e = { S, id: ++uid, smoke: p.smoke || null };
  if (p.atlas) {
    const ref = atl[p.atlas]; if (!ref) throw new Error('unknown atlas ' + p.atlas);
    [e.fx, e.fy, e.fw, e.fh] = p.frame; e.ref = ref;
    if (p.lights) {                     // 0.9.4: the same frame in atlases rendered for dusk (1), night (2) and night without power (3)
      e.lights = {}; ref.light = 0;
      for (const [L, n] of [['dusk', 1], ['night', 2], ['dark', 3]]) if (p.lights[L] && atl[p.lights[L]]) { e.lights[n] = atl[p.lights[L]]; e.lights[n].light = n; }
    }
  } else if (p.file) e.file = base + p.file; else throw new Error('picture needs file or atlas+frame');
  const fin = () => { const lw = (e.fw || e.img.width) / S, lh = (e.fh || e.img.height) / S; e.ox = p.ox != null ? p.ox / S : d * 32 + (lw - (w + d) * 32) / 2; e.oy = p.oy != null ? p.oy / S : lh - (w + d) * 16; return e; };
  if (e.ref) { if (p.ox == null) { const lw = e.fw / S, lh = e.fh / S; e.ox = d * 32 + (lw - (w + d) * 32) / 2; e.oy = lh - (w + d) * 16; } else { e.ox = p.ox / S; e.oy = p.oy / S; } return eager ? loadAtlas(e.ref).then((ok) => { if (!ok) throw new Error('atlas missing: ' + e.ref.url); return e; }) : e; }
  return loadImage(e.file).then((img) => { e.img = img; return fin(); });
}

async function loadPack(url, seen) {
  if (seen.size > 64 || seen.has(url)) return; seen.add(url);
  let pack; try { const r = await fetch(url); if (!r.ok) return; pack = await r.json(); } catch (e) { return; }
  const base = dirOf(url), atl = {}; report.packs++;
  for (const [id, f] of Object.entries(pack.atlases || {})) atl[id] = atlasRef(base + f);
  for (const b of pack.buildings || []) {
    try {
      if (!b.id || b.id < 100 || b.id > 250 || BT[b.id] || BY_KEY[b.key]) throw new Error('bad or taken id/key');
      const def = { id: b.id, key: b.key, name: b.name, w: b.w || 1, d: b.d || 1, cost: b.cost || 500, upkeep: b.upkeep || 0, cat: b.cat || 'fun' };
      for (const f of ['radius', 'use', 'power', 'water', 'waste', 'pollute', 'pr', 'cov', 'road']) if (b[f] != null) def[f] = b[f];
      registerSprite('s' + b.id, await entry(base, atl, b.sprite, def.w, def.d, true));
      BT[b.id] = def; BY_KEY[def.key] = def; TOOL_COST[def.key] = def.cost; SVC_H[def.key] = b.height || 50;
      if (b.unlock) UNLOCK[def.key] = b.unlock;
      EXTRA_TOOLS.push({ id: def.key, label: b.label || def.name, icon: b.icon || 'ball', cost: def.cost, cat: def.cat }); report.buildings++;
    } catch (e) { report.skipped++; console.warn('content: building skipped', b && b.key, e.message); }
  }
  for (const [name, v] of Object.entries(pack.looks || {})) {        // "res.2": [ pictures ] or { all, list }: more looks for residential level 2
    try {
      const [k, lv] = name.split('.'), kind = KINDS[k], level = +lv, list = Array.isArray(v) ? v : v.list;
      if (!kind || !(level >= 1 && level <= 4) || !list || !list.length) throw new Error('use res|com|ind . 1-4 and a list');
      registerPool(kind, level, list.map((p) => entry(base, atl, p, 1, 1, false)), !Array.isArray(v) && v.all); report.looks += list.length;
    } catch (e) { report.skipped++; console.warn('content: looks skipped', name, e.message); }
  }
  for (const [name, p] of Object.entries(pack.tiles || {})) {        // 0.9.5: rendered ground and road tiles
    try { const e = entry(base, atl, p, 1, 1, false), se = +((/-s(\d)$/.exec(name) || [0, 0])[1]); for (const a of [e.ref, ...Object.values(e.lights || {})]) if (a) { a.tile = true; a.season = se; } registerTile(name, e); report.tiles = (report.tiles || 0) + 1; } catch (err) { report.skipped++; console.warn('content: tile skipped', name, err.message); }
  }
  for (const [id, p] of Object.entries(pack.replace || {})) {           // "4": picture = replace the drawn picture of building 4
    try { const def = BT[+id]; if (!def) throw new Error('no such building'); registerSprite('s' + id, await entry(base, atl, p, def.w, def.d, true)); report.replaced++; } catch (e) { report.skipped++; console.warn('content: replace skipped', id, e.message); }
  }
  for (const inc of pack.includes || []) await loadPack(base + inc, seen);
}

export async function loadContent(url = './content/pack.json') { await loadPack(url, new Set()); }
