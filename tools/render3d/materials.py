# Procedural materials. Every function gets the hit points (metric), geometric normals and the primitive, and fills
# an output dict: alb (albedo, linear), nrm (shading normal), refl (glass reflectivity), win (window random number,
# -1 if not a window), wcol (light colour behind the window when lit), glow (emissive at dusk and night).
import numpy as np
from engine import K, ZC, lin, fbm, vnoise, hash3, normalize


def cols(a, b, n, frac=0.5):
    w = (b - a) / n
    return [(a + w * (i + (1 - frac) / 2), a + w * (i + (1 + frac) / 2)) for i in range(n)]


def rows(base, fh, n, frac=0.55, off=0.28):
    return [(base + fh * (i + off), base + fh * (i + off + frac)) for i in range(n)]


def face_coords(P, N, pr):
    xt, yt, zg = P[:, 0] / K, P[:, 1] / K, P[:, 2] * ZC
    fx = np.abs(N[:, 0]) > np.abs(N[:, 1])
    s = np.where(fx, yt, xt)                    # along the face, in tiles
    return s, zg, fx


def out(n):
    return dict(alb=np.zeros((n, 3)), refl=np.zeros(n), win=np.full(n, -1.0), wcol=np.zeros((n, 3)), glow=np.zeros((n, 3)))


def wall_base(kind, col, P, N, s, zg):
    c = lin(col)[None, :].repeat(len(P), 0)
    q = np.stack([P[:, 0] + P[:, 1], P[:, 2], P[:, 0] - P[:, 1]], 1)
    big = fbm(q * 0.08, 3, 5)[:, None]; fine = vnoise(q * 1.7, 9)[:, None]
    if kind == 'brick':
        ch = 0.55; row = np.floor(P[:, 2] / ch); along = (P[:, 0] + P[:, 1]) / 1.25 + row * 0.5
        bi = np.floor(along); fu = along - bi; fv = P[:, 2] / ch - row
        var = hash3(bi.astype(np.int64), row.astype(np.int64), 3)[:, None]
        c = c * (0.78 + 0.4 * var) * (0.9 + 0.2 * big)
        mortar = ((fv < 0.16) | (fu < 0.07))[:, None]
        c = np.where(mortar, lin('#b9b2a4') * (0.85 + 0.2 * big), c)
    elif kind == 'siding':
        fv = (P[:, 2] / 0.9) % 1
        c = c * (0.93 + 0.1 * big) * np.where(fv[:, None] < 0.14, 0.72, 1.0)
    elif kind == 'panel':
        gu = ((P[:, 0] + P[:, 1]) / 6.0) % 1; gv = (P[:, 2] / 5.2) % 1
        c = c * (0.92 + 0.12 * big + 0.05 * fine) * np.where(((gu < 0.025) | (gv < 0.03))[:, None], 0.8, 1.0)
    elif kind == 'corr':                        # corrugated metal cladding: vertical ribs
        fu = ((P[:, 0] + P[:, 1]) / 0.75) % 1
        c = c * (0.9 + 0.14 * big) * (0.84 + 0.3 * np.abs(np.sin(fu * 3.1416)))[:, None]
    else:                                       # plaster, render, painted concrete
        c = c * (0.9 + 0.16 * big + 0.06 * fine)
    # weathering: darker near the ground, faint streaks
    ground = np.clip(1 - P[:, 2] / 6.0, 0, 1)[:, None]
    streak = vnoise(np.stack([(P[:, 0] + P[:, 1]) * 0.9, P[:, 2] * 0.06, P[:, 0] * 0], 1), 21)[:, None]
    return c * (1 - 0.22 * ground) * (0.94 + 0.08 * streak)


