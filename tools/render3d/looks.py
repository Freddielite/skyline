# Parametric 3D models for the looks of homes (res), shops and offices (com) and industry (ind), levels 1 to 4.
# look(group, i) builds look number i of a group; the same group and number always give the same building.
# Every model stays on its 1x1 lot (0.03 .. 0.97); heights follow the game's drawn buildings of the same level.
import random
from engine import Scene
from materials import cols, rows

BRICKS = ['#b5654a', '#a85a44', '#c27a5a', '#8f5240', '#b87d5e', '#9c6b55', '#c9a27c']
PLASTER = ['#e8dcc0', '#d9b7a0', '#cfcabd', '#b9c9d6', '#e6cbc4', '#cddbb9', '#d6bc90', '#f0e6d0', '#c4a58f', '#a9b8a2', '#e3e0d8', '#d8c8b0']
SIDING = ['#e9e6df', '#b8c4cc', '#c9d3c0', '#d8cdb8', '#9fb0bf']
ROOFS = ['#7a3d30', '#4a4f57', '#6b4a3a', '#5b5f52', '#8a4b35', '#3e4650', '#9a5a3c', '#585656']
DOORS = ['#2f5d7c', '#7c2f2f', '#2f6b4a', '#3a3a3a', '#8a6a3a', '#5a3a6a', '#f2efe8']
AWN = ['#d9632e', '#2f6f9f', '#2e8b57', '#c8453a', '#d99a2b', '#7b4a9a', '#3d4f5c']
CARS = ['#3d5f8c', '#a8acb0', '#2e3a4a', '#8c2b2b', '#e8e6e0', '#4a5a3a', '#c9a227', '#1e1f22']


def car(s, x, y, c, along='y'):
    L, W = 0.17, 0.075
    if along == 'y':
        s.box(x + 0.01, y + 0.015, x + W - 0.01, y + L - 0.015, 0, 1.6, 'stone', 'stone', col='#1c1d1f')
        s.box(x, y, x + W, y + L, 1.2, 4.2, 'vehicle', 'vehicle', col=c, stripe=c)
        s.box(x + 0.006, y + 0.04, x + W - 0.006, y + L - 0.05, 4.2, 6.8, 'vehicle', 'vehicle', col=c, stripe=c, glass=True)
    else:
        s.box(x + 0.015, y + 0.01, x + L - 0.015, y + W - 0.01, 0, 1.6, 'stone', 'stone', col='#1c1d1f')
        s.box(x, y, x + L, y + W, 1.2, 4.2, 'vehicle', 'vehicle', col=c, stripe=c)
        s.box(x + 0.04, y + 0.006, x + L - 0.05, y + W - 0.006, 4.2, 6.8, 'vehicle', 'vehicle', col=c, stripe=c, glass=True)


def truck(s, x, y, c, along='x'):
    if along == 'x':
        s.box(x, y, x + 0.26, y + 0.1, 1, 13, 'vehicle', 'vehicle', col='#e8e8e4', stripe=c)
        s.box(x + 0.26, y + 0.005, x + 0.33, y + 0.095, 1, 9, 'vehicle', 'vehicle', col=c, stripe=c, glass=True)
        s.box(x + 0.02, y + 0.015, x + 0.31, y + 0.085, 0, 1.6, 'stone', 'stone', col='#1c1d1f')
    else:
        s.box(x, y, x + 0.1, y + 0.26, 1, 13, 'vehicle', 'vehicle', col='#e8e8e4', stripe=c)
        s.box(x + 0.005, y + 0.26, x + 0.095, y + 0.33, 1, 9, 'vehicle', 'vehicle', col=c, stripe=c, glass=True)
        s.box(x + 0.015, y + 0.02, x + 0.085, y + 0.31, 0, 1.6, 'stone', 'stone', col='#1c1d1f')


def fac(x0, y0, x1, y1, base, fh, n, colw=0.14, fw=0.55, fr=0.56, **st):
    ny = max(1, round((x1 - x0 - 0.04) / colw)); nx = max(1, round((y1 - y0 - 0.04) / colw))
    rw = rows(base, fh, n, fr, (1 - fr) / 2 - 0.04)
    return dict(win_y=dict(cols=cols(x0 + 0.02, x1 - 0.02, ny, fw), rows=rw, **st),
                win_x=dict(cols=cols(y0 + 0.02, y1 - 0.02, nx, fw), rows=rw, **st))


def ground(s, zones):
    s.box(0.03, 0.03, 0.97, 0.97, -2, 0, 'ground', 'ground', zones=zones)


def roofstuff(s, r, x0, y0, x1, y1, z, n=3, tank=False):
    for _ in range(n):
        w, d = r.uniform(0.06, 0.1), r.uniform(0.05, 0.08)
        x, y = r.uniform(x0 + 0.04, x1 - 0.04 - w), r.uniform(y0 + 0.04, y1 - 0.04 - d)
        s.box(x, y, x + w, y + d, z, z + r.uniform(3.5, 5.5), 'metal', 'metal', col='#cfd3d8', grille=True)
    if tank:
        x, y = r.uniform(x0 + 0.1, x1 - 0.1), r.uniform(y0 + 0.1, (y0 + y1) / 2)
        s.cyl(x, y, 0.06, z, z + 3, 'metal', 'metal', col='#5a504a')
        s.cyl(x, y, 0.065, z + 3, z + 11, 'stone', 'stone', col=r.choice(['#8a6a4c', '#7a7f86']))
        s.cyl(x, y, 0.07, z + 11, z + 12.5, 'metal', 'metal', col='#4a423c')


def parapet(s, x0, y0, x1, y1, z, h=2.5, col='#e6e2d8'):
    s.box(x0 - 0.008, y0 - 0.008, x1 + 0.008, y1 + 0.008, z, z + h, 'stone', 'flat', col=col, rcol='#7e807c')


def balconies(s, r, x0, y0, x1, y1, zs, face='y', n=2, depth=0.06, glass=None, col='#e9e6df'):
    glass = r.random() < 0.5 if glass is None else glass
    a0, a1 = (x0, x1) if face == 'y' else (y0, y1)
    w = (a1 - a0) / n
    for z in zs:
        for i in range(n):
            a, b = a0 + w * (i + 0.18), a0 + w * (i + 0.82)
            if face == 'y':
                s.box(a, y1, b, y1 + depth, z, z + 1.3, 'stone', 'stone', col=col)
                if glass: s.box(a, y1 + depth - 0.006, b, y1 + depth, z + 1.3, z + 5.2, 'rail', 'rail')
                else: s.box(a, y1 + depth - 0.008, b, y1 + depth, z + 1.3, z + 5.2, 'stone', 'stone', col=col)
            else:
                s.box(x1, a, x1 + depth, b, z, z + 1.3, 'stone', 'stone', col=col)
                if glass: s.box(x1 + depth - 0.006, a, x1 + depth, b, z + 1.3, z + 5.2, 'rail', 'rail')
                else: s.box(x1 + depth - 0.008, a, x1 + depth, b, z + 1.3, z + 5.2, 'stone', 'stone', col=col)


