# Skyline 3D picture renderer: ray traces simple building models (boxes, roofs, cylinders, spheres) at the game's camera
# (30 degree orthographic, tiles as 2:1 diamonds) with sun, sky light, ambient occlusion, soft shadows and procedural
# materials, and writes PNGs in the game's picture format (scale 2, a lot's diamond on the bottom edge).
# Coordinates in building scripts are game units: x, y in tiles, z in the game's height units (as in sprites.js).
import math
import numpy as np
from scipy.spatial import ConvexHull

K = 32 * math.sqrt(2)                   # metric units per tile edge
ZC = math.cos(math.radians(30))         # screen height per metric height
CAM = np.array([-1.0, -1.0, -1.0 / (math.sqrt(2) * ZC)]); CAM /= np.linalg.norm(CAM)
EPS = 1e-3


def M(x, y, z=0.0):
    return np.array([x * K, y * K, z / ZC], float)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# ---------------- noise ----------------
def hash3(ix, iy, iz, seed=0):
    h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 2654435761 + 977)
    h = h & 0xFFFFFFFF
    h = ((h ^ (h >> 15)) * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 3266489917) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFFFF) / float(0xFFFFFF)


def vnoise(p, seed=0):
    i = np.floor(p).astype(np.int64); f = p - i; u = f * f * (3 - 2 * f)
    r = 0
    for dx in (0, 1):
        wx = u[:, 0] if dx else 1 - u[:, 0]
        for dy in (0, 1):
            wy = u[:, 1] if dy else 1 - u[:, 1]
            for dz in (0, 1):
                wz = u[:, 2] if dz else 1 - u[:, 2]
                r = r + wx * wy * wz * hash3(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return r


def fbm(p, oct=3, seed=0):
    s, a, f, n = 0, 0.5, 1.0, 0
    for o in range(oct):
        s = s + a * vnoise(p * f, seed + o * 31); n += a; a *= 0.5; f *= 2.03
    return s / n


# ---------------- primitives ----------------
class Prim:
    def __init__(self, kind, mat, params, lo, hi):
        self.kind, self.mat, self.p, self.lo, self.hi = kind, mat, params, lo, hi


def cvx(points, side, top=None, **params):
    pts = np.array(points, float); hull = ConvexHull(pts)
    eq = np.unique(np.round(hull.equations, 6), axis=0)
    pr = Prim('cvx', (side, top or side), params, pts.min(0), pts.max(0))
    pr.n = eq[:, :3]; pr.d = -eq[:, 3]
    pr.box0 = pts.min(0)
    return pr


class Scene:
    def __init__(self, w, d, zmax, margin=6):
        self.w, self.d, self.zmax, self.m = w, d, zmax, margin
        self.prims, self.lamps, self.smoke = [], [], []      # smoke: chimney tops for the game's smoke, {x, y, h, n, s, cold}

    def add(self, p):
        p.id = len(self.prims); self.prims.append(p); return p

    # walls: a box; params win_x / win_y (window layouts per visible face), door_x / door_y, shop_x / shop_y ...
    def box(self, x0, y0, x1, y1, z0, z1, side='plaster', top='flat', **params):
        pts = [M(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        return self.add(cvx(pts, side, top, **params))

    def quad_slab(self, a, b, c, dd, thick, mat, edge='fascia', **params):     # a sloped slab from its top quad (game coords)
        top = [M(*p) for p in (a, b, c, dd)]
        bot = [t - np.array([0, 0, thick / ZC]) for t in top]
        return self.add(cvx(top + bot, edge, mat, **params))

    def gable(self, x0, y0, x1, y1, z, rh, wall, roof, axis='y', over=0.05, thick=1.6, **params):
        # walls: the triangular gable ends (wall material); roof: two slabs with an overhang
        if axis == 'y':                                    # ridge along y: slopes face -x and +x, gable ends at y0 and y1
            xm = (x0 + x1) / 2
            self.add(cvx([M(x0, y0, z), M(x1, y0, z), M(x0, y1, z), M(x1, y1, z), M(xm, y0, z + rh), M(xm, y1, z + rh)], wall, wall, **params))
            dz = rh * over / ((x1 - x0) / 2)
            for xe in (x0 - over, x1 + over):
                self.quad_slab((xe, y0 - over, z - dz), (xe, y1 + over, z - dz), (xm, y1 + over, z + rh + 0.6), (xm, y0 - over, z + rh + 0.6), thick, roof)
        else:
            ym = (y0 + y1) / 2
            self.add(cvx([M(x0, y0, z), M(x0, y1, z), M(x1, y0, z), M(x1, y1, z), M(x0, ym, z + rh), M(x1, ym, z + rh)], wall, wall, **params))
            dz = rh * over / ((y1 - y0) / 2)
            for ye in (y0 - over, y1 + over):
                self.quad_slab((x0 - over, ye, z - dz), (x1 + over, ye, z - dz), (x1 + over, ym, z + rh + 0.6), (x0 - over, ym, z + rh + 0.6), thick, roof)

    def cyl(self, x, y, r, z0, z1, side='metal', top='metal', **params):    # r in tiles
        c = M(x, y); rr = r * K
        p = Prim('cyl', (side, top), params, np.array([c[0] - rr, c[1] - rr, z0 / ZC]), np.array([c[0] + rr, c[1] + rr, z1 / ZC]))
        p.c, p.r, p.z0, p.z1 = c[:2], rr, z0 / ZC, z1 / ZC
        return self.add(p)

    def sph(self, x, y, z, r, mat='leaves', **params):                         # r in tiles
        c = M(x, y, z); rr = r * K
        p = Prim('sph', (mat, mat), params, c - rr, c + rr); p.c, p.r = c, rr
        return self.add(p)

    def tree(self, x, y, s=1.0, seed=0, kind='round', z=0.0):
        rnd = np.random.default_rng(seed)
        self.cyl(x, y, 0.018 * s, z, z + 14 * s, 'bark', 'bark')
        if kind == 'conifer':
            for i, (zz, r) in enumerate([(12, .11), (19, .09), (25, .065), (30, .04)]):
                self.sph(x, y, z + zz * s, r * s, 'leaves', seed=seed + i, dark=1)
            return
        for i in range(7):
            a = rnd.uniform(0, 6.28); d = rnd.uniform(0, 0.06) * s
            self.sph(x + math.cos(a) * d, y + math.sin(a) * d, z + (19 + rnd.uniform(-4, 6)) * s, rnd.uniform(0.065, 0.1) * s, 'leaves', seed=seed + i)

    def lamp(self, x, y, z, col, power, rad=0.35, visible=True, size=0.012):
        if visible: self.sph(x, y, z, size, 'lamp', col=col)
        self.lamps.append((M(x, y, z), lin(col), power, rad * K))


# ---------------- tracing ----------------
def clusters(scene):
    # a two-level grouping so most rays skip most primitives: big primitives alone, small ones in groups of 8 by height
    if getattr(scene, '_cl', None) is not None and scene._cl[0] == len(scene.prims): return scene._cl[1]
    big, small = [], []
    for p in scene.prims:
        ext = p.hi - p.lo
        (big if ext[0] * ext[1] > (0.35 * K) ** 2 or ext[2] > 60 else small).append(p)
    small.sort(key=lambda p: (round((p.lo[2] + p.hi[2]) / 20), p.lo[0] + p.lo[1]))
    cl = [([p], p.lo, p.hi) for p in big]
    for i in range(0, len(small), 8):
        g = small[i:i + 8]; cl.append((g, np.min([p.lo for p in g], 0), np.max([p.hi for p in g], 0)))
    scene._cl = (len(scene.prims), cl)
    return cl


def slab(lo, hi, O, inv, tlim):
    t1 = (lo - 0.01 - O) * inv; t2 = (hi + 0.01 - O) * inv
    tn = np.minimum(t1, t2).max(1); tf = np.maximum(t1, t2).min(1)
    return (tf >= np.maximum(tn, 0)) & (tn < tlim)


def trace(scene, O, D, tmax, any_hit=False):
    N = len(O); t = np.full(N, tmax, float); pid = np.full(N, -1); nrm = np.zeros((N, 3))
    inv = 1.0 / np.where(np.abs(D) < 1e-12, 1e-12, D)
    for group, glo, ghi in clusters(scene):
        okg = slab(glo, ghi, O, inv, t)
        if any_hit: okg &= pid < 0
        gi = np.nonzero(okg)[0]
        if not len(gi): continue
        for pr in group:
            ok = slab(pr.lo, pr.hi, O[gi], inv[gi], t[gi])
            if any_hit: ok &= pid[gi] < 0
            c = gi[ok]
            if not len(c): continue
            _hit_prim(pr, O, D, c, t, pid, nrm)
    return t, pid, nrm


def _hit_prim(pr, O, D, c, t, pid, nrm):
        o, d = O[c], D[c]
        if pr.kind == 'cvx':
            den = d @ pr.n.T; num = pr.d - o @ pr.n.T
            with np.errstate(divide='ignore', invalid='ignore'):
                tt = num / den
            ent = den < -1e-12; ext = den > 1e-12
            tE = np.where(ent, tt, -np.inf); k = tE.argmax(1); tnear = tE[np.arange(len(c)), k]
            tfar = np.where(ext, tt, np.inf).min(1)
            par = ((~ent) & (~ext) & (num < 0)).any(1)
            hit = (~par) & (tnear <= tfar) & (tnear > EPS) & (tnear < t[c])
            n = pr.n[k]
            th = tnear
        elif pr.kind == 'sph':
            oc = o - pr.c; b = (oc * d).sum(1); cc = (oc * oc).sum(1) - pr.r ** 2; disc = b * b - cc
            sq = np.sqrt(np.maximum(disc, 0)); th = -b - sq
            hit = (disc > 0) & (th > EPS) & (th < t[c])
            n = (o + d * th[:, None] - pr.c) / pr.r
        else:
            ox, oy = o[:, 0] - pr.c[0], o[:, 1] - pr.c[1]; a = d[:, 0] ** 2 + d[:, 1] ** 2
            b = 2 * (ox * d[:, 0] + oy * d[:, 1]); cc = ox * ox + oy * oy - pr.r ** 2
            disc = b * b - 4 * a * cc; sq = np.sqrt(np.maximum(disc, 0))
            with np.errstate(divide='ignore', invalid='ignore'):
                ts = (-b - sq) / (2 * a)
            zs = o[:, 2] + d[:, 2] * ts
            hs = (disc > 0) & (a > 1e-12) & (ts > EPS) & (zs >= pr.z0) & (zs <= pr.z1)
            with np.errstate(divide='ignore', invalid='ignore'):
                tc = np.where(d[:, 2] < 0, (pr.z1 - o[:, 2]) / d[:, 2], (pr.z0 - o[:, 2]) / d[:, 2])
            px, py = ox + d[:, 0] * tc, oy + d[:, 1] * tc
            hc = (np.abs(d[:, 2]) > 1e-12) & (tc > EPS) & (px * px + py * py <= pr.r ** 2)
            ts = np.where(hs, ts, np.inf); tc = np.where(hc, tc, np.inf)
            th = np.minimum(ts, tc); hit = np.isfinite(th) & (th < t[c])
            side = ts <= tc
            n = np.zeros((len(c), 3))
            n[:, 0] = np.where(side, (ox + d[:, 0] * ts) / pr.r, 0); n[:, 1] = np.where(side, (oy + d[:, 1] * ts) / pr.r, 0)
            n[:, 2] = np.where(side, 0, np.where(d[:, 2] < 0, 1, -1))
        ci = c[hit]; t[ci] = th[hit]; pid[ci] = pr.id; nrm[ci] = n[hit]


def cos_hemi(n, rng):
    N = len(n); u1, u2 = rng.random(N), rng.random(N)
    r = np.sqrt(u1); a = 6.2831853 * u2
    lx, ly, lz = r * np.cos(a), r * np.sin(a), np.sqrt(1 - u1)
    up = np.where(np.abs(n[:, 2:3]) < 0.9, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]]))
    tx = np.cross(up, n); tx /= np.linalg.norm(tx, axis=1, keepdims=True); ty = np.cross(n, tx)
    return tx * lx[:, None] + ty * ly[:, None] + n * lz[:, None]


def normalize(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
