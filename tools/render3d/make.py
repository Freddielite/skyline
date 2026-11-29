# Renders every look (12 groups x N) and the replaced service pictures into art/realistic/, in the four lights the game uses:
#   look-01.png (day), look-01.dusk.png, look-01.night.png, look-01.dark.png (night with the power off: no lit windows).
#   python3 tools/render3d/make.py [per_group=16] [only=group,group]   then: npm run packs
# Needs python3 with numpy, scipy and pillow (pip install numpy scipy pillow).
import os, sys, time, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from looks import look, GEN
from services import MODELS
from render import render, downsample

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'art', 'realistic')
PER = int(sys.argv[1]) if len(sys.argv) > 1 else 16
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 else None
SS = 4                                   # rendered at scale 4, saved at the game's scale 2 (4 samples per pixel)


def save(scene, base):
    import json
    if scene.smoke: open(base + '.json', 'w').write(json.dumps({'smoke': scene.smoke}))
    elif os.path.exists(base + '.json'): os.remove(base + '.json')
    imgs, _ = render(scene, SS, ao_n=6, log=lambda *a: None)
    for k, im in imgs.items():
        d = downsample(im, SS // 2)
        Image.fromarray((np.clip(d, 0, 1) * 255 + 0.5).astype(np.uint8)).save(base + ('' if k == 'day' else '.' + k) + '.png', optimize=True)


t0 = time.time()
for g in GEN:
    if ONLY and g not in ONLY: continue
    d = os.path.join(ROOT, 'looks', g); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, '_all'), 'w').close()
    for i in range(PER):
        save(look(g, i), os.path.join(d, f'look-{i + 1:02d}'))
    print(f'{g}: {PER} looks  ({time.time() - t0:.0f}s)', flush=True)
if not ONLY or 'svc' in ONLY:
    d = os.path.join(ROOT, 'replace'); os.makedirs(d, exist_ok=True)
    for bid, fn in MODELS.items():
        if ONLY and any(o.isdigit() for o in ONLY) and str(bid) not in ONLY: continue      # e.g. svc,1,16 renders only those
        save(fn(), os.path.join(d, str(bid)))
    print(f'services: {len(MODELS)}  ({time.time() - t0:.0f}s)', flush=True)
