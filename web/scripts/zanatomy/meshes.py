# meshes.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Reads the binaries of the body pipeline: the pieces export.py and align.py write, and the apps' body.kbody.

import struct, json
import numpy as np

def read_raw(path):
    d = open(path, "rb").read(); o = 0; out = []
    while o < len(d):
        l, = struct.unpack_from("<I", d, o); o += 4; h = json.loads(d[o:o + l]); o += l
        h["pos"] = np.frombuffer(d, "<f4", h["v"] * 3, o).reshape(-1, 3).astype(np.float64); o += h["v"] * 12
        h["tri"] = np.frombuffer(d, "<u4", h["i"], o).reshape(-1, 3); o += h["i"] * 4
        out.append(h)
    return out

def write_raw(path, pieces):
    with open(path, "wb") as f:
        for p in pieces:
            head = json.dumps({k: p[k] for k in ("name", "system", "curve", "v", "i")}).encode()
            f.write(struct.pack("<I", len(head))); f.write(head)
            f.write(p["pos"].astype("<f4").tobytes()); f.write(p["tri"].astype("<u4").tobytes())

def read_kbody(path):
    """node → (positions in meters, triangles)."""
    d = open(path, "rb").read(); o = 4
    n, = struct.unpack_from("<I", d, o); o += 4; res = {}
    for _ in range(n):
        l, = struct.unpack_from("<H", d, o); o += 2
        name = d[o:o + l].decode(); o += l
        t = np.array(struct.unpack_from("<3f", d, o)); o += 12
        s, = struct.unpack_from("<f", d, o); o += 4
        v, i = struct.unpack_from("<II", d, o); o += 8
        q = np.frombuffer(d, dtype="<i2", count=v * 3, offset=o).reshape(-1, 3) / 32767.0; o += v * 6
        idx = np.frombuffer(d, dtype="<u2", count=i, offset=o).reshape(-1, 3); o += i * 2
        res[name] = (np.maximum(q, -1) * s + t, idx)
    return res
