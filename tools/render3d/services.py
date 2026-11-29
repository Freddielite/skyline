# 3D models of the service buildings, by building id (see src/game/buildings.js). Each stays on its lot; live parts the
# game draws on top (wind turbine blades, flags) are left free at the same places as in the drawn pictures, and stacks
# that smoke are listed in scene.smoke for the game.
import math
from engine import Scene, M, cvx
from materials import cols, rows
from looks import car, truck, fac, parapet, roofstuff, BRICKS


def lot(w, d, zmax, zones=(), base='paving'):
    s = Scene(w, d, zmax)
    s.box(0.03, 0.03, w - 0.03, d - 0.03, -2, 0, 'ground', 'ground', zones=[(0, 0, w, d, base)] + list(zones))
    return s


def mound(s, x, y, r, h, **p):                          # a heap on the ground (convex, nothing below the lot)
    pts = []
    for ring in range(4):
        t = ring / 4; rr = r * math.cos(t * math.pi / 2); z = h * math.sin(t * math.pi / 2)
        for i in range(12): a = i * math.pi / 6 + ring * 0.3; pts.append(M(x + rr * math.cos(a), y + rr * math.sin(a) * 0.9, z))
    pts.append(M(x, y, h)); s.add(cvx(pts, 'heap', 'heap', **p))


def tree(s, x, y, k=0.9, seed=1, kind='round'):
    s.tree(x, y, k, seed=seed, kind=kind)


def lamp_post(s, x, y, h=18, col='#ffd59a', p=2.2):
    s.cyl(x, y, 0.007, 0, h, 'metal', 'metal', col='#2d3236'); s.lamp(x, y, h, col, p, rad=0.18, size=0.009)


def sign(s, x0, x1, y, z0, z1, col, power=2.2):          # a lit sign on a +y face
    s.box(x0, y, x1, y + 0.012, z0, z1, 'glow', 'glow', col=col, power=power)


def signx(s, x, y0, y1, z0, z1, col, power=2.2):          # on a +x face
    s.box(x, y0, x + 0.012, y1, z0, z1, 'glow', 'glow', col=col, power=power)


