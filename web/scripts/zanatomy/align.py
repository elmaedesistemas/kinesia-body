# align.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Places the exported Z-Anatomy body on Kinesia's skeleton, so it fits inside the skin zones that stay. One affine
# fit for the whole body left the feet 7 cm off, so each segment (thigh, leg, foot, arm, forearm, hand, trunk, head)
# gets its own similarity fit (rotation, scale, translation) of its bones onto the old ones. A bone moves with its
# segment; everything else blends the segments by how near each one's bones are, so muscles bend smoothly at the
# joints.
#
#   python align.py <work dir> <old body.kbody>      (reads raw.bin, writes aligned.bin)

import sys
import numpy as np
from scipy.spatial import cKDTree
from meshes import read_raw, write_raw, read_kbody

work, old_path = sys.argv[1], sys.argv[2]
raw = read_raw(f"{work}/raw.bin")
by = {p["name"]: p for p in raw}
old = read_kbody(old_path)

ORD = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"]
FOOT_Z = ["Talus", "Calcaneus", "Navicular bone", "Cuboid bone", "Medial cuneiform bone", "Intermediate cuneiform bone",
          "Lateral cuneiform bone"] + [f"{w} metatarsal bone" for w in ORD[:5]] + \
         [f"{p} phalanx of {w.lower()} finger of foot" for p in ("Proximal", "Middle", "Distal") for w in ORD[:5]]
HAND_Z = ["Scaphoid bone", "Lunate bone", "Triquetrum bone", "Pisiform bone", "Trapezium bone", "Trapezoid bone",
          "Capitate bone", "Hamate bone"] + [f"{w} metacarpal bone" for w in ORD[:5]] + \
         [f"{p} phalanx of {w.lower()} finger of hand" for p in ("Proximal", "Middle", "Distal") for w in ORD[:5]]
SEG = {
    "thigh": (["Femur"], ["femur"]),
    "leg": (["Tibia", "Fibula", "Patella"], ["tibia", "fibula", "patella"]),
    "foot": (FOOT_Z, ["talus", "calcaneus", "tarsus", "metatarsals", "toes"]),
    "arm": (["Humerus"], ["humerus"]),
    "forearm": (["Radius", "Ulna"], ["radius", "ulna"]),
    "hand": (HAND_Z, ["carpus", "metacarpals", "fingers"]),
}
TRUNK_Z = [f"{w} rib" for w in ORD] + ["Hip bone", "Clavicle", "Scapula"]
TRUNK_C = [f"Vertebra T{i}" for i in range(1, 13)] + [f"Vertebra L{i}" for i in range(1, 6)] + ["Sacrum", "Body of sternum", "Manubrium of sternum"]
HEAD_C = ["Mandible", "Frontal bone", "Occipital bone", "Sphenoid bone", "Maxilla", "Atlas (C1)", "Axis (C2)"] + [f"Vertebra C{i}" for i in range(3, 8)]
HEAD_Z = ["Parietal bone", "Temporal bone", "Zygomatic bone"]
OLD_TRUNK = ["hipBone", "clavicle", "scapula"] + [f"rib{i}" for i in range(1, 13)]

def zcloud(names, suffix):
    return np.concatenate([by[n + suffix]["pos"] for n in names if n + suffix in by])

def ocloud(keys, side):
    return np.concatenate([old[f"bone:{k}:{side}"][0] for k in keys if f"bone:{k}:{side}" in old]).astype(np.float64)

def umeyama(src, dst):
    ms, md = src.mean(0), dst.mean(0); S, D = src - ms, dst - md
    U, sig, Vt = np.linalg.svd(D.T @ S / len(src)); d = np.sign(np.linalg.det(U @ Vt))
    E = np.diag([1, 1, d]); R = U @ E @ Vt; c = (sig * np.diag(E)).sum() / (S ** 2).sum() * len(src)
    T = np.eye(4); T[:3, :3] = c * R; T[:3, 3] = md - c * R @ ms
    return T

