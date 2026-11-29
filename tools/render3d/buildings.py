# Sample models: the small house (res.1), a shop with flats above (com.2) and the hospital (2x2 service).
from engine import Scene
from materials import cols, rows


def car(s, x, y, c, L=0.17, W=0.075):
    s.box(x + 0.01, y + 0.015, x + W - 0.01, y + L - 0.015, 0, 1.6, 'stone', 'stone', col='#1c1d1f')        # wheels and shadow
    s.box(x, y, x + W, y + L, 1.2, 4.2, 'vehicle', 'vehicle', col=c, stripe=c)
    s.box(x + 0.006, y + 0.04, x + W - 0.006, y + L - 0.05, 4.2, 6.8, 'vehicle', 'vehicle', col=c, stripe=c, glass=True)


def house():
    s = Scene(1, 1, zmax=58)
    s.box(0.03, 0.03, 0.97, 0.97, -2, 0, 'ground', 'ground', zones=[
        (0.74, 0.42, 0.93, 0.97, 'paving'), (0.37, 0.74, 0.45, 0.97, 'path'),
        (0.48, 0.775, 0.71, 0.84, 'flowers'), (0.08, 0.5, 0.2, 0.74, 'flowers'), (0.76, 0.12, 0.92, 0.36, 'soil')])
    wall = dict(col='#b5694f')
    s.box(0.28, 0.30, 0.72, 0.74, 0, 20, 'brick', 'flat', **wall,
          bands=[(0, 1.6, '#8e8a80')],
          door_y=[(0.37, 0.45, 13.5, '#2f5d7c')],
          win_y=dict(cols=[(0.51, 0.66)], rows=[(4.5, 12.5)], mull='cross'),
          win_x=dict(cols=cols(0.33, 0.70, 2, 0.48), rows=[(4.5, 12.5)], mull='cross'))
    s.gable(0.28, 0.30, 0.72, 0.74, 20, 15, 'brick', 'tiles', axis='y', over=0.045, **wall, col_roof='#5b4038',
            win_y=dict(cols=[(0.455, 0.545)], rows=[(23.5, 30)], mull='vert'))
    for p in s.prims[-2:]:
        p.p.update(col='#6a4436', solar=(0.53, 0.70, 0.40, 0.66))
    s.box(0.57, 0.36, 0.635, 0.425, 22, 41, 'brick', 'flat', col='#9c5a44', rcol='#3a3634')
    s.box(0.555, 0.345, 0.65, 0.44, 41, 42.5, 'stone', 'stone', col='#cfc8bb')
    s.box(0.345, 0.74, 0.475, 0.80, 13.8, 15.0, 'fascia', 'fascia')                   # porch canopy
    s.box(0.345, 0.785, 0.355, 0.795, 0, 13.8, 'stone', 'stone', col='#eeeae0')
    s.box(0.465, 0.785, 0.475, 0.795, 0, 13.8, 'stone', 'stone', col='#eeeae0')
    s.lamp(0.48, 0.748, 11, '#ffcf87', 1.6, rad=0.1, size=0.009)
    s.box(0.05, 0.40, 0.11, 0.93, 0, 6, 'hedge', 'hedge', seed=4)                        # hedge on the left
    s.box(0.76, 0.12, 0.79, 0.36, 0, 3, 'stone', 'stone', col='#a07c5a')                 # raised bed edge
    for i, x in enumerate((0.8, 0.86)):
        s.sph(x, 0.2 + i * 0.08, 2.5, 0.03, 'leaves', seed=7 + i)
    s.tree(0.15, 0.24, 1.15, seed=3)
    s.tree(0.86, 0.12, 0.8, seed=11, kind='conifer')
    car(s, 0.80, 0.54, '#3d5f8c')
    return s


