# make_anatomy.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Writes what each piece of the full body is: anatomy.json for the apps (en and es) and src/lib/bodyAnatomy.json for
# the web (es only), from keys.json (Z-Anatomy name → node), names/*.json (names and actions, written by hand), the
# depth of each muscle (names/hand_depth.json for the muscles of the previous body, else cover.json from depth.py)
# and the old keys (aliases.py). The skin zones keep their texts,
# read from the previous anatomy.json.
#
#   python make_anatomy.py <work dir> <previous anatomy.json> <apps anatomy.json> <web bodyAnatomy.json>
#
# Apps: {"pieces": {node: {"en": {name, side?, action?}, "es": {…}, "depth"?}}, "aliases": {old: new}}.
# Web: {"pieces": {node: [name, action | null, depth?]}, "aliases": {…}}. Depth: 0 fascia or bursa, 1 superficial,
# 2 middle, 3 deep (muscles only).

import json, glob, os, sys, collections
import numpy as np
from aliases import aliases, MUSCLE

work, previous, apps_out, web_out = sys.argv[1:5]
here = os.path.dirname(os.path.abspath(__file__))
keys = json.load(open(f"{work}/keys.json"))
cover = json.load(open(f"{work}/cover.json"))
names = {}
for f in sorted(glob.glob(f"{here}/names/*.json")):
    if not f.endswith("hand_depth.json"): names.update(json.load(open(f)))

# Depth of the muscles of the previous body, set by hand (20/12/26): they win over the measure.
HAND = {**{f"muscle:{MUSCLE.get(k, k)}": d for k, d in json.load(open(f"{here}/names/hand_depth.json")).items()}}

def depth(node, fascia):
    """Muscles crossed on the way to the skin, at the 40th percentile of 30 points: 0 → 1, 1 → 2, 2 or more → 3."""
    if fascia: return 0
    base = node.rsplit(":", 1)[0]
    if base in HAND: return HAND[base]
    counts = cover.get(node)
    if not counts: return 1
    c = float(np.percentile(counts, 40))
    return 1 if c < 1 else 2 if c < 2 else 3

SIDE = {"left": ("left side", "lado izquierdo"), "right": ("right side", "lado derecho"), "center": (None, None)}
pieces, web, missing = {}, {}, set()
for z, v in sorted(keys.items(), key=lambda kv: kv[1]["node"]):
    node = v["node"]
    layer, key, side = node.split(":")
    t = names.get(v["en"])
    if not t: missing.add(v["en"]); continue
    en_side, es_side = SIDE[side]
    entry = {"en": {"name": t["name_en"]}, "es": {"name": t["name_es"]}}
    if en_side: entry["en"]["side"], entry["es"]["side"] = en_side, es_side
    if t.get("action_en"): entry["en"]["action"], entry["es"]["action"] = t["action_en"], t["action_es"]
    if layer == "muscle": entry["depth"] = depth(node, v["fascia"])
    pieces[node] = entry
    web[node] = [t["name_es"], t.get("action_es")] + ([entry["depth"]] if layer == "muscle" else [])
if missing: raise SystemExit(f"no names for {sorted(missing)}")

old = json.load(open(previous))
old = old.get("pieces", old)
for node, entry in old.items():
    if node.startswith("skin:"):
        pieces[node] = entry
        web[node] = [entry["es"]["name"], entry["es"].get("action")]

al = aliases()
bases = {":".join(n.split(":")[:2]) for n in pieces}
bad = {o: n for o, n in al.items() if n not in bases}
if bad: raise SystemExit(f"aliases to nothing: {bad}")
json.dump({"pieces": pieces, "aliases": al}, open(apps_out, "w"), ensure_ascii=False, separators=(",", ":"))
json.dump({"pieces": web, "aliases": al}, open(web_out, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(pieces), "pieces", dict(collections.Counter(n.split(":")[0] for n in pieces)),
      "muscle depths", dict(collections.Counter(e.get("depth") for n, e in pieces.items() if n.startswith("muscle:"))))
