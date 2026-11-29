# Before/after sheets: the game's current drawn picture next to the new renders in day, dusk and night.
import sys
from PIL import Image, ImageDraw, ImageFont
F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22); f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 17)
BG = {'now': (196, 214, 190), 'day': (196, 214, 190), 'dusk': (150, 118, 112), 'night': (28, 34, 54)}
TX = {'now': (40, 40, 40), 'day': (40, 40, 40), 'dusk': (255, 240, 225), 'night': (225, 230, 245)}
cur = {'house': 'res_1_0', 'shop': 'com_2_1', 'hospital': 'svc_hospital'}
names = {'house': 'Small house (homes, level 1)', 'shop': 'Shop with flats (shops, level 2)', 'hospital': 'Hospital'}
head = {'now': 'Now (drawn by code)', 'day': 'New: day', 'dusk': 'New: dusk', 'night': 'New: night'}
def sheet(src, bake, sc, out):
    cols = ['now', 'day', 'dusk', 'night']; rows = []
    for n in ('house', 'shop', 'hospital'):
        ims = {'now': Image.open(f'{bake}/{cur[n]}.png').convert('RGBA')}
        if sc == 3: ims['now'] = ims['now'].resize((ims['now'].width * 3 // 2, ims['now'].height * 3 // 2), Image.LANCZOS)
        for k in cols[1:]: ims[k] = Image.open(f'{src}/s{sc}/{n}_{k}.png')
        rows.append((n, ims, max(i.width for i in ims.values()) + 30, max(i.height for i in ims.values()) + 20))
    cw = max(r[2] for r in rows); W = cw * 4; H = sum(r[3] + 40 for r in rows) + 50
    S = Image.new('RGB', (W, H)); d = ImageDraw.Draw(S)
    for i, c in enumerate(cols):
        d.rectangle([i * cw, 0, (i + 1) * cw, H], fill=BG[c]); d.text((i * cw + 14, 14), head[c], font=F, fill=TX[c])
    y = 50
    for n, ims, _, ch in rows:
        d.text((14, y + 6), names[n], font=f, fill=(60, 60, 60))
        for i, c in enumerate(cols):
            im = ims[c]; S.paste(im, (i * cw + (cw - im.width) // 2, y + 40 + ch - 20 - im.height), im)
        y += ch + 40
    S.save(out)
src, bake = sys.argv[1], sys.argv[2]
sheet(src, bake, 2, f'{src}/compare_game_size.png'); sheet(src, bake, 3, f'{src}/compare_close_zoom.png')
