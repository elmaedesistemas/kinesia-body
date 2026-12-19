#
# facefit_common.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 19/12/26.
#
# Shared by build-face.py: reads head.bin, places body coordinates on the head, smooth normals.
#

import gzip, json, struct
import numpy as np

def read_head(path):
    raw = gzip.open(path).read()
    n, = struct.unpack_from("<I", raw, 0)
    h = json.loads(raw[4:4+n]); at = 4 + n
    def take(dtype, count):
        nonlocal at
        a = np.frombuffer(raw, dtype=dtype, count=count, offset=at); at += count * 2; return a
    rest = take("<i2", h["points"] * 3).astype(np.float64).reshape(-1, 3) / h["unit"]
    tris = take("<u2", h["triangles"]).astype(np.int64).reshape(-1, 3)
    idx = take("<u2", h["moved"]).astype(np.int64)
    by = take("<i2", h["moved"] * 3).astype(np.float64).reshape(-1, 3) / h["unit"]
    return h, rest, tris, idx, by

def head_matrix():
    # The web's HEAD: inverse(T · Rx(0.0537) · S) · 100 (meters of the body → cm of the head).
    a = 0.0537
    R = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    S = np.diag([0.9341, 1.0121, 1.0331]); T = np.array([0, 149.4428, 7.2206])
    Minv = np.linalg.inv(R @ S)
    return lambda p: (np.asarray(p) * 100 - T) @ Minv.T

def vertex_normals(v, t):
    n = np.zeros_like(v)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], fn)
    l = np.linalg.norm(n, axis=1, keepdims=True); l[l == 0] = 1
    return n / l