def corner_trees(s, r, spots, k=1.0):
    for (x, y) in spots:
        s.tree(x, y, r.uniform(0.7, 1.0) * k, seed=r.randrange(1000), kind='conifer' if r.random() < 0.25 else 'round')


# ------------------------------------------------------------------ homes
def res1(r):
    s = Scene(1, 1, zmax=62)
    kind = r.choice(['gable', 'gable', 'hip', 'modern', 'bungalow'])
    x0, y0 = r.uniform(0.24, 0.32), r.uniform(0.26, 0.34)
    x1, y1 = x0 + r.uniform(0.4, 0.48), y0 + r.uniform(0.4, 0.46)
    if kind == 'bungalow': x1 = min(0.82, x1 + 0.08); y1 = y0 + 0.36
    zones = [(0.37, y1, 0.45, 0.97, 'path'), (0.76, 0.42, 0.94, 0.97, 'paving')]
    if r.random() < 0.6: zones.append((x0 + 0.18, y1 + 0.03, x1 - 0.02, y1 + 0.09, 'flowers'))
    if r.random() < 0.5: zones.append((0.07, 0.48, 0.2, 0.72, 'flowers'))
    if r.random() < 0.5: zones.append((0.76, 0.1, 0.93, 0.34, 'soil'))
    ground(s, zones)
    mat = r.choice(['brick', 'plaster', 'siding', 'brick'])
    col = {'brick': r.choice(BRICKS), 'plaster': r.choice(PLASTER), 'siding': r.choice(SIDING)}[mat]
    if kind == 'modern': mat, col = 'plaster', r.choice(['#ecebe6', '#e3e0d8', '#d4d0c8', '#cfd6d8'])
    wall = 13 if kind == 'bungalow' else r.choice([18, 20, 21])
    big = kind == 'modern'
    wy = dict(cols=[(x0 + 0.2, x0 + 0.33)] + ([(x0 + 0.36 - 0.0, min(x1 - 0.04, x0 + 0.42))] if x1 - x0 > 0.46 else []), rows=[(4.5, wall - 7.5)] if not big else [(2, wall - 4)],
              mull='none' if big else 'cross', frame='#2b2f33' if big else '#f2efe8', refl=0.6 if big else 0.5)
    if big: wy['cols'] = [(x0 + 0.17, x1 - 0.05)]
    wx = dict(cols=cols(y0 + 0.04, y1 - 0.04, 2, 0.5), rows=[(4.5, wall - 7.5)], mull='cross', frame='#f2efe8')
    if big: wx = dict(cols=[(y0 + 0.06, y0 + 0.2), (y0 + 0.26, y1 - 0.06)], rows=[(4, wall - 5)], mull='none', frame='#2b2f33', refl=0.6)
    door = [(x0 + 0.08, x0 + 0.155, 13.2, r.choice(DOORS))]
    s.box(x0, y0, x1, y1, 0, wall, mat, 'flat', col=col, rcol='#8a8c88', bands=[(0, 1.6, '#8e8a80')], door_y=door, win_y=wy, win_x=wx)
    rc = r.choice(ROOFS)
    if kind in ('gable', 'bungalow'):
        axis = r.choice(['y', 'x']); rh = r.uniform(11, 16) if kind == 'gable' else r.uniform(8, 10)
        gw = dict(cols=[((x0 + x1) / 2 - 0.045, (x0 + x1) / 2 + 0.045)], rows=[(wall + 3, wall + rh * 0.55)], mull='vert') if axis == 'y' and kind == 'gable' else None
        s.gable(x0, y0, x1, y1, wall, rh, mat, 'tiles', axis=axis, over=0.04, col=col, win_y=gw)
        sol = r.random() < 0.4
        for p in s.prims[-2:]:
            p.p.update(col=rc, solar=((x0 + x1) / 2 + 0.03, x1 - 0.01, y0 + 0.08, y1 - 0.08) if sol and axis == 'y' else ((x0 + 0.08, x1 - 0.08, (y0 + y1) / 2 + 0.03, y1) if sol else None))
        if r.random() < 0.7:
            cx, cy = (x0 + 0.06, y0 + 0.08) if axis == 'y' else (x0 + 0.1, y0 + 0.06)
            s.box(cx, cy, cx + 0.06, cy + 0.06, wall, wall + rh + 6, 'brick', 'flat', col=r.choice(BRICKS), rcol='#3a3634')
            s.smoke.append(dict(x=round(cx + 0.03, 3), y=round(cy + 0.03, 3), h=round(wall + rh + 6, 1), n=5, s=0.4, cold=True))
    elif kind == 'hip':
        o = 0.04; rh = r.uniform(10, 13); xm = (x0 + x1) / 2
        from engine import M, cvx
        dz = 1.5
        pts = [M(x0 - o, y0 - o, wall - dz), M(x1 + o, y0 - o, wall - dz), M(x0 - o, y1 + o, wall - dz), M(x1 + o, y1 + o, wall - dz),
               M(xm - 0.06, y0 + 0.14, wall + rh), M(xm + 0.06, y0 + 0.14, wall + rh), M(xm - 0.06, y1 - 0.14, wall + rh), M(xm + 0.06, y1 - 0.14, wall + rh)]
        pts += [p - [0, 0, 1.6] for p in pts[:4]]
        s.add(cvx(pts, 'fascia', 'tiles', col=rc))
        if r.random() < 0.6:
            s.box(x1 - 0.12, y0 + 0.06, x1 - 0.06, y0 + 0.12, wall, wall + rh + 4, 'brick', 'flat', col=r.choice(BRICKS), rcol='#3a3634')
            s.smoke.append(dict(x=round(x1 - 0.09, 3), y=round(y0 + 0.09, 3), h=round(wall + rh + 4, 1), n=5, s=0.4, cold=True))
    else:
        parapet(s, x0, y0, x1, y1, wall, 1.8, col='#d8d6d0')
        s.box(x0 + 0.04, y0 + 0.04, x0 + 0.24, y0 + 0.2, wall, wall + 8, 'plaster', 'flat', col='#9a8a76', rcol='#6a6c6a',
              win_y=dict(cols=[(x0 + 0.06, x0 + 0.22)], rows=[(wall + 1.5, wall + 7)], mull='none', frame='#2b2f33', refl=0.6))
    # porch canopy and lamp
    dx = x0 + 0.08
    s.box(dx - 0.02, y1, dx + 0.095, y1 + 0.05, 13.6, 14.6, 'fascia', 'fascia')
    s.lamp(dx + 0.09, y1 + 0.006, 11, '#ffcf87', 1.5, rad=0.1, size=0.008)
    if r.random() < 0.5:
        s.box(0.05, 0.40, 0.1, 0.93, 0, r.uniform(4, 7), 'hedge', 'hedge', seed=r.randrange(99))
    if r.random() < 0.7: car(s, 0.80, r.uniform(0.5, 0.7), r.choice(CARS))
    elif r.random() < 0.6:
        gx0 = min(x1 + 0.01, 0.74); s.box(gx0, y1 - 0.24, 0.94, y1, 0, 12, mat, 'flat', col=col, rcol='#7e807c', door_y=[(gx0 + 0.02, 0.92, 9.5, '#d8d6d0', 'roller')])
    corner_trees(s, r, [(r.uniform(0.1, 0.18), r.uniform(0.12, 0.28))] + ([(r.uniform(0.82, 0.9), r.uniform(0.1, 0.2))] if r.random() < 0.6 else []), 1.1)
    return s


