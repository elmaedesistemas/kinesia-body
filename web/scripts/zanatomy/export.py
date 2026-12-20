# export.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Runs inside Blender on Z-Anatomy's Startup.blend. Exports every bone, muscle, fascia, bursa, joint piece, nerve
# and the brain, triangulated, in Kinesia's axes after the trunk fit (zmuscles.A.npy). Nerves are curves: they are
# made into tubes, thicker for the main trunks. Binary, per piece: u32 header length, a JSON header, f32 positions,
# u32 indices.
#
#   Blender -b --disable-autoexec --factory-startup Startup.blend --python export.py -- zmuscles.A.npy raw.bin

import bpy, bmesh, sys, json, re, struct
import numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
A = np.load(args[0]); out = args[1]
parents = {ch.name: p.name for p in bpy.data.collections for ch in p.children}

def system(o):
    """The first character of its top collection: 1 skeleton, 3 joints, 4 muscles, 7 nervous system."""
    c = o.users_collection[0] if o.users_collection else None
    while c is not None and c.name in parents: c = bpy.data.collections[parents[c.name]]
    return c.name[:1] if c else ""

# The eye and ear are in the face model; here only what the physio works with.
SENSE = re.compile(r"eyeball|Cornea|Iris|Lens|Retina|Sclera|Vitreous|lacrimal|Lacrimal|Nasolacrimal|Cochlea$|Tympanic|Vestibule$|Auditory tube|Ciliary body|Suspensory ligament of eyeball|Meridians|Equator")
BIG = re.compile(r"^(Sciatic|Tibial|Common fibular|Femoral|Median|Ulnar|Radial|Obturator|Musculocutaneous|Axillary|Cauda equina|Vagus|Sympathetic trunk|Intercostal|Pudendal|Superior trunk|Middle trunk|Inferior trunk|Posterior cord|Roots of brachial|Anterior root|Posterior root|Trigeminal|Facial|Optic)")

picked = []
for o in bpy.data.objects:
    s = system(o)
    if s not in ("1", "3", "4", "7") or o.type not in ("MESH", "CURVE"): continue
    n = o.name
    # Variants in brackets, labels (.i .j .t .g) and copies (.001) are left out.
    if n.startswith("(") or re.search(r"\.[ijtg]$", n) or re.search(r"\.\d{3}$", n): continue
    if o.type == "MESH" and len(o.data.vertices) <= 30: continue
    if s == "7" and SENSE.search(n): continue
    if s != "7" and o.type == "CURVE": continue
    picked.append((o, s))

for o, s in picked:
    if o.type == "CURVE":
        d = o.data
        d.bevel_mode = "ROUND"; d.bevel_depth = 0.0032 if BIG.search(o.name) else 0.0018
        d.bevel_resolution = 1; d.resolution_u = 3; d.use_fill_caps = True; d.extrude = 0

dg = bpy.context.evaluated_depsgraph_get()
f = open(out, "wb"); count = 0
for o, s in picked:
    bm = bmesh.new()
    try:
        if o.type == "CURVE":
            ev = o.evaluated_get(dg); me = ev.to_mesh(); bm.from_mesh(me); ev.to_mesh_clear()
        else:
            bm.from_object(o, dg)
    except Exception as e:
        print("fail", o.name, e); bm.free(); continue
    bm.transform(o.matrix_world)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    if not bm.faces: bm.free(); continue
    v = np.array([x.co[:] for x in bm.verts], dtype=np.float64)
    tri = np.array([[x.index for x in face.verts] for face in bm.faces], dtype=np.uint32)
    bm.free()
    # Blender Z-up, -Y front → Kinesia y-up, z front; then the trunk fit.
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1) @ A[:3, :3].T + A[:3, 3]
    head = json.dumps({"name": o.name, "system": s, "curve": o.type == "CURVE", "v": len(v), "i": tri.size}).encode()
    f.write(struct.pack("<I", len(head))); f.write(head)
    f.write(v.astype("<f4").tobytes()); f.write(tri.astype("<u4").tobytes())
    count += 1
f.close(); print("EXPORTED", count)
