#
# build-face.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 19/12/26.
#
# Builds face.kface: the ICT-FaceKit head and its movements, the brows, and the Z-Anatomy pieces tied
# to the skin so they move with each movement. Runs with Blender's Python (numpy, mathutils).
#
# The native 3D face (iOS face.kface), in three steps:
#   1. node scripts/face/dump-hair.mjs . /tmp/hair.json  (the web's brows and lashes, with how they move)
#   2. Blender -b --disable-autoexec --factory-startup Z-Anatomy/Startup.blend --python scripts/face/zanatomy-face.py --
#        <body.kbody> <body fit .A.npy from zanatomy-muscles.py> /tmp/zface   (Z-Anatomy's face muscles, nerves and bones, aligned to our skull)
#   3. Blender -b --factory-startup --python-expr "import sys; sys.argv=['x', 'scripts/face', 'public/anatomy/head.bin',
#        '/tmp/zface.json', '/tmp/hair.json', 'face.kface']; exec(open('scripts/face/build-face.py').read())"
# Z-Anatomy is CC BY-SA 4.0 (versions before 2027): the result is shared in the public kinesia-body repo.
#

import sys, json, struct
sys.path.insert(0, sys.argv[1])
import numpy as np
from mathutils.kdtree import KDTree
from facefit_common import read_head, head_matrix, vertex_normals

HEAD_BIN, ZFACE, HAIR, OUT = sys.argv[2:6]
h, rest, tris, move_idx, move_by = read_head(HEAD_BIN)
H = head_matrix()
z = json.load(open(ZFACE))
hair = json.load(open(HAIR))
UNIT = 1000