def res2(r):
    s = Scene(1, 1, zmax=78)
    kind = r.choice(['walkup', 'walkup', 'terrace', 'modern'])
    fh = 11.5; n = r.choice([3, 4]) if kind != 'terrace' else 3
    x0, y0, x1, y1 = 0.18, 0.18, 0.82, 0.8
    if kind == 'terrace': x0, x1, y0, y1 = 0.16, 0.84, 0.3, 0.74
    ground(s, [(0, 0, 1, 1, 'paving'), (0.06, 0.06, 0.16, 0.94, 'grass')] + ([(0.06, y1 + 0.02, 0.94, 0.94, 'grass')] if r.random() < 0.5 else []))
    top = 2 + fh * n
    if kind == 'walkup':
        mat = r.choice(['brick', 'brick', 'plaster']); col = r.choice(BRICKS) if mat == 'brick' else r.choice(PLASTER)
        f = fac(x0, y0, x1, y1, 2, fh, n, 0.13, 0.52, 0.6, mull='cross', frame='#f2efe8')
        f['win_y']['skip'] = {(1, 0)}
        s.box(x0, y0, x1, y1, 0, top, mat, 'flat', col=col, bands=[(0, 2.2, '#8e8a80')] + [(2 + fh * k - 0.6, 2 + fh * k + 0.4, '#e6e2d8') for k in range(1, n)] if mat == 'brick' else [(0, 2.2, '#8e8a80')],
              door_y=[(x0 + 0.16, x0 + 0.24, 12, r.choice(DOORS), 'glass')], **f)
        parapet(s, x0, y0, x1, y1, top, 3.2)
        if r.random() < 0.5: balconies(s, r, x0 + 0.1, y0, x1 - 0.1, y1, [2 + fh * k for k in range(1, n)], 'x', 2, 0.05)
        roofstuff(s, r, x0, y0, x1, y1, top + 3.2, 3, tank=r.random() < 0.5)
        s.box(x0 + 0.12, y1, x0 + 0.28, y1 + 0.05, 12.5, 13.5, 'fascia', 'fascia')
        s.lamp(x0 + 0.2, y1 + 0.03, 12, '#ffd59a', 1.6, rad=0.12, size=0.008)
    elif kind == 'terrace':
        w = (x1 - x0) / 2
        for i in range(2):
            a, b = x0 + w * i, x0 + w * (i + 1); col = r.choice(PLASTER + BRICKS); mat = 'brick' if col in BRICKS else 'plaster'
            f = fac(a, y0, b, y1, 2, fh, 3, 0.12, 0.5, 0.6, mull='cross', frame='#f2efe8')
            f['win_y']['skip'] = {(0, 0)}
            s.box(a, y0, b, y1, 0, top, mat, 'flat', col=col, bands=[(0, 2.2, '#8e8a80')], door_y=[(a + 0.05, a + 0.12, 12, r.choice(DOORS))], **f)
            s.gable(a, y0, b, y1, top, 12, mat, 'tiles', axis='x', over=0.02, col=col)
            rc = r.choice(ROOFS)
            for p in s.prims[-2:]: p.p.update(col=rc)
            s.box(a + 0.03, y1, a + 0.14, y1 + 0.05, 12.5, 13.5, 'fascia', 'fascia')
            s.lamp(a + 0.13, y1 + 0.005, 10.5, '#ffcf87', 1.3, rad=0.1, size=0.007)
            s.box(b - 0.1, (y0 + y1) / 2 - 0.03, b - 0.04, (y0 + y1) / 2 + 0.03, top + 4, top + 18, 'brick', 'flat', col='#9c5a44', rcol='#3a3634')
            s.smoke.append(dict(x=round(b - 0.07, 3), y=round((y0 + y1) / 2, 3), h=top + 18, n=5, s=0.4, cold=True))
        car(s, 0.82 if r.random() < 0.5 else 0.08, 0.06, r.choice(CARS), 'x')
    else:
        col = r.choice(['#ecebe6', '#e3e0d8', '#d4d0c8']); wood = r.choice(['#9a6a45', '#7a5a3c', '#5b5f52'])
        f = fac(x0, y0, x1, y1, 2, fh, n, 0.16, 0.6, 0.66, mull='vert', frame='#2b2f33', refl=0.6)
        s.box(x0, y0, x1, y1, 0, top, 'plaster', 'flat', col=col, bands=[(0, 2.2, '#5a5c5e')], door_y=[(x0 + 0.06, x0 + 0.16, 12, '#2b2f33', 'glass')], **f)
        s.box(x1 - 0.2, y1 - 0.002, x1, y1 + 0.004, 2, top, 'siding', 'siding', col=wood)
        balconies(s, r, x0 + 0.04, y0, x1 - 0.22, y1, [2 + fh * k for k in range(1, n)], 'y', 1, 0.07, glass=True)
        parapet(s, x0, y0, x1, y1, top, 2.2, col='#d8d6d0')
        roofstuff(s, r, x0, y0, x1, y1, top + 2.2, 2)
    corner_trees(s, r, [(0.1, r.uniform(0.2, 0.4)), (0.1, r.uniform(0.65, 0.88))], 0.9)
    return s