def shop():
    s = Scene(1, 1, zmax=96)
    s.box(0.03, 0.03, 0.97, 0.97, -2, 0, 'ground', 'ground', zones=[(0, 0, 1, 1, 'paving')])
    up = dict(cols=cols(0.24, 0.80, 4, 0.58), rows=rows(16, 13, 4, 0.62, 0.22), mull='vert', frame='#f4f1ea', tint='#1c2730')
    upx = dict(up, cols=cols(0.22, 0.78, 4, 0.58))
    s.box(0.20, 0.18, 0.84, 0.82, 0, 70, 'plaster', 'flat', col='#a8b985', rcol='#7e807c',
          bands=[(0, 15.5, '#7d8a6a'), (66, 70, '#eae6da')],
          shop_y=dict(a=0.23, b=0.81, z0=0.5, z1=11.5, panes=5, door=0.3, frame='#22272b', sign=(11.8, 15.2, '#22272b', '#ffcf6b')),
          shop_x=dict(a=0.21, b=0.79, z0=0.5, z1=11.5, panes=4, door=0.75, frame='#22272b'),
          win_y=up, win_x=upx)
    s.box(0.19, 0.17, 0.85, 0.83, 70, 72.5, 'stone', 'stone', col='#eae6da')            # cornice
    s.box(0.20, 0.82, 0.84, 0.84, 70, 72.5, 'stone', 'stone', col='#eae6da')
    # awning over the front shopfront: a sloped striped slab
    s.quad_slab((0.24, 0.82, 12.8), (0.80, 0.82, 12.8), (0.80, 0.93, 9.5), (0.24, 0.93, 9.5), 0.6, 'awning', edge='awning', c1='#d9632e')
    s.quad_slab((0.84, 0.24, 12.8), (0.84, 0.78, 12.8), (0.93, 0.78, 9.5), (0.93, 0.24, 9.5), 0.6, 'awning', edge='awning', c1='#d9632e')
    # roof: water tank, plant room, AC units
    s.cyl(0.62, 0.34, 0.07, 72.5, 76, 'metal', 'metal', col='#6b625a')
    s.cyl(0.62, 0.34, 0.075, 76, 85, 'stone', 'stone', col='#8a6a4c')
    s.cyl(0.62, 0.34, 0.08, 85, 87, 'metal', 'metal', col='#4a423c')
    s.box(0.30, 0.28, 0.46, 0.44, 70, 79, 'plaster', 'flat', col='#b9bdb8', rcol='#7d7f80', door_x=[(0.33, 0.39, 7 + 70, '#5c6066')])
    for (x, y) in ((0.32, 0.58), (0.44, 0.62), (0.68, 0.62)):
        s.box(x, y, x + 0.08, y + 0.07, 70, 75, 'metal', 'metal', col='#d4d7db', grille=True)
    for (x, y) in ((0.24, 0.92), (0.80, 0.92), (0.92, 0.80)):
        pass
    s.lamp(0.80, 0.90, 20, '#ffd59a', 2.4, rad=0.18, size=0.01)                        # street lamp on the corner
    s.cyl(0.80, 0.905, 0.008, 0, 20, 'metal', 'metal', col='#2d3236')
    s.tree(0.92, 0.9, 0.62, seed=21)
    s.box(0.88, 0.06, 0.95, 0.12, 0, 4, 'metal', 'metal', col='#3c6e4a')                # bin
    return s


