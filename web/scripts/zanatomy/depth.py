# depth.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# How deep each muscle lies, by what covers it: from points on the muscle, a straight line to the nearest skin, and
# how many other muscles that line crosses, for 30 points of each muscle (make_anatomy.py turns them into a
# depth). Only nearby triangles are tested.
#
#   python depth.py <work dir> <body.kbody>      (reads keys.json, writes cover.json)

import json, sys
import numpy as np
from scipy.spatial import cKDTree
from meshes import read_kbody

work, kbody = sys.argv[1], sys.argv[2]
body = read_kbody(kbody); keys = json.load(open(f"{work}/keys.json"))
fascia = {v["node"] for v in keys.values() if v["fascia"]}
muscles = [n for n in body if n.startswith("muscle:") and n not in fascia]
rng = np.random.default_rng(1)

# The skin, densely: its vertices and random points on its triangles.
skin = []
for n, (p, t) in body.items():
    if not n.startswith("skin:"): continue
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    for _ in range(6):
        u, v = rng.random((2, len(t), 1)); flip = (u + v) > 1; u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
        skin.append(a + u * (b - a) + v * (c - a))
    skin.append(p)
skin = np.concatenate(skin); skin_tree = cKDTree(skin)

# Every muscle triangle, with its owner.
A, B, C, owner = [], [], [], []
for i, n in enumerate(muscles):
    p, t = body[n]; A.append(p[t[:, 0]]); B.append(p[t[:, 1]]); C.append(p[t[:, 2]]); owner.append(np.full(len(t), i))
A, B, C, owner = map(np.concatenate, (A, B, C, owner))
centers = (A + B + C) / 3; reach = np.max(np.linalg.norm(np.stack([A, B, C]) - centers, axis=2))
tri_tree = cKDTree(centers)

def crossed(o, d, length, me):
    """Muscles (other than `me`) the segment from o, direction d, length crosses (Möller–Trumbore)."""
    mid = o + d * length / 2
    idx = np.array(tri_tree.query_ball_point(mid, length / 2 + reach))
    if len(idx) == 0: return set()
    idx = idx[owner[idx] != me]
    if len(idx) == 0: return set()
    a, e1, e2 = A[idx], B[idx] - A[idx], C[idx] - A[idx]
    h = np.cross(d, e2); det = np.einsum("ij,ij->i", e1, h)
    ok = np.abs(det) > 1e-12; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = o - a; u = np.einsum("ij,ij->i", s, h) * inv
    q = np.cross(s, e1); v = (q @ d) * inv; t = np.einsum("ij,ij->i", e2, q) * inv
    hit = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-4) & (t < length)
    return set(owner[idx[hit]].tolist())

cover = {}
for i, n in enumerate(muscles):
    p = body[n][0]; pts = p[rng.choice(len(p), min(30, len(p)), replace=False)]
    _, j = skin_tree.query(pts)
    counts = []
    for o, target in zip(pts, skin[j]):
        d = target - o; L = np.linalg.norm(d)
        counts.append(0 if L < 1e-6 else len(crossed(o, d / L, L, i)))
    cover[n] = counts
json.dump(cover, open(f"{work}/cover.json", "w"))
print(len(cover), "muscles")