def res3(r):
    s = Scene(1, 1, zmax=135)
    kind = r.choice(['slab', 'mansion', 'modern', 'slab'])
    fh = 11; n = r.randint(7, 9); top = 3 + fh * n
    x0, y0, x1, y1 = 0.18, 0.2, 0.8, 0.8
    ground(s, [(0, 0, 1, 1, 'paving'), (0.05, 0.05, 0.14, 0.95, 'grass'), (0.84, 0.05, 0.95, 0.5, 'grass')])
    if kind == 'mansion':
        col = r.choice(BRICKS + ['#c9b89a', '#d9c7a8'])
        f = fac(x0, y0, x1, y1, 3, fh, n, 0.12, 0.5, 0.62, mull='cross', frame='#f2efe8')
        s.box(x0, y0, x1, y1, 0, top, 'brick', 'flat', col=col, bands=[(0, 3, '#c9c3b5'), (3 + fh - 0.8, 3 + fh + 0.6, '#e6e2d8'), (top - 3, top, '#e6e2d8')],
              door_y=[(0.44, 0.54, 12, '#2f3a42', 'glass')], **f)
        parapet(s, x0, y0, x1, y1, top, 3.5)
        s.box(x0 + 0.15, y0 + 0.1, x1 - 0.15, y1 - 0.3, top + 3.5, top + 12, 'brick', 'flat', col=col, rcol='#6a6c6a')
        roofstuff(s, r, x0, y0, x1, y1, top + 3.5, 3, tank=True)
    elif kind == 'modern':
        col = r.choice(['#ecebe6', '#e3e0d8', '#c9ccd0', '#d8d2c4']); acc = r.choice(['#c46a3a', '#3d6f8c', '#7a8f4a', '#8a6a9a', '#d9a03a'])
        f = fac(x0, y0, x1, y1, 3, fh, n, 0.155, 0.62, 0.66, mull='vert', frame='#2b2f33', refl=0.6)
        s.box(x0, y0, x1, y1, 0, top, 'panel', 'flat', col=col, bands=[(0, 3, '#5a5c5e')], door_y=[(0.4, 0.52, 12, '#2b2f33', 'glass')], **f)
        balconies(s, r, x0, y0, x1, y1, [3 + fh * k for k in range(1, n)], 'y', 2, 0.07, glass=True, col=acc)
        balconies(s, r, x0, y0, x1, y1, [3 + fh * k for k in range(1, n)], 'x', 2, 0.07, glass=True, col=acc)
        parapet(s, x0, y0, x1, y1, top, 2.2, col='#d8d6d0')
        s.box(x0 + 0.06, y0 + 0.06, x1 - 0.2, y1 - 0.2, top + 2.2, top + 2.6, 'stone', 'flat', col='#6f9a45', lawn=(0, 0, 9, 9))
        roofstuff(s, r, x1 - 0.2, y0, x1, y1, top + 2.2, 2)
    else:
        col = r.choice(PLASTER); acc = r.choice(['#e9e6df', '#cfcac0', '#b8b0a2'])
        f = fac(x0, y0, x1, y1, 3, fh, n, 0.14, 0.5, 0.6, mull='cross', frame='#f2efe8')
        s.box(x0, y0, x1, y1, 0, top, 'plaster', 'flat', col=col, bands=[(0, 3, '#8e8a80')], door_y=[(0.42, 0.52, 12, '#2f3a42', 'glass')], **f)
        balconies(s, r, x0, y0, x1, y1, [3 + fh * k for k in range(1, n)], r.choice(['x', 'y']), 2, 0.06, glass=False, col=acc)
        parapet(s, x0, y0, x1, y1, top, 3)
        roofstuff(s, r, x0, y0, x1, y1, top + 3, 4, tank=r.random() < 0.5)
    s.box(0.4, y1, 0.56, y1 + 0.06, 12.5, 14, 'fascia', 'fascia')
    s.lamp(0.48, y1 + 0.04, 13, '#ffd59a', 1.8, rad=0.13, size=0.008)
    corner_trees(s, r, [(0.09, 0.3), (0.09, 0.75), (0.9, 0.25)], 0.9)
    return s


def res4(r):
    s = Scene(1, 1, zmax=210)
    fh = 10.5; n = r.randint(14, 16); base = 14; top = base + fh * n
    x0, y0, x1, y1 = 0.24, 0.24, 0.76, 0.76
    ground(s, [(0, 0, 1, 1, 'paving'), (0.05, 0.05, 0.16, 0.95, 'grass')])
    col = r.choice(['#ecebe6', '#d8d2c4', '#c9ccd0', '#e3d9c4', '#b9a890', '#d0c3b0']); acc = r.choice(['#e9e6df', '#3d5560', '#a0a8ae', '#c46a3a'])
    s.box(0.17, 0.17, 0.83, 0.83, 0, base, 'panel', 'flat', col='#7c8288', rcol='#8a8c88',
          shop_y=dict(a=0.2, b=0.8, z0=0.5, z1=base - 1.5, panes=6, door=0.5, frame='#2b2f33'),
          shop_x=dict(a=0.2, b=0.8, z0=0.5, z1=base - 1.5, panes=6, door=0.3, frame='#2b2f33'))
    kind = r.choice(['balc', 'bands', 'brick', 'balc'])
    if kind == 'brick':
        f = fac(x0, y0, x1, y1, base, fh, n, 0.12, 0.5, 0.62, mull='cross', frame='#f2efe8')
        s.box(x0, y0, x1, y1, base, top, 'brick', 'flat', col=r.choice(BRICKS), bands=[(base + fh * k - 0.5, base + fh * k + 0.4, '#e6e2d8') for k in range(0, n, 4)], **f)
    elif kind == 'bands':
        f = fac(x0, y0, x1, y1, base, fh, n, 0.1, 0.92, 0.55, mull='vert', frame='#3a4450', refl=0.7, sill=False)
        s.box(x0, y0, x1, y1, base, top, 'panel', 'flat', col=col, **f)
        s.box(x1 - 0.1, y1 - 0.002, x1, y1 + 0.006, base, top, 'panel', 'panel', col=acc)
    else:
        f = fac(x0, y0, x1, y1, base, fh, n, 0.13, 0.6, 0.62, mull='vert', frame='#2b2f33', refl=0.6)
        s.box(x0, y0, x1, y1, base, top, 'panel', 'flat', col=col, **f)
        zs = [base + fh * k for k in range(1, n)]
        face = r.choice(['y', 'x'])
        balconies(s, r, x0, y0, x1, y1, zs, face, 2, 0.07, glass=r.random() < 0.6, col=acc)
    parapet(s, x0, y0, x1, y1, top, 3, col='#d8d6d0')
    if r.random() < 0.5:
        s.box(x0 + 0.04, y0 + 0.04, x1 - 0.04, y1 - 0.04, top + 3, top + 3.5, 'stone', 'flat', col='#6f9a45', lawn=(0, 0, 9, 9))
        for i in range(2): s.tree(x0 + 0.12 + i * 0.25, y1 - 0.12, 0.55, seed=r.randrange(99), z=top + 3.5)
    s.box(x0 + 0.14, y0 + 0.14, x0 + 0.3, y0 + 0.3, top + 3, top + 12, 'panel', 'flat', col='#9aa0a6', rcol='#6a6c6a')
    s.cyl(x0 + 0.08, y0 + 0.08, 0.006, top + 3, top + 26, 'metal', 'metal', col='#9aa0a6')
    s.box(x0 + 0.075, y0 + 0.075, x0 + 0.085, y0 + 0.085, top + 26, top + 27, 'glow', 'glow', col='#ff3a2a', power=4)
    corner_trees(s, r, [(0.1, 0.3), (0.1, 0.7), (0.9, 0.12)], 0.85)
    return s


