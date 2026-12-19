// build-anatomy.mjs
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 16/12/26.
//
// Builds public/anatomy/body.glb, the 3D body of the pain map, from BodyParts3D 4.0.
// Only needed to rebuild the model; the GLB is committed.
//
//   1. Download isa_BP3D_4.0_obj_99.zip from https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
//   2. npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
//   3. node scripts/build-anatomy.mjs path/to/isa_BP3D_4.0_obj_99.zip public/anatomy/body.glb
//
// Source: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
// Changes made here: parts merged by muscle and side, simplified, skin divided into body zones.
//
// Node names are `<layer>:<key>:<side>`, e.g. `muscle:deltoidMiddle:right`. Names in src/lib/anatomy.ts.

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const [zip, out] = process.argv.slice(2);
if (!zip || !out) throw new Error("usage: build-anatomy.mjs <isa zip> <out.glb>");
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const unzip = (...args) => execFileSync("unzip", args, { maxBuffer: 2 ** 30 }).toString("utf8");

// --- Which parts, and what they are called here ---

/** English name in BodyParts3D, without left / right / "muscle" → key. The rest is left out. */
const MUSCLES = {
  "sternocleidomastoid": "sternocleidomastoid", "digastric": "suprahyoid", "mylohyoid": "suprahyoid",
  "geniohyoid": "suprahyoid", "stylohyoid": "suprahyoid", "omohyoid": "infrahyoid", "sternohyoid": "infrahyoid",
  "sternothyroid": "infrahyoid", "thyrohyoid": "infrahyoid",
  "scalenus anterior": "scalenes", "scalenus medius": "scalenes", "scalenus posterior": "scalenes",
  "longus capitis": "deepNeckFlexors", "rectus capitis anterior": "deepNeckFlexors", "rectus capitis lateralis": "deepNeckFlexors",
  "superior oblique part of longus colli": "deepNeckFlexors", "inferior oblique part of longus colli": "deepNeckFlexors",
  "vertical intermediate part of longus colli": "deepNeckFlexors",
  "rectus capitis posterior major": "suboccipitals", "rectus capitis posterior minor": "suboccipitals",
  "obliquus capitis inferior": "suboccipitals", "obliquus capitis superior": "suboccipitals",
  "splenius capitis": "splenius", "splenius cervicis": "splenius", "levator scapulae": "levatorScapulae",
  "semispinalis capitis": "semispinalis", "semispinalis cervicis": "semispinalis", "semispinalis thoracis": "semispinalis",
  "descending part of trapezius": "trapeziusUpper", "transverse part of trapezius": "trapeziusMiddle",
  "ascending part of trapezius": "trapeziusLower", "rhomboid major": "rhomboids", "rhomboid minor": "rhomboids",
  "iliocostalis cervicis": "iliocostalis", "iliocostalis thoracis": "iliocostalis", "iliocostalis lumborum": "iliocostalis",
  "longissimus capitis": "longissimus", "longissimus cervicis": "longissimus", "longissimus thoracis": "longissimus",
  "spinalis thoracis": "spinalis", "lumbar rotator": "rotators", "cervical rotator": "rotators",
  "serratus posterior superior": "serratusPosterior", "serratus posterior inferior": "serratusPosterior",
  "serratus anterior": "serratusAnterior", "external oblique": "externalOblique",
  "clavicular part of pectoralis major": "pectoralisMajor", "sternocostal part of pectoralis major": "pectoralisMajor",
  "abdominal part of pectoralis major": "pectoralisMajor", "pectoralis minor": "pectoralisMinor", "subclavius": "subclavius",
  "clavicular part of deltoid": "deltoidAnterior", "acromial part of deltoid": "deltoidMiddle", "spinal part of deltoid": "deltoidPosterior",
  "supraspinatus": "supraspinatus", "infraspinatus": "infraspinatus", "teres major": "teresMajor", "teres minor": "teresMinor",
  "subscapularis": "subscapularis", "coracobrachialis": "coracobrachialis", "brachialis": "brachialis",
  "long head of biceps brachii": "biceps", "short head of biceps brachii": "biceps",
  "long head of triceps brachii": "triceps", "lateral head of triceps brachii": "triceps", "medial head of triceps brachii": "triceps",
  "anconeus": "anconeus", "brachioradialis": "brachioradialis", "supinator": "supinator", "pronator quadratus": "pronatorQuadratus",
  "humeral head of pronator teres": "pronatorTeres", "ulnar head of pronator teres": "pronatorTeres",
  "extensor carpi radialis longus": "extensorCarpiRadialis", "extensor carpi radialis brevis": "extensorCarpiRadialis",
  "extensor carpi ulnaris": "extensorCarpiUlnaris", "extensor digitorum": "extensorDigitorum", "extensor digiti minimi": "extensorDigitorum",
  "extensor indicis": "extensorDigitorum", "extensor pollicis longus": "thumbExtensors", "extensor pollicis brevis": "thumbExtensors",
  "abductor pollicis longus": "thumbExtensors", "flexor carpi radialis": "flexorCarpiRadialis",
  "humeral head of flexor carpi ulnaris": "flexorCarpiUlnaris", "ulnar head of flexor carpi ulnaris": "flexorCarpiUlnaris",
  "palmaris longus": "palmarisLongus", "flexor digitorum superficialis": "fingerFlexors", "flexor digitorum profundus": "fingerFlexors",
  "flexor pollicis longus": "flexorPollicisLongus",
  "abductor pollicis brevis": "thenar", "opponens pollicis": "thenar", "flexor pollicis brevis": "thenar",
  "superficial head of flexor pollicis brevis": "thenar", "oblique head of adductor pollicis": "thenar",
  "transverse head of adductor pollicis": "thenar", "abductor digiti minimi of hand": "hypothenar",
  "flexor digiti minimi brevis of hand": "hypothenar", "opponens digiti minimi of hand": "hypothenar",
  "set of dorsal interossei of hand": "handInterossei", "set of palmar interossei of hand": "handInterossei",
  "set of lumbricals of hand": "handInterossei",
  "psoas major": "psoas", "iliacus": "iliacus", "gluteus maximus": "gluteusMaximus", "gluteus medius": "gluteusMedius",
  "gluteus minimus": "gluteusMinimus", "tensor fasciae latae": "tensorFasciaeLatae", "iliotibial tract": "iliotibialTract",
  "piriformis": "piriformis", "gemellus superior": "deepHipRotators", "gemellus inferior": "deepHipRotators",
  "obturator internus": "deepHipRotators", "obturator externus": "deepHipRotators", "quadratus femoris": "deepHipRotators",
  "coccygeus": "pelvicFloor", "iliococcygeus": "pelvicFloor", "pubococcygeus": "pelvicFloor", "puborectalis": "pelvicFloor",
  "sartorius": "sartorius", "rectus femoris": "rectusFemoris", "vastus lateralis": "vastusLateralis", "vastus medialis": "vastusMedialis",
  "vastus intermedius": "vastusIntermedius", "gracilis": "gracilis", "pectineus": "pectineus", "adductor longus": "adductorLongus",
  "adductor brevis": "adductorBrevis", "adductor magnus": "adductorMagnus", "adductor minimus": "adductorMagnus",
  "long head of biceps femoris": "bicepsFemoris", "short head of biceps femoris": "bicepsFemoris",
  "semitendinosus": "semitendinosus", "semimembranosus": "semimembranosus",
  "lateral head of gastrocnemius": "gastrocnemiusLateral", "medial head of gastrocnemius": "gastrocnemiusMedial",
  "soleus": "soleus", "plantaris": "plantaris", "popliteus": "popliteus", "calcaneal tendon": "achillesTendon",
  "tibialis anterior": "tibialisAnterior", "tibialis posterior": "tibialisPosterior",
  "extensor digitorum longus": "extensorDigitorumLongus", "fibularis tertius": "extensorDigitorumLongus",
  "extensor hallucis longus": "extensorHallucisLongus", "extensor hallucis brevis": "footDorsal",
  "fibularis longus": "fibularis", "fibularis brevis": "fibularis",
  "flexor digitorum longus": "flexorDigitorumLongus", "flexor hallucis longus": "flexorHallucisLongus",
  "abductor hallucis": "footPlantar", "flexor digitorum brevis": "footPlantar", "flexor accessorius": "footPlantar",
  "abductor digiti minimi of foot": "footPlantar", "flexor digiti minimi brevis of foot": "footPlantar",
  "opponens digiti minimi of foot": "footPlantar", "lateral head of flexor hallucis brevis": "footPlantar",
  "medial head of flexor hallucis brevis": "footPlantar", "oblique head of adductor hallucis": "footPlantar",
  "transverse head of adductor hallucis": "footPlantar", "long plantar ligament": "footPlantar",
  ...Object.fromEntries(["first", "second", "third", "fourth"].flatMap((n) => [
    [`${n} lumbrical of foot`, "footPlantar"], [`${n} plantar interosseous of foot`, "footPlantar"],
  ])),
};

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
const SKULL = ["ethmoid", "frontal bone", "inferior nasal concha", "lacrimal bone", "maxilla", "nasal bone", "occipital bone",
  "palatine bone", "parietal bone", "sphenoid bone", "temporal bone", "vomer", "zygomatic bone"];

