# Lays rendered tiles out as a small map to check seams: python3 tilepreview.py out.png light season
import sys, numpy as np
from PIL import Image
from tiles import grass_tile, sand_tile, road_tile
out, light, season = sys.argv[1], sys.argv[2], int(sys.argv[3])
N = 8
# a little map: roads on row 3 and column 4, an avenue on row 6, sand in a corner, grass tones by column
roads = {}
for x in range(N): roads[(x, 3)] = False
for y in range(N): roads[(4, y)] = False
for x in range(2, N): roads[(x, 6)] = True
def mask(x, y):
    m = 0
    if (x, y - 1) in roads: m |= 1
    if (x + 1, y) in roads: m |= 2
    if (x, y + 1) in roads: m |= 4
    if (x - 1, y) in roads: m |= 8
    return m
cache = {}
def get(key, fn):
    if key not in cache: cache[key] = fn()[light]
    return cache[key]
W, H = N * 128 + 128, N * 64 + 64
img = Image.new('RGBA', (W, H), (40, 44, 52, 255))
for y in range(N):
    for x in range(N):
        X, Y = (x - y) * 64 + N * 64, (x + y) * 32
        if (x, y) in roads:
            m = mask(x, y); av = roads[(x, y)] and m in (2, 8, 10)
            t = get(('r', m, av), lambda: road_tile(m, av, season))
        elif x + y > 11:
            v = (x & 3) | ((y & 3) << 2); t = get(('s', v), lambda: sand_tile(v, season))
        else:
            v = (x & 3) | ((y & 3) << 2); tone = 0 if x < 2 else 1 if x < 6 else 2
            t = get(('g', tone, v), lambda: grass_tile(tone, v, season))
        im = Image.fromarray(t, 'RGBA')
        img.alpha_composite(im, (X - 1, Y - 1)) if False else img.alpha_composite(im, (X, Y))
img.save(out); print(img.size)