# ------------------------------------------------------------------ shops and offices
def shopfront(s, r, x0, y0, x1, y1, z1, sign=True):
    sc = r.choice(['#22272b', '#7a2a2a', '#1f3a5a', '#2a4a2a', '#f2efe8'])
    return dict(shop_y=dict(a=x0 + 0.03, b=x1 - 0.03, z0=0.5, z1=z1 - 3.5, panes=r.choice([3, 4, 5]), door=r.uniform(0.25, 0.75), frame='#22272b',
                            **({'sign': (z1 - 3.2, z1 - 0.3, sc, r.choice(['#ffcf6b', '#ffffff', '#ff7a5a', '#8fe0ff']))} if sign else {})),
                shop_x=dict(a=y0 + 0.03, b=y1 - 0.03, z0=0.5, z1=z1 - 3.5, panes=r.choice([3, 4]), door=r.uniform(0.25, 0.75), frame='#22272b'))


def awnings(s, r, x0, y0, x1, y1, z, c1):
    if r.random() < 0.8: s.quad_slab((x0 + 0.03, y1, z), (x1 - 0.03, y1, z), (x1 - 0.03, min(y1 + 0.1, 0.95), z - 3.3), (x0 + 0.03, min(y1 + 0.1, 0.95), z - 3.3), 0.6, 'awning', edge='awning', c1=c1)
    if r.random() < 0.6: s.quad_slab((x1, y0 + 0.03, z), (x1, y1 - 0.03, z), (min(x1 + 0.1, 0.95), y1 - 0.03, z - 3.3), (min(x1 + 0.1, 0.95), y0 + 0.03, z - 3.3), 0.6, 'awning', edge='awning', c1=c1)


def com1(r):
    s = Scene(1, 1, zmax=55)
    kind = r.choice(['corner', 'corner', 'two', 'market'])
    ground(s, [(0, 0, 1, 1, 'paving')])
    x0, y0 = r.uniform(0.16, 0.24), r.uniform(0.16, 0.24); x1, y1 = 0.82, 0.82
    col = r.choice(PLASTER + BRICKS); mat = 'brick' if col in BRICKS else 'plaster'
    if kind == 'two':
        h = 25; sf = shopfront(s, r, x0, y0, x1, y1, 14)
        f = fac(x0, y0, x1, y1, 14, 11, 1, 0.14, 0.5, 0.56, mull='cross', frame='#f2efe8')
        s.box(x0, y0, x1, y1, 0, h, mat, 'flat', col=col, **sf, **f)
        parapet(s, x0, y0, x1, y1, h, 2.5); awnings(s, r, x0, y0, x1, y1, 13, r.choice(AWN))
        roofstuff(s, r, x0, y0, x1, y1, h + 2.5, 2, tank=r.random() < 0.4)
    elif kind == 'market':
        h = 17
        s.box(x0, y0, x1, y1, 0, h, 'panel', 'flat', col=r.choice(['#d8d6d0', '#c9ccd0', '#e3e0d8']), rcol='#8a8c88',
              shop_y=dict(a=x0 + 0.03, b=x1 - 0.03, z0=0.5, z1=11.5, panes=6, door=0.5, frame='#3a3f44', sign=(12.2, 16, r.choice(['#c8453a', '#2e8b57', '#2f6f9f']), '#ffffff')),
              shop_x=dict(a=y0 + 0.03, b=y1 - 0.03, z0=0.5, z1=11.5, panes=5, door=0.6, frame='#3a3f44'), seams='x')
        roofstuff(s, r, x0, y0, x1, y1, h, 4)
        for i in range(3): s.box(0.86 + 0.0, 0.2 + i * 0.05, 0.94, 0.24 + i * 0.05, 0, 3.6, 'metal', 'metal', col='#b8bcc0')
    else:
        h = r.choice([16, 18]); sf = shopfront(s, r, x0, y0, x1, y1, h)
        s.box(x0, y0, x1, y1, 0, h, mat, 'flat', col=col, **sf)
        parapet(s, x0, y0, x1, y1, h, 2.5); awnings(s, r, x0, y0, x1, y1, 12.5, r.choice(AWN))
        roofstuff(s, r, x0, y0, x1, y1, h + 2.5, 2)
        if r.random() < 0.6:                                  # cafe tables out front
            for i in range(2):
                tx = x0 + 0.15 + i * 0.22
                s.cyl(tx, 0.92, 0.025, 3.5, 4, 'stone', 'stone', col='#e9e6df'); s.cyl(tx, 0.92, 0.004, 0, 3.5, 'metal', 'metal', col='#3a3f44')
                s.cyl(tx, 0.92, 0.04, 6.5, 7.2, 'awning', 'awning', c1=r.choice(AWN)); s.cyl(tx, 0.92, 0.003, 3.5, 6.5, 'metal', 'metal', col='#e9e6df')
    s.lamp(0.92, 0.92, 18, '#ffd59a', 2.2, rad=0.17, size=0.009); s.cyl(0.92, 0.925, 0.007, 0, 18, 'metal', 'metal', col='#2d3236')
    if r.random() < 0.5: s.tree(0.08, 0.9, 0.6, seed=r.randrange(99))
    return s