function boneKey(n) {
  if (SKULL.includes(n)) return "skull";
  if (n === "atlas") return "c1";
  if (n === "axis") return "c2";
  let m = n.match(/^(\w+) (cervical|thoracic|lumbar) vertebra$/);
  if (m) return m[2][0] + (ORDINALS.indexOf(m[1]) + 1);
  // The disk is named after the vertebra above it.
  if (n === "intervertebral disk") return "discT12";
  if (n === "intervertebral disk of axis") return "discC2";
  m = n.match(/^intervertebral disk of (\w+) (cervical|thoracic|lumbar) vertebra$/);
  if (m) return "disc" + m[2][0].toUpperCase() + (ORDINALS.indexOf(m[1]) + 1);
  m = n.match(/^(\w+) (rib|costal cartilage)$/);
  if (m) return "rib" + (ORDINALS.indexOf(m[1]) + 1);
  if (["manubrium", "body of sternum", "xiphoid process"].includes(n)) return "sternum";
  if (/metacarpal/.test(n)) return "metacarpals";
  if (/metatarsal/.test(n)) return "metatarsals";
  if (/phalanx/.test(n)) return /toe/.test(n) ? "toes" : "fingers";
  if (["capitate", "hamate", "lunate", "pisiform", "scaphoid", "trapezium", "trapezoid", "triquetral"].includes(n)) return "carpus";
  if (/cuneiform bone|cuboid|navicular/.test(n)) return "tarsus";
  if (/sesamoid/.test(n)) return "metatarsals";
  return { mandible: "mandible", sacrum: "sacrum", "hip bone": "hipBone", clavicle: "clavicle", scapula: "scapula", humerus: "humerus",
    radius: "radius", ulna: "ulna", femur: "femur", patella: "patella", tibia: "tibia", fibula: "fibula", talus: "talus",
    calcaneus: "calcaneus" }[n];
}

