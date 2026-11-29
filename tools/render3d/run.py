import sys, time, numpy as np
from PIL import Image
from buildings import SAMPLES
from render import render, downsample
name, S = sys.argv[1], int(sys.argv[2]); ao = int(sys.argv[3]) if len(sys.argv) > 3 else 6
out = sys.argv[4] if len(sys.argv) > 4 else '/home/claude/out'
import os; os.makedirs(out, exist_ok=True)
imgs, meta = render(SAMPLES[name](), S, ao_n=ao, log=lambda *a: None)
for k, im in imgs.items():
    Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(f'{out}/{name}_{k}_s{S}.png')
print(name, meta)