def com2(r):
    s = Scene(1, 1, zmax=100)
    ground(s, [(0, 0, 1, 1, 'paving')])
    n = r.choice([4, 4, 5]); fh = 12; base = 16; top = base + fh * n - 4
    x0, y0, x1, y1 = 0.2, 0.18, 0.84, 0.82
    col = r.choice(PLASTER + BRICKS + ['#a8b985', '#b9a8c8']); mat = 'brick' if col in BRICKS else 'plaster'
    sf = shopfront(s, r, x0, y0, x1, y1, base)
    f = fac(x0, y0, x1, y1, base, fh, n, 0.14, 0.56, 0.62, mull=r.choice(['vert', 'cross']), frame='#f4f1ea')
    top = base + fh * n
    s.box(x0, y0, x1, y1, 0, top, mat, 'flat', col=col, rcol='#7e807c', bands=[(0, base - 0.5, r.choice(['#5a5c5e', '#7d8a6a', '#6a5040', '#3a4a5a'])), (top - 3.5, top, '#eae6da')], **sf, **f)
    s.box(x0 - 0.01, y0 - 0.01, x1 + 0.01, y1 + 0.01, top, top + 2.5, 'stone', 'flat', col='#eae6da', rcol='#7e807c')
    awnings(s, r, x0, y0, x1, y1, 12.8, r.choice(AWN))
    if r.random() < 0.5: balconies(s, r, x0, y0, x1, y1, [base + fh * k for k in range(1, n)], 'y', 2, 0.05, glass=False, col='#eae6da')
    roofstuff(s, r, x0, y0, x1, y1, top + 2.5, 3, tank=r.random() < 0.6)
    s.lamp(0.92, 0.92, 20, '#ffd59a', 2.4, rad=0.18, size=0.01); s.cyl(0.92, 0.925, 0.008, 0, 20, 'metal', 'metal', col='#2d3236')
    if r.random() < 0.6: s.tree(0.08, 0.92, 0.62, seed=r.randrange(99))
    return s


def com3(r):
    s = Scene(1, 1, zmax=175)
    kind = r.choice(['curtain', 'banded', 'stone'])
    ground(s, [(0, 0, 1, 1, 'paving'), (0.05, 0.05, 0.13, 0.95, 'grass')])
    fh = 11; n = r.randint(9, 12); base = 14; top = base + fh * n
    x0, y0, x1, y1 = 0.2, 0.2, 0.8, 0.8
    s.box(0.16, 0.16, 0.84, 0.84, 0, base, 'panel', 'flat', col='#4a4f55', rcol='#8a8c88',
          shop_y=dict(a=0.2, b=0.8, z0=0.5, z1=base - 1.5, panes=6, door=0.5, frame='#1f2226', sign=(base - 1.3, base - 0.2, '#1f2226', '#ffffff')),
          shop_x=dict(a=0.2, b=0.8, z0=0.5, z1=base - 1.5, panes=6, door=0.4, frame='#1f2226'), litk=0.8)
    if kind == 'curtain':
        tint = r.choice(['#20384a', '#2a3a3a', '#1e2c44', '#33404a', '#3a3328'])
        f = fac(x0, y0, x1, y1, base, fh, n, 0.1, 0.97, 0.86, mull='none', frame='#9aa4ac', tint=tint, refl=2.0, sill=False, curtain=True, fwid=0.04)
        s.box(x0, y0, x1, y1, base, top, 'panel', 'flat', col=r.choice(['#5a6670', '#3e4a54', '#6a6a62']), litk=0.75, **f)
    elif kind == 'banded':
        f = fac(x0, y0, x1, y1, base, fh, n, 0.1, 0.94, 0.6, mull='none', frame='#3a4450', tint='#1f3140', refl=0.75, sill=False)
        s.box(x0, y0, x1, y1, base, top, 'panel', 'flat', col=r.choice(['#e3e0d8', '#c9ccd0', '#b0b6bc', '#d8d2c4']), litk=0.75, **f)
    else:
        f = fac(x0, y0, x1, y1, base, fh, n, 0.12, 0.55, 0.64, mull='vert', frame='#3a4450', tint='#1f3140', refl=0.6)
        s.box(x0, y0, x1, y1, base, top, 'panel', 'flat', col=r.choice(['#d6c8a8', '#c9b89a', '#b89a7a', '#e3d9c4']), litk=0.75, bands=[(top - 4, top, '#eae6da')], **f)
    parapet(s, x0, y0, x1, y1, top, 3, col='#c9ccd0')
    s.box(x0 + 0.1, y0 + 0.1, x1 - 0.2, y1 - 0.25, top + 3, top + 13, 'panel', 'flat', col='#9aa0a6', rcol='#6a6c6a')
    roofstuff(s, r, x0, y0, x1, y1, top + 3, 3)
    corner_trees(s, r, [(0.09, 0.3), (0.09, 0.72)], 0.8)
    s.lamp(0.92, 0.92, 20, '#ffd59a', 2.4, rad=0.18, size=0.01); s.cyl(0.92, 0.925, 0.008, 0, 20, 'metal', 'metal', col='#2d3236')
    return s