// --- Reading ---

/** One OBJ, in meters, y up, the patient looking at +z. Vertices are already shared between faces. */
function readObj(text) {
  const positions = [];
  const indices = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("v ")) {
      const [, x, y, z] = line.split(/\s+/).map(Number);
      positions.push(x / 1000, z / 1000, -y / 1000);
    } else if (line.startsWith("f ")) {
      const f = line.trim().split(/\s+/).slice(1).map((v) => parseInt(v, 10) - 1);
      for (let i = 2; i < f.length; i++) indices.push(f[0], f[i - 1], f[i]);
    }
  }
  return { positions, indices };
}

const parts = new Map();
const dir = "isa_BP3D_4.0_obj_99";
const files = unzip("-Z1", zip).split("\n").filter((f) => f.endsWith(".obj"));
const used = new Set();
for (const file of files) {
  const id = file.split("/").pop().slice(0, -4);
  const n = Number(id.slice(2, 6));
  const isSkin = id === "FJ2810";
  // Muscles and bones live in these ranges; the rest are vessels, nerves and organs.
  if (!isSkin && !(n >= 1379 && n <= 1602) && !(n >= 3130 && n <= 3400)) continue;
  const text = unzip("-p", zip, `${dir}/${id}.obj`);
  const raw = (text.match(/English name : (.*)/)?.[1] ?? "").trim().toLowerCase();
  const name = raw.replace(/\b(left|right)\b/g, "").replace(/ muscle$/, "").replace(/\s+/g, " ").trim();
  const layer = isSkin ? "skin" : MUSCLES[name] ? "muscle" : boneKey(name) ? "bone" : null;
  if (!layer) continue;
  used.add(name);
  const mesh = readObj(text);
  const key = isSkin ? "skin" : (MUSCLES[name] ?? boneKey(name));
  const centered = layer === "bone" && /^(c|t|l|disc[CTL])\d+$|^(skull|mandible|sacrum|sternum)$/.test(key);
  const side = isSkin || centered ? "center" : /\bleft\b/.test(raw) || (!/\bright\b/.test(raw) && mesh.positions[0] > 0) ? "left" : "right";
  const node = `${layer}:${key}:${side}`;
  const into = parts.get(node) ?? { positions: [], indices: [] };
  const base = into.positions.length / 3;
  for (const p of mesh.positions) into.positions.push(p);
  for (const i of mesh.indices) into.indices.push(i + base);
  parts.set(node, into);
}
for (const n of Object.keys(MUSCLES)) if (!used.has(n)) console.warn("not in the zip:", n);