def hospital():
    s = Scene(2, 2, zmax=150)
    s.box(0.03, 0.03, 1.97, 1.97, -2, 0, 'ground', 'ground', zones=[
        (0, 0, 2, 2, 'paving'), (0.2, 1.3, 1.95, 1.95, 'asphalt'), (0.25, 1.62, 1.9, 1.95, 'lines'),
        (0.05, 0.05, 0.18, 1.95, 'grass'), (1.88, 0.05, 1.97, 1.3, 'grass'), (1.3, 1.3, 1.6, 1.45, 'grass')])
    white = dict(col='#e4e7e6', rcol='#8f959c')
    s.box(0.22, 0.22, 1.12, 1.05, 0, 118, 'panel', 'flat', **white,
          bands=[(0, 12, '#c9ced3'), (114, 118, '#d9dde0')],
          win_y=dict(cols=cols(0.26, 1.08, 7, 0.62), rows=rows(14, 11.5, 9, 0.58, 0.22), mull='vert', frame='#c3cad1', tint='#1f3140', refl=0.65, skip={(2, j) for j in range(1, 6)} | {(3, j) for j in range(1, 6)} | {(4, j) for j in range(1, 6)}),
          win_x=dict(cols=cols(0.26, 1.02, 6, 0.62), rows=rows(14, 11.5, 9, 0.58, 0.22), mull='vert', frame='#c3cad1', tint='#1f3140', refl=0.65),
          shop_y=dict(a=0.3, b=0.62, z0=0.5, z1=11, panes=4, door=0.5, frame='#5b6670'), litk=1.4)
    s.box(0.20, 0.20, 1.14, 1.07, 118, 121, 'stone', 'flat', col='#d4d8dc', rcol='#9aa0a6')
    s.box(0.45, 0.4, 0.75, 0.7, 121, 130, 'panel', 'flat', col='#c9cdd1', rcol='#8d9399')     # plant room
    for i in range(3):
        s.box(0.82 + i * 0.09, 0.35, 0.88 + i * 0.09, 0.45, 121, 126, 'metal', 'metal', col='#d4d7db', grille=True)
    # red cross on the tower's front, lit at night
    cx, y = 0.67, 1.052
    s.box(cx - 0.055, y, cx + 0.055, y + 0.012, 50, 92, 'glow', 'glow', col='#d8302a', power=2.4)
    s.box(cx - 0.17, y, cx + 0.17, y + 0.012, 64, 78, 'glow', 'glow', col='#d8302a', power=2.4)
    # the lower wing with the helipad
    s.box(1.12, 0.42, 1.86, 1.25, 0, 46, 'panel', 'flat', col='#e4e7e6', rcol='#7d8187', helipad=(1.49, 0.83, 0.3),
          bands=[(0, 12, '#c9ced3')],
          win_y=dict(cols=cols(1.16, 1.82, 6, 0.62), rows=rows(14, 11, 3, 0.58, 0.22), mull='vert', frame='#c3cad1', tint='#1f3140', refl=0.65),
          win_x=dict(cols=cols(0.46, 1.21, 7, 0.62), rows=rows(14, 11, 3, 0.58, 0.22), mull='vert', frame='#c3cad1', tint='#1f3140', refl=0.65),
          shop_y=dict(a=1.2, b=1.78, z0=0.5, z1=11, panes=6, door=0.25, frame='#5b6670'),
          shop_x=dict(a=0.5, b=1.15, z0=0.5, z1=11, panes=5, door=0.6, frame='#5b6670'), litk=1.4)
    s.box(1.11, 0.41, 1.87, 1.26, 46, 48.5, 'stone', 'flat', col='#d4d8dc', rcol='#7d8187', helipad=(1.49, 0.83, 0.3))
    # emergency entrance canopy, red, on posts
    s.box(1.22, 1.25, 1.66, 1.42, 13, 15.5, 'glow', 'flat', col='#d23a32', power=0.25, rcol='#b8bcc0')
    for x in (1.24, 1.64):
        s.box(x, 1.39, x + 0.02, 1.41, 0, 13, 'stone', 'stone', col='#e6e8ea')
    for x in (1.3, 1.44, 1.58):
        s.lamp(x, 1.34, 12.4, '#fff2da', 2.0, rad=0.16, size=0.008)
    # ambulances
    for (x, y) in ((1.27, 1.48), (1.47, 1.52)):
        s.box(x, y, x + 0.12, y + 0.24, 0.6, 11, 'vehicle', 'vehicle', col='#f6f6f2', stripe='#d8322e')
        s.box(x + 0.01, y + 0.24, x + 0.11, y + 0.31, 0.6, 7.5, 'vehicle', 'vehicle', col='#f6f6f2', stripe='#d8322e', glass=True)
        s.box(x + 0.02, y + 0.2, x + 0.05, y + 0.23, 11, 12.2, 'glow', 'glow', col='#3a7bff', power=3, dayglow=0.0)
        s.box(x + 0.07, y + 0.2, x + 0.10, y + 0.23, 11, 12.2, 'glow', 'glow', col='#ff3a3a', power=3)
    # parked cars
    cars = ['#a8acb0', '#2e3a4a', '#8c2b2b', '#e8e6e0', '#4a5a3a']
    for i, x in enumerate((0.32, 0.46, 0.60, 0.74, 0.88)):
        car(s, x, 1.68, cars[i])
    for (x, y, sd) in ((0.11, 0.35, 1), (0.11, 0.85, 2), (0.11, 1.35, 3), (1.92, 0.25, 4), (1.45, 1.38, 5)):
        s.tree(x, y, 0.9, seed=sd)
    for x in (0.1, 1.95):
        pass
    s.lamp(0.2, 1.9, 22, '#ffd59a', 2.4, rad=0.25, size=0.01); s.cyl(0.2, 1.9, 0.008, 0, 22, 'metal', 'metal', col='#2d3236')
    s.lamp(1.9, 1.5, 22, '#ffd59a', 2.4, rad=0.25, size=0.01); s.cyl(1.9, 1.5, 0.008, 0, 22, 'metal', 'metal', col='#2d3236')
    return s


SAMPLES = {'house': house, 'shop': shop, 'hospital': hospital}