def com4(r):
    s = Scene(1, 1, zmax=290)
    ground(s, [(0, 0, 1, 1, 'paving'), (0.05, 0.05, 0.13, 0.95, 'grass')])
    fh = 10; base = 16
    tint = r.choice(['#20384a', '#1e2c44', '#2a3a3a', '#33404a', '#283848', '#3a3328'])
    frame = r.choice(['#9aa4ac', '#c8ccd0', '#3a4450', '#b8a888'])
    s.box(0.15, 0.15, 0.85, 0.85, 0, base, 'panel', 'flat', col='#3a3f45', rcol='#8a8c88',
          shop_y=dict(a=0.2, b=0.8, z0=0.5, z1=base - 1.5, panes=7, door=0.5, frame='#1f2226'),
          shop_x=dict(a=0.2, b=0.8, z0=0.5, z1=base - 1.5, panes=7, door=0.4, frame='#1f2226'), litk=0.8)
    tiers = r.choice([[(0.2, 12), (0.27, 7), (0.33, 4)], [(0.22, 15), (0.3, 6)], [(0.2, 20)], [(0.21, 9), (0.26, 8), (0.31, 5)]])
    z = base; lastm = 0.2
    for (m, nf) in tiers:
        x0 = y0 = m; x1 = y1 = 1 - m; zt = z + fh * nf
        f = fac(x0, y0, x1, y1, z, fh, nf, 0.085, 0.97, 0.86, mull='none', frame=frame, tint=tint, refl=2.0, sill=False, curtain=True, fwid=0.04)
        s.box(x0, y0, x1, y1, z, zt, 'panel', 'flat', col=frame, rcol='#7e8286', litk=0.7, **f)
        s.box(x0 - 0.005, y0 - 0.005, x1 + 0.005, y1 + 0.005, zt, zt + 2, 'stone', 'flat', col=frame, rcol='#7e8286')
        z = zt + 2; lastm = m
    crown = r.choice(['spire', 'antenna', 'box'])
    c = 0.5
    if crown == 'spire':
        from engine import M, cvx
        w = 0.5 - lastm - 0.06
        s.add(cvx([M(c - w, c - w, z), M(c + w, c - w, z), M(c - w, c + w, z), M(c + w, c + w, z), M(c, c, z + 30)], 'panel', 'panel', col='#c8ccd0'))
        s.cyl(c, c, 0.006, z + 28, z + 44, 'metal', 'metal', col='#c8ccd0')
        s.box(c - 0.005, c - 0.005, c + 0.005, c + 0.005, z + 44, z + 45, 'glow', 'glow', col='#ff3a2a', power=4)
    elif crown == 'antenna':
        s.box(lastm + 0.08, lastm + 0.08, 1 - lastm - 0.08, 1 - lastm - 0.08, z, z + 8, 'panel', 'flat', col='#9aa0a6', rcol='#6a6c6a')
        s.cyl(c, c, 0.008, z + 8, z + 34, 'metal', 'metal', col='#c8ccd0')
        s.box(c - 0.006, c - 0.006, c + 0.006, c + 0.006, z + 34, z + 35, 'glow', 'glow', col='#ff3a2a', power=4)
    else:
        s.box(lastm + 0.04, lastm + 0.04, 1 - lastm - 0.04, 1 - lastm - 0.04, z, z + 9, 'panel', 'flat', col=frame, rcol='#6a6c6a', helipad=(0.5, 0.5, 0.5 - lastm - 0.08) if 0.5 - lastm > 0.2 else None)
    corner_trees(s, r, [(0.09, 0.3), (0.09, 0.72)], 0.8)
    s.lamp(0.92, 0.92, 20, '#ffd59a', 2.4, rad=0.18, size=0.01); s.cyl(0.92, 0.925, 0.008, 0, 20, 'metal', 'metal', col='#2d3236')
    return s


# ------------------------------------------------------------------ industry
def ind1(r):
    s = Scene(1, 1, zmax=45)
    ground(s, [(0, 0, 1, 1, 'asphalt'), (0.05, 0.05, 0.95, 0.12, 'grass')])
    x0, y0, x1, y1 = 0.18, 0.18, r.uniform(0.74, 0.82), r.uniform(0.64, 0.72)
    h = r.choice([18, 20, 22]); col = r.choice(['#b8bcc0', '#9aa4ac', '#c9c4b8', '#8a9aa8', '#a8b0a0', '#c8a878'])
    doors = [(x0 + 0.06 + i * 0.16, x0 + 0.17 + i * 0.16, 13, '#c9ccd0', 'roller') for i in range(int((x1 - x0 - 0.1) / 0.16))]
    s.box(x0, y0, x1, y1, 0, h, 'corr', 'flat', col=col, rcol='#9aa0a6', seams='y', skylights=(4, 'x'), bands=[(0, 2, '#6a6e72')],
          door_y=doors, door_x=[(y0 + 0.1, y0 + 0.18, 9, '#3a3f44')],
          win_x=dict(cols=cols(y0 + 0.22, y1 - 0.04, 3, 0.6), rows=[(h - 6, h - 2.5)], mull='vert', frame='#5a6066'), litk=0.5)
    truck(s, 0.3 + r.uniform(0, 0.2), 0.8, r.choice(['#c8453a', '#2f6f9f', '#2e8b57', '#d99a2b']), 'x')
    if r.random() < 0.6:
        for i in range(r.randint(2, 4)): s.box(0.84, 0.2 + i * 0.09, 0.93, 0.27 + i * 0.09, 0, 5, 'stone', 'stone', col=r.choice(['#a07c5a', '#8a6a4a', '#5a6a8a']))
    s.lamp(0.92, 0.75, 16, '#ffe0b0', 2.0, rad=0.2, size=0.008); s.cyl(0.92, 0.755, 0.006, 0, 16, 'metal', 'metal', col='#2d3236')
    return s


def ind2(r):
    s = Scene(1, 1, zmax=95)
    ground(s, [(0, 0, 1, 1, 'asphalt'), (0.05, 0.84, 0.95, 0.95, 'paving')])
    x0, y0, x1, y1 = 0.16, 0.2, 0.78, 0.78
    col = r.choice(BRICKS); h = r.choice([26, 30])
    f = dict(win_y=dict(cols=cols(x0 + 0.02, x1 - 0.02, 5, 0.6), rows=[(5, 14), (17.5, h - 3)], mull='grid', frame='#3a3f44', tint='#26323a'),
             win_x=dict(cols=cols(y0 + 0.02, y1 - 0.02, 5, 0.6), rows=[(5, 14), (17.5, h - 3)], mull='grid', frame='#3a3f44', tint='#26323a'))
    s.box(x0, y0, x1, y1, 0, h, 'brick', 'flat', col=col, rcol='#6a6c6a', bands=[(0, 2, '#7a6a5a'), (15.2, 16.4, '#c9c3b5')], litk=0.5, **f)
    roof = r.choice(['saw', 'gable'])
    if roof == 'saw':
        from engine import M, cvx
        n = 4; w = (x1 - x0) / n
        for i in range(n):
            a, b = x0 + w * i, x0 + w * (i + 1)
            s.add(cvx([M(a, y0, h), M(b, y0, h), M(a, y1, h), M(b, y1, h), M(b, y0, h + 10), M(b, y1, h + 10)], 'panel', 'flat', col='#5a6066', rcol='#6a6e72', seams='y',
                      win_x=dict(cols=cols(y0 + 0.02, y1 - 0.02, 6, 0.8), rows=[(h + 1, h + 9)], mull='vert', frame='#3a3f44', tint='#3a4a52', refl=0.6), litk=0.5))
    else:
        s.gable(x0, y0, x1, y1, h, 12, 'brick', 'tiles', axis='y', over=0.02, col=col)
        for p in s.prims[-2:]: p.p.update(col='#5a5f66')
    cx, cy = 0.84, 0.3
    s.cyl(cx, cy, 0.05, 0, 8, 'brick', 'brick', col='#8a5240')
    s.cyl(cx, cy, 0.04, 8, 72, 'brick', 'metal', col=r.choice(['#9c5a44', '#8f5240']), col2='#3a3634')
    s.cyl(cx, cy, 0.045, 68, 72, 'metal', 'metal', col='#3a3634')
    s.smoke.append(dict(x=cx, y=cy, h=72, n=8, s=1))
    truck(s, 0.2, 0.83, r.choice(['#c8453a', '#2f6f9f', '#d99a2b']), 'x')
    for i in range(r.randint(1, 3)): s.box(0.84, 0.48 + i * 0.1, 0.93, 0.56 + i * 0.1, 0, 6, 'stone', 'stone', col=r.choice(['#a07c5a', '#5a6a8a', '#8a6a4a']))
    s.lamp(0.6, 0.9, 16, '#ffe0b0', 2.0, rad=0.2, size=0.008); s.cyl(0.6, 0.905, 0.006, 0, 16, 'metal', 'metal', col='#2d3236')
    return s


