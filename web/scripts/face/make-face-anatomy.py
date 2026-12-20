#
# make-face-anatomy.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Writes faceAnatomy.json, what each piece of face.kface is: layer, name and action in en and es (from the full body's
# names, scripts/zanatomy/names), the nerve that moves each muscle, whether a bone-layer piece is a joint or ligament,
# and which pieces work in each movement of the facial test. The branches of the facial nerve and the skin's nerves
# the app names keep the texts they had (with what happens when they fail), read from the previous file.
#
#   python3 scripts/face/make-face-anatomy.py <zface.json> <previous faceAnatomy.json> <faceAnatomy.json>

import json, glob, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from face_pieces import key_of, layer_of, nerve_of, real_name, label_points, NERVE_SOURCE, camel

zface, previous, out = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
names = {}
for f in glob.glob(f"{here}/../zanatomy/names/*.json"):
    if not f.endswith("hand_depth.json"): names.update(json.load(open(f)))
old = json.load(open(previous))["pieces"]

def text(en_name):
    t = names[en_name]
    return ({"name": t["name_en"], "action": t.get("action_en") or ""},
            {"name": t["name_es"], "action": t.get("action_es") or ""})

pieces = {}
for piece in json.load(open(zface))["pieces"]:
    name, system = real_name(piece["name"]), piece["system"]
    if "lines" in piece:
        # Every label the nerve is cut into (the facial nerve into its branches).
        labels = {"facialTrunk", "temporal", "zygomatic", "buccal", "marginal", "cervical"} if name == "Facial nerve (VII)" \
            else {"supraorbital", "ophthalmicNerve"} if name == "Ophthalmic nerve" \
            else {"infraorbital", "maxillaryNerve"} if name == "Maxillary nerve" \
            else {label_points(name, 0, [[0, 0, 0]])[0]}
        for label in labels:
            if label in pieces: continue
            if label in old:
                pieces[label] = old[label]
            else:
                en, es = text(NERVE_SOURCE.get(label, name))
                pieces[label] = {"layer": "nerve", "en": en, "es": es}
        continue
    key = key_of(piece["name"], system)
    if key in pieces: continue
    en, es = text(name)
    entry = {"layer": layer_of(system)}
    if system == "3": entry["joint"] = True
    if system == "4" and (nerve := nerve_of(key, name)): entry["nerve"] = nerve
    entry["en"], entry["es"] = en, es
    pieces[key] = entry

missing = {p["nerve"] for p in pieces.values() if p.get("nerve")} - set(pieces)
if missing: raise SystemExit(f"nerves not in the model: {missing}")

# The muscles that do most of each movement, and the branches that carry its order.
MOVEMENTS = {
    "face.browRaise": (["frontalis"], ["temporal"]),
    "face.browDown": (["corrugatorSupercilii", "procerus"], ["temporal"]),
    "face.eyeClosure": (["orbitalPartOfOrbicularisOculi", "palpebralPartOfOrbicularisOculi"], ["zygomatic", "temporal"]),
    "face.noseWrinkle": (["nasalis", "levatorNasolabialis", "procerus"], ["buccal"]),
    "face.smile": (["zygomaticusMajor", "zygomaticusMinor", "levatorAnguliOris", "risorius"], ["zygomatic", "buccal"]),
    "face.closedSmile": (["zygomaticusMajor", "risorius"], ["zygomatic", "buccal"]),
    "face.upperLipRaise": (["levatorLabiiSuperioris", "levatorNasolabialis", "zygomaticusMinor"], ["buccal"]),
    "face.lowerLipDown": (["depressorLabiiInferioris", "platysma"], ["marginal", "cervical"]),
    "face.pout": (["mentalis", "depressorAnguliOris"], ["marginal"]),
    "face.lipPucker": (["orbicularisOris"], ["buccal", "marginal"]),
    "face.lipPress": (["orbicularisOris"], ["buccal"]),
}
movements = {}
for movement, (muscles, nerves) in MOVEMENTS.items():
    for k in muscles + nerves: assert k in pieces, k
    movements[movement] = {"muscles": muscles, "nerves": nerves}

json.dump({"pieces": pieces, "movements": movements}, open(out, "w"), ensure_ascii=False, indent=1)
from collections import Counter
print(len(pieces), "pieces", Counter(p["layer"] + ("/joint" if p.get("joint") else "") for p in pieces.values()))
