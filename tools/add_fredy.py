# Gives Fredy's own rigged model every move in the game.
#   blender -b -P tools/add_fredy.py -- [model.glb] [out.glb]
# Reads the moves from public/players/a.glb and copies them bone by bone. Works with common human rigs (Mixamo, Meshy, Tripo, Rocketbox names).
import bpy, math, os, re, sys
from mathutils import Matrix, Quaternion, Vector
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
HERE = ROOT + '/characters/fredy-cartagena/'
SRC, OUT = (args + [HERE + 'fredy-character.glb', HERE + 'fredy-game.glb'][len(args):])[:2]
rot = lambda m: m.to_quaternion().normalized()
HEIGHT = 1.75

def side(n):
    return 'L' if re.search(r'left|(^|[_. ])l([_. ]|$)', n, re.I) else 'R' if re.search(r'right|(^|[_. ])r([_. ]|$)', n, re.I) else ''
PARTS = [('Toe0', r'toe(?!.*end)'), ('Foot', r'foot|ankle'), ('Calf', r'calf|shin|lower_?leg|knee|(?<!up)(?<!upper)leg(?!.*up)'), ('Thigh', r'thigh|up_?leg|upper_?leg'),
         ('Hand', r'hand$|wrist'), ('Forearm', r'fore_?arm|lower_?arm|elbow'), ('Clavicle', r'clavicle|shoulder|collar'), ('UpperArm', r'upper_?arm|(?<!fore)(?<!lower)arm$')]
def find(arm):
    """Our name -> the model's bone name."""
    got, clean = {}, {b.name: re.sub(r'^(mixamorig\d*[:_]?|bip0?01[ _]?|def[-_])', '', b.name, flags=re.I) for b in arm.data.bones}
    for name, c in clean.items():
        s, low = side(c), re.sub(r'left|right|(^|[_. ])[lr](?=[_. ]|$)', '', c, flags=re.I).strip('_. ')
        if s:
            for part, pat in (sorted(PARTS, key=lambda p: p[0] != 'Thigh')):
                if re.search(pat, low, re.I) and f'{s} {part}' not in got: got[f'{s} {part}'] = name; break
    def bone(pat): return next((n for n, c in clean.items() if re.search(pat, c, re.I)), None)
    got['Pelvis'] = bone(r'^(hips?|pelvis)$'); got['Neck'] = bone(r'^neck'); got['Head'] = bone(r'^head$')
    chain, b = [], arm.data.bones[got['Neck'] or got['Head']].parent
    while b and b.name != got['Pelvis']: chain.insert(0, b.name); b = b.parent
    for i, n in enumerate(chain): got[['Spine', 'Spine1', 'Spine2'][min(2, round(i * 2 / max(1, len(chain) - 1)))] if len(chain) != 1 else 'Spine2'] = n
    return {k: v for k, v in got.items() if v}

def use(arm, act):
    arm.animation_data_create(); arm.animation_data.action = act
    if act.slots: arm.animation_data.action_slot = act.slots[0]

# ---- 1. Read every move as "how far has each bone turned from rest" ----
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ROOT + '/public/players/a.glb')
a = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); names = find(a); W = a.matrix_world
rest = {k: rot(W @ a.data.bones[n].matrix_local) for k, n in names.items()}; at_rest = {k: W @ a.data.bones[n].head_local for k, n in names.items()}
hip0 = at_rest['Pelvis'].z; fps = bpy.context.scene.render.fps; moves = {}
for act in bpy.data.actions:
    name = re.sub(r'[._].*$', '', act.name); use(a, act); f0, f1 = act.frame_range; frames = []
    for i in range(int(round((f1 - f0) * 30 / fps)) + 1):
        f = f0 + i * fps / 30; bpy.context.scene.frame_set(int(f), subframe=f % 1); pose = {k: W @ a.pose.bones[n].matrix for k, n in names.items()}
        frames.append(({k: rot(m) @ rest[k].inverted() for k, m in pose.items()}, pose['Pelvis'].translation / hip0))
    moves[name] = frames
NEXT = {'UpperArm': 'Forearm', 'Forearm': 'Hand', 'Thigh': 'Calf', 'Calf': 'Foot'}
way = lambda P, k: (P[k[:2] + NEXT[k[2:]]] - P[k]).normalized()
source_way = {k: way(at_rest, k) for k in at_rest if k[2:] in NEXT}
print('MOVES', {k: len(v) for k, v in moves.items()})