def office(s, x0, y0, x1, y1, z1, col='#e9e6df', fh=11, base=1.5, glass=False, **kw):
    n = max(1, int((z1 - base - 2) // fh))
    f = fac(x0, y0, x1, y1, base, fh, n, 0.1 if glass else 0.13, 0.9 if glass else 0.55, 0.7 if glass else 0.58,
            mull='none' if glass else 'vert', frame='#9aa4ac' if glass else '#f2efe8', refl=1.6 if glass else 0.55, sill=not glass, curtain=glass, **({'fwid': 0.04} if glass else {}))
    return s.box(x0, y0, x1, y1, 0, z1, kw.pop('mat', 'panel'), 'flat', col=col, rcol=kw.pop('rcol', '#8a8c88'), **f, **kw)


def cooling_tower(s, x, y, r0, h, col='#d8d6d0'):
    n = 10
    for i in range(n):
        z0, z1 = h * i / n, h * (i + 1) / n; t = (z0 + z1) / 2 / h
        r = r0 * (0.62 + 0.38 * ((t - 0.72) / 0.72) ** 2 * 2.2) if t < 0.72 else r0 * (0.62 + 0.9 * (t - 0.72) ** 1.5)
        s.cyl(x, y, r, z0, z1, 'stone', 'stone', col=col)
    s.cyl(x, y, r0 * 0.72, h - 0.5, h, 'stone', 'water', col='#9a9890')


def stack(s, x, y, r, h, col='#d8dadc', stripes='#c8453a', smoke=None):
    s.cyl(x, y, r, 0, h, 'metal', 'metal', col=col)
    if stripes:
        for zz in (h - 8, h - 22): s.cyl(x, y, r * 1.06, zz, zz + 5, 'metal', 'metal', col=stripes)
    s.box(x - 0.004, y - 0.004, x + 0.004, y + 0.004, h, h + 1, 'glow', 'glow', col='#ff3a2a', power=4)
    if smoke: s.smoke.append(dict(x=x, y=y, h=h, **smoke))


def tanks(s, spots, r=0.09, h=14, col='#e3e0d8'):
    for (x, y) in spots: s.cyl(x, y, r, 0, h, 'metal', 'metal', col=col); s.cyl(x, y, r * 0.9, h, h + 1.2, 'metal', 'metal', col='#bfc3c8')


def columns(s, x0, x1, y, n, z0, z1, r=0.012, col='#efebe0'):
    for i in range(n): s.cyl(x0 + (x1 - x0) * (i + 0.5) / n, y, r, z0, z1, 'stone', 'stone', col=col)


# ------------------------------------------------------------------ power
def coal():                                             # 1: 2x2
    s = lot(2, 2, 200, [(0.08, 1.45, 0.9, 1.95, 'gravel')])
    s.box(0.2, 0.2, 1.15, 1.25, 0, 64, 'corr', 'flat', col='#a8adb2', rcol='#6a6e72', seams='y', bands=[(0, 3, '#5a5e62')],
          win_y=dict(cols=cols(0.24, 1.1, 6, 0.6), rows=[(40, 58)], mull='grid', frame='#3a3f44'), litk=0.6)
    s.box(1.15, 0.3, 1.85, 1.2, 0, 34, 'brick', 'flat', col='#9c5a44', rcol='#5a5e62', bands=[(0, 2.5, '#6a5040')],
          win_y=dict(cols=cols(1.18, 1.82, 4, 0.6), rows=[(8, 28)], mull='grid', frame='#3a3f44'),
          win_x=dict(cols=cols(0.34, 1.16, 5, 0.6), rows=[(8, 28)], mull='grid', frame='#3a3f44'), litk=0.6)
    stack(s, 0.45, 0.3, 0.06, 124, col='#b8b4ac', smoke=dict(n=11, s=1.4))
    cooling_tower(s, 1.55, 0.45, 0.2, 74); s.smoke.append(dict(x=1.55, y=0.45, h=74, n=11, s=2.3, steam=True))
    # coal yard: concrete bays with low piles inside, and a covered conveyor on legs up to the boiler house
    for x0 in (0.12, 0.47):
        for (a, b, c_, d_) in ((x0, 1.5, x0 + 0.32, 1.52), (x0, 1.5, x0 + 0.02, 1.9), (x0 + 0.3, 1.5, x0 + 0.32, 1.9)):
            s.box(a, b, c_, d_, 0, 7, 'stone', 'stone', col='#b8b4ac')
        mound(s, x0 + 0.16, 1.71, 0.13, 9, coal=True)
    s.add(cvx([M(0.88, 1.62, 6), M(1.0, 1.62, 6), M(0.88, 1.62, 11), M(1.0, 1.62, 11), M(0.88, 1.25, 34), M(1.0, 1.25, 34), M(0.88, 1.25, 39), M(1.0, 1.25, 39)], 'corr', 'metal', col='#8a8e92'))
    for (y, h) in ((1.55, 9), (1.42, 20)): s.box(0.92, y - 0.015, 0.96, y + 0.015, 0, h, 'metal', 'metal', col='#5a5e62')
    truck(s, 1.3, 1.6, '#3a3f44', 'x'); lamp_post(s, 1.9, 1.9)
    return s


def wind():                                             # 2: blades are drawn live, hub at z 74
    s = lot(1, 1, 90, [(0, 0, 1, 1, 'grass'), (0.4, 0.4, 0.6, 0.6, 'gravel')])
    s.cyl(0.5, 0.5, 0.04, 0, 4, 'stone', 'stone', col='#c8c4bc')
    n = 6
    for i in range(n): s.cyl(0.5, 0.5, 0.026 - 0.012 * i / n, 4 + 66 * i / n, 4 + 66 * (i + 1) / n, 'metal', 'metal', col='#eef1f4')
    s.box(0.45, 0.42, 0.55, 0.6, 70, 77, 'metal', 'metal', col='#e2e5ea')
    s.box(0.44, 0.44, 0.46, 0.46, 77, 78, 'glow', 'glow', col='#ff3a2a', power=4)
    s.box(0.62, 0.62, 0.72, 0.7, 0, 6, 'panel', 'flat', col='#d8d6d0', rcol='#8a8c88')
    return s


def water_tower():                                      # 3
    s = lot(1, 1, 100, [(0, 0, 1, 1, 'grass'), (0.22, 0.22, 0.78, 0.78, 'gravel')])
    for (x, y) in ((0.32, 0.32), (0.68, 0.32), (0.32, 0.68), (0.68, 0.68)): s.cyl(x, y, 0.014, 0, 44, 'metal', 'metal', col='#6b7280')
    s.box(0.32, 0.31, 0.68, 0.33, 20, 21, 'metal', 'metal', col='#6b7280'); s.box(0.67, 0.32, 0.69, 0.68, 20, 21, 'metal', 'metal', col='#6b7280')
    s.cyl(0.5, 0.5, 0.06, 0, 44, 'metal', 'metal', col='#9aa0a6')
    s.cyl(0.5, 0.5, 0.24, 42, 66, 'metal', 'metal', col='#cfd6de'); s.cyl(0.5, 0.5, 0.245, 52, 57, 'metal', 'metal', col='#3d8bd9')
    s.add(cvx([M(0.5 + 0.24 * math.cos(a), 0.5 + 0.24 * math.sin(a), 66) for a in [i * math.pi / 8 for i in range(16)]] + [M(0.5, 0.5, 78)], 'metal', 'metal', col='#8f98a6'))
    s.box(0.5, 0.75, 0.54, 0.79, 0, 6, 'metal', 'metal', col='#3c6e4a')
    return s


# ------------------------------------------------------------------ safety and health
def police():                                           # 4
    s = lot(1, 1, 80, [(0.06, 0.06, 0.94, 0.16, 'grass')])
    office(s, 0.2, 0.2, 0.8, 0.72, 30, col='#e9ecef', fh=12, door_y=[(0.42, 0.56, 11, '#2b2f33', 'glass')], bands=[(13, 16, '#2f5fb0')])
    parapet(s, 0.2, 0.2, 0.8, 0.72, 30, 2); roofstuff(s, __import__('random').Random(4), 0.2, 0.2, 0.8, 0.72, 32, 2)
    sign(s, 0.3, 0.7, 0.722, 25.5, 29, '#2f5fb0', 1.2)
    for (x, y) in ((0.24, 0.78), (0.6, 0.8)):
        car(s, x, y, '#f4f4f2', 'x'); s.box(x + 0.07, y + 0.02, x + 0.1, y + 0.055, 6.8, 7.8, 'glow', 'glow', col='#3a7bff', power=3)
    lamp_post(s, 0.92, 0.92)
    return s


def fire():                                             # 5
    s = lot(1, 1, 100, [(0.2, 0.7, 0.8, 0.97, 'asphalt')])
    s.box(0.18, 0.2, 0.82, 0.7, 0, 30, 'brick', 'flat', col='#a84a3a', rcol='#6a6c6a', bands=[(13.5, 15.5, '#e6e2d8')],
          door_y=[(0.22, 0.38, 13, '#c8302a', 'roller'), (0.42, 0.58, 13, '#c8302a', 'roller')], win_y=dict(cols=cols(0.2, 0.8, 4, 0.5), rows=[(18, 26)], mull='cross'),
          win_x=dict(cols=cols(0.22, 0.68, 3, 0.5), rows=[(4, 11), (18, 26)], mull='cross'))
    parapet(s, 0.18, 0.2, 0.82, 0.7, 30, 2)
    s.box(0.64, 0.24, 0.8, 0.4, 30, 62, 'brick', 'flat', col='#a84a3a', rcol='#5a5e62', win_y=dict(cols=[(0.68, 0.76)], rows=[(36, 44), (48, 56)], mull='vert'))
    sign(s, 0.62, 0.8, 0.702, 2, 4, '#e0483f', 0.6)
    s.box(0.24, 0.74, 0.34, 0.95, 1, 11, 'vehicle', 'vehicle', col='#d02a22', stripe='#f2f2ec', glass=True)
    s.box(0.25, 0.74, 0.33, 0.95, 11, 12, 'metal', 'metal', col='#c8ccd0')
    lamp_post(s, 0.92, 0.92)
    return s


def clinic():                                           # 6
    s = lot(1, 1, 80, [(0.06, 0.06, 0.94, 0.16, 'grass'), (0.06, 0.74, 0.4, 0.94, 'grass')])
    office(s, 0.22, 0.2, 0.82, 0.7, 26, col='#f2f2ee', fh=12, door_y=[(0.5, 0.64, 11, '#2b2f33', 'glass')])
    parapet(s, 0.22, 0.2, 0.82, 0.7, 26, 2)
    cx = 0.36; sign(s, cx - 0.025, cx + 0.025, 0.702, 14, 24, '#2fae5a'); sign(s, cx - 0.07, cx + 0.07, 0.703, 17.3, 20.7, '#2fae5a')
    s.box(0.46, 0.7, 0.7, 0.8, 11.5, 12.6, 'fascia', 'fascia'); s.lamp(0.57, 0.76, 11, '#fff2da', 1.6, rad=0.12, size=0.007)
    s.box(0.72, 0.76, 0.84, 0.95, 0.6, 10, 'vehicle', 'vehicle', col='#f6f6f2', stripe='#d8322e')
    tree(s, 0.14, 0.4); tree(s, 0.2, 0.86, 0.7, 3)
    return s


def school():                                           # 7
    s = lot(1, 1, 90, [(0.5, 0.62, 0.95, 0.95, 'asphalt'), (0.05, 0.62, 0.45, 0.95, 'grass')])
    s.box(0.15, 0.15, 0.85, 0.58, 0, 34, 'brick', 'flat', col='#c27a5a', rcol='#6a6c6a', bands=[(0, 2, '#7a6a5a'), (16.5, 17.5, '#e6e2d8')],
          door_y=[(0.44, 0.56, 12, '#2f3a42', 'glass')],
          win_y=dict(cols=cols(0.17, 0.83, 6, 0.62), rows=[(4, 13), (20, 30)], mull='grid', skip={(2, 0), (3, 0)}),
          win_x=dict(cols=cols(0.17, 0.56, 3, 0.62), rows=[(4, 13), (20, 30)], mull='grid'))
    s.gable(0.15, 0.15, 0.85, 0.58, 34, 10, 'brick', 'tiles', axis='x', over=0.02, col='#c27a5a')
    for p in s.prims[-2:]: p.p.update(col='#5b5f66')
    s.box(0.46, 0.3, 0.54, 0.38, 40, 52, 'stone', 'flat', col='#e6e2d8', rcol='#5b5f66'); s.box(0.47, 0.37, 0.53, 0.38, 44, 49, 'glow', 'glow', col='#f4efe0', power=0.8)
    for i in range(3): s.box(0.58 + i * 0.12, 0.7, 0.6 + i * 0.12, 0.72, 0, 9, 'metal', 'metal', col='#d9a03a')     # climbing frame
    s.box(0.56, 0.7, 0.86, 0.72, 9, 10, 'metal', 'metal', col='#d9a03a')
    s.box(0.6, 0.82, 0.9, 0.92, 1, 10, 'vehicle', 'vehicle', col='#f2c22a', stripe='#2a2a2a', glass=True)
    tree(s, 0.15, 0.75, 0.9, 5); tree(s, 0.35, 0.88, 0.75, 6)
    return s


def police_hq():                                        # 8: 2x2, flags at (0.35, 1.45) and (0.55, 1.5)
    s = lot(2, 2, 160, [(1.0, 1.25, 1.95, 1.95, 'asphalt'), (0.06, 1.25, 0.9, 1.95, 'grass')])
    office(s, 0.25, 0.2, 1.75, 1.15, 26, col='#e3e6ea', fh=12, door_y=[(0.8, 1.05, 11, '#2b2f33', 'glass')], bands=[(12.5, 14, '#2f5fb0')])
    office(s, 0.45, 0.35, 1.25, 0.95, 110, col='#dfe2e6', fh=11, glass=True)
    parapet(s, 0.45, 0.35, 1.25, 0.95, 110, 3, col='#c9ccd0'); roofstuff(s, __import__('random').Random(8), 0.45, 0.35, 1.25, 0.95, 113, 3)
    sign(s, 0.55, 1.15, 0.952, 100, 106, '#2f5fb0', 1.4)
    for i, x in enumerate((1.1, 1.3, 1.5, 1.7)):
        car(s, x, 1.55, '#f4f4f2'); s.box(x + 0.02, 1.6, x + 0.055, 1.63, 6.8, 7.8, 'glow', 'glow', col='#3a7bff', power=3)
    for (x, y) in ((0.2, 1.75), (0.8, 1.85)): tree(s, x, y, 0.9, int(x * 10))
    lamp_post(s, 1.92, 1.92)
    return s


def fire_hq():                                          # 9: 2x2, flag at (1.6, 1.5)
    s = lot(2, 2, 180, [(0.15, 1.2, 1.4, 1.95, 'asphalt')])
    s.box(0.15, 0.2, 1.45, 1.15, 0, 34, 'brick', 'flat', col='#a84a3a', rcol='#6a6c6a', bands=[(14, 16, '#e6e2d8')],
          door_y=[(0.2 + i * 0.3, 0.44 + i * 0.3, 14, '#c8302a', 'roller') for i in range(4)],
          win_y=dict(cols=cols(0.18, 1.42, 8, 0.55), rows=[(19, 30)], mull='cross'), win_x=dict(cols=cols(0.22, 1.12, 6, 0.55), rows=[(4, 12), (19, 30)], mull='cross'))
    parapet(s, 0.15, 0.2, 1.45, 1.15, 34, 2)
    s.box(1.5, 0.3, 1.8, 0.6, 0, 92, 'brick', 'flat', col='#a84a3a', rcol='#5a5e62', win_y=dict(cols=[(1.56, 1.74)], rows=[(40, 50), (60, 70), (78, 86)], mull='vert'))
    for i, x in enumerate((0.25, 0.55, 0.85)):
        s.box(x, 1.25, x + 0.12, 1.5, 1, 11, 'vehicle', 'vehicle', col='#d02a22', stripe='#f2f2ec', glass=True); s.box(x + 0.01, 1.25, x + 0.11, 1.5, 11, 12, 'metal', 'metal', col='#c8ccd0')
    lamp_post(s, 1.92, 1.92)
    return s


def hospital():
    from buildings import hospital as h
    return h()


# ------------------------------------------------------------------ education and culture
def university():                                       # 11: 3x3, flag at (2.75, 1.7)
    s = lot(3, 3, 200, [(0.05, 1.5, 2.95, 2.95, 'grass'), (1.2, 1.5, 1.8, 2.95, 'path'), (0.05, 2.1, 2.95, 2.25, 'path')])
    for x0 in (0.3, 1.85):
        s.box(x0, 0.35, x0 + 0.85, 1.25, 0, 42, 'brick', 'flat', col='#c78b6a', rcol='#6a6c6a', bands=[(0, 2, '#8a7a6a'), (20, 21.5, '#e6e2d8')],
              win_y=dict(cols=cols(x0 + 0.03, x0 + 0.82, 6, 0.55), rows=[(5, 16), (25, 37)], mull='grid'),
              win_x=dict(cols=cols(0.38, 1.22, 6, 0.55), rows=[(5, 16), (25, 37)], mull='grid'))
        s.gable(x0, 0.35, x0 + 0.85, 1.25, 42, 12, 'brick', 'tiles', axis='x', over=0.02, col='#c78b6a')
        for p in s.prims[-2:]: p.p.update(col='#5b5f66')
    s.box(1.1, 0.5, 1.9, 1.5, 0, 58, 'plaster', 'flat', col='#e3d9c4', rcol='#6a6c6a', bands=[(0, 3, '#c9c3b5'), (54, 58, '#efe9da')],
          door_y=[(1.38, 1.62, 18, '#3a3028', 'glass')], win_y=dict(cols=cols(1.14, 1.86, 6, 0.5), rows=[(24, 38), (42, 52)], mull='grid'),
          win_x=dict(cols=cols(0.55, 1.45, 7, 0.5), rows=[(6, 18), (24, 38), (42, 52)], mull='grid'))
    columns(s, 1.15, 1.85, 1.56, 6, 0, 22, 0.022); s.box(1.12, 1.5, 1.88, 1.6, 22, 26, 'stone', 'stone', col='#efe9da')
    s.box(1.38, 0.86, 1.62, 1.1, 58, 92, 'brick', 'flat', col='#d9a58a', rcol='#5b5f66'); s.box(1.42, 1.1, 1.58, 1.112, 74, 88, 'glow', 'glow', col='#f4efe0', power=0.8)
    s.add(cvx([M(1.36, 0.84, 92), M(1.64, 0.84, 92), M(1.36, 1.12, 92), M(1.64, 1.12, 92), M(1.5, 0.98, 110)], 'tiles', 'tiles', col='#6a3a30'))
    s.cyl(1.5, 2.17, 0.1, 0, 2.5, 'stone', 'water', col='#c9c3b5'); s.cyl(1.5, 2.17, 0.015, 2.5, 9, 'stone', 'stone', col='#c9c3b5')
    for (x, y) in ((0.4, 1.8), (0.9, 2.6), (2.1, 1.8), (2.6, 2.6), (0.3, 2.7), (2.4, 2.0)): tree(s, x, y, 1.0, int(x * 13 + y))
    for x in (1.05, 1.95): lamp_post(s, x, 2.0)
    return s


def plaza():                                            # 12: 2x2
    s = lot(2, 2, 100, [(0.15, 0.15, 0.55, 0.55, 'grass'), (1.45, 0.15, 1.85, 0.55, 'grass'), (0.15, 1.45, 0.55, 1.85, 'grass'), (1.45, 1.45, 1.85, 1.85, 'flowers')])
    s.cyl(1, 1, 0.42, 0, 2.2, 'stone', 'water', col='#d8d0bc'); s.cyl(1, 1, 0.16, 2, 5, 'stone', 'water', col='#d8d0bc'); s.cyl(1, 1, 0.025, 5, 22, 'stone', 'stone', col='#d8d0bc')
    s.cyl(1, 1, 0.07, 20, 22.5, 'stone', 'water', col='#d8d0bc')
    for (x, y) in ((0.35, 0.35), (1.65, 0.35), (0.35, 1.65)): tree(s, x, y, 1.1, int(x * 7 + y * 3))
    for (x, y) in ((0.7, 1.55), (1.3, 1.55), (1.55, 0.7), (1.55, 1.3)):
        s.box(x - 0.06, y - 0.015, x + 0.06, y + 0.015, 2, 3, 'stone', 'stone', col='#8a6a4a'); s.box(x - 0.06, y - 0.015, x - 0.05, y + 0.015, 0, 2, 'metal', 'metal', col='#3a3f44')
    for (x, y) in ((0.6, 0.6), (1.4, 0.6), (0.6, 1.4), (1.4, 1.4)): lamp_post(s, x, y, 16)
    return s


def library():                                          # 13
    s = lot(1, 1, 80, [(0.06, 0.06, 0.94, 0.16, 'grass')])
    s.box(0.2, 0.2, 0.8, 0.66, 0, 30, 'plaster', 'flat', col='#e6dcc4', rcol='#6a6c6a', bands=[(0, 3, '#c9c3b5'), (26, 30, '#efe9da')],
          win_x=dict(cols=cols(0.24, 0.64, 3, 0.5), rows=[(6, 22)], mull='grid'), door_y=[(0.44, 0.56, 16, '#3a3028', 'glass')])
    s.box(0.24, 0.66, 0.76, 0.74, 0, 1.5, 'stone', 'stone', col='#d8d0bc'); s.box(0.26, 0.66, 0.74, 0.72, 1.5, 3, 'stone', 'stone', col='#d8d0bc')
    columns(s, 0.28, 0.72, 0.7, 6, 3, 26, 0.014)
    s.box(0.26, 0.66, 0.74, 0.74, 26, 29, 'stone', 'stone', col='#efe9da')
    s.gable(0.26, 0.2, 0.74, 0.74, 29, 9, 'stone', 'tiles', axis='y', over=0.01, col='#efe9da')
    for p in s.prims[-2:]: p.p.update(col='#5a6a6a')
    lamp_post(s, 0.15, 0.85, 14); lamp_post(s, 0.85, 0.85, 14); tree(s, 0.12, 0.3, 0.8, 2)
    return s


def museum():                                           # 14: 2x2
    s = lot(2, 2, 140, [(0.06, 0.06, 1.94, 0.16, 'grass'), (0.06, 1.65, 0.6, 1.94, 'grass'), (1.4, 1.65, 1.94, 1.94, 'grass')])
    s.box(0.25, 0.25, 1.75, 1.45, 0, 38, 'plaster', 'flat', col='#e6dcc4', rcol='#6a6c6a', bands=[(0, 3, '#c9c3b5'), (33, 38, '#efe9da')],
          win_x=dict(cols=cols(0.3, 1.4, 6, 0.45), rows=[(8, 28)], mull='grid'), win_y=dict(cols=cols(0.3, 1.7, 8, 0.45), rows=[(8, 28)], mull='grid', skip={(3, 0), (4, 0)}))
    s.box(0.65, 1.45, 1.35, 1.62, 0, 2, 'stone', 'stone', col='#d8d0bc')
    columns(s, 0.7, 1.3, 1.56, 6, 2, 33, 0.02)
    s.box(0.66, 1.45, 1.34, 1.6, 33, 37, 'stone', 'stone', col='#efe9da')
    s.gable(0.66, 1.2, 1.34, 1.6, 37, 10, 'stone', 'stone', axis='y', over=0.01, col='#efe9da')
    s.cyl(1, 0.85, 0.3, 38, 52, 'plaster', 'flat', col='#e6dcc4', rcol='#6a6c6a')
    s.sph(1, 0.85, 52, 0.3, 'metal', col='#6a9a8a')
    s.cyl(1, 0.85, 0.04, 62, 70, 'stone', 'stone', col='#efe9da')
    for (x, y) in ((0.3, 1.8), (1.7, 1.8)): tree(s, x, y, 1.0, int(x * 9))
    lamp_post(s, 0.6, 1.75, 16); lamp_post(s, 1.4, 1.75, 16)
    return s


def stadium():                                          # 15: 3x3
    s = lot(3, 3, 160, [(0.7, 0.7, 2.3, 2.3, 'pitch')], base='paving')
    s.prims[0].p['pitch'] = (0.75, 0.75, 2.25, 2.25)
    # stands: four sloped tiers rising away from the pitch
    s.quad_slab((0.7, 0.68, 4), (2.3, 0.68, 4), (2.3, 0.32, 30), (0.7, 0.32, 30), 26, 'awning', edge='stone', c1='#3d6fb0', c2='#2f5a94', col='#c9ccd0')
    s.quad_slab((0.7, 2.32, 4), (2.3, 2.32, 4), (2.3, 2.68, 30), (0.7, 2.68, 30), 26, 'awning', edge='stone', c1='#c8453a', c2='#a83a30', col='#c9ccd0')
    s.quad_slab((0.68, 0.7, 4), (0.68, 2.3, 4), (0.32, 2.3, 30), (0.32, 0.7, 30), 26, 'awning', edge='stone', c1='#e8c23a', c2='#c8a22a', col='#c9ccd0')
    s.quad_slab((2.32, 0.7, 4), (2.32, 2.3, 4), (2.68, 2.3, 30), (2.68, 0.7, 30), 26, 'awning', edge='stone', c1='#2e8b57', c2='#257048', col='#c9ccd0')
    for (x0, y0, x1, y1) in ((0.3, 0.3, 0.7, 0.7), (2.3, 0.3, 2.7, 0.7), (0.3, 2.3, 0.7, 2.7), (2.3, 2.3, 2.7, 2.7)):
        s.box(x0, y0, x1, y1, 0, 30, 'panel', 'flat', col='#c9ccd0', rcol='#8a8c88')
    for (x0, y0, x1, y1) in ((0.3, 0.28, 2.7, 0.42), (0.3, 2.58, 2.7, 2.72), (0.28, 0.3, 0.42, 2.7), (2.58, 0.3, 2.72, 2.7)):
        s.box(x0, y0, x1, y1, 36, 38, 'metal', 'flat', col='#e6e8ea', rcol='#d8dadc')
    for (x, y) in ((0.3, 0.3), (2.7, 0.3), (0.3, 2.7), (2.7, 2.7)):
        s.cyl(x, y, 0.02, 0, 70, 'metal', 'metal', col='#9aa0a6'); s.box(x - 0.06, y - 0.06, x + 0.06, y + 0.06, 70, 76, 'glow', 'glow', col='#fff6dc', power=3, dayglow=0)
        s.lamps.append((M(x, y, 70), __import__('engine').lin('#fff6dc'), 3.0, 1.2 * 45))
    return s


# ------------------------------------------------------------------ waste
def dump():                                             # 16: 2x2
    s = lot(2, 2, 110, [(0, 0, 2, 2, 'soil'), (1.4, 1.4, 1.95, 1.95, 'gravel')])
    for (x, y, r) in ((0.75, 0.75, 0.6), (1.25, 0.65, 0.4), (0.6, 1.25, 0.4)): mound(s, x, y, r, r * 30)        # low, wide, earth-covered cells
    for x in (0.1, 1.9):
        s.box(x - 0.005, 0.05, x + 0.005, 1.95, 0, 7, 'metal', 'metal', col='#6b7280')
    s.box(0.05, 1.895, 1.3, 1.905, 0, 7, 'metal', 'metal', col='#6b7280')
    s.box(1.5, 1.45, 1.85, 1.7, 0, 12, 'corr', 'flat', col='#b8bcc0', rcol='#7e807c', door_y=[(1.55, 1.65, 9, '#3a3f44')])
    truck(s, 1.45, 1.75, '#2e8b57', 'x'); s.box(0.7, 0.7, 0.82, 0.8, 18, 24, 'vehicle', 'vehicle', col='#d99a2b', stripe='#d99a2b', glass=True)   # a compactor on top
    return s


def recycle():                                          # 17: 2x2
    s = lot(2, 2, 110, [(0, 1.2, 2, 2, 'asphalt')])
    s.box(0.2, 0.2, 1.8, 1.15, 0, 30, 'corr', 'flat', col='#c9ccd0', rcol='#8a9096', seams='x', bands=[(0, 2.5, '#5a5e62'), (22, 26, '#2e8b57')],
          door_y=[(0.3, 0.55, 18, '#c9ccd0', 'roller'), (0.7, 0.95, 18, '#c9ccd0', 'roller')], win_y=dict(cols=cols(1.1, 1.75, 3, 0.6), rows=[(8, 16)], mull='grid'), litk=0.6)
    signx(s, 1.8, 0.45, 0.9, 22, 27, '#2fae5a', 1.2)
    for i, c in enumerate(('#2e8b57', '#2f6f9f', '#d99a2b', '#8a8a8a', '#c8453a')):
        s.box(0.25 + i * 0.3, 1.3, 0.45 + i * 0.3, 1.5, 0, 9, 'metal', 'metal', col=c)
    truck(s, 1.2, 1.7, '#2e8b57', 'x')
    return s


def wte():                                              # 18: 2x2
    s = lot(2, 2, 200, [(0, 1.3, 2, 2, 'asphalt')])
    s.box(0.2, 0.25, 1.3, 1.25, 0, 56, 'corr', 'flat', col='#b8bcc0', rcol='#7e8286', seams='y', bands=[(0, 3, '#5a5e62'), (44, 48, '#2e8b57')],
          door_y=[(0.3, 0.6, 20, '#c9ccd0', 'roller')], win_x=dict(cols=cols(0.3, 1.2, 5, 0.6), rows=[(26, 40)], mull='grid'), litk=0.6)
    s.box(1.3, 0.4, 1.8, 1.1, 0, 30, 'panel', 'flat', col='#d8dadc', rcol='#7e8286', win_y=dict(cols=cols(1.33, 1.77, 3, 0.6), rows=[(8, 26)], mull='vert'), litk=0.6)
    stack(s, 1.55, 0.6, 0.06, 150, col='#d8dadc', smoke=dict(n=9, s=1.2))
    tanks(s, [(1.6, 1.25)], 0.08, 12); truck(s, 0.5, 1.55, '#2e8b57', 'x'); lamp_post(s, 1.92, 1.92)
    return s


def transfer():                                         # 31
    s = lot(1, 1, 80, [(0, 0, 1, 1, 'asphalt')])
    s.box(0.18, 0.18, 0.82, 0.62, 0, 22, 'corr', 'flat', col='#b8c4b0', rcol='#7e807c', seams='y', bands=[(16, 19, '#2e8b57')],
          door_y=[(0.24, 0.44, 14, '#c9ccd0', 'roller'), (0.52, 0.72, 14, '#c9ccd0', 'roller')], litk=0.5)
    truck(s, 0.25, 0.72, '#2e8b57', 'x'); s.box(0.74, 0.72, 0.92, 0.9, 0, 8, 'metal', 'metal', col='#2f6f9f')
    return s


def recycle_complex():                                  # 32: 3x3
    s = lot(3, 3, 140, [(0, 2.0, 3, 3, 'asphalt')])
    s.box(0.2, 0.2, 1.9, 1.6, 0, 40, 'corr', 'flat', col='#c9ccd0', rcol='#8a9096', seams='x', skylights=(5, 'x'), bands=[(0, 3, '#5a5e62'), (30, 35, '#2e8b57')],
          door_y=[(0.3 + i * 0.4, 0.6 + i * 0.4, 20, '#c9ccd0', 'roller') for i in range(4)], litk=0.6)
    s.box(2.0, 0.3, 2.8, 1.2, 0, 26, 'corr', 'flat', col='#b8c4b0', rcol='#7e8286', seams='y', bands=[(20, 23, '#2f6f9f')], win_x=dict(cols=cols(0.35, 1.15, 5, 0.6), rows=[(6, 16)], mull='grid'), litk=0.6)
    s.quad_slab((1.9, 0.9, 30), (2.0, 0.9, 30), (2.0, 0.6, 20), (1.9, 0.6, 20), 2, 'metal', edge='metal', col='#6a6e72')
    for i, c in enumerate(('#2e8b57', '#2f6f9f', '#d99a2b', '#8a8a8a', '#c8453a', '#2e8b57')):
        s.box(0.3 + i * 0.4, 1.75, 0.6 + i * 0.4, 1.95, 0, 9, 'metal', 'metal', col=c)
    mound(s, 2.4, 1.6, 0.25, 12); truck(s, 0.6, 2.4, '#2e8b57', 'x'); truck(s, 1.6, 2.5, '#2f6f9f', 'x'); lamp_post(s, 2.9, 2.9)
    return s


def sewage():                                           # 34: 2x2
    s = lot(2, 2, 90, [(0, 0, 2, 2, 'grass'), (0.1, 1.3, 1.9, 1.9, 'paving')])
    for (x, y) in ((0.55, 0.55), (1.4, 0.55), (0.55, 1.1)):
        s.cyl(x, y, 0.32, 0, 4, 'stone', 'water', col='#c9c3b5'); s.prims[-1].p['col'] = '#c9c3b5'
        s.box(x - 0.3, y - 0.01, x + 0.3, y + 0.01, 4, 5.5, 'metal', 'metal', col='#9aa0a6')
    s.box(1.15, 0.95, 1.85, 1.35, 0, 18, 'brick', 'flat', col='#9c6b55', rcol='#6a6c6a', win_y=dict(cols=cols(1.18, 1.82, 4, 0.5), rows=[(5, 13)], mull='cross'))
    lamp_post(s, 1.9, 1.9)
    return s


# ------------------------------------------------------------------ water and power plants
def pump():                                             # 19: 2x2
    s = lot(2, 2, 120, [(0, 0, 2, 2, 'grass'), (0.2, 0.2, 1.8, 1.8, 'gravel')])
    s.box(0.3, 0.3, 1.2, 1.0, 0, 26, 'brick', 'flat', col='#b87d5e', rcol='#6a6c6a', bands=[(0, 2, '#7a6a5a')],
          win_y=dict(cols=cols(0.33, 1.17, 5, 0.5), rows=[(6, 20)], mull='grid'), win_x=dict(cols=cols(0.33, 0.97, 4, 0.5), rows=[(6, 20)], mull='grid'), door_y=[(0.66, 0.84, 14, '#2f5d7c')])
    tanks(s, [(1.5, 0.5), (1.5, 0.95)], 0.16, 22, '#cfd6de')
    s.cyl(1.5, 1.45, 0.14, 0, 7, 'stone', 'water', col='#c9c3b5')
    for y in (0.55, 0.85): s.box(1.2, y, 1.36, y + 0.04, 6, 9, 'metal', 'metal', col='#3d8bd9')
    s.box(0.5, 1.0, 0.54, 1.5, 3, 6, 'metal', 'metal', col='#3d8bd9'); lamp_post(s, 1.9, 1.9)
    return s


def treatment():                                        # 20: 3x3
    s = lot(3, 3, 130, [(0, 0, 3, 3, 'grass'), (0.1, 0.1, 2.9, 2.9, 'paving')])
    for (x, y, r) in ((0.7, 0.7, 0.45), (1.8, 0.7, 0.45), (0.7, 1.8, 0.45), (1.8, 1.8, 0.45)):
        s.cyl(x, y, r, 0, 5, 'stone', 'water', col='#c9c3b5'); s.cyl(x, y, 0.05, 5, 7, 'metal', 'metal', col='#9aa0a6')
        s.box(x - 0.01, y - r, x + 0.01, y + r, 6, 7.5, 'metal', 'metal', col='#9aa0a6')
    office(s, 2.35, 0.3, 2.85, 1.2, 24, col='#d8dadc', fh=11)
    tanks(s, [(2.6, 1.7), (2.6, 2.2)], 0.15, 20, '#cfd6de'); lamp_post(s, 2.9, 2.9)
    return s


def gas():                                              # 28: 3x3, stacks at (0.7, 0.55) and (1.75, 0.55)
    s = lot(3, 3, 160, [(0, 2.2, 3, 3, 'asphalt')])
    for x0 in (0.3, 1.35):
        s.box(x0, 0.75, x0 + 0.85, 1.9, 0, 50, 'panel', 'flat', col='#e3e0d8', rcol='#8a8c88', bands=[(0, 3, '#7a7e82'), (40, 43, '#2f6f9f')],
              win_x=dict(cols=cols(0.8, 1.85, 6, 0.6), rows=[(28, 36)], mull='grid'), litk=0.5)
        s.box(x0 + 0.15, 0.4, x0 + 0.7, 0.75, 0, 34, 'corr', 'flat', col='#c9ccd0', rcol='#7e8286', litk=0.5)
    stack(s, 0.7, 0.55, 0.05, 126, smoke=dict(n=7, s=0.9)); stack(s, 1.75, 0.55, 0.05, 126, smoke=dict(n=7, s=0.9))
    tanks(s, [(2.55, 0.6), (2.55, 1.1), (2.55, 1.6)], 0.18, 26, '#f0ece6')
    for y in (1.0, 1.4): s.box(2.2, y, 2.4, y + 0.04, 10, 13, 'metal', 'metal', col='#d99a2b')
    truck(s, 0.5, 2.5, '#d99a2b', 'x'); lamp_post(s, 2.9, 2.9)
    return s


def solar():                                            # 29: 3x3
    s = lot(3, 3, 60, [(0, 0, 3, 3, 'grass')])
    for r in range(7):
        y = 0.25 + r * 0.38
        for c in range(3):
            x0 = 0.2 + c * 0.9
            s.quad_slab((x0, y, 3), (x0 + 0.8, y, 3), (x0 + 0.8, y + 0.22, 8), (x0, y + 0.22, 8), 0.6, 'metal', edge='metal', col='#1c2a44', refl=0.5)
    s.box(2.7, 2.6, 2.9, 2.85, 0, 10, 'panel', 'flat', col='#d8dadc', rcol='#8a8c88')
    return s


def nuclear():                                          # 30: 4x4, steam at (0.95, 0.95) and (2.45, 0.95), h 90
    s = lot(4, 4, 140, [(0, 2.8, 4, 4, 'asphalt'), (0, 0, 4, 0.2, 'grass')])
    cooling_tower(s, 0.95, 0.95, 0.62, 90); cooling_tower(s, 2.45, 0.95, 0.62, 90)
    for (x, y) in ((0.95, 0.95), (2.45, 0.95)): s.smoke.append(dict(x=x, y=y, h=90, n=12, s=2.7, steam=True))
    s.cyl(1.2, 2.3, 0.42, 0, 34, 'stone', 'stone', col='#d8d6d0'); s.sph(1.2, 2.3, 34, 0.42, 'stone', col='#d8d6d0')
    s.box(1.9, 1.9, 3.5, 2.7, 0, 36, 'panel', 'flat', col='#e3e0d8', rcol='#8a8c88', bands=[(0, 3, '#7a7e82'), (28, 31, '#d8322e')],
          win_y=dict(cols=cols(1.95, 3.45, 9, 0.6), rows=[(8, 22)], mull='grid'), win_x=dict(cols=cols(1.95, 2.65, 4, 0.6), rows=[(8, 22)], mull='grid'), litk=0.6)
    office(s, 3.1, 0.5, 3.7, 1.4, 30, col='#d8dadc', fh=11)
    stack(s, 1.65, 2.3, 0.04, 70, stripes='#c8453a')
    for x in (0.3, 3.7):
        s.box(x - 0.005, 2.8, x + 0.005, 3.9, 0, 8, 'metal', 'metal', col='#6b7280')
    truck(s, 1.0, 3.2, '#3a3f44', 'x'); lamp_post(s, 3.9, 3.9, 20); lamp_post(s, 0.2, 3.9, 20)
    return s


def battery():                                          # 33
    s = lot(1, 1, 50, [(0, 0, 1, 1, 'gravel')])
    for r in range(3):
        for c in range(2):
            x, y = 0.15 + c * 0.38, 0.14 + r * 0.26
            s.box(x, y, x + 0.32, y + 0.18, 0, 11, 'corr', 'flat', col='#e6e8ea', rcol='#9aa0a6', door_y=[(x + 0.04, x + 0.28, 9, '#c9ccd0', 'roller')])
            s.box(x + 0.02, y + 0.18, x + 0.04, y + 0.185, 6, 8, 'glow', 'glow', col='#2fae5a', power=2.5)
    for x in (0.06, 0.94): s.box(x - 0.004, 0.06, x + 0.004, 0.94, 0, 6, 'metal', 'metal', col='#6b7280')
    return s


# ------------------------------------------------------------------ transport
def bus_stop():                                         # 21
    s = lot(1, 1, 60, [(0.05, 0.05, 0.95, 0.4, 'grass')])
    s.box(0.25, 0.5, 0.75, 0.52, 0, 14, 'rail', 'rail')
    for x in (0.25, 0.75): s.box(x - 0.008, 0.5, x + 0.008, 0.72, 0, 14, 'metal', 'metal', col='#3a3f44')
    s.box(0.22, 0.48, 0.78, 0.74, 14, 15.2, 'metal', 'flat', col='#3a3f44', rcol='#4a5058')
    s.box(0.3, 0.53, 0.7, 0.6, 3, 4, 'stone', 'stone', col='#8a6a4a')
    s.box(0.8, 0.75, 0.81, 0.76, 0, 18, 'metal', 'metal', col='#3a3f44'); s.box(0.77, 0.75, 0.84, 0.77, 14, 18, 'glow', 'glow', col='#2f6f9f', power=1.5)
    s.box(0.36, 0.515, 0.64, 0.522, 6, 12, 'glow', 'glow', col='#f4efe0', power=1.2)
    tree(s, 0.2, 0.2, 0.8, 4); tree(s, 0.75, 0.22, 0.7, 5)
    return s


def bus_terminal():                                     # 22: 2x2
    s = lot(2, 2, 100, [(0, 0, 2, 2, 'asphalt')])
    office(s, 0.2, 0.2, 0.75, 1.8, 26, col='#e3e0d8', fh=12, door_x=[(0.9, 1.1, 11, '#2b2f33', 'glass')])
    s.box(0.75, 0.3, 1.85, 1.7, 18, 19.5, 'metal', 'flat', col='#c9ccd0', rcol='#d8dadc')
    for (x, y) in ((1.1, 0.4), (1.5, 0.4), (1.1, 1.6), (1.5, 1.6), (1.82, 1.0)): s.box(x - 0.01, y - 0.01, x + 0.01, y + 0.01, 0, 18, 'metal', 'metal', col='#5a6066')
    for i, y in enumerate((0.45, 0.85, 1.25)):
        s.box(0.95, y, 1.65, y + 0.14, 1, 13, 'vehicle', 'vehicle', col=['#d99a2b', '#2f6f9f', '#2e8b57'][i], stripe='#f4f4f2', glass=True)
    signx(s, 0.75, 0.4, 0.8, 20.5, 24, '#2f6f9f', 1.6)
    for x in (0.9, 1.4): s.lamp(x, 1.0, 17.5, '#fff2da', 1.6, rad=0.2, size=0.008)
    return s


def metro():                                            # 27
    s = lot(1, 1, 70, [(0, 0, 1, 1, 'paving')])
    s.box(0.2, 0.3, 0.8, 0.75, -0.5, 0.2, 'stone', 'stone', col='#3a3f48')
    for u in (0.2, 0.8):
        for v in (0.3, 0.75): s.box(u - 0.008, v - 0.008, u + 0.008, v + 0.008, 0, 17, 'metal', 'metal', col='#5a6270')
    s.quad_slab((0.14, 0.24, 16), (0.86, 0.24, 16), (0.86, 0.82, 19), (0.14, 0.82, 19), 0.5, 'rail', edge='metal', col='#9fc4dc', refl=1.2)
    s.box(0.895, 0.845, 0.905, 0.855, 0, 30, 'metal', 'metal', col='#5a6270')
    s.cyl(0.9, 0.85, 0.05, 30, 37, 'glow', 'glow', col='#d9312a', power=2.5)
    s.lamp(0.5, 0.5, 15, '#fff2da', 1.6, rad=0.18, size=0.008)
    return s


MODELS = {1: coal, 2: wind, 3: water_tower, 4: police, 5: fire, 6: clinic, 7: school, 8: police_hq, 9: fire_hq, 10: hospital,
          11: university, 12: plaza, 13: library, 14: museum, 15: stadium, 16: dump, 17: recycle, 18: wte, 19: pump, 20: treatment,
          21: bus_stop, 22: bus_terminal, 27: metro, 28: gas, 29: solar, 30: nuclear, 31: transfer, 32: recycle_complex, 33: battery, 34: sewage}