def windows(o, idx, s, zg, spec, pr, fid, light_hint=None):
    """paints windows of one face into o at indices idx"""
    if spec is None or not len(idx): return np.zeros(len(idx), bool)
    frame = lin(spec.get('frame', '#f2efe8')); glass_tint = lin(spec.get('tint', '#1d2a33'))
    any_w = np.zeros(len(idx), bool)
    sv, zv = s[idx], zg[idx]
    for ci, (a, b) in enumerate(spec['cols']):
        inx = (sv > a) & (sv < b)
        if not inx.any(): continue
        for ri, (z0, z1) in enumerate(spec['rows']):
            if (ci, ri) in spec.get('skip', ()): continue
            m = inx & (zv > z0) & (zv < z1)
            sill = inx & (zv > z0 - 0.9) & (zv <= z0) & spec.get('sill', True)
            if sill.any():
                j = idx[sill]; o['alb'][j] = frame * 0.95
            if not m.any(): continue
            j = idx[m]; lu = (sv[m] - a) / (b - a); lv = (zv[m] - z0) / (z1 - z0)
            fw = spec.get('fwid', 0.09)
            fr = (lu < fw) | (lu > 1 - fw) | (lv < fw * 1.2) | (lv > 1 - fw * 1.2)
            mull = spec.get('mull', 'cross')
            if mull in ('cross', 'vert'): fr |= np.abs(lu - 0.5) < fw * 0.45
            if mull == 'cross': fr |= np.abs(lv - 0.62) < fw * 0.55
            if mull == 'grid': fr |= (np.abs((lu * 3) % 1 - 0.5) > 0.5 - fw * 0.6) | (np.abs(lv - 0.5) < fw * 0.5)
            rnd = hash3(np.full(len(j), pr.id * 131 + fid * 17, np.int64), np.full(len(j), ci, np.int64), np.full(len(j), ri, np.int64), 7)
            gl = ~fr
            jg = j[gl]
            # interior: dark room with curtains or blinds on some windows
            cur = (rnd[gl] > 0.45) & ((lu[gl] < 0.28 + 0.1 * rnd[gl]) | (lu[gl] > 0.78 - 0.1 * rnd[gl])) & (not spec.get('curtain'))
            blind = (rnd[gl] < 0.18) & (lv[gl] > 0.55) & (not spec.get('curtain'))
            inter = glass_tint * ((0.6 + 0.6 * rnd[gl][:, None]) if not spec.get('curtain') else (0.8 + 0.25 * rnd[gl][:, None]))
            ccol = np.array([lin('#e9dcc0'), lin('#c9d6e0'), lin('#d8b8a0'), lin('#efe9df')])[(rnd[gl] * 4).astype(int) % 4]
            inter = np.where((cur | blind)[:, None], ccol * 0.45, inter)
            # top of the opening in the lintel's shade
            shade = np.where(lv[gl] > 0.86, 0.55, 1.0)[:, None]
            o['alb'][jg] = inter * shade
            o['refl'][jg] = spec.get('refl', 0.55) * (0.8 + 0.4 * rnd[gl])
            o['win'][jg] = rnd[gl]
            warm = np.array([lin('#ffd08a'), lin('#ffe2b0'), lin('#fff1d6'), lin('#ffc070')])[(rnd[gl] * 13).astype(int) % 4]
            o['wcol'][jg] = np.where((cur | blind)[:, None], warm * 0.75, warm) * (0.75 + 0.5 * hash3((lu[gl] * 5).astype(np.int64), (lv[gl] * 3).astype(np.int64), np.int64(ci * 7 + ri), 3)[:, None])
            o['alb'][j[fr]] = frame
            any_w[m] = True
    return any_w