# --- the skin and how it moves
s0, sc = h["parts"]["skin"]
skin_t = tris[s0 // 3:(s0 + sc) // 3]
normals = vertex_normals(rest, skin_t)
good = []
for i in np.unique(skin_t):
    p = rest[i]
    ear = abs(p[0]) > 7.35 and -2.4 < p[1] < 4.8 and -3 < p[2] < 2.2
    out = p - np.array([0, min(6, p[1]), -2 if p[1] < -7 else 0])
    if ear or np.dot(normals[i], out / np.linalg.norm(out)) < 0.12: continue
    good.append(i)
tree = KDTree(len(good))
for i in good: tree.insert(rest[i], int(i))
tree.balance()

MOVES = []
for m in h["moves"]:
    d = np.zeros_like(rest)
    a, n = m["start"], m["count"]
    d[move_idx[a:a + n]] = move_by[a:a + n]
    MOVES.append((m["id"], m["side"], d))

def depth_of(p):
    _, i, _ = tree.find(p)
    return float(np.dot(p - rest[i], normals[i])), i

def tuck(points, under=0.12):
    """Keeps every point at least `under` cm below the skin."""
    for k, p in enumerate(points):
        d, i = depth_of(p)
        if d > -under: points[k] = p - normals[i] * (d + under)

def bind(points, follow):
    """For each point, the skin points it follows, how much, and how much it moves at all (deep things move less)."""
    ids = np.zeros((len(points), 4), dtype=np.int64); ws = np.zeros((len(points), 4))
    for k, p in enumerate(points):
        near = tree.find_n(p, 10)
        below = [(c, i, d) for c, i, d in near if np.dot(p - rest[i], normals[i]) < 0.15] or near
        below = below[:4]
        w = np.array([1 / (d + 0.05) ** 2 for _, _, d in below]); w /= w.sum()
        depth = -np.dot(p - rest[below[0][1]], normals[below[0][1]])
        w *= follow * float(np.clip((2.4 - depth) / 1.4, 0, 1))
        for j, (_, i, _) in enumerate(below): ids[k, j] = i; ws[k, j] = w[j]
    return ids, ws

def moves_of(ids, ws):
    out = []
    for movement, side, d in MOVES:
        by = (d[ids] * ws[..., None]).sum(1)
        keep = np.nonzero(np.linalg.norm(by, axis=1) >= 0.004)[0]
        out.append((movement, side, keep, by[keep]))
    return out

def crop(points, faces, low):
    faces = [f for f in faces if all(points[i][1] > low for i in f)]
    used = sorted({i for f in faces for i in f}); at = {o: n for n, o in enumerate(used)}
    return points[used], [[at[i] for i in f] for f in faces]

groups = []
def add(gid, layer, side, points, faces, moves=(), **extra):
    groups.append(dict(id=gid, layer=layer, side=side, points=np.asarray(points, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64).reshape(-1, 3), moves=list(moves), extra=extra))

# --- the head itself
parts = {k: [v[0] // 3, v[1] // 3] for k, v in h["parts"].items()}
head_moves = []
for m in h["moves"]:
    a, n = m["start"], m["count"]
    head_moves.append((m["id"], m["side"], move_idx[a:a + n], move_by[a:a + n]))
add("head", "skin", None, rest, tris, head_moves, parts=parts, measured=h["measured"])
hair_rest = np.array(hair["rest"]).reshape(-1, 3)
add("hair", "skin", None, hair_rest, hair["faces"], [(m["id"], m["side"], np.array(m["index"], dtype=np.int64), np.array(m["by"]).reshape(-1, 3)) for m in hair["moves"]])

# --- muscles
FOLLOW = {"masseter": 0.25, "temporalis": 0.2, "sternocleidomastoid": 0.3}
for key, m in sorted(z["muscles"].items()):
    name, side = key.split(":")
    p = H(np.array(m["positions"])); f = m["faces"]
    if name in ("platysma", "sternocleidomastoid"): p, f = crop(p, f, -17.6)
    tuck(p)
    ids, ws = bind(p, FOLLOW.get(name, 1.0))
    add(name, "muscle", side, p, f, moves_of(ids, ws))

# --- bones: pushed under the skin where they would show through, as in the web
for key, m in sorted(z["bones"].items()):
    p = H(np.array(m["positions"]))
    for k, q in enumerate(p):
        if q[1] < -9: continue
        d, i = depth_of(q)
        s = rest[i]
        e = lambda t: float(np.clip(t, 0, 1)) ** 2 * (3 - 2 * float(np.clip(t, 0, 1)))
        temple = e((abs(s[0]) - 5.6) / 1.2) * e((s[1] - 0.5) / 2) * e((10.5 - s[1]) / 3)
        over = d + 0.5 + temple * 0.45
        if over > 0: p[k] = q - normals[i] * over
    add(key, "bone", None, p, m["faces"])

# --- nerves: Z-Anatomy's curves, sorted into the branches the app names, made into tubes
def facial_branch(end):
    x, y, zz = abs(end[0]), end[1], end[2]
    if zz < 3.2 and y > -1.5: return "facialTrunk"
    if y > 3.5: return "temporal"
    if y > 0.5: return "zygomatic"
    if y > -4: return "buccal"
    return "marginal" if zz > 5 else "cervical"

def label_points(nerve, j, line):
    end = line[-1]
    if nerve == "Facial nerve (VII)":
        b = facial_branch(end)
        return ["facialTrunk" if (q[2] < 3.2 and q[1] > -1.5) else b for q in line]
    if nerve == "Ophthalmic nerve":
        return ["supraorbital" if (j > 0 or q[2] > 8.8) else "trigeminal" for q in line]
    if nerve == "Maxillary nerve":
        return ["infraorbital" if (j > 0 or q[2] > 8.0) else "trigeminal" for q in line]
    if nerve == "Mental nerve": return ["mental"] * len(line)
    return ["trigeminal"] * len(line)

# Thick enough to tell apart on a phone: real nerves are 1–3 mm, these are drawn a little wider.
RADIUS = {"facialTrunk": 0.22, "trigeminal": 0.16, "temporal": 0.13, "zygomatic": 0.13, "buccal": 0.13, "marginal": 0.13, "cervical": 0.13}
def tube(line, r, sides=8):
    # Even steps, then a ring around each point, carried along without twisting.
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1); s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] < 0.05: return None, None
    n = max(2, int(s[-1] / 0.12) + 1)
    t = np.linspace(0, s[-1], n)
    pts = np.stack([np.interp(t, s, line[:, k]) for k in range(3)], 1)
    ways = np.gradient(pts, axis=0); ways /= np.linalg.norm(ways, axis=1, keepdims=True)
    up = np.array([0, 1, 0]) if abs(ways[0][1]) < 0.9 else np.array([1, 0, 0])
    side = np.cross(ways[0], up); side /= np.linalg.norm(side)
    verts, faces = [], []
    for k, (p, w) in enumerate(zip(pts, ways)):
        side = side - w * np.dot(side, w); side /= np.linalg.norm(side)
        other = np.cross(w, side)
        thin = r * (1 - 0.35 * k / max(1, n - 1))
        for a in range(sides):
            ang = 2 * np.pi * a / sides
            verts.append(p + thin * (np.cos(ang) * side + np.sin(ang) * other))
        if k:
            for a in range(sides):
                b = (a + 1) % sides; i0 = (k - 1) * sides; i1 = k * sides
                faces += [[i0 + a, i0 + b, i1 + b], [i0 + a, i1 + b, i1 + a]]
    return np.array(verts), faces

pieces = {}
for key, lines in z["nerves"].items():
    nerve, side = key.split(":")
    for j, line in enumerate(lines):
        line = H(np.array(line))
        labels = label_points(nerve, j, line)
        start = 0
        for k in range(1, len(line) + 1):
            if k == len(line) or labels[k] != labels[start]:
                run = line[start:min(k + 1, len(line))]
                lab = labels[start]
                r = RADIUS.get(lab, 0.1) * (1 if len(run) > 20 else 0.75)
                v, f = tube(run, r)
                if v is not None:
                    acc = pieces.setdefault((lab, side), ([], []))
                    off = sum(len(x) for x in acc[0]); acc[0].append(v); acc[1].extend([[a + off for a in t] for t in f])
                start = k
for (lab, side), (vs, fs) in sorted(pieces.items()):
    p = np.concatenate(vs)
    tuck(p, 0.08)
    ids, ws = bind(p, 1.0)
    add(lab, "nerve", side, p, fs, moves_of(ids, ws))

# --- write: "KFC1", u32 header length, JSON header, then each group's arrays, every one on a 4-byte boundary
blob = bytearray()
def put(array):
    blob.extend(array.tobytes())
    while len(blob) % 4: blob.append(0)
header = {"unit": UNIT, "groups": []}
for g in groups:
    q = np.round(g["points"] * UNIT)
    assert np.abs(q).max() < 32767, (g["id"], np.abs(g["points"]).max())
    assert len(g["points"]) < 65536, g["id"]
    put(q.astype("<i2")); put(g["faces"].astype("<u2"))
    moves = []
    for movement, side, index, by in g["moves"]:
        if not len(index): continue
        put(np.asarray(index).astype("<u2")); put(np.round(np.asarray(by) * UNIT).astype("<i2"))
        moves.append({"movement": movement, "side": side, "count": int(len(index))})
    entry = {"id": g["id"], "layer": g["layer"], "points": int(len(g["points"])), "triangles": int(len(g["faces"])), "moves": moves}
    if g["side"]: entry["side"] = g["side"]
    entry.update(g["extra"])
    header["groups"].append(entry)
text = json.dumps(header, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
with open(OUT, "wb") as f:
    f.write(b"KFC1"); f.write(struct.pack("<I", len(text))); f.write(text); f.write(blob)
print("FACE", len(groups), "groups", sum(len(g["points"]) for g in groups), "points", round((8 + len(text) + len(blob)) / 1e6, 2), "MB")
for g in header["groups"]:
    print("G", g["id"], g.get("side", ""), g["layer"], g["points"], g["triangles"], sum(m["count"] for m in g["moves"]))
