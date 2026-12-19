# zanatomy-muscles.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 19/12/26.
#
# Takes from Z-Anatomy the muscles BodyParts3D lacks and places them on Kinesia's body: an affine fit (ICP) of
# Z-Anatomy's ribs, vertebrae, sacrum, hip bones, clavicles and scapulae onto the same bones in body.glb (about
# 4 mm mean error), then each muscle is simplified and written in Kinesia's coordinates (meters, y up, z front).
# Only needed to rebuild the model:
#
#   1. Z-Anatomy.zip from https://github.com/Z-Anatomy/The-blend, unzip Startup.blend
#   2. node scripts/export-native-body.mjs public/anatomy/body.glb body.kbody   (body.glb without these muscles)
#   3. Blender -b --disable-autoexec --factory-startup Startup.blend --python scripts/zanatomy-muscles.py -- body.kbody zmuscles
#   4. node scripts/add-zanatomy-muscles.mjs public/anatomy/body.glb zmuscles.json public/anatomy/body.glb
#
# Z-Anatomy, CC BY-SA 4.0; based on BodyParts3D, CC BY 4.0. The output is shared under CC BY-SA 4.0.

import bpy, bmesh, sys, json, struct
import numpy as np
from mathutils.kdtree import KDTree

args = sys.argv[sys.argv.index("--") + 1:]
kbody, out = args[0], args[1]

def read_kbody(path):
    d = open(path, "rb").read(); o = 4
    n, = struct.unpack_from("<I", d, o); o += 4
    res = {}
    for _ in range(n):
        l, = struct.unpack_from("<H", d, o); o += 2
        name = d[o:o+l].decode(); o += l
        t = np.array(struct.unpack_from("<3f", d, o)); o += 12
        s, = struct.unpack_from("<f", d, o); o += 4
        v, i = struct.unpack_from("<II", d, o); o += 8
        q = np.frombuffer(d, dtype="<i2", count=v*3, offset=o).reshape(-1, 3) / 32767.0; o += v*6 + i*2
        res[name] = np.maximum(q, -1) * s + t
    return res

ours = read_kbody(kbody)
ORD = ["First","Second","Third","Fourth","Fifth","Sixth","Seventh","Eighth","Ninth","Tenth","Eleventh","Twelfth"]
anchors = {}
for i, w in enumerate(ORD):
    for s, side in (("l","left"), ("r","right")):
        anchors[f"{w} rib.{s}"] = f"bone:rib{i+1}:{side}"
for v in [f"T{i}" for i in range(1,13)] + [f"L{i}" for i in range(1,6)]:
    anchors[f"Vertebra {v}"] = f"bone:{v.lower()}:center"
anchors["Sacrum"] = "bone:sacrum:center"
for s, side in (("l","left"), ("r","right")):
    anchors[f"Hip bone.{s}"] = f"bone:hipBone:{side}"
    anchors[f"Clavicle.{s}"] = f"bone:clavicle:{side}"
    anchors[f"Scapula.{s}"] = f"bone:scapula:{side}"

def world(name):
    o = bpy.data.objects[name]
    m = np.array(o.matrix_world)
    v = np.array([x.co for x in o.data.vertices])
    w = v @ m[:3, :3].T + m[:3, 3]
    return np.stack([w[:, 0], w[:, 2], -w[:, 1]], axis=1)  # Blender Z-up, -Y front → Kinesia y-up, z front

pairs = []
for zn, on in anchors.items():
    if zn not in bpy.data.objects or on not in ours:
        print("skip anchor", zn, on); continue
    src = world(zn)
    if len(src) > 1500: src = src[np.random.default_rng(0).choice(len(src), 1500, replace=False)]
    tree = KDTree(len(ours[on]))
    for k, p in enumerate(ours[on]): tree.insert(p, k)
    tree.balance()
    pairs.append((zn, src, tree, ours[on]))

A = np.eye(4)
for it in range(70):
    S, D = [], []
    for zn, src, tree, dst in pairs:
        moved = src @ A[:3, :3].T + A[:3, 3]
        for p in moved:
            S.append(p); D.append(tree.find(p)[0])
    S = np.array(S); D = np.array(np.asarray(D))
    # Pairs found from the moved points: fit the step from moved to target, then compose.
    X = np.hstack([S, np.ones((len(S), 1))])
    sol, *_ = np.linalg.lstsq(X, D, rcond=None)
    step = np.eye(4); step[:3, :3] = sol[:3].T; step[:3, 3] = sol[3]
    A = step @ A
    err = np.linalg.norm(D - S, axis=1)
    if it % 5 == 0 or it == 69: print("iter", it, "mean mm", round(err.mean()*1000, 2), "p90 mm", round(np.percentile(err, 90)*1000, 2))
print("A", np.round(A, 4).tolist())
for zn, src, tree, dst in pairs:
    moved = src @ A[:3, :3].T + A[:3, 3]
    e = np.array([tree.find(p)[2] for p in moved])
    if e.mean() > 0.006: print("anchor off", zn, round(e.mean()*1000, 1), "mm")
np.save(out + ".A.npy", A)

# --- Export the muscles BodyParts3D lacks, in Kinesia's coordinates ---
NEW = {
    "latissimusDorsi": [r"Latissimus dorsi muscle"],
    "rectusAbdominis": [r"Rectus abdominis muscle"],
    "internalOblique": [r"Internal abdominal oblique muscle"],
    "transversusAbdominis": [r"Transversus abdominis muscle"],
    "quadratusLumborum": [r"Quadratus lumborum muscle"],
    "multifidus": [r"Multifidus colli muscle", r"Multifidus thoracis muscle", r"Multifidus lumborum muscle"],
    "intercostals": [r"External intercostal muscles", r"Internal intercostal muscles"],
    "diaphragm": [r"Diaphragm"],
}
TARGET = 2400  # vertices per source object, at most: the size of the other big muscles

def mesh_of(name):
    o = bpy.data.objects[name]
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new(); bm.from_object(o, dg)
    bm.transform(o.matrix_world)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    if len(bm.verts) > TARGET:
        me = bpy.data.meshes.new("tmp"); bm.to_mesh(me); bm.free()
        tmp = bpy.data.objects.new("tmp", me); bpy.context.scene.collection.objects.link(tmp)
        mod = tmp.modifiers.new("d", "DECIMATE"); mod.ratio = TARGET / len(me.vertices)
        dg = bpy.context.evaluated_depsgraph_get()
        bm = bmesh.new(); bm.from_object(tmp, dg)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bpy.data.objects.remove(tmp); bpy.data.meshes.remove(me)
    bm.verts.index_update()
    v = np.array([x.co[:] for x in bm.verts])
    f = np.array([[x.index for x in face.verts] for face in bm.faces], dtype=np.int64)
    bm.free()
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1) @ A[:3, :3].T + A[:3, 3]
    return v, f

result = {}
for key, sources in NEW.items():
    for suffix, side in ((".l", "left"), (".r", "right"), ("", "center")):
        verts, faces, off = [], [], 0
        for src in sources:
            name = src + suffix
            if name not in bpy.data.objects: continue
            v, f = mesh_of(name)
            verts.append(v); faces.append(f + off); off += len(v)
        if not verts: continue
        node = f"muscle:{key}:{side}"
        result[node] = {"positions": np.concatenate(verts).round(5).ravel().tolist(),
                        "indices": np.concatenate(faces).ravel().tolist()}
        print("export", node, off, "verts", sum(len(f) for f in faces), "tris")
json.dump(result, open(out + ".json", "w"))