def m_wall(P, N, pr, kind):
    n = len(P); o = out(n); o['nrm'] = N.copy()
    s, zg, fx = face_coords(P, N, pr)
    o['alb'][:] = wall_base(kind, pr.p.get('col', '#e9e2d3'), P, N, s, zg)
    # string courses / cornice bands
    for (z0, z1, c) in pr.p.get('bands', []):
        m = (zg > z0) & (zg < z1); o['alb'][m] = lin(c) * (0.92 + 0.1 * fbm(P[m] * 0.3, 2, 4))[:, None]
    for fid, (face, sel) in enumerate((('y', ~fx & (N[:, 1] > 0)), ('x', fx & (N[:, 0] > 0)))):
        idx = np.nonzero(sel)[0]
        if not len(idx): continue
        shop = pr.p.get('shop_' + face)
        if shop:
            a, b, z0, z1 = shop['a'], shop['b'], shop['z0'], shop['z1']
            m = (s[idx] > a) & (s[idx] < b) & (zg[idx] > z0) & (zg[idx] < z1); j = idx[m]
            lu = (s[j] - a) / (b - a); lv = (zg[j] - z0) / (z1 - z0)
            n_p = shop.get('panes', 4)
            fr = ((lu * n_p) % 1 < 0.06) | (lv < 0.12) | (lv > 0.94) | (np.abs(lv - 0.78) < 0.025)
            door = (np.abs(lu - shop.get('door', 0.5)) < 0.09) & (lv < 0.74)
            g = ~fr
            fcol = lin(shop.get('frame', '#2b2f33'))
            stock = fbm(np.stack([lu * 30, lv * 12, lu * 0], 1)[g], 2, 11)
            pal = np.array([lin('#c9a46a'), lin('#8fa8c0'), lin('#d88a7a'), lin('#9ac08a'), lin('#e8e0d0')])
            pk = (hash3((lu[g] * 18).astype(np.int64), (lv[g] * 6).astype(np.int64), np.int64(3), 9) * 5).astype(int) % 5
            inter = pal[pk] * (0.35 + 0.5 * stock)[:, None]
            inter = np.where(lv[g][:, None] < 0.3, lin('#8a7a6a') * 0.5, inter)
            inter = np.where(lv[g][:, None] > 0.82, lin('#f4efe2') * 0.8, inter)      # the lit ceiling inside
            o['alb'][j[g]] = inter; o['refl'][j[g]] = 0.5; o['win'][j[g]] = 0.0; o['shop'] = True
            hue = hash3((lu[g] * 40).astype(np.int64), (lv[g] * 14).astype(np.int64), np.int64(5), 2)
            o['wcol'][j[g]] = lin('#ffe7c2') * (0.6 + 0.4 * stock)[:, None] * np.where(hue[:, None] > 0.8, lin('#ffb0a0') / lin('#ffe7c2'), 1.0)
            o['alb'][j[fr]] = fcol
            o['alb'][j[door & fr]] = fcol
            if 'sign' in shop:
                sz0, sz1, scol, tcol = shop['sign']
                m2 = (s[idx] > a) & (s[idx] < b) & (zg[idx] > sz0) & (zg[idx] < sz1); j2 = idx[m2]
                lu2 = (s[j2] - a) / (b - a); lv2 = (zg[j2] - sz0) / (sz1 - sz0)
                letters = (lu2 > 0.25) & (lu2 < 0.75) & (lv2 > 0.25) & (lv2 < 0.75) & (((lu2 * 22) % 1) < 0.62) & (hash3((lu2 * 22).astype(np.int64), np.int64(1), np.int64(1), 8) > 0.15)
                o['alb'][j2] = np.where(letters[:, None], lin(tcol), lin(scol))
                o['glow'][j2] = np.where(letters[:, None], lin(tcol) * 3.0, lin(scol) * 0.35)
        for dd in pr.p.get('door_' + face, []):
            a, b, z1, dc = dd[:4]; z0 = pr.lo[2] * ZC
            m = (s[idx] > a) & (s[idx] < b) & (zg[idx] < z1) & (zg[idx] > z0); j = idx[m]
            lu = (s[j] - a) / (b - a); lv = (zg[j] - z0) / (z1 - z0)
            if len(dd) > 4 and dd[4] == 'roller':
                c = lin(dc)[None].repeat(len(j), 0) * np.where(((lv * 14) % 1 < 0.25)[:, None], 0.75, 1.0)
                c = np.where(((lu < 0.04) | (lu > 0.96) | (lv > 0.95))[:, None], lin('#5a5f66'), c)
                o['alb'][j] = c; continue
            if len(dd) > 4 and dd[4] == 'glass':
                fr = (lu < 0.08) | (lu > 0.92) | (lv > 0.94) | (np.abs(lu - 0.5) < 0.03)
                o['alb'][j] = np.where(fr[:, None], lin(dc), lin('#2a3640')); o['refl'][j] = np.where(fr, 0, 0.5)
                o['win'][j] = np.where(fr, -1, 0.0); o['wcol'][j] = lin('#fff0d8') * 1.2; continue
            fr = (lu < 0.1) | (lu > 0.9) | (lv > 0.93)
            panel = ((np.abs(lu - 0.5) > 0.12) & (np.abs(lu - 0.5) < 0.32) & ((np.abs(lv - 0.3) < 0.15) | (np.abs(lv - 0.68) < 0.15)))
            c = lin(dc)[None].repeat(len(j), 0) * np.where(panel[:, None], 0.8, 1.0)
            c = np.where(fr[:, None], lin('#efebe2'), c)
            c = np.where(((lv > 0.75) & (lv < 0.9) & (np.abs(lu - 0.5) < 0.3))[:, None], lin('#2a3640'), c)
            o['alb'][j] = c
        windows(o, idx, s, zg, pr.p.get('win_' + face), pr, fid)
    return o


