import sys, numpy as np
from PIL import Image
from services import MODELS
from render import render
light = sys.argv[2] if len(sys.argv) > 2 else 'day'; ids = [int(i) for i in sys.argv[3].split(',')] if len(sys.argv) > 3 else list(MODELS)
ims = []
for i in ids:
    im, _ = render(MODELS[i](), 1.5, lights=(light,), ao_n=2, log=lambda *a: None)
    ims.append(Image.fromarray((np.clip(im[light], 0, 1) * 255).astype(np.uint8)))
W = 1500; rowsI = [[]]; x = 0
for im in ims:
    if x + im.width > W: rowsI.append([]); x = 0
    rowsI[-1].append(im); x += im.width
H = sum(max(i.height for i in r) for r in rowsI)
S = Image.new('RGB', (W, H), (196, 214, 190) if light == 'day' else (28, 34, 54)); y = 0
for r in rowsI:
    h = max(i.height for i in r); x = 0
    for i in r: S.paste(i, (x, y + h - i.height), i); x += i.width
    y += h
S.save(sys.argv[1]); print(S.size)