def ind3(r):
    s = Scene(1, 1, zmax=125)
    ground(s, [(0, 0, 1, 1, 'asphalt')])
    x0, y0, x1, y1 = 0.14, 0.14, 0.6, 0.86
    h = r.choice([34, 40]); col = r.choice(['#b8bcc0', '#c9c4b8', '#9aa4ac', '#d8d2c4'])
    s.box(x0, y0, x1, y1, 0, h, 'corr', 'flat', col=col, rcol='#8a9096', seams='x', bands=[(0, 2.5, '#6a6e72')], litk=0.5,
          door_y=[(x0 + 0.06, x0 + 0.2, 16, '#c9ccd0', 'roller')], door_x=[(y0 + 0.5, y0 + 0.64, 16, '#c9ccd0', 'roller')],
          win_y=dict(cols=cols(x0 + 0.22, x1 - 0.02, 3, 0.7), rows=[(h - 9, h - 3)], mull='grid', frame='#3a3f44'),
          win_x=dict(cols=cols(y0 + 0.02, y1 - 0.02, 6, 0.7), rows=[(h - 9, h - 3)], mull='grid', frame='#3a3f44', skip={(3, 0), (4, 0)}))
    # silos with domed tops
    sc = r.choice(['#d8dadc', '#c9ccd0', '#e3e0d8'])
    for (sx, sy) in [(0.72, 0.24), (0.86, 0.24), (0.72, 0.4)][:r.randint(2, 3)]:
        sh = r.choice([48, 56])
        s.cyl(sx, sy, 0.065, 0, sh, 'metal', 'metal', col=sc); s.sph(sx, sy, sh - 2, 0.065, 'metal', col=sc)
    # chimney and pipes
    cx, cy = r.choice([(0.3, 0.3), (0.5, 0.3)])
    s.cyl(cx, cy, 0.035, h, 100, 'metal', 'metal', col='#d8dadc')
    s.cyl(cx, cy, 0.037, 86, 92, 'metal', 'metal', col='#c8453a'); s.cyl(cx, cy, 0.037, 72, 78, 'metal', 'metal', col='#c8453a')
    s.box(cx - 0.004, cy - 0.004, cx + 0.004, cy + 0.004, 100, 101, 'glow', 'glow', col='#ff3a2a', power=4)
    s.smoke.append(dict(x=cx, y=cy, h=100, n=10, s=1.25))
    s.box(x1, 0.3, 0.72, 0.32, 26, 28.5, 'metal', 'metal', col='#9aa0a6')
    s.box(x1, 0.46, 0.66, 0.48, 18, 20.5, 'metal', 'metal', col='#9aa0a6')
    s.cyl(0.82, 0.68, 0.09, 0, 14, 'metal', 'metal', col=r.choice(['#e3e0d8', '#d8dadc', '#b8c4cc']))
    truck(s, 0.68, 0.5, r.choice(['#c8453a', '#2f6f9f', '#d99a2b']), 'y') if r.random() < 0.7 else None
    s.lamp(0.92, 0.92, 16, '#ffe0b0', 2.0, rad=0.2, size=0.008); s.cyl(0.92, 0.925, 0.006, 0, 16, 'metal', 'metal', col='#2d3236')
    return s


def ind4(r):
    s = Scene(1, 1, zmax=70)
    ground(s, [(0, 0, 1, 1, 'grass'), (0.1, 0.7, 0.95, 0.95, 'paving'), (0.4, 0.1, 0.48, 0.7, 'path')])
    x0, y0, x1, y1 = 0.2, 0.18, 0.84, 0.66
    n = r.choice([2, 3]); fh = 12; h = 2 + fh * n
    col = r.choice(['#ecebe6', '#e3e0d8', '#d4d0c8']); tint = r.choice(['#20384a', '#1e3a3a', '#283848'])
    f = fac(x0, y0, x1, y1, 2, fh, n, 0.09, 0.97, 0.8, mull='none', frame='#9aa4ac', tint=tint, refl=1.6, sill=False, curtain=True, fwid=0.04)
    s.box(x0, y0, x1, y1, 0, h, 'panel', 'flat', col=col, rcol='#8a8c88', litk=0.6, lawn=(x0 + 0.03, y0 + 0.03, x1 - 0.2, y1 - 0.03), **f)
    s.box(x0 - 0.01, y0 - 0.01, x1 + 0.01, y1 + 0.01, h, h + 1.6, 'stone', 'flat', col=col, rcol='#8a8c88', lawn=(x0 + 0.03, y0 + 0.03, x1 - 0.2, y1 - 0.03))
    for i in range(3):                                   # solar panels on the roof
        from engine import M, cvx
        a = x1 - 0.18; y = y0 + 0.06 + i * 0.13
        s.quad_slab((a, y, h + 2), (x1 - 0.03, y, h + 2), (x1 - 0.03, y + 0.08, h + 5), (a, y + 0.08, h + 5), 0.5, 'metal', edge='metal', col='#1c2a44')
    s.box(x0 + 0.05, y1, x0 + 0.25, y1 + 0.08, 12, 13.2, 'fascia', 'fascia')
    for i in range(r.randint(2, 3)): car(s, 0.55 + i * 0.1, 0.76, r.choice(CARS))
    corner_trees(s, r, [(0.1, 0.25), (0.1, 0.55), (0.9, 0.18), (0.25, 0.85)], 0.85)
    s.lamp(0.92, 0.92, 16, '#fff0d8', 1.8, rad=0.2, size=0.008); s.cyl(0.92, 0.925, 0.006, 0, 16, 'metal', 'metal', col='#2d3236')
    return s


GEN = {'res.1': res1, 'res.2': res2, 'res.3': res3, 'res.4': res4, 'com.1': com1, 'com.2': com2, 'com.3': com3, 'com.4': com4,
       'ind.1': ind1, 'ind.2': ind2, 'ind.3': ind3, 'ind.4': ind4}


def look(group, i):
    r = random.Random(f'{group}#{i}')
    return GEN[group](r)