def m_roof_tiles(P, N, pr):
    n = len(P); o = out(n)
    col = lin(pr.p.get('col', '#7a3d30'))
    along = np.where(np.abs(N[:, 0]) > np.abs(N[:, 1]), P[:, 1], P[:, 0])
    rowc = P[:, 2] / 0.8; row = np.floor(rowc); fv = rowc - row
    tc = along / 1.1 + row * 0.5; ti = np.floor(tc); fu = tc - ti
    var = hash3(ti.astype(np.int64), row.astype(np.int64), np.int64(4), 1)[:, None]
    big = fbm(P * 0.07, 3, 2)[:, None]
    c = col * (0.75 + 0.35 * var) * (0.85 + 0.3 * big)
    c = c * np.where(fv[:, None] < 0.22, 0.62, 1.0) * np.where(fu[:, None] < 0.06, 0.8, 1.0)
    moss = fbm(P * 0.25, 3, 8)[:, None]
    c = np.where(moss > 0.68, c * 0.6 + lin('#5d6b3a') * 0.4, c)
    o['alb'][:] = c
    bump = (0.5 - fv)[:, None] * 0.25
    o['nrm'] = normalize(N + np.array([0, 0, 1.0]) * bump)
    if pr.p.get('solar'):
        x0, x1, y0, y1 = pr.p['solar']; xt, yt = P[:, 0] / K, P[:, 1] / K
        m = (xt > x0) & (xt < x1) & (yt > y0) & (yt < y1)
        gu = ((yt[m] - y0) / (y1 - y0) * 4) % 1; gv = ((P[m, 2]) / 2.2) % 1
        cell = (gu < 0.05) | (gv < 0.06)
        o['alb'][m] = np.where(cell[:, None], lin('#b8c0c8'), lin('#1c2a44') * (0.8 + 0.3 * vnoise(P[m] * 0.6, 3))[:, None])
        o['refl'][m] = np.where(cell, 0, 0.35)
    return o


def m_flat(P, N, pr):
    n = len(P); o = out(n); o['nrm'] = N.copy()
    q = P * np.array([1, 1, 0.0])
    c = lin(pr.p.get('rcol', '#8b8d8f')) * 0.62 * (0.82 + 0.25 * fbm(q * 0.15, 3, 12)[:, None] + 0.08 * vnoise(q * 2.5, 13)[:, None])
    if pr.p.get('seams'):
        along = P[:, 1] if pr.p['seams'] == 'y' else P[:, 0]
        c = c * np.where(((along / 1.2) % 1 < 0.12)[:, None], 0.72, 1.0)
    if pr.p.get('lawn'):
        x0, y0, x1, y1 = pr.p['lawn']; xt, yt = P[:, 0] / K, P[:, 1] / K
        g = (xt > x0) & (xt < x1) & (yt > y0) & (yt < y1)
        c[g] = lin('#6f9a45') * (0.7 + 0.5 * fbm(q[g] * 0.1, 3, 30)[:, None]) * (0.85 + 0.25 * vnoise(q[g] * 1.6, 31)[:, None])
    if pr.p.get('skylights'):
        n_, ax = pr.p['skylights']; xt, yt = P[:, 0] / K, P[:, 1] / K
        u_ = (xt - pr.lo[0] / K) / ((pr.hi[0] - pr.lo[0]) / K); v_ = (yt - pr.lo[1] / K) / ((pr.hi[1] - pr.lo[1]) / K)
        a_, b_ = (u_, v_) if ax == 'x' else (v_, u_)
        sk = (((a_ * n_) % 1) > 0.4) & (((a_ * n_) % 1) < 0.6) & (b_ > 0.1) & (b_ < 0.9)
        c[sk] = lin('#9fb8c8') * 0.7; o['refl'][sk] = 0.4; o['win'][sk] = 0.05; o['wcol'][sk] = lin('#fff0d8') * 0.9
    o['alb'][:] = c
    hp = pr.p.get('helipad')
    if hp:
        cx, cy, r = hp; dx, dy = P[:, 0] / K - cx, P[:, 1] / K - cy; d = np.sqrt(dx * dx + dy * dy) / r
        o['alb'][d < 1] = lin('#4a4d52') * (0.9 + 0.15 * vnoise(q[d < 1] * 1.5, 2))[:, None]
        ring = (d > 0.78) & (d < 0.86); o['alb'][ring] = lin('#f2d541')
        hu, hv = dx / r, dy / r
        H = ((np.abs(hu + 0.24) < 0.07) | (np.abs(hu - 0.24) < 0.07) | (np.abs(hv) < 0.06)) & (np.abs(hu) < 0.31) & (np.abs(hv) < 0.38) & ~((np.abs(hv) >= 0.06) & (np.abs(hu) < 0.17))
        o['alb'][H & (d < 0.7)] = lin('#f4f4f0')
        ang = np.arctan2(dy, dx); lights = (d > 0.9) & (d < 0.99) & (((ang / 6.2832 * 12) % 1) < 0.25)
        o['alb'][lights] = lin('#c8f0c0'); o['glow'][lights] = lin('#7dff8a') * 6
    return o


