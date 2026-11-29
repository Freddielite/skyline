// Turns folders of PNG art into game content: trimmed pictures packed into atlases + a pack.json, like TexturePacker.
//   npm run packs                 pack every folder in art/ (each folder is one pack)
//   npm run packs:check           only check the pictures (lot fit, anchors), write nothing
//   node tools/pack.mjs art/mypack --strict --webp
//
// Folder layout, inside art/<packname>/ :
//   looks/res.1/*.png  looks/com.2/*.png  looks/ind.1/*.png   more looks for homes, shops and industry (res|com|ind . level 1-4)
//   looks/res.1/_all   (an empty file named _all) = use only these looks for that group, not half drawn / half pack
//   buildings/<key>/picture.png + building.json               a new building (see "Adding content" in README.md)
//   replace/<id>.png                                          a new picture for a building the game already has
//   tiles/<grass|sand|road>/<name>-s<season>.png              rendered ground and road tiles (0.9.5), 128 x 64, see tools/render3d/tiles.py
//   <any picture>.json next to a look or replacement           extra fields for it, e.g. {"smoke": [{"x":0.84,"y":0.24,"h":88,"n":8,"s":1}]}
//   _webp (an empty file in the pack folder)                   write this pack's atlases as WebP (smaller download)
// Pictures: scale 2 (320 px wide for a 1x1 lot), the lot's diamond centred on the bottom edge. Anything taller is fine;
// nothing may reach past the lot's sides or front edges (rule 6). A building.json may set "anchor": [ox, oy] in picture pixels.
// Lights (0.9.4): next to name.png (day) a picture may have name.dusk.png, name.night.png and name.dark.png (night with the
// power off). Same size and shape as the day picture; each light is packed into its own atlas with the same layout, so the
// game loads only the light it is showing. Without them the game paints dusk and night over the day picture, as before.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2), flag = (f) => args.includes(f), dirs = args.filter((a) => !a.startsWith('--'));
const CHECK = flag('--check'), STRICT = flag('--strict'), WEBP_ALL = flag('--webp');
const ROOT = new URL('..', import.meta.url).pathname, ART = path.join(ROOT, 'art'), CONTENT = path.join(ROOT, 'public', 'content');
const S = 2, PAD = 2, MAXW = 2048, MAXH = 2048;
let problems = 0, warns = 0;
const say = (m) => console.log(m), warn = (m) => { warns++; console.log('  warn: ' + m); };

const LIGHTS = ['dusk', 'night', 'dark'];
const isVariant = (f) => /\.(dusk|night|dark)\.png$/i.test(f);
const list = (d, ext) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.toLowerCase().endsWith(ext) && !isVariant(f)).sort() : []);
const { BT } = await import('../src/game/buildings.js');
const subdirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => fs.statSync(path.join(d, f)).isDirectory()).sort() : []);

// alpha bounds and lot-fit check of one picture. w, d = lot size in tiles. Returns the trimmed frame and the anchor.
async function prepare(file, w, d, anchor) {
  const img = await loadImage(file), W = img.width, H = img.height;
  const c = createCanvas(W, H), g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  const lw = W / S, lh = H / S;
  const oxL = anchor ? anchor[0] / S : d * 32 + (lw - (w + d) * 32) / 2, oyL = anchor ? anchor[1] / S : lh - (w + d) * 16;
  let spill = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = px[(y * W + x) * 4 + 3]; if (a < 8) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (a < 60) continue;
    const lx = (x + 0.5) / S - oxL, ly = (y + 0.5) / S - oyL;                 // logical units, relative to the lot's back corner
    const yMax = lx <= (w - d) * 32 ? d * 16 + (lx + d * 32) * 0.5 : (w + d) * 16 - (lx - (w - d) * 32) * 0.5;
    if (lx < -d * 32 - 2 || lx > w * 32 + 2 || ly > yMax + 2) spill++;
  }
  if (x1 < 0) throw new Error('picture is empty');
  const X0 = Math.max(0, Math.floor((x0 - 2) / 4) * 4), Y0 = Math.max(0, Math.floor((y0 - 2) / 4) * 4);
  const X1 = Math.min(W, Math.ceil((x1 + 3) / 4) * 4), Y1 = Math.min(H, Math.ceil((y1 + 3) / 4) * 4);
  const fw = X1 - X0, fh = Y1 - Y0, t = createCanvas(fw, fh); t.getContext('2d').drawImage(c, X0, Y0, fw, fh, 0, 0, fw, fh);
  const vc = {};                                              // the other lights, cut with the same frame
  for (const L of LIGHTS) {
    const vf = file.replace(/\.png$/i, '.' + L + '.png'); if (!fs.existsSync(vf)) continue;
    const vi = await loadImage(vf); if (vi.width !== W || vi.height !== H) { warn(path.basename(vf) + ': not the same size as the day picture, skipped'); continue; }
    const v = createCanvas(fw, fh); v.getContext('2d').drawImage(vi, X0, Y0, fw, fh, 0, 0, fw, fh); vc[L] = v;
  }
  return { c: t, vc, fw, fh, ox: Math.round(oxL * S - X0), oy: Math.round(oyL * S - Y0), spill, W, H };
}

