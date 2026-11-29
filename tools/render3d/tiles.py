# Ground tiles: grass, sand and road pieces, rendered in the same light as the buildings (render.py) and saved as the
# game's tile pictures (a 64 x 32 diamond at scale 2 = 128 x 64 px). Textures are periodic, so tiles join without seams:
# grass and sand repeat every 4 x 4 tiles (variant v = (x & 3) + 4 * (y & 3), set by the game), roads every tile.
# Seasons: 0 summer, 1 autumn, 2 winter, 3 spring (the game's SEASON numbers).
import math
import numpy as np
from engine import lin, hash3
from render import LIGHTS, aces, to_srgb

SS = 8                     # rendered at scale 8, saved at scale 2: 16 samples per pixel


def pnoise(x, y, P, seed=0):
    ix = np.floor(x).astype(np.int64); iy = np.floor(y).astype(np.int64); fx = x - ix; fy = y - iy
    ux, uy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    h = lambda a, b: hash3(np.mod(a, P), np.mod(b, P), np.full(a.shape, seed, np.int64), 11)
    return (h(ix, iy) * (1 - ux) + h(ix + 1, iy) * ux) * (1 - uy) + (h(ix, iy + 1) * (1 - ux) + h(ix + 1, iy + 1) * ux) * uy


def pfbm(x, y, P, oct=3, seed=0):
    s, a, n = 0, 0.5, 0
    for o in range(oct):
        f = 2 ** o; s = s + a * pnoise(x * f, y * f, P * f, seed + o * 17); n += a; a *= 0.5
    return s / n


def dots(gx, gy, cells, P, density, seed, r=0.32):
    """random round specks on a periodic grid: returns (mask, random value per speck)"""
    cx, cy = np.floor(gx * cells).astype(np.int64), np.floor(gy * cells).astype(np.int64)
    h = hash3(np.mod(cx, P * cells), np.mod(cy, P * cells), np.full(cx.shape, seed, np.int64), 5)
    ox = hash3(np.mod(cx, P * cells), np.mod(cy, P * cells), np.full(cx.shape, seed + 1, np.int64), 5)
    oy = hash3(np.mod(cx, P * cells), np.mod(cy, P * cells), np.full(cx.shape, seed + 2, np.int64), 5)
    fx, fy = gx * cells - cx - (0.3 + 0.4 * ox), gy * cells - cy - (0.3 + 0.4 * oy)
    return (h < density) & (fx * fx + fy * fy < r * r), hash3(np.mod(cx, P * cells), np.mod(cy, P * cells), np.full(cx.shape, seed + 3, np.int64), 5)