def m_ground(P, N, pr):
    n = len(P); o = out(n); o['nrm'] = N.copy()
    xt, yt = P[:, 0] / K, P[:, 1] / K; q = P * np.array([1, 1, 0.0])
    big = fbm(q * 0.08, 4, 30)[:, None]; fine = vnoise(q * 1.6, 31)[:, None]
    zone = np.zeros(n, int)
    kinds = ['grass', 'paving', 'asphalt', 'path', 'flowers', 'soil', 'lines', 'pitch', 'gravel']
    for (x0, y0, x1, y1, k) in pr.p.get('zones', []):
        zone[(xt >= x0) & (xt <= x1) & (yt >= y0) & (yt <= y1)] = kinds.index(k)
    top = N[:, 2] > 0.5
    c = np.zeros((n, 3))
    g = zone == 0
    c[g] = (lin('#6f9a45') * (0.7 + 0.5 * big[g]) * (0.85 + 0.25 * fine[g]) + lin('#9aa64d') * 0.15 * (big[g] > 0.6))
    p_ = zone == 1
    tu, tv = (xt * 9) % 1, (yt * 9) % 1
    var = hash3(np.floor(xt * 9).astype(np.int64), np.floor(yt * 9).astype(np.int64), np.int64(2), 4)[:, None]
    c[p_] = (lin('#c9c1b0') * (0.85 + 0.2 * var[p_]) * (0.9 + 0.15 * big[p_]))
    c[p_ & ((tu < 0.06) | (tv < 0.06))] *= 0.75
    a_ = (zone == 2) | (zone == 6)
    c[a_] = lin('#55575a') * (0.8 + 0.25 * big[a_] + 0.12 * fine[a_])
    l_ = zone == 6
    lines = l_ & ((((xt * 7) % 1) < 0.06))
    c[lines] = lin('#e8e6df')
    pa = zone == 3
    c[pa] = lin('#d6cdb8') * (0.85 + 0.2 * big[pa] + 0.1 * fine[pa])
    fl = zone == 4
    dots = vnoise(q * 3.2, 40)
    pal = np.array([lin('#e04a6a'), lin('#f2d23c'), lin('#f4f0f6'), lin('#a05ad6')])
    pick = (hash3(np.floor(P[:, 0] * 1.6).astype(np.int64), np.floor(P[:, 1] * 1.6).astype(np.int64), np.int64(1), 6) * 4).astype(int) % 4
    c[fl] = np.where((dots[fl] > 0.62)[:, None], pal[pick[fl]], lin('#4e7a34') * (0.7 + 0.4 * fine[fl]))
    so = zone == 5
    c[so] = lin('#6e5640') * (0.8 + 0.3 * fine[so])
    pi = zone == 7                                               # a sports pitch: mown stripes and white lines
    if pi.any():
        px0, py0, px1, py1 = pr.p.get('pitch', (0, 0, 1, 1)); u = (xt - px0) / (px1 - px0); v = (yt - py0) / (py1 - py0)
        stripe = ((u * 10).astype(int) % 2 == 0)
        c[pi] = lin('#4f8a38') * np.where(stripe[pi], 1.0, 0.85)[:, None] * (0.9 + 0.15 * fine[pi])
        ln = pi & ((np.abs(u - 0.5) < 0.006) | (u < 0.012) | (u > 0.988) | (v < 0.02) | (v > 0.98) | (np.abs(np.hypot((u - 0.5) * (px1 - px0), (v - 0.5) * (py1 - py0)) - 0.12) < 0.006))
        c[ln] = lin('#f2f2ec')
    gv = zone == 8
    c[gv] = lin('#a8a296') * (0.75 + 0.35 * vnoise(q[gv] * 2.4, 91))[:, None]
    c[~top] = lin('#bdb6a6') * (0.85 + 0.1 * fine[~top])        # the kerb along the lot edge
    o['alb'][:] = c
    return o