# ---- 2. Load Fredy, stand him up at the right size, facing the right way ----
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in bpy.data.objects: o.animation_data_clear()
for x in list(bpy.data.actions): bpy.data.actions.remove(x)
for pb in arm.pose.bones: pb.matrix_basis = Matrix(); pb.rotation_mode = 'QUATERNION'
names = find(arm); need = ['Pelvis', 'Head'] + [f'{s} {p}' for s in 'LR' for p in ('UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot')]
missing = [n for n in need if n not in names]; print('BONES', names)
if missing: raise SystemExit(f'MISSING BONES {missing}. The model has: {[b.name for b in arm.data.bones]}')
bpy.context.view_layer.update()
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o not in meshes]: bpy.data.objects.remove(o)
def heads(): return {k: arm.matrix_world @ arm.data.bones[n].head_local for k, n in names.items()}
H = heads(); left = H['L UpperArm'] - H['R UpperArm']; turn = Matrix.Rotation(-math.atan2(left.y, left.x), 4, 'Z')
zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]; size = HEIGHT / (max(zs) - min(zs))
place = Matrix.Scale(size, 4) @ turn @ Matrix.Translation((-H['Pelvis'].x, -H['Pelvis'].y, -min(zs)))
top = arm
while top.parent: top = top.parent
top.matrix_world = place @ top.matrix_world; bpy.context.view_layer.update()
A = arm.matrix_world.copy(); B = arm.data.bones; order = []
def walk(b): order.append(b.name); [walk(c) for c in b.children]
[walk(b) for b in B if not b.parent]
R0 = {n: rot(A @ B[n].matrix_local) for n in order}; H = heads(); hip = H['Pelvis'].z; ours = {v: k for k, v in names.items()}
floor = {s: H[f'{s} Foot'].z for s in 'LR'}
print('SIZE', round(size, 3), 'hip', round(hip, 2), 'triangles', sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons))

def solve(turns, pelvis):
    pose, basis = {}, {}; root = names['Pelvis']; loc = Vector()
    for n in order:
        par = B[n].parent; base = pose[par.name] @ B[par.name].matrix_local.inverted() @ B[n].matrix_local if par else A @ B[n].matrix_local
        q, k = Quaternion(), ours.get(n)
        if k:
            want = turns[k] if k in turns else turns['Pelvis']
            if k in source_way: want = want @ way(H, k).rotation_difference(source_way[k])
            elif k[2:] == 'Hand': want = want @ way(H, k[:2] + 'Forearm').rotation_difference(source_way[k[:2] + 'Forearm'])
            q = (rot(base).inverted() @ want @ R0[n]).normalized()
        m = base @ q.to_matrix().to_4x4()
        if n == root: loc = base.inverted() @ pelvis; m = base @ Matrix.Translation(loc) @ q.to_matrix().to_4x4()
        pose[n] = m
        if k: basis[n] = q
    return basis, loc, pose
for name, frames in moves.items():
    act = bpy.data.actions.new(name); act.use_fake_user = True; arm.animation_data_create(); arm.animation_data.action = act; last = {}
    for i, (turns, p) in enumerate(frames):
        p = Vector((p.x, p.y, p.z)) * hip; basis, loc, pose = solve(turns, p)
        if name not in ('run', 'jog', 'cheer'): # one foot always on the grass
            low = min(pose[names[f'{s} Foot']].translation.z - floor[s] for s in 'LR'); p.z -= low; basis, loc, pose = solve(turns, p)
        for n, q in basis.items():
            if n in last and last[n].dot(q) < 0: q = -q
            last[n] = q; pb = arm.pose.bones[n]; pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=1 + i * bpy.context.scene.render.fps / 30)
        pb = arm.pose.bones[names['Pelvis']]; pb.location = loc; pb.keyframe_insert('location', frame=1 + i * bpy.context.scene.render.fps / 30)
        if name == 'kick' and i == 23: print('AT CONTACT foot', [round(v, 2) for v in pose[names['R Foot']].translation])
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
for im in bpy.data.images: # phones do not need more than 2048
    if max(im.size) > 2048: k = 2048 / max(im.size); im.scale(int(im.size[0] * k), int(im.size[1] * k))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='ACTIONS', export_image_format='WEBP', export_image_quality=85, export_force_sampling=False, export_yup=True)
print('SAVED', OUT, os.path.getsize(OUT) // 1024, 'KB')
