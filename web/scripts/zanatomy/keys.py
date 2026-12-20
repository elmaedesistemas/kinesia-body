# keys.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Z-Anatomy name → Kinesia node `<layer>:<key>:<side>` (layers bone, joint, muscle, nerve), and which muscle-system
# pieces are fascia, bursae, sheaths or retinacula (shown only when asked for).
#
#   python keys.py <work dir>      (reads aligned.bin, writes keys.json)

import json, re, sys, collections
from meshes import read_raw
from aliases import rename

FASCIA = re.compile(r"\b[Ff]ascia\b|bursa|Bursa|septum|aponeurosis|Aponeurosis|retinaculum|sheath|Linea alba|Inguinal ligament|transverse metac|transverse metat|Trochlea of superior|Common tendinous ring|Tendinous arch|Synovial sheaths|Cruciform part")

def camel(name):
    n = re.sub(r"\(([IVX]+)\)", r"\1", name)
    n = re.sub(r"[()'*]", "", n).replace("-", " ").replace(".", " ")
    n = re.sub(r"\b(muscles?|bone)$", "", n.strip()).strip()
    words = [w for w in re.split(r"[\s,_]+", n) if w]
    return words[0].lower() + "".join(w[:1].upper() + w[1:] for w in words[1:])

# Z-Anatomy names these two the wrong way round: its "ascending part" is the upper fibres (from the skull and neck to
# the clavicle), which anatomy calls descending, and the other way round.
SWAPPED = {"Ascending part of trapezius muscle": "Descending part of trapezius muscle",
           "Descending part of trapezius muscle": "Ascending part of trapezius muscle"}

def node_of(name, system):
    side, base = "center", name
    m = re.search(r"\.([lr])$", name)
    if m: side = "left" if m.group(1) == "l" else "right"; base = name[:-2]
    base = SWAPPED.get(base, base)
    layer = {"1": "bone", "3": "joint", "4": "muscle", "7": "nerve"}[system]
    return f"{layer}:{rename(layer, camel(base))}:{side}", base.strip(), layer == "muscle" and bool(FASCIA.search(base))

if __name__ == "__main__":
    work = sys.argv[1]; out = {}
    for p in read_raw(f"{work}/aligned.bin"):
        if p["system"] not in ("1", "3", "4", "7"): continue
        node, base, fascia = node_of(p["name"], p["system"])
        out[p["name"]] = {"node": node, "en": base, "fascia": fascia, "curve": p["curve"]}
    json.dump(out, open(f"{work}/keys.json", "w"), indent=0)
    nodes = collections.Counter(v["node"] for v in out.values())
    print(len(out), "pieces →", len(nodes), "nodes", collections.Counter(n.split(":")[0] for n in nodes))
    print("shared nodes:", [n for n, c in nodes.items() if c > 1])