def bumpn(a, b, k):
    n = np.stack([(a - 0.5) * k, (b - 0.5) * k, np.ones_like(a)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


TONES = [('#86934e', '#a39c5e'), ('#6c9444', '#8a9e4e'), ('#5a883d', '#6f9a48')]     # dry, normal, lush: base and highlight


def grass(gx, gy, tone, season):
    P = 4
    big = pfbm(gx * 1.5, gy * 1.5, 6, 3, 1); mid = pfbm(gx * 6, gy * 6, 24, 2, 2)
    f1 = pnoise(gx * 48, gy * 48, 192, 3); f2 = pnoise(gx * 48 + 7.3, gy * 48 + 1.7, 192, 4)
    base, hi = lin(TONES[tone][0]), lin(TONES[tone][1])
    if season == 1: base, hi = base * 0.7 + lin('#94904e') * 0.3, lin('#b09a52')
    if season == 3: base, hi = base * 0.8 + lin('#7fc04e') * 0.2, lin('#a8d468')
    c = base * 0.85 * (0.7 + 0.5 * big[..., None]) * (0.8 + 0.35 * f1[..., None])
    c = np.where((big > 0.62)[..., None], c * 0.6 + hi * 0.4 * (0.8 + 0.4 * f2[..., None]), c)       # sunny, drier patches
    c = np.where((mid < 0.28)[..., None], c * 0.82, c)                                               # clover, darker
    n = bumpn(f1, f2, 1.1)
    c = c * 0.85 + c.mean(-1, keepdims=True) * 0.15                                                 # a little less saturated
    if season in (0, 3) and tone >= 1:
        m, r = dots(gx, gy, 26, P, 0.05 if season == 3 else 0.025, 7)
        pal = np.array([lin('#f4f2ec'), lin('#f2d23c'), lin('#e47aa8'), lin('#b98ad8')])
        c = np.where(m[..., None], pal[(r * 4).astype(int) % 4], c)
    if season == 1:
        m, r = dots(gx, gy, 30, P, 0.06, 9, 0.36)
        pal = np.array([lin('#c8641e'), lin('#a8401e'), lin('#d8a02a'), lin('#7a4a2a')])
        c = np.where(m[..., None], pal[(r * 4).astype(int) % 4] * (0.8 + 0.3 * f2[..., None]), c)
    if season == 2:
        cover = np.clip((big - 0.08) * 6, 0, 1)[..., None] * np.clip(0.8 + (mid[..., None] - 0.2) * 2.5, 0, 1)
        snow = lin('#dfe3e8') * (0.88 + 0.08 * mid[..., None] + 0.05 * f1[..., None])
        c = c * 0.6 * (1 - cover) + snow * cover
        n = bumpn(0.5 + (f1 - 0.5) * 0.25, 0.5 + (f2 - 0.5) * 0.25, 1.0)
        sp, _ = dots(gx, gy, 40, P, 0.06, 13, 0.2)
        c = np.where((sp & (cover[..., 0] > 0.8))[..., None], lin('#ffffff') * 1.15, c)              # sparkle
    return c, n


def sand(gx, gy, season):
    big = pfbm(gx * 1.5, gy * 1.5, 6, 3, 21); f1 = pnoise(gx * 40, gy * 40, 160, 22)
    rip = np.sin((gx * 0.6 + gy * 1.0) * 2 * math.pi * 7 + pfbm(gx * 2, gy * 2, 8, 2, 23) * 6)
    c = lin('#e3d39e') * (0.86 + 0.2 * big[..., None]) * (0.92 + 0.12 * f1[..., None])
    m, r = dots(gx, gy, 22, 4, 0.08, 24, 0.22)
    c = np.where(m[..., None], np.where((r > 0.5)[..., None], lin('#b8a678'), lin('#f4ead0')), c)
    n = bumpn(0.5 + rip * 0.12, 0.5 + rip * 0.2, 1.0)
    if season == 2: c = c * 0.75 + lin('#eef0ee') * 0.25 * (0.9 + 0.2 * big[..., None])
    return c, n


HW = 0.36; A, B = 0.5 - HW, 0.5 + HW


def road(x, y, mask, avenue, season):
    rects = [(A, A, B, B)]
    if mask & 1: rects.append((A, -1, B, B))           # arms reach through the middle square, so their joins are not edges
    if mask & 2: rects.append((A, A, 2, B))
    if mask & 4: rects.append((A, A, B, 2))
    if mask & 8: rects.append((-1, A, B, B))
    dout = np.full(x.shape, 9.0); din = np.full(x.shape, -9.0)
    for (x0, y0, x1, y1) in rects:
        ox = np.maximum(np.maximum(x0 - x, 0), x - x1); oy = np.maximum(np.maximum(y0 - y, 0), y - y1)
        dout = np.minimum(dout, np.hypot(ox, oy))
        din = np.maximum(din, np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y)))
    onroad = dout <= 0
    arms = sum(1 for b in (1, 2, 4, 8) if mask & b)
    # pavement: concrete slabs, with stains
    big = pfbm(x * 3, y * 3, 3, 3, 31); f1 = pnoise(x * 60, y * 60, 60, 32)
    si, sj = np.floor(x * 9), np.floor(y * 9); su, sv = x * 9 - si, y * 9 - sj
    var = hash3(np.mod(si.astype(np.int64), 9), np.mod(sj.astype(np.int64), 9), np.full(x.shape, 33, np.int64), 2)
    pav = lin('#c9c1b0') * (0.86 + 0.16 * var[..., None]) * (0.9 + 0.12 * big[..., None]) * (0.94 + 0.1 * f1[..., None])
    joint = (su < 0.06) | (sv < 0.06)
    pav = np.where(joint[..., None], pav * 0.72, pav)
    n = bumpn(0.5 + np.where(su < 0.06, -0.3, 0), 0.5 + np.where(sv < 0.06, -0.3, 0), 1.0)
    # asphalt
    ab = pfbm(x * 4, y * 4, 4, 3, 41); ag = pnoise(x * 90, y * 90, 90, 42); ag2 = pnoise(x * 90 + 3.1, y * 90 + 5.7, 90, 43)
    asp = lin('#4a4e54') * (0.82 + 0.25 * ab[..., None]) * (0.85 + 0.3 * ag[..., None])
    asp = np.where((ag2 > 0.8)[..., None], asp * 1.35, asp)                                          # light stones in the mix
    vert, hor = (mask & 5) != 0, (mask & 10) != 0
    wear = np.zeros(x.shape)
    for u in (0.31, 0.43, 0.57, 0.69):
        if vert: wear = np.maximum(wear, np.clip(1 - np.abs(x - u) / 0.035, 0, 1) * ((y < A) & bool(mask & 1) | (y > B) & bool(mask & 4) | ((y >= A) & (y <= B))))
        if hor: wear = np.maximum(wear, np.clip(1 - np.abs(y - u) / 0.035, 0, 1) * ((x < A) & bool(mask & 8) | (x > B) & bool(mask & 2) | ((x >= A) & (x <= B))))
    asp = asp * (1 - 0.22 * wear[..., None])
    # repair patches and an oil stain, placed by the mask
    rnd = lambda k: hash3(np.int64(mask + (16 if avenue else 0)), np.int64(k), np.int64(5), 4)
    for k in range(2):
        px, py, pw, ph = 0.2 + rnd(k) * 0.5, 0.2 + rnd(k + 9) * 0.5, 0.06 + rnd(k + 3) * 0.1, 0.05 + rnd(k + 5) * 0.08
        pm = (np.abs(x - px) < pw) & (np.abs(y - py) < ph) & onroad & (rnd(k + 7) > 0.35)
        asp = np.where(pm[..., None], asp * (0.78 if k else 1.18), asp)
    oil = (np.hypot(x - (0.4 + rnd(20) * 0.2), (y - (0.4 + rnd(21) * 0.2)) * 1.3) < 0.035 + 0.02 * ab)
    asp = np.where(oil[..., None], asp * 0.75, asp)
    c = np.where(onroad[..., None], asp, pav)
    n = np.where(onroad[..., None], bumpn(0.5 + (ag - 0.5) * 0.3, 0.5 + (ag2 - 0.5) * 0.3, 1.0), n)
    # kerb stones on the pavement side, a gutter on the road side
    kerb = (~onroad) & (dout < 0.022)
    c = np.where(kerb[..., None], lin('#dcd8ce') * (0.9 + 0.12 * var[..., None]), c)
    c = np.where(((~onroad) & (dout >= 0.022) & (dout < 0.03))[..., None], c * 0.7, c)
    gut = onroad & (din < 0.03)
    c = np.where(gut[..., None], c * 0.75, c)
    # drains along the kerb and a manhole
    for t in (0.25, 0.75):
        for (gx0, gy0) in ((A + 0.012, t), (B - 0.012, t), (t, A + 0.012), (t, B - 0.012)):
            dm = (np.abs(x - gx0) < 0.014) & (np.abs(y - gy0) < 0.03) if gx0 in (A + 0.012, B - 0.012) else (np.abs(x - gx0) < 0.03) & (np.abs(y - gy0) < 0.014)
            dm &= gut
            c = np.where(dm[..., None], np.where((((x + y) * 160) % 1 < 0.5)[..., None], lin('#2a2c30'), lin('#6a6c70')), c)
    if mask in (5, 10, 15, 7, 11, 13, 14) or rnd(30) > 0.5:
        mx, my = (0.58, 0.3) if mask & 5 else (0.3, 0.58)
        dd = np.hypot(x - mx, (y - my))
        c = np.where(((dd < 0.028) & onroad)[..., None], np.where((dd > 0.022)[..., None], lin('#3a3c40'), lin('#5c5e62') * (0.85 + 0.3 * (((x - y) * 200) % 1 < 0.5)[..., None])), c)
    # markings
    paint = np.zeros(x.shape, bool); white = lin('#ecebe4'); yellow = lin('#e8d070')
    if avenue and arms <= 2 and mask in (1, 2, 4, 8, 5, 10):
        ax = bool(mask & 5); u, v = (x, y) if ax else (y, x)
        med = np.abs(u - 0.5) < 0.045
        medk = med & (np.abs(u - 0.5) > 0.036)
        c = np.where(med[..., None], np.where(medk[..., None], lin('#dcd8ce'), lin('#5f9a46') * (0.7 + 0.5 * pnoise(x * 50, y * 50, 50, 51)[..., None])), c)
        sh, _ = dots(x, y, 12, 1, 0.55, 52, 0.42)
        c = np.where((sh & med & ~medk)[..., None], lin('#3f7a34') * (0.8 + 0.3 * ag[..., None]), c)
        if season == 2: c = np.where((med & ~medk)[..., None], lin('#dfe3e8') * (0.85 + 0.1 * ag[..., None]), c)
        if season == 1: c = np.where((med & ~medk)[..., None], c * 0.7 + lin('#a08a40') * 0.3, c)
        for o in (0.29, 0.71):
            paint |= (np.abs(u - o) < 0.008) & ((v * 5) % 1 < 0.5) & onroad
        mcol = white
    elif arms <= 2:
        cx = np.abs(x - 0.5) < 0.009; cy = np.abs(y - 0.5) < 0.009
        dy, dx = (y * 5) % 1 < 0.55, (x * 5) % 1 < 0.55
        if mask & 1: paint |= cx & (y <= 0.5) & dy
        if mask & 4: paint |= cx & (y >= 0.5) & dy
        if mask & 8: paint |= cy & (x <= 0.5) & dx
        if mask & 2: paint |= cy & (x >= 0.5) & dx
        mcol = yellow
    else:
        z = lambda u: ((u * 26) % 1) < 0.5
        if mask & 1: paint |= (x > A + 0.03) & (x < B - 0.03) & (y > 0.03) & (y < 0.115) & z(x)
        if mask & 4: paint |= (x > A + 0.03) & (x < B - 0.03) & (y > 0.885) & (y < 0.97) & z(x)
        if mask & 8: paint |= (y > A + 0.03) & (y < B - 0.03) & (x > 0.03) & (x < 0.115) & z(y)
        if mask & 2: paint |= (y > A + 0.03) & (y < B - 0.03) & (x > 0.885) & (x < 0.97) & z(y)
        mcol = white
    fade = 0.45 if season == 2 else 0.85
    c = np.where(paint[..., None], c * (1 - fade) + mcol * fade * (0.85 + 0.2 * ag[..., None]), c)
    if season == 2:                                         # winter: snow on the pavement, banks along the kerb, slush on the road
        sn = lin('#dfe3e8') * (0.9 + 0.1 * big[..., None])
        trod = pfbm(x * 7, y * 7, 7, 2, 61)
        pv = (~onroad)
        c = np.where(pv[..., None], np.where((trod < 0.42)[..., None], c * 0.5 + sn * 0.5, sn), c)
        bank = onroad & (din < 0.045 + 0.02 * ab)
        c = np.where(bank[..., None], sn * (0.85 + 0.15 * ag[..., None]), c)
        slush = onroad & ~bank & (wear < 0.3) & (ab > 0.55)
        c = np.where(slush[..., None], c * 0.5 + lin('#b8bcc0') * 0.5, c)
        c = np.where((onroad & ~bank)[..., None], c * 0.88, c)                                         # wet, darker
    return c, n


