#
# zanatomy-face.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 19/12/26.
#
# Exports Z-Anatomy's face muscles, nerves and skull bones, aligned by ICP on the skull to Kinesia's
# body (BodyParts3D). Runs inside Blender with Z-Anatomy's Startup.blend.
#
# The native 3D face (iOS face.kface), in three steps:
#   1. node scripts/face/dump-hair.mjs . /tmp/hair.json  (the web's brows and lashes, with how they move)
#   2. Blender -b --disable-autoexec --factory-startup Z-Anatomy/Startup.blend --python scripts/face/zanatomy-face.py --
#        <body.kbody> <body fit .A.npy from zanatomy-muscles.py> /tmp/zface   (Z-Anatomy's face muscles, nerves and bones, aligned to our skull)
#   3. Blender -b --factory-startup --python-expr "import sys; sys.argv=['x', 'scripts/face', 'public/anatomy/head.bin',
#        '/tmp/zface.json', '/tmp/hair.json', 'face.kface']; exec(open('scripts/face/build-face.py').read())"
# Z-Anatomy is CC BY-SA 4.0 (versions before 2027): the result is shared in the public kinesia-body repo.
#

# Aligns Z-Anatomy's head to Kinesia's body skull (BodyParts3D) and exports the face muscles and nerve curves,
# in the body's coordinates (meters, y up, z front, x to the person's left).
import bpy, bmesh, sys, json, struct
import numpy as np
from mathutils.kdtree import KDTree
from mathutils import Vector
from mathutils.geometry import interpolate_bezier

args = sys.argv[sys.argv.index("--") + 1:]
kbody, start_affine, out = args

def read_kbody(path, want):
    d = open(path, "rb").read(); o = 4
    n, = struct.unpack_from("<I", d, o); o += 4
    res = {}
    for _ in range(n):
        l, = struct.unpack_from("<H", d, o); o += 2
        name = d[o:o+l].decode(); o += l
        t = np.array(struct.unpack_from("<3f", d, o)); o += 12
        s, = struct.unpack_from("<f", d, o); o += 4
        v, i = struct.unpack_from("<II", d, o); o += 8
        if name in want:
            q = np.frombuffer(d, dtype="<i2", count=v*3, offset=o).reshape(-1, 3) / 32767.0
            res[name] = np.maximum(q, -1) * s + t
        o += v*6 + i*2
    return res

def to_body(w):  # Blender Z-up, -Y front → y up, z front
    return np.stack([w[:, 0], w[:, 2], -w[:, 1]], axis=1)

def world(o):
    m = np.array(o.matrix_world)
    v = np.array([x.co for x in o.data.vertices])
    return to_body(v @ m[:3, :3].T + m[:3, 3])

ANCHORS = {
    "bone:skull:center": ["Frontal bone", "Parietal bone.l", "Parietal bone.r", "Occipital bone", "Temporal bone.l", "Temporal bone.r",
                          "Sphenoid bone", "Zygomatic bone.l", "Zygomatic bone.r", "Maxilla.l", "Maxilla.r", "Nasal bone.l", "Nasal bone.r"],
    "bone:mandible:center": ["Mandible"],
    "bone:c1:center": ["Atlas (C1)"], "bone:c2:center": ["Axis (C2)"], "bone:c3:center": ["Vertebra C3"],
}
ours = read_kbody(kbody, set(ANCHORS))
rng = np.random.default_rng(1)
pairs = []
for target, names in ANCHORS.items():
    src = np.concatenate([world(bpy.data.objects[n]) for n in names])
    if len(src) > 4000: src = src[rng.choice(len(src), 4000, replace=False)]
    tree = KDTree(len(ours[target]))
    for k, p in enumerate(ours[target]): tree.insert(p, k)
    tree.balance()
    pairs.append((target, src, tree))

A = np.load(start_affine)
for it in range(60):
    S, D = [], []
    for target, src, tree in pairs:
        moved = src @ A[:3, :3].T + A[:3, 3]
        for p in moved: S.append(p); D.append(tree.find(p)[0])
    S = np.array(S); D = np.array(D)
    X = np.hstack([S, np.ones((len(S), 1))])
    sol, *_ = np.linalg.lstsq(X, D, rcond=None)
    step = np.eye(4); step[:3, :3] = sol[:3].T; step[:3, 3] = sol[3]
    A = step @ A
    if it % 15 == 0 or it == 59:
        e = np.linalg.norm(D - S, axis=1)
        print("head icp", it, "mean mm", round(e.mean() * 1000, 2), "p90", round(np.percentile(e, 90) * 1000, 2))

def place(p): return p @ A[:3, :3].T + A[:3, 3]

