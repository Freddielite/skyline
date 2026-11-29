# Quick contact sheet of looks: python3 preview.py out.png group[,group] n [light]
import sys, numpy as np
from PIL import Image
from looks import look
from render import render
groups = sys.argv[2].split(','); n = int(sys.argv[3]); light = sys.argv[4] if len(sys.argv) > 4 else 'day'
start = int(sys.argv[5]) if len(sys.argv) > 5 else 0
rowsI = []
for g in groups:
    ims = []
    for i in range(start, start + n):
        im, _ = render(look(g, i), 2, lights=(light,), ao_n=2, log=lambda *a: None)
        ims.append(Image.fromarray((np.clip(im[light], 0, 1) * 255).astype(np.uint8)))
    rowsI.append(ims)
W = max(sum(i.width for i in r) for r in rowsI); H = sum(max(i.height for i in r) for r in rowsI)
bg = {'day': (196, 214, 190), 'dusk': (150, 118, 112), 'night': (28, 34, 54), 'dark': (28, 34, 54)}[light]
S = Image.new('RGB', (W, H), bg); y = 0
for r in rowsI:
    h = max(i.height for i in r); x = 0
    for i in r: S.paste(i, (x, y + h - i.height), i); x += i.width
    y += h
S.save(sys.argv[1]); print(S.size)