// --- Simplifying ---

function weld({ positions, indices }) {
  const seen = new Map();
  const remap = [];
  const p = [];
  for (let i = 0; i < positions.length; i += 3) {
    const k = `${positions[i].toFixed(5)},${positions[i + 1].toFixed(5)},${positions[i + 2].toFixed(5)}`;
    if (!seen.has(k)) { seen.set(k, p.length / 3); p.push(positions[i], positions[i + 1], positions[i + 2]); }
    remap.push(seen.get(k));
  }
  return { positions: new Float32Array(p), indices: new Uint32Array(indices.map((i) => remap[i])) };
}

function simplify(mesh, error) {
  const { positions, indices } = weld(mesh);
  const [kept] = MeshoptSimplifier.simplify(indices, positions, 3, 3 * 40, error, ["ErrorAbsolute", "Prune"]);
  const [remap, count] = MeshoptSimplifier.compactMesh(kept);
  const p = new Float32Array(count * 3);
  remap.forEach((to, from) => { if (to !== 0xffffffff) p.set(positions.subarray(from * 3, from * 3 + 3), to * 3); });
  return { positions: p, indices: kept };
}

const ERROR = { muscle: 0.0006, bone: 0.0008, skin: 0.0007 };
const meshes = new Map([...parts].map(([node, mesh]) => [node, simplify(mesh, ERROR[node.split(":")[0]])]));

// --- Skin zones, from the nearest bone ---

function bounds(node) {
  const { positions: p } = meshes.get(node);
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < p.length; i += 3) { low = Math.min(low, p[i]); high = Math.max(high, p[i]); }
  return { low, high };
}
const bones = [...meshes].filter(([n]) => n.startsWith("bone:")).map(([n, m]) => ({ key: n.split(":")[1], node: n, p: m.positions, ...bounds(n) }));
const bottom = (key, side = "right") => bounds(`bone:${key}:${side}`).low;
const top = (key, side = "right") => bounds(`bone:${key}:${side}`).high;
const xiphoid = bottom("sternum", "center");
const lumbarTop = top("l1", "center");
const crest = top("hipBone");
const TRUNK_MIDDLE = 0.1; // depth (z) between front and back of the trunk