// shelf packing: tall pictures first, rows left to right, a new atlas when one is full
function packAtlas(items) {
  items.sort((a, b) => b.fh - a.fh);
  const sheets = []; let cur = null, x = PAD, y = PAD, rowH = 0;
  const fresh = () => { cur = { items: [], w: 0, h: 0 }; sheets.push(cur); x = PAD; y = PAD; rowH = 0; };
  fresh();
  for (const it of items) {
    if (x + it.fw + PAD > MAXW) { x = PAD; y += rowH + PAD; rowH = 0; }
    if (y + it.fh + PAD > MAXH) { fresh(); }
    it.x = x; it.y = y; cur.items.push(it); x += it.fw + PAD; rowH = Math.max(rowH, it.fh);
    cur.w = Math.max(cur.w, x); cur.h = Math.max(cur.h, y + rowH + PAD);
  }
  return sheets;
}
const roundUp = (n) => Math.ceil(n / 4) * 4;

async function buildPack(packDir) {
  const name = path.basename(packDir), out = path.join(CONTENT, 'packs', name), WEBP = WEBP_ALL || fs.existsSync(path.join(packDir, '_webp'));
  say(`\n== ${name}`);
  const groups = {}, pack = { atlases: {}, buildings: [], looks: {}, replace: {}, tiles: {} }, stat = { pics: 0, spill: 0 };
  const extra = (file) => { const j = file.replace(/\.png$/i, '.json'); try { return fs.existsSync(j) ? JSON.parse(fs.readFileSync(j, 'utf8')) : null; } catch (e) { warn(path.basename(j) + ': not valid JSON'); return null; } };
  const add = (g, it) => (groups[g] = groups[g] || []).push(it);
  const check = (it, label) => { stat.pics++; if (it.spill > 8) { stat.spill++; problems++; say(`  SPILL ${label}: ${it.spill} px outside the lot (rule 6)`); } };

  for (const grp of subdirs(path.join(packDir, 'looks'))) {
    const m = /^(res|com|ind)\.([1-4])$/.exec(grp); if (!m) { warn('looks/' + grp + ' is not res|com|ind . 1-4'); continue; }
    const files = list(path.join(packDir, 'looks', grp), '.png');
    for (const f of files) {
      try { const it = await prepare(path.join(packDir, 'looks', grp, f), 1, 1, null); it.extra = extra(path.join(packDir, 'looks', grp, f)); it.kind = 'look'; it.group = grp; it.label = grp + '/' + f; check(it, it.label); add('looks-' + grp.replace('.', '-'), it); } catch (e) { problems++; say(`  ERROR ${grp}/${f}: ${e.message}`); }
    }
    if (files.length) pack.looks[grp] = { all: fs.existsSync(path.join(packDir, 'looks', grp, '_all')), list: [] };
  }
  for (const key of subdirs(path.join(packDir, 'buildings'))) {
    const dir = path.join(packDir, 'buildings', key);
    try {
      const def = JSON.parse(fs.readFileSync(path.join(dir, 'building.json'), 'utf8')); def.key = def.key || key;
      const it = await prepare(path.join(dir, 'picture.png'), def.w || 1, def.d || 1, def.anchor || null); it.kind = 'building'; it.def = def; it.label = 'buildings/' + key; check(it, it.label); add('buildings', it);
    } catch (e) { problems++; say(`  ERROR buildings/${key}: ${e.message}`); }
  }
  for (const f of list(path.join(packDir, 'replace'), '.png')) {
    const id = path.basename(f, '.png');
    try {
      const def = BT[+id]; if (!def) throw new Error('the game has no building ' + id);
      const it = await prepare(path.join(packDir, 'replace', f), def.w || 1, def.d || 1, null); it.extra = extra(path.join(packDir, 'replace', f)); it.kind = 'replace'; it.id = id; it.label = 'replace/' + f + ' (' + def.key + ')'; check(it, it.label); add('replace', it);
    } catch (e) { problems++; say(`  ERROR replace/${f}: ${e.message}`); }
  }
  for (const kind of subdirs(path.join(packDir, 'tiles'))) {          // ground tiles: one atlas group per kind and season
    for (const f of list(path.join(packDir, 'tiles', kind), '.png')) {
      const key = kind + '/' + path.basename(f, '.png'), se = (/-s(\d)$/.exec(key) || [0, '0'])[1];
      try { const it = await prepare(path.join(packDir, 'tiles', kind, f), 1, 1, null); it.kind = 'tile'; it.key = key; it.label = 'tiles/' + key; check(it, it.label); add(`tiles-${kind}-s${se}`, it); } catch (e) { problems++; say(`  ERROR tiles/${key}: ${e.message}`); }
    }
  }
  say(`  ${stat.pics} pictures checked, ${stat.spill} reach outside their lot`);
  if (CHECK || !stat.pics) return;

  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  let bytes = 0, decoded = 0;
  for (const [g, items] of Object.entries(groups)) {
    const sheets = packAtlas(items);
    for (let s = 0; s < sheets.length; s++) {
      const sh = sheets[s], W = roundUp(sh.w), H = roundUp(sh.h), c = createCanvas(W, H), cx = c.getContext('2d');
      for (const it of sh.items) cx.drawImage(it.c, it.x, it.y);
      const id = `${g}-${s}`, ext = WEBP ? '.webp' : '.png', enc = (cv) => (WEBP ? cv.toBuffer('image/webp', 92) : cv.toBuffer('image/png'));
      const buf = enc(c); fs.writeFileSync(path.join(out, id + ext), buf); bytes += buf.length; decoded += W * H * 4; pack.atlases[id] = id + ext;
      const lit = {};
      for (const L of LIGHTS) {                                 // one atlas per light, same layout as the day atlas
        if (!sh.items.some((it) => it.vc[L])) continue;
        const v = createCanvas(W, H), vx = v.getContext('2d');
        for (const it of sh.items) vx.drawImage(it.vc[L] || it.c, it.x, it.y);
        const vid = `${id}.${L}`, vb = enc(v); fs.writeFileSync(path.join(out, vid + ext), vb); bytes += vb.length; pack.atlases[vid] = vid + ext; lit[L] = vid;
      }
      for (const it of sh.items) {
        const spec = { atlas: id, frame: [it.x, it.y, it.fw, it.fh], ox: it.ox, oy: it.oy };
        const own = Object.fromEntries(Object.entries(lit).filter(([L]) => it.vc[L])); if (Object.keys(own).length) spec.lights = own;
        if (it.extra) Object.assign(spec, it.extra);
        if (it.kind === 'look') pack.looks[it.group].list.push(spec);
        else if (it.kind === 'building') pack.buildings.push({ ...it.def, sprite: spec });
        else if (it.kind === 'tile') pack.tiles[it.key] = spec;
        else pack.replace[it.id] = spec;
      }
    }
  }
  fs.writeFileSync(path.join(out, 'pack.json'), JSON.stringify(pack));
  // the root pack.json includes every pack folder
  const rootFile = path.join(CONTENT, 'pack.json'), root = fs.existsSync(rootFile) ? JSON.parse(fs.readFileSync(rootFile, 'utf8')) : {};
  root.includes = root.includes || []; const inc = `packs/${name}/pack.json`; if (!root.includes.includes(inc)) root.includes.push(inc);
  fs.writeFileSync(rootFile, JSON.stringify(root, null, 2));
  say(`  wrote ${Object.keys(pack.atlases).length} atlas(es), ${(bytes / 1048576).toFixed(2)} MB, ${Object.values(pack.looks).reduce((n, l) => n + l.list.length, 0)} looks, ${pack.buildings.length} buildings, ${Object.keys(pack.replace).length} replacements; ${(decoded / 1048576).toFixed(1)} MB in memory per light when all are in use`);
}

const todo = dirs.length ? dirs.map((d) => path.resolve(d)) : subdirs(ART).map((d) => path.join(ART, d));
if (!todo.length) { say('Nothing to pack: put folders of art in art/<packname>/ (see the top of tools/pack.mjs).'); process.exit(0); }
for (const d of todo) await buildPack(d);
say(`\n${problems ? problems + ' problem(s)' : 'No problems'}${warns ? ', ' + warns + ' warning(s)' : ''}.`);
if (STRICT && problems) process.exit(1);
