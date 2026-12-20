#
# zanatomy-face.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 19/12/26.
#
# Exports every piece of Z-Anatomy's head and neck (muscles, bones, teeth and cartilages, the jaw joint and
# ligaments, and the cranial nerves as curves), aligned by ICP on the skull to the skull of Kinesia's earlier body
# (BodyParts3D), where the ICT-FaceKit head was fitted. Since 20/12/26 every piece is exported on its own, as in the
# full body (scripts/zanatomy), not merged. Runs inside Blender with Z-Anatomy's Startup.blend.
#
# The native 3D face (face.kface), in three steps:
#   1. node scripts/face/dump-hair.mjs . /tmp/hair.json  (the web's brows and lashes, with how they move)
#   2. Blender -b --disable-autoexec --factory-startup Z-Anatomy/Startup.blend --python scripts/face/zanatomy-face.py --
#        <earlier body.kbody, before 20/12/26> <body fit .A.npy from zanatomy-muscles.py> /tmp/zface
#   3. Blender -b --factory-startup --python-expr "import sys; sys.argv=['x', 'scripts/face', 'public/anatomy/head.bin',
#        '/tmp/zface.json', '/tmp/hair.json', 'face.kface']; exec(open('scripts/face/build-face.py').read())"
# Then python3 scripts/face/make-face-anatomy.py /tmp/zface.json src/lib/faceAnatomy.json (names, actions, nerves).
# Z-Anatomy is CC BY-SA 4.0 (versions before 2027): the result is shared in the public kinesia-body repo.
#

import bpy, bmesh, sys, json, struct, re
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

parents = {ch.name: p.name for p in bpy.data.collections for ch in p.children}
def system(o):
    """The first character of its top collection: 1 skeleton, 3 joints, 4 muscles, 7 nervous system."""
    c = o.users_collection[0] if o.users_collection else None
    while c is not None and c.name in parents: c = bpy.data.collections[parents[c.name]]
    return c.name[:1] if c else ""

# Left out: fascia (they would hide the muscles), air spaces, the inner ear and the eyeball, and the brain.
SKIP = re.compile(r"fascia|Fascia|aponeurosis|Common tendinous ring|Trochlea of|Sinus of|cells of ethmoid|Incus|Malleus|Stapes|"
                  r"Cochle|Vestibul|Central canal|root of trigeminal|eyeball|Cornea|Iris|Lens|Retina|Sclera|Vitreous|lacrimal gland|"
                  r"Ciliary|Suspensory|Tympanic|Auditory")
# Above the shoulders: the face model is cut at the root of the neck.
LOW = 1.40
KEEP_LOW = {"Platysma", "Sternocleidomastoid muscle"}

def mesh_of(o, target):
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new(); bm.from_object(o, dg); bm.transform(o.matrix_world)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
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

def spline_points(o, s):
    m = o.matrix_world
    if s.type == "BEZIER":
        bp = s.bezier_points; pts = []
        for a, b in zip(bp[:-1], bp[1:]):
            seg = interpolate_bezier(m @ a.co, m @ a.handle_right, m @ b.handle_left, m @ b.co, 8)
            pts += [tuple(p) for p in (seg if not pts else seg[1:])]
        return pts
    return [tuple(m @ Vector(p.co[:3])) for p in s.points]

def budget(name, system, count):
    """Vertices kept: big expression and jaw muscles and skull bones finer, teeth and small cartilages coarse."""
    if system == "4": return 1800 if re.search(r"Platysma|Temporalis|Frontalis|Sternocleido|Occipitalis", name) else 1200 if count > 800 else 600
    if re.search(r"tooth|incisor|canine|premolar|cartilage", name): return 160
    if re.search(r"Mandible|Frontal bone|Occipital bone|Sphenoid|Temporal bone|Maxilla", name): return 1800
    return 700

result = {"pieces": []}
for o in bpy.data.objects:
    n = o.name; s = system(o)
    if s not in ("1", "3", "4", "7") or o.type not in ("MESH", "CURVE"): continue
    if n.startswith("(") or re.search(r"\.[ijtg]$", n) or re.search(r"\.\d{3}$", n) or SKIP.search(n): continue
    side = "left" if n.endswith(".l") else "right" if n.endswith(".r") else None
    base = n[:-2] if side else n
    if o.type == "CURVE":
        if s != "7": continue
        lines = [place(to_body(np.array(p))) for sp in o.data.splines if len(p := spline_points(o, sp)) >= 2]
        if not lines or np.concatenate(lines)[:, 1].mean() < LOW: continue
        result["pieces"].append({"name": base, "system": s, "side": side, "lines": [l.round(6).tolist() for l in lines]})
        continue
    if s == "7" or len(o.data.vertices) <= 30: continue
    v = world(o) @ A[:3, :3].T + A[:3, 3]
    if v[:, 1].mean() < LOW and base not in KEEP_LOW: continue
    p, f = mesh_of(o, budget(base, s, len(o.data.vertices)))
    result["pieces"].append({"name": base, "system": s, "side": side, "positions": p.round(6).tolist(), "faces": f})

np.save(out + ".A.npy", A)
json.dump(result, open(out + ".json", "w"))
import collections
print("EXPORTED", collections.Counter((q["system"], "lines" in q) for q in result["pieces"]))