def shade(alb, n, light):
    Lc = LIGHTS[light]
    ndl = np.clip((n * Lc['L']).sum(-1), 0, 1)[..., None]
    skyirr = Lc['gnd'] * (0.5 - 0.5 * n[..., 2:3]) + (Lc['hor'] * 0.5 + Lc['zen'] * 0.5) * (0.5 + 0.5 * n[..., 2:3])
    col = alb * (Lc['sun'] * ndl + skyirr * 1.15)
    return to_srgb(aces(col * Lc['exp']))


def tile(fn, lights=('day', 'dusk', 'night')):
    """fn(x, y) -> albedo, normal on the tile (x, y in 0..1). Returns {light: RGBA uint8 128x64}."""
    W, H = 64 * SS, 32 * SS
    jj, ii = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
    u, v = jj / SS - 32, ii / SS
    x = (u / 32 + v / 16) / 2; y = (v / 16 - u / 32) / 2
    e = 0.7 / 32                        # a little bleed past the edge, so neighbouring tiles overlap instead of showing a seam
    inside = (x >= -e) & (x <= 1 + e) & (y >= -e) & (y <= 1 + e)
    xc, yc = np.clip(x, 0, 0.99999), np.clip(y, 0, 0.99999)
    alb, n = fn(xc, yc)
    out = {}
    f = SS // 2
    for L in lights:
        col = shade(alb, n, L)
        rgba = np.concatenate([col * inside[..., None], inside[..., None].astype(float)], -1)
        rgba = rgba.reshape(H // f, f, W // f, f, 4).mean((1, 3))
        rgb = np.where(rgba[..., 3:] > 0, rgba[..., :3] / np.maximum(rgba[..., 3:], 1e-6), 0)
        out[L] = (np.clip(np.concatenate([rgb, rgba[..., 3:]], -1), 0, 1) * 255 + 0.5).astype(np.uint8)
    return out


def grass_tile(tone, v, season):
    cx, cy = v & 3, v >> 2
    return tile(lambda x, y: grass(cx + x, cy + y, tone, season))


def sand_tile(v, season):
    cx, cy = v & 3, v >> 2
    return tile(lambda x, y: sand(cx + x, cy + y, season))


def road_tile(mask, avenue, season):
    return tile(lambda x, y: road(x, y, mask, avenue, season))
