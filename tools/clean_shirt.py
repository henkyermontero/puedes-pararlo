# Takes the sponsors, the brand and the club crest off Fredy's kit. MONTERO and the 10 stay.
#   blender -b -P tools/clean_shirt.py
# Reads the kit from fredy-character.glb (never changed) and puts the clean one in fredy-game.glb. Run it after add_fredy.py.
import bpy, json, os, struct, tempfile
import numpy as np
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/characters/fredy-cartagena/'
SRC, GAME = HERE + 'fredy-character.glb', HERE + 'fredy-game.glb'

def read(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]
def view(j, data, i):
    v = j['bufferViews'][i]; o = v.get('byteOffset', 0); return data[o:o + v['byteLength']]
def body(j): # the picture used by the body
    m = next(m for m in j['materials'] if m['name'] == 'Fredy_Body'); t = j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]
    return t['source'] if 'source' in t else t['extensions']['EXT_texture_webp']['source']

tmp = tempfile.mkdtemp(); j, data = read(SRC); png = tmp + '/kit.png'
open(png, 'wb').write(view(j, data, j['images'][body(j)]['bufferView']))
im = bpy.data.images.load(png); W, H = im.size; assert (W, H) == (2048, 2048), (W, H)
px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4)[::-1].copy() # top row first

def grow(m, r):
    for _ in range(r): n = m.copy(); n[1:] |= m[:-1]; n[:-1] |= m[1:]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]; m = n
    return m
def fill(a, mask, start, times=4000): # stretch the cloth around the hole smoothly across it
    a = a.copy(); a[mask] = start[mask]
    for _ in range(times):
        p = np.pad(a, ((1, 1), (1, 1), (0, 0)), 'edge'); a[mask] = ((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4)[mask]
    return a
rng = np.random.default_rng(10)
def wipe(x0, y0, x1, y1, tight):
    a = px[y0:y1, x0:x1, :3]; hole = np.zeros(a.shape[:2], bool); hole[3:-3, 3:-3] = True
    flat = fill(a, hole, np.broadcast_to(np.median(np.concatenate([a[:3].reshape(-1, 3), a[-3:].reshape(-1, 3)]), 0), a.shape))
    if tight: # only the ink itself, so the folds between the letters stay
        hole &= grow(np.abs(a - flat).max(2) > 0.05, 8); flat = fill(a, hole, flat)
    flat[hole] += rng.normal(0, 0.005, (int(hole.sum()), 1)); px[y0:y1, x0:x1, :3] = np.clip(flat, 0, 1)
for box in [(886, 1116, 938, 1182), (974, 1132, 1088, 1184), (1112, 1084, 1196, 1202), (828, 1206, 1258, 1350)]: wipe(*box, True)   # shirt: brand, sponsor, crest, sponsor
for box in [(438, 270, 522, 388), (93, 416, 161, 447), (452, 426, 540, 470)]: wipe(*box, False)                                     # shorts: crest, and its pieces at the hem
px[112:188, 551:632, :3] = np.where((np.ptp(px[112:188, 551:632, :3], 2) < 0.16)[..., None] | (px[112:188, 551:632, 0] > 0.3)[..., None], px[200:212, 590:610, :3].mean((0, 1)), px[112:188, 551:632, :3]) # and at the side seam

out = bpy.data.images.new('kit', W, H); out.pixels.foreach_set(px[::-1].ravel()); out.file_format = 'WEBP'; out.save(filepath=tmp + '/kit.webp', quality=88)
chk = bpy.data.images.new('kit2', W, H); chk.pixels.foreach_set(px[::-1].ravel()); chk.file_format = 'PNG'; chk.save(filepath=os.environ.get('LOOK', tmp + '/look.png'))

j, data = read(GAME); k = body(j); new = open(tmp + '/kit.webp', 'rb').read(); assert new[8:12] == b'WEBP'
blob = bytearray()
for i, v in enumerate(j['bufferViews']):
    part = new if i == j['images'][k]['bufferView'] else view(j, data, i)
    while len(blob) % 4: blob.append(0)
    v['byteOffset'] = len(blob); v['byteLength'] = len(part); blob += part
while len(blob) % 4: blob.append(0)
j['buffers'][0]['byteLength'] = len(blob); j['images'][k]['name'] = 'kit-no-logos'; j['images'][k]['mimeType'] = 'image/webp'
head = json.dumps(j, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
open(GAME, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)
print('CLEAN', os.path.getsize(GAME) // 1024, 'KB')