def m_leaves(P, N, pr):
    n = len(P); o = out(n)
    seed = pr.p.get('seed', 0)
    q = P * 0.55
    nz = np.stack([vnoise(q, seed + 1), vnoise(q, seed + 2), vnoise(q, seed + 3)], 1) - 0.5
    o['nrm'] = normalize(N + nz * 1.6)
    clump = fbm(P * 0.35, 3, seed + 9)[:, None]
    base = lin('#3f6b2a') if pr.p.get('dark') else lin(['#4f7d34', '#5a8a3a', '#467631'][seed % 3])
    c = base * (0.55 + 0.9 * clump)
    c = c + lin('#9fbf4a') * 0.25 * (clump > 0.62)
    o['alb'][:] = c
    o['leaf'] = True
    return o


def m_solid(P, N, pr, col):
    n = len(P); o = out(n); o['nrm'] = N.copy()
    o['alb'][:] = lin(col) * (0.9 + 0.12 * fbm(P * 0.4, 2, 17))[:, None]
    return o


def m_metal(P, N, pr):
    o = m_solid(P, N, pr, pr.p.get('col', '#c9cdd2'))
    if pr.p.get('grille'):
        m = N[:, 2] < 0.5; o['alb'][m] *= np.where(((P[m, 2] * 2.2) % 1)[:, None] < 0.3, 0.6, 1.0)
    return o


def m_vehicle(P, N, pr):
    o = m_solid(P, N, pr, pr.p.get('col', '#f4f4f2'))
    zg = P[:, 2] * ZC; z0, z1 = pr.lo[2] * ZC, pr.hi[2] * ZC
    stripe = (zg > z0 + (z1 - z0) * 0.35) & (zg < z0 + (z1 - z0) * 0.5) & (N[:, 2] < 0.5)
    o['alb'][stripe] = lin(pr.p.get('stripe', '#d8322e'))
    win = (zg > z0 + (z1 - z0) * 0.62) & (zg < z0 + (z1 - z0) * 0.9) & (N[:, 2] < 0.5) & pr.p.get('glass', False)
    o['alb'][win] = lin('#26323c'); o['refl'][win] = 0.5
    return o


def m_glow(P, N, pr):
    o = m_solid(P, N, pr, pr.p.get('col', '#e0483f'))
    o['glow'][:] = lin(pr.p.get('col', '#e0483f')) * pr.p.get('power', 2.5)
    o['dayglow'] = pr.p.get('dayglow', 0.0)
    return o


def m_rail(P, N, pr):
    o = m_solid(P, N, pr, pr.p.get('col', '#6f8a96'))
    zg = P[:, 2] * ZC; top = zg > pr.hi[2] * ZC - 0.7
    o['refl'][:] = np.where(top, 0, pr.p.get('refl', 0.9)); o['alb'][top] = lin('#d8dadc')
    return o


