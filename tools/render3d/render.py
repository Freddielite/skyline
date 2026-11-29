# Renders a Scene in the three lights of the game (day, dusk, night) and returns RGBA images at a given scale.
import math, time
import numpy as np
from engine import K, ZC, CAM, M, lin, trace, cos_hemi, normalize, fbm
from materials import evaluate


def sun_dir(ax, ay, elev):
    h = math.cos(math.radians(elev)); v = np.array([ax, ay, 0.0]); v /= np.linalg.norm(v)
    return np.array([v[0] * h, v[1] * h, math.sin(math.radians(elev))])


LIGHTS = {
    'day':   dict(L=sun_dir(0.3, 0.9, 50), sun=lin('#fff1dc') * 2.35, zen=lin('#6f9fe0') * 1.05, hor=lin('#d8e6f2') * 1.1, gnd=lin('#8a8a70') * 0.55,
                  soft=0.035, exp=0.78, lit=0.0, glow=0.0, lamps=0.0, wlit=0.0),
    'dusk':  dict(L=sun_dir(0.6, -0.8, 10), sun=lin('#ff9a52') * 2.6, zen=lin('#4b5c9a') * 0.7, hor=lin('#f0a070') * 0.9, gnd=lin('#5a4a48') * 0.4,
                  soft=0.06, exp=1.6, lit=0.32, glow=0.7, lamps=0.55, wlit=1.2),
    'night': dict(L=sun_dir(0.4, 0.8, 42), sun=lin('#9fb4ff') * 0.42, zen=lin('#1a2648') * 0.95, hor=lin('#34405e') * 0.95, gnd=lin('#1a2028') * 0.6,
                  soft=0.05, exp=1.1, lit=0.62, glow=1.0, lamps=1.0, wlit=1.7),
}


def sky(D, Lc):
    t = np.clip(D[:, 2], 0, 1)[:, None]
    c = Lc['hor'] * (1 - t) ** 2 + Lc['zen'] * (1 - (1 - t) ** 2)
    c = np.where((D[:, 2] < 0)[:, None], Lc['gnd'], c)
    s = np.clip(D @ Lc['L'], 0, 1)[:, None]
    return c + Lc['sun'] * 0.08 * s ** 24


def aces(x):
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


def to_srgb(x):
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 0), 1 / 2.4) - 0.055)


def canvas(scene, S):
    w, d, m = scene.w, scene.d, scene.m
    W = int(math.ceil(((w + d) * 32 + 2 * m) * S)); H = int(math.ceil(((w + d) * 16 + scene.zmax + 2 * m) * S))
    return W, H, d * 32 + m, scene.zmax + m        # u offset of x=y=0, v offset (screen units)