function zone(x, y, z) {
  let best = Infinity, bone = bones[0], bz = 0;
  for (const b of bones) {
    for (let i = 0; i < b.p.length; i += 3) {
      const d = (b.p[i] - x) ** 2 + (b.p[i + 1] - y) ** 2 + (b.p[i + 2] - z) ** 2;
      if (d < best) { best = d; bone = b; bz = b.p[i + 2]; }
    }
  }
  const t = (y - bone.low) / (bone.high - bone.low);
  const front = z > TRUNK_MIDDLE;
  const ahead = z > bz;
  const trunk = () => (front ? (y > xiphoid ? "chest" : "abdomen") : y > lumbarTop ? "upperBack" : "lowBack");
  const pelvis = () => {
    if (y > crest) return front ? "abdomen" : "lowBack";
    if (!front) return Math.abs(x) < 0.04 && y > bottom("sacrum", "center") + 0.03 ? "sacrum" : z < 0.065 ? "buttock" : "hip";
    if (Math.abs(x) > 0.125) return "hip";
    return y > top("femur") + 0.02 ? "abdomen" : "groin";
  };
  const k = bone.key;
  if (k === "skull") return z > 0.1 && y < 1.5 + (top("skull", "center") - 1.6) ? "face" : "head";
  if (k === "mandible") return "face";
  if (/^(c|discC)\d/.test(k)) return z > 0.075 ? "neckFront" : "neckBack";
  if (/^(l|discL)\d/.test(k)) return front ? "abdomen" : "lowBack";
  if (/^(t|discT|rib)\d/.test(k) || k === "sternum") return trunk();
  if (k === "clavicle") return Math.abs(x) > 0.12 ? "shoulder" : front ? "chest" : "neckBack";
  if (k === "scapula") return front || Math.abs(x) > 0.15 ? "shoulder" : "scapula";
  if (k === "humerus") return t > 0.82 ? "shoulder" : t < 0.1 ? "elbow" : ahead ? "armFront" : "armBack";
  if (k === "radius" || k === "ulna") return t > 0.88 ? "elbow" : t < 0.1 ? "wrist" : ahead ? "forearmFront" : "forearmBack";
  if (k === "carpus") return "wrist";
  if (k === "metacarpals" || k === "fingers") return "hand";
  if (k === "sacrum" || k === "hipBone") return pelvis();
  if (k === "femur") return t > 0.84 ? pelvis() : t < 0.11 ? (ahead ? "kneeFront" : "kneeBack") : ahead ? "thighFront" : "thighBack";
  if (k === "patella") return "kneeFront";
  if (k === "tibia" || k === "fibula") return t > 0.88 ? (ahead ? "kneeFront" : "kneeBack") : t < 0.09 ? "ankle" : ahead ? "shin" : "calf";
  if (k === "talus") return "ankle";
  if (k === "calcaneus") return "heel";
  return "foot";
}

const skin = meshes.get("skin:skin:center");
meshes.delete("skin:skin:center");
{
  const { positions: p, indices } = skin;
  const normals = new Float32Array(p.length);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const j of [a, b, c]) for (let k = 0; k < 3; k++) normals[j + k] += n[k];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    for (let k = 0; k < 3; k++) normals[i + k] /= l;
  }
  const CENTER = new Set(["head", "face", "neckFront", "neckBack", "sacrum"]);
  const groups = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const at = (k) => (p[indices[i] * 3 + k] + p[indices[i + 1] * 3 + k] + p[indices[i + 2] * 3 + k]) / 3;
    const x = at(0);
    const key = zone(x, at(1), at(2));
    const node = `skin:${key}:${CENTER.has(key) ? "center" : x > 0 ? "left" : "right"}`;
    if (!groups.has(node)) groups.set(node, []);
    groups.get(node).push(indices[i], indices[i + 1], indices[i + 2]);
  }
  for (const [node, tris] of groups) {
    const map = new Map();
    const pos = [], nor = [];
    const idx = tris.map((i) => {
      if (!map.has(i)) { map.set(i, map.size); pos.push(...p.subarray(i * 3, i * 3 + 3)); nor.push(...normals.subarray(i * 3, i * 3 + 3)); }
      return map.get(i);
    });
    meshes.set(node, { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx) });
  }
}

// --- Writing ---

const doc = new Document();
doc.getRoot().getAsset().copyright = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. Modified: merged, simplified, skin divided into zones.";
const buffer = doc.createBuffer();
const scene = doc.createScene("body");
const triangles = {};
for (const [node, { positions, normals, indices }] of [...meshes].sort(([a], [b]) => a.localeCompare(b))) {
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(positions).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(indices).setBuffer(buffer));
  if (normals) prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buffer));
  scene.addChild(doc.createNode(node).setMesh(doc.createMesh(node).addPrimitive(prim)));
  const layer = node.split(":")[0];
  triangles[layer] = (triangles[layer] ?? 0) + indices.length / 3;
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "high" }));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const glb = await io.writeBinary(doc);
writeFileSync(out, glb);
console.log("triangles", triangles, "nodes", meshes.size, "size", (glb.length / 1e6).toFixed(2), "MB");
console.log([...new Set([...meshes.keys()].map((n) => n.split(":").slice(0, 2).join(":")))].join(" "));
