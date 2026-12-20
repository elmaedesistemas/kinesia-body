#
# face_pieces.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# What each Z-Anatomy piece of the head is in face.kface and faceAnatomy.json: its key, its layer, the nerve that
# moves it and how much it follows the skin in the movements. Shared by build-face.py and make-face-anatomy.py.
#

import re

# Z-Anatomy names these two the wrong way round (see scripts/zanatomy/keys.py).
SWAPPED = {"Ascending part of trapezius muscle": "Descending part of trapezius muscle",
           "Descending part of trapezius muscle": "Ascending part of trapezius muscle"}

# Keys the app already used before 20/12/26: they stay.
KEPT = {"Atlas (C1)": "atlas", "Axis (C2)": "axis", "Hyoid bone": "hyoid", "Bucinator": "buccinator"}


def camel(name, keep_bone=True):
    n = re.sub(r"\s*\(([IVX]+)\)", "", name)
    n = re.sub(r"[()'*]", "", n).replace("-", " ").replace(".", " ")
    n = re.sub(r"\b(muscles?)$" if keep_bone else r"\b(muscles?|bone)$", "", n.strip()).strip()
    words = [w for w in re.split(r"[\s,_]+", n) if w]
    return words[0].lower() + "".join(w[:1].upper() + w[1:] for w in words[1:])


def real_name(name):
    return SWAPPED.get(name, name)


def key_of(name, system):
    """The piece's key. Bones keep "Bone" (frontalBone) so they never meet a nerve's key (temporal)."""
    name = real_name(name)
    if name in KEPT: return KEPT[name]
    m = re.fullmatch(r"Vertebra (C\d)", name)
    if m: return m.group(1).lower()
    m = re.fullmatch(r"(?:Intervertebral disc|Nucleus pulposus) (C\d)-(C\d)", name)
    if m: return ("disc" if name.startswith("Inter") else "nucleusPulposus") + m.group(1) + m.group(2)
    return camel(name)


def layer_of(system):
    return {"1": "bone", "3": "bone", "4": "muscle", "7": "nerve"}[system]


# The branch or nerve that moves each muscle. The face's own muscles keep the branches the app already showed.
FACIAL = {
    "frontalis": "temporal", "temporoparietalis": "temporal", "corrugatorSupercilii": "temporal", "procerus": "temporal",
    "orbitalPartOfOrbicularisOculi": "zygomatic", "palpebralPartOfOrbicularisOculi": "zygomatic",
    "zygomaticusMajor": "zygomatic", "zygomaticusMinor": "buccal", "nasalis": "buccal", "depressorSeptiNasi": "buccal",
    "levatorLabiiSuperioris": "buccal", "levatorNasolabialis": "buccal", "levatorAnguliOris": "buccal", "risorius": "buccal",
    "orbicularisOris": "buccal", "buccinator": "buccal", "depressorAnguliOris": "marginal",
    "depressorLabiiInferioris": "marginal", "mentalis": "marginal", "platysma": "cervical",
    "occipitalis": "facialTrunk", "posteriorBellyOfDigastric": "facialTrunk", "stylohyoid": "facialTrunk",
}
OTHER = {
    "superficialPartOfMasseter": "anteriorDivisionOfMandibularNerve", "deepPartOfMasseter": "anteriorDivisionOfMandibularNerve",
    "temporalis": "anteriorDivisionOfMandibularNerve", "superiorHeadOfLateralPterygoid": "anteriorDivisionOfMandibularNerve",
    "inferiorHeadOfLateralPterygoid": "anteriorDivisionOfMandibularNerve", "medialPterygoid": "trigeminal",
    "anteriorBellyOfDigastric": "nerveToMylohyoid", "mylohyoid": "nerveToMylohyoid",
    "levatorPalpebraeSuperioris": "oculomotorNerve", "superiorRectus": "oculomotorNerve", "inferiorRectus": "oculomotorNerve",
    "medialRectus": "oculomotorNerve", "inferiorOblique": "oculomotorNerve", "superiorOblique": "trochlearNerve",
    "lateralRectus": "abducensNerve",
    "genioglossus": "hypoglossalNerve", "hyoglossus": "hypoglossalNerve", "geniohyoid": "hypoglossalNerve",
    "thyrohyoid": "hypoglossalNerve",
    "stylopharyngeus": "glossopharyngealNerve",
    "sternocleidomastoid": "accessoryNerve", "descendingPartOfTrapezius": "accessoryNerve",
}
LARYNX_PHARYNX = re.compile(r"Constrictor|palatopharyngeus|Arytenoid|arytenoid|thyroArytenoid|cricoArytenoid", re.I)


def nerve_of(key, name):
    if key in FACIAL: return FACIAL[key]
    if key in OTHER: return OTHER[key]
    if LARYNX_PHARYNX.search(name) or LARYNX_PHARYNX.search(key): return "vagusNerve"
    return None


# Under the skin but close to it: they shift a little with the face.
SHALLOW = {"superficialPartOfMasseter": 0.25, "deepPartOfMasseter": 0.2, "temporalis": 0.2, "sternocleidomastoid": 0.3}


def follow_of(key):
    """How much a piece moves with the skin in the movements: the face's own muscles and the branches and twigs under
    them fully, the masseter, temporalis and sternocleidomastoid a little, anything deeper not at all (no data)."""
    if key in FACIAL and key not in ("posteriorBellyOfDigastric", "stylohyoid"): return 1.0
    if key in ("facialTrunk", "temporal", "zygomatic", "buccal", "marginal", "cervical", "supraorbital", "infraorbital", "mental"):
        return 1.0
    return SHALLOW.get(key, 0.0)


# --- nerves: the facial nerve and the first two branches of the trigeminal are cut where the app names them.
def facial_branch(end):
    x, y, zz = abs(end[0]), end[1], end[2]
    if zz < 3.2 and y > -1.5: return "facialTrunk"
    if y > 3.5: return "temporal"
    if y > 0.5: return "zygomatic"
    if y > -4: return "buccal"
    return "marginal" if zz > 5 else "cervical"


def label_points(nerve, j, line):
    """For each point of a nerve's curve (head coordinates, cm), the piece it belongs to."""
    if nerve == "Facial nerve (VII)":
        b = facial_branch(line[-1])
        return ["facialTrunk" if (q[2] < 3.2 and q[1] > -1.5) else b for q in line]
    if nerve == "Ophthalmic nerve":
        return ["supraorbital" if (j > 0 or q[2] > 8.8) else "ophthalmicNerve" for q in line]
    if nerve == "Maxillary nerve":
        return ["infraorbital" if (j > 0 or q[2] > 8.0) else "maxillaryNerve" for q in line]
    if nerve == "Mental nerve": return ["mental"] * len(line)
    if nerve == "Trigeminal nerve (V)": return ["trigeminal"] * len(line)
    return [camel(nerve)] * len(line)


# Labels → the Z-Anatomy nerve whose name and action they borrow (make-face-anatomy.py).
NERVE_SOURCE = {"ophthalmicNerve": "Ophthalmic nerve", "maxillaryNerve": "Maxillary nerve"}
# Thick enough to tell apart on a phone: real nerves are 1–3 mm, these are drawn a little wider.
RADIUS = {"facialTrunk": 0.22, "trigeminal": 0.2, "temporal": 0.13, "zygomatic": 0.13, "buccal": 0.13, "marginal": 0.13,
          "cervical": 0.13, "opticNerve": 0.2, "vagusNerve": 0.16, "hypoglossalNerve": 0.14, "accessoryNerve": 0.14}