def render(scene, S, lights=('day', 'dusk', 'night', 'dark'), ao_n=6, ao_r=22.0, seed=1, chunk=120000, log=print):
    t0 = time.time(); rng = np.random.default_rng(seed)
    W, H, U0, V0 = canvas(scene, S)
    jj, ii = np.meshgrid(np.arange(W), np.arange(H))
    u = (jj.ravel() + rng.random(W * H)) / S - U0; v = (ii.ravel() + rng.random(W * H)) / S - V0
    zs = scene.zmax + 60.0
    xt = (u / 32 + (v + zs) / 16) / 2; yt = ((v + zs) / 16 - u / 32) / 2
    O = np.stack([xt * K, yt * K, np.full_like(xt, zs / ZC)], 1); D = np.broadcast_to(CAM, O.shape).copy()
    imgs = {k: np.zeros((W * H, 4)) for k in lights}
    for c0 in range(0, len(O), chunk):
        o, d = O[c0:c0 + chunk], D[c0:c0 + chunk]
        t, pid, nG = trace(scene, o, d, 1e6)
        h = np.nonzero(pid >= 0)[0]
        if not len(h): continue
        P = o[h] + d[h] * t[h, None]; nG = nG[h]; pids = pid[h]
        # materials
        n = len(h); alb = np.zeros((n, 3)); nS = nG.copy(); refl = np.zeros(n); win = np.full(n, -1.0)
        wcol = np.zeros((n, 3)); glow = np.zeros((n, 3)); leaf = np.zeros(n, bool); dayglow = np.zeros(n); litf = np.ones(n)
        topm = nG[:, 2] > 0.25
        for p_id in np.unique(pids):
            pr = scene.prims[p_id]
            for sel_top in (False, True):
                sel = np.nonzero((pids == p_id) & (topm == sel_top))[0]
                if not len(sel): continue
                r = evaluate(pr.mat[1] if sel_top else pr.mat[0], P[sel], nG[sel], pr)
                alb[sel] = r['alb']; nS[sel] = r['nrm']; refl[sel] = r['refl']; win[sel] = r['win']; wcol[sel] = r['wcol']; glow[sel] = r['glow']
                if r.get('leaf'): leaf[sel] = True
                if 'dayglow' in r: dayglow[sel] = r['dayglow']
                litf[sel] = pr.p.get('litk', 1.0)
        nS = np.where(((nS * nG).sum(1) < 0)[:, None], nG, nS)
        Po = P + nG * 0.05
        # ambient occlusion (shared by all lights)
        vis = np.zeros(n)
        for _ in range(ao_n):
            dirs = cos_hemi(nG, rng)
            _, hp, _ = trace(scene, Po, dirs, ao_r, any_hit=True); vis += hp < 0
        ao = (vis / ao_n) ** 0.9
        ao = np.where(leaf, 0.35 + 0.65 * ao, ao)
        R = d[h] - 2 * (d[h] * nS).sum(1, keepdims=True) * nS
        R[:, 2] = np.abs(R[:, 2]) * 0.8 + 0.1; R = normalize(R)      # glass shows the sky (a game look; true reflections would show the street)
        fres = np.clip(refl * (0.35 + 0.65 * (1 - np.clip(-(d[h] * nS).sum(1), 0, 1)) ** 3), 0, 0.85)
        cloud = (0.75 + 0.5 * fbm(P * np.array([0.04, 0.04, 0.12]), 3, 77))[:, None]   # reflected clouds and buildings
        shadows = {}
        for k in lights:
            base = 'night' if k == 'dark' else k
            Lc = LIGHTS[base]
            if base not in shadows:
                Ld = normalize(Lc['L'] + rng.normal(0, Lc['soft'], (n, 3)))
                _, sp, _ = trace(scene, Po, Ld, 1e6, any_hit=True); shadows[base] = (Ld, (sp < 0).astype(float))
            Ld, sv = shadows[base]
            if k == 'dark': Lc = dict(Lc, lit=0.07, glow=0.0, lamps=0.0)   # lights off: the same moonlit walls, a few hall and stair lights
            ndl = np.clip((nS * Ld).sum(1), 0, 1)
            trans = np.where(leaf, np.clip(-(nS * Ld).sum(1), 0, 1) * 0.35, 0)
            skyirr = Lc['gnd'] * (0.5 - 0.5 * nS[:, 2:3]) + (Lc['hor'] * 0.5 + Lc['zen'] * 0.5) * (0.5 + 0.5 * nS[:, 2:3])
            col = alb * (Lc['sun'] * ((ndl + trans) * sv)[:, None] + skyirr * 1.15 * ao[:, None])
            col = col * (1 - fres[:, None]) + fres[:, None] * sky(R, Lc) * cloud * (0.6 + 0.4 * ao[:, None]) * (0.82 + 0.25 * np.clip((nS[:, :2] * Lc['L'][:2]).sum(1), 0, 1))[:, None]
            if Lc['lamps'] > 0:
                for (lp, lc, pw, rad) in scene.lamps:
                    dv = lp - P; dist = np.linalg.norm(dv, axis=1); ldir = dv / np.maximum(dist, 1e-6)[:, None]
                    fall = pw / (1 + (dist / rad) ** 2) * np.clip(1 - dist / (rad * 4), 0, 1) ** 2
                    col += alb * lc * (fall * np.clip((nS * ldir).sum(1), 0, 1) * Lc['lamps'])[:, None]
            if Lc['lit'] > 0:
                on = (win >= 0) & (win < np.minimum(Lc['lit'] * litf, 1.0)) & ((win > 0.004) | (k != 'dark'))   # shops are dark with the lights off
                col = np.where(on[:, None], col * 0.4 + wcol * Lc['wlit'], col)
            col += glow * max(Lc['glow'], 0) + glow * dayglow[:, None] * (Lc['glow'] == 0)
            col = to_srgb(aces(col * Lc['exp']))
            im = imgs[k]; idx = c0 + h; im[idx, :3] = col; im[idx, 3] = 1
        log(f'  rows {c0 // W}/{H}  {time.time() - t0:.0f}s')
    cut = H - int(round(scene.m * S))           # the lot's front corner on the bottom edge (the pack format)
    return {k: v.reshape(H, W, 4)[:cut] for k, v in imgs.items()}, (W, cut, U0, V0)


def downsample(img, f):
    H, W = img.shape[0] // f * f, img.shape[1] // f * f
    a = img[:H, :W]; pm = a[..., :3] * a[..., 3:4]
    pm = pm.reshape(H // f, f, W // f, f, 3).mean((1, 3)); al = a[..., 3].reshape(H // f, f, W // f, f).mean((1, 3))
    rgb = np.where(al[..., None] > 0, pm / np.maximum(al[..., None], 1e-6), 0)
    return np.concatenate([rgb, al[..., None]], -1)
