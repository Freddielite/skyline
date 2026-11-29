# Renders the ground and road tiles into art/ground/tiles/ (day, .dusk, .night), then: npm run packs
#   python3 tools/render3d/make_tiles.py
import os, sys, time
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tiles import grass_tile, sand_tile, road_tile
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'art', 'ground')
T = os.path.join(ROOT, 'tiles'); t0 = time.time()
os.makedirs(ROOT, exist_ok=True); open(os.path.join(ROOT, '_webp'), 'w').close()


def save(imgs, folder, name):
    d = os.path.join(T, folder); os.makedirs(d, exist_ok=True)
    for L, a in imgs.items():
        Image.fromarray(a, 'RGBA').save(os.path.join(d, name + ('' if L == 'day' else '.' + L) + '.png'), optimize=True)


for se in range(4):
    for tone in range(3):
        for v in range(16): save(grass_tile(tone, v, se), 'grass', f't{tone}-v{v:02d}-s{se}')
    print('grass season', se, f'{time.time() - t0:.0f}s', flush=True)
for se in (0, 2):
    for v in range(16): save(sand_tile(v, se), 'sand', f'v{v:02d}-s{se}')
    for m in range(16):
        save(road_tile(m, False, se), 'road', f'm{m}-s{se}')
        if m in (1, 2, 4, 5, 8, 10): save(road_tile(m, True, se), 'road', f'm{m}a-s{se}')
    print('sand and roads season', se, f'{time.time() - t0:.0f}s', flush=True)
