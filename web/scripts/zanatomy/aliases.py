# aliases.py
# kinesia-web
#
# Created by Deiby Mejia Ruiz on 20/12/26.
#
# Shorter keys for the series of the full body (rib5, t5, discC4C5…), and the old pain-map keys (BodyParts3D body,
# until 20/12/26) → the Z-Anatomy piece that takes their place. Saved marks keep their old node: the apps and the
# web read it through this table. Sides carry over.

import re

ORD = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"]

def rename(layer, key):
    m = re.fullmatch(r"(\w+?)Rib", key)
    if layer == "bone" and m and m.group(1) in ORD: return f"rib{ORD.index(m.group(1)) + 1}"
    m = re.fullmatch(r"costalCartilageOf(\w+?)Rib", key)
    if m: return f"costalCartilage{ORD.index(m.group(1).lower()) + 1}"
    m = re.fullmatch(r"vertebra([CTL]\d+)", key)
    if m: return m.group(1).lower()
    if key == "atlasC1": return "c1"
    if key == "axisC2": return "c2"
    m = re.fullmatch(r"intervertebralDisc(\w+)", key)
    if m: return "disc" + m.group(1)
    if key == "hip": return "hipBone"
    return key

MUSCLE = dict(
    achillesTendon="calcanealTendon", biceps="longHeadOfBicepsBrachii", bicepsFemoris="longHeadOfBicepsFemoris",
    deepHipRotators="obturatorInternus", deepNeckFlexors="longusColli", deltoidAnterior="clavicularPartOfDeltoid",
    deltoidMiddle="acromialPartOfDeltoid", deltoidPosterior="scapularSpinalPartOfDeltoid",
    extensorCarpiRadialis="extensorCarpiRadialisLongus", extensorCarpiUlnaris="humeralHeadOfExtensorCarpiUlnaris",
    externalOblique="externalAbdominalOblique", fibularis="fibularisLongus", fingerFlexors="flexorDigitorumProfundus",
    flexorCarpiUlnaris="humeralHeadOfFlexorCarpiUlnaris", footDorsal="extensorDigitorumBrevis", footPlantar="flexorDigitorumBrevis",
    gastrocnemiusLateral="lateralHeadOfGastrocnemius", gastrocnemiusMedial="medialHeadOfGastrocnemius",
    handInterossei="dorsalInterosseiMusclesOfHand", hypothenar="abductorDigitiMinimiOfHand", iliocostalis="iliocostalisLumborum",
    infrahyoid="sternohyoid", intercostals="externalIntercostal", internalOblique="internalAbdominalOblique",
    longissimus="longissimusThoracis", multifidus="multifidusLumborum", pectoralisMajor="sternocostalHeadOfPectoralisMajor",
    pelvicFloor="pubococcygeus", pronatorTeres="superficialHeadOfPronatorTeres", psoas="psoasMajor", rhomboids="rhomboidMajor",
    rotators="rotatores", scalenes="scalenusAnterior", semispinalis="semispinalisColli", serratusPosterior="serratusPosteriorInferior",
    spinalis="spinalisThoracis", splenius="spleniusCapitis", suboccipitals="rectusPosteriorMajorCapitis", suprahyoid="mylohyoid",
    thenar="abductorPollicisBrevis", thumbExtensors="extensorPollicisLongus", trapeziusLower="ascendingPartOfTrapezius",
    trapeziusMiddle="transversePartOfTrapezius", trapeziusUpper="descendingPartOfTrapezius", triceps="lateralHeadOfTricepsBrachii",
)
BONE = dict(skull="bone:frontal", sternum="bone:bodyOfSternum", carpus="bone:capitate", metacarpals="bone:thirdMetacarpal",
            fingers="bone:proximalPhalanxOfThirdFingerOfHand", tarsus="bone:navicular", metatarsals="bone:secondMetatarsal",
            toes="bone:proximalPhalanxOfFirstFingerOfFoot")
NEXT = {"C7": "T1", "T12": "L1", "L5": "S1"}

def aliases():
    """Old `<layer>:<key>` → new `<layer>:<key>`, only where they differ."""
    a = {f"muscle:{k}": f"muscle:{v}" for k, v in MUSCLE.items()}
    a.update({f"bone:{k}": v for k, v in BONE.items()})
    for r, n in (("C", 7), ("T", 12), ("L", 5)):
        for i in range(2 if r == "C" else 1, n + 1):
            upper = f"{r}{i}"; lower = NEXT.get(upper, f"{r}{i + 1}")
            a[f"bone:disc{upper}"] = f"joint:disc{upper}{lower}"
    return a