def m_water(P, N, pr):
    n = len(P); o = out(n)
    q = P * np.array([1, 1, 0.0])
    w1 = vnoise(q * 0.9, 71); w2 = vnoise(q * 0.9 + 13.1, 72)
    o['nrm'] = normalize(N + np.stack([(w1 - 0.5) * 0.25, (w2 - 0.5) * 0.25, w1 * 0], 1))
    o['alb'][:] = lin('#1f5a78') * (0.8 + 0.3 * fbm(q * 0.1, 2, 73))[:, None]
    o['refl'][:] = 0.75
    return o


def m_heap(P, N, pr):                       # landfill and coal: lumpy, mixed colours
    n = len(P); o = out(n)
    nz = np.stack([vnoise(P * 0.5, 81), vnoise(P * 0.5, 82), vnoise(P * 0.5, 83)], 1) - 0.5
    o['nrm'] = normalize(N + nz * 1.2)
    if pr.p.get('coal'):
        o['alb'][:] = lin('#3c3c40') * (0.7 + 0.6 * vnoise(P * 1.5, 84))[:, None]; o['refl'][:] = 0.12   # coal: dark, with a slight sheen
    else:
        pal = np.array([lin('#7a6a52'), lin('#5a5a50'), lin('#9a8a6a'), lin('#4a6a8a'), lin('#a05a4a'), lin('#c8c0a8')])
        pk = (hash3(np.floor(P[:, 0] * 1.4).astype(np.int64), np.floor(P[:, 1] * 1.4).astype(np.int64), np.floor(P[:, 2] * 1.4).astype(np.int64), 85) * 6).astype(int) % 6
        soil = lin('#7d6c55') * (0.75 + 0.35 * vnoise(P * 0.8, 87))[:, None]                 # mostly covered with earth
        speck = hash3(np.floor(P[:, 0] * 2.2).astype(np.int64), np.floor(P[:, 1] * 2.2).astype(np.int64), np.floor(P[:, 2] * 2.2).astype(np.int64), 88) < 0.18
        o['alb'][:] = np.where(speck[:, None], pal[pk] * (0.7 + 0.4 * vnoise(P * 2, 86))[:, None], soil)
    return o


def m_lamp(P, N, pr):
    o = m_solid(P, N, pr, '#fff6e0')
    o['glow'][:] = lin(pr.p.get('col', '#ffd9a0')) * 9
    return o


def m_awning(P, N, pr):
    n = len(P); o = out(n); o['nrm'] = N.copy()
    c1, c2 = lin(pr.p.get('c1', '#d9632e')), lin(pr.p.get('c2', '#f3ede0'))
    along = np.where(np.abs(N[:, 0]) > np.abs(N[:, 1]) + 0.3, P[:, 1], P[:, 0])
    stripe = ((along / 2.4) % 1) < 0.5
    c = np.where(stripe[:, None], c1, c2) * (0.88 + 0.15 * fbm(P * 0.5, 2, 3))[:, None]
    c = np.where((N[:, 2] < 0.25)[:, None], np.where(stripe[:, None], c1 * 0.8, c2 * 0.85), c)
    o['alb'][:] = c
    return o


def evaluate(name, P, N, pr):
    if name in ('plaster', 'brick', 'siding', 'panel', 'corr'): return m_wall(P, N, pr, name)
    if name == 'rail': return m_rail(P, N, pr)
    if name == 'tiles': return m_roof_tiles(P, N, pr)
    if name == 'flat': return m_flat(P, N, pr)
    if name == 'ground': return m_ground(P, N, pr)
    if name == 'leaves': return m_leaves(P, N, pr)
    if name == 'bark': return m_solid(P, N, pr, '#5a4332')
    if name == 'fascia': return m_solid(P, N, pr, pr.p.get('fcol', '#eeeae0'))
    if name == 'metal': return m_metal(P, N, pr)
    if name == 'vehicle': return m_vehicle(P, N, pr)
    if name == 'glow': return m_glow(P, N, pr)
    if name == 'lamp': return m_lamp(P, N, pr)
    if name == 'awning': return m_awning(P, N, pr)
    if name == 'stone': return m_solid(P, N, pr, pr.p.get('col', '#d6d0c2'))
    if name == 'hedge': return m_leaves(P, N, pr)
    if name == 'water': return m_water(P, N, pr)
    if name == 'heap': return m_heap(P, N, pr)
    return m_solid(P, N, pr, pr.p.get('col', '#999999'))
