# Renders the sample buildings and writes game-size pictures (scale 2) and close-zoom pictures (scale 3) per light.
import os, sys, numpy as np
from PIL import Image
from buildings import SAMPLES
from render import render, downsample
OUT = sys.argv[1]
for name, fn in SAMPLES.items():
    imgs, meta = render(fn(), 6, ao_n=8, log=lambda *a: None)
    for k, im in imgs.items():
        for f, sc in ((3, 2), (2, 3)):
            d = downsample(im, f)
            os.makedirs(f'{OUT}/s{sc}', exist_ok=True)
            Image.fromarray((np.clip(d, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/s{sc}/{name}_{k}.png')
    print(name, 'done')