def fit(src, dst, iters=60):
    """Iterative closest points with a similarity, both ways (each bone to the old one and back), so the fit can't
    shrink into one part of the target; the farthest 10 % of pairs are dropped each round. Starts from matching
    centers and sizes."""
    rng = np.random.default_rng(0)
    if len(src) > 6000: src = src[rng.choice(len(src), 6000, replace=False)]
    if len(dst) > 6000: dst = dst[rng.choice(len(dst), 6000, replace=False)]
    dst_tree = cKDTree(dst)
    T = np.eye(4); c = np.sqrt(((dst - dst.mean(0)) ** 2).sum(1).mean() / ((src - src.mean(0)) ** 2).sum(1).mean())
    T[:3, :3] *= c; T[:3, 3] = dst.mean(0) - c * src.mean(0)
    for _ in range(iters):
        moved = src @ T[:3, :3].T + T[:3, 3]
        d1, j = dst_tree.query(moved); d2, k = cKDTree(moved).query(dst)
        a = np.concatenate([src, src[k]]); b = np.concatenate([dst[j], dst]); d = np.concatenate([d1, d2])
        keep = d < np.percentile(d, 90)
        T = umeyama(a[keep], b[keep])
    moved = src @ T[:3, :3].T + T[:3, 3]
    e = np.concatenate([dst_tree.query(moved)[0], cKDTree(moved).query(dst)[0]])
    return T, e.mean() * 1000, np.percentile(e, 90) * 1000

segs, own = [], {}
for side, s in (("left", ".l"), ("right", ".r")):
    for name, (zn, ok) in SEG.items():
        src = zcloud(zn, s)
        T, m, p = fit(src, ocloud(ok, side)); print(f"{name}.{side}: mean {m:.1f} mm, p90 {p:.1f}, scale {np.cbrt(np.linalg.det(T[:3, :3])):.3f}")
        segs.append((f"{name}.{side}", T, src))
        for n in zn: own[n + s] = f"{name}.{side}"
src = np.concatenate([zcloud(TRUNK_Z, ".l"), zcloud(TRUNK_Z, ".r"), zcloud(TRUNK_C, "")])
dst = np.concatenate([ocloud(OLD_TRUNK, "left"), ocloud(OLD_TRUNK, "right"),
                      ocloud([f"t{i}" for i in range(1, 13)] + [f"l{i}" for i in range(1, 6)] + ["sacrum", "sternum"], "center")])
T, m, p = fit(src, dst); print(f"trunk: mean {m:.1f} mm, p90 {p:.1f}"); segs.append(("trunk", T, src))
src = np.concatenate([zcloud(HEAD_C, ""), zcloud(HEAD_Z, ".l"), zcloud(HEAD_Z, ".r")])
T, m, p = fit(src, ocloud(["skull", "mandible"] + [f"c{i}" for i in range(1, 8)], "center")); print(f"head: mean {m:.1f} mm, p90 {p:.1f}")
segs.append(("head", T, src))
for n in TRUNK_C: own[n] = "trunk"
for n in TRUNK_Z: own[n + ".l"] = own[n + ".r"] = "trunk"
for n in HEAD_C: own[n] = "head"
for n in HEAD_Z: own[n + ".l"] = own[n + ".r"] = "head"

trees = [cKDTree(c[::3]) for _, _, c in segs]
index = {name: k for k, (name, _, _) in enumerate(segs)}
SIGMA = 0.02
for piece in raw:
    v = piece["pos"]
    if piece["name"] in own:
        W = np.zeros((len(v), len(segs))); W[:, index[own[piece["name"]]]] = 1
    else:
        D = np.stack([t.query(v)[0] for t in trees], axis=1)
        D -= D.min(axis=1, keepdims=True)
        W = np.exp(-(D / SIGMA) ** 2); W /= W.sum(axis=1, keepdims=True)
    piece["pos"] = sum(W[:, k:k + 1] * (v @ T[:3, :3].T + T[:3, 3]) for k, (_, T, _) in enumerate(segs))
write_raw(f"{work}/aligned.bin", raw)
print("aligned", len(raw), "pieces")