MUSCLES = {
    "frontalis": ["Frontalis muscle"], "corrugator": ["Corrugator supercilii"], "procerus": ["Procerus muscle"],
    "orbicularisOculi": ["Orbital part of orbicularis oculi", "Palpebral part of orbicularis oculi"],
    "nasalis": ["Nasalis muscle", "Depressor septi nasi"], "levatorLabii": ["Levator labii superioris"],
    "zygomaticusMinor": ["Zygomaticus minor muscle"], "zygomaticusMajor": ["Zygomaticus major muscle"],
    "levatorAnguli": ["Levator anguli oris"], "risorius": ["Risorius muscle"], "orbicularisOris": ["Orbicularis oris muscle"],
    "depressorAnguli": ["Depressor anguli oris"], "depressorLabii": ["Depressor labii inferioris"], "mentalis": ["Mentalis muscle"],
    "platysma": ["Platysma"], "masseter": ["Superficial part of masseter", "Deep part of masseter"], "temporalis": ["Temporalis muscle"], "sternocleidomastoid": ["Sternocleidomastoid muscle"],
}
TARGET = {"platysma": 1800, "temporalis": 1600, "frontalis": 1600}

def mesh_of(o, target):
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    if len(bm.verts) > target:
        me = bpy.data.meshes.new("tmp"); bm.to_mesh(me); bm.free()
        tmp = bpy.data.objects.new("tmp", me); bpy.context.scene.collection.objects.link(tmp)
        tmp.modifiers.new("d", "DECIMATE").ratio = target / len(me.vertices)
        dg = bpy.context.evaluated_depsgraph_get()
        bm = bmesh.new(); bm.from_object(tmp, dg); bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bpy.data.objects.remove(tmp); bpy.data.meshes.remove(me)
    bm.verts.index_update()
    v = np.array([x.co[:] for x in bm.verts]); f = [[x.index for x in face.verts] for face in bm.faces]
    bm.free()
    return place(to_body(v)), f

result = {"muscles": {}, "nerves": {}}
for key, names in MUSCLES.items():
    for suffix, side in ((".l", "left"), (".r", "right")):
        vs, fs, off = [], [], 0
        for n in names:
            o = bpy.data.objects.get(n + suffix)
            if not o: print("missing", n + suffix); continue
            v, f = mesh_of(o, TARGET.get(key, 1200))
            vs.append(v); fs += [[a + off for a in t] for t in f]; off += len(v)
        result["muscles"][f"{key}:{side}"] = {"positions": np.concatenate(vs).round(6).tolist(), "faces": fs}

BONES = {
    "frontalBone": ["Frontal bone"], "parietalBone": ["Parietal bone.l", "Parietal bone.r"], "occipitalBone": ["Occipital bone"],
    "temporalBone": ["Temporal bone.l", "Temporal bone.r"], "sphenoidBone": ["Sphenoid bone"], "zygomaticBone": ["Zygomatic bone.l", "Zygomatic bone.r"],
    "maxilla": ["Maxilla.l", "Maxilla.r"], "nasalBone": ["Nasal bone.l", "Nasal bone.r"], "lacrimalBone": ["Lacrimal bone.l", "Lacrimal bone.r"],
    "mandible": ["Mandible"], "hyoid": ["Hyoid bone"], "atlas": ["Atlas (C1)"], "axis": ["Axis (C2)"], "c3": ["Vertebra C3"],
}
BONE_TARGET = {"frontalBone": 1800, "parietalBone": 1100, "occipitalBone": 1500, "temporalBone": 1500, "sphenoidBone": 1600, "maxilla": 1300,
               "mandible": 3000, "zygomaticBone": 500, "nasalBone": 150, "lacrimalBone": 120, "hyoid": 400, "atlas": 600, "axis": 600, "c3": 600}
result["bones"] = {}
for key, names in BONES.items():
    vs, fs, off = [], [], 0
    for n in names:
        o = bpy.data.objects.get(n)
        if not o: print("missing", n); continue
        v, f = mesh_of(o, BONE_TARGET[key] // len(names))
        vs.append(v); fs += [[a + off for a in t] for t in f]; off += len(v)
    result["bones"][key] = {"positions": np.concatenate(vs).round(6).tolist(), "faces": fs}
for n in ["Sternocleidomastoid muscle", "Masseter muscle"]:
    for suffix in (".l", ".r"):
        print("has", n + suffix, bool(bpy.data.objects.get(n + suffix)))

def spline_points(o, s):
    m = o.matrix_world
    if s.type == "BEZIER":
        bp = s.bezier_points; pts = []
        for a, b in zip(bp[:-1], bp[1:]):
            seg = interpolate_bezier(m @ a.co, m @ a.handle_right, m @ b.handle_left, m @ b.co, 8)
            pts += [tuple(p) for p in (seg if not pts else seg[1:])]
        return pts
    return [tuple(m @ Vector(p.co[:3])) for p in s.points]

for n in ["Facial nerve (VII)", "Ophthalmic nerve", "Maxillary nerve", "Mental nerve", "Buccal nerve", "Trigeminal nerve (V)",
          "Anterior division of mandibular nerve", "Posterior division of mandibular nerve"]:
    for suffix, side in ((".l", "left"), (".r", "right")):
        o = bpy.data.objects.get(n + suffix)
        if not o: print("missing", n + suffix); continue
        lines = []
        for s in o.data.splines:
            p = spline_points(o, s)
            if len(p) >= 2: lines.append(place(to_body(np.array(p))).round(6).tolist())
        result["nerves"][f"{n}:{side}"] = lines

np.save(out + ".A.npy", A)
json.dump(result, open(out + ".json", "w"))
print("muscles", len(result["muscles"]), "nerves", {k: len(v) for k, v in result["nerves"].items()})
