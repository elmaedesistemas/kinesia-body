// build-full-body.mjs
// kinesia-web
//
// Created by Deiby Mejia Ruiz on 20/12/26.
//
// Builds public/anatomy/body.glb from the whole Z-Anatomy body (bones, muscles, fascia and bursae, ligaments and
// discs, nerves, spinal cord and brain) placed on Kinesia's skeleton by scripts/zanatomy/align.py, plus the skin
// zones of the previous body (BodyParts3D), kept so marks on the skin stay where they were. Each piece is simplified
// to a budget that depends on its layer, and packed as the rest: int16 positions with a translation and a scale per
// node, u16 indices, meshopt compression. Only needed to rebuild the model:
//
//   node scripts/build-full-body.mjs aligned.bin keys.json old-body.kbody public/anatomy/body.glb
//
// Z-Anatomy, CC BY-SA 4.0 (https://github.com/Z-Anatomy/The-blend), based on BodyParts3D, CC BY 4.0.
// The body is shared under CC BY-SA 4.0.

import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const [alignedPath, keysPath, oldBodyPath, out] = process.argv.slice(2);
if (!out) throw new Error("usage: build-full-body.mjs <aligned.bin> <keys.json> <old-body.kbody> <out.glb>");
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

/** How much of each piece is kept: a share of its vertices, between a floor and a ceiling. */
const BUDGET = {
  muscle: { share: 0.22, min: 90, max: 2600 },
  fascia: { share: 0.15, min: 60, max: 1400 },
  bone: { share: 0.3, min: 90, max: 2400 },
  joint: { share: 0.3, min: 60, max: 1200 },
  nerve: { share: 0.6, min: 40, max: 1600 },
  brain: { share: 0.1, min: 60, max: 1400 },
};

// --- Read the aligned pieces ---
const keys = JSON.parse(readFileSync(keysPath, "utf8"));
const raw = readFileSync(alignedPath);
/** node → its parts, still in floats. */
const nodes = new Map();
for (let o = 0; o < raw.length; ) {
  const headLength = raw.readUInt32LE(o); o += 4;
  const head = JSON.parse(raw.subarray(o, o + headLength).toString("utf8")); o += headLength;
  const positions = new Float32Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + head.v * 12)); o += head.v * 12;
  const indices = new Uint32Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + head.i * 4)); o += head.i * 4;
  const key = keys[head.name];
  if (!key) continue;
  const layer = key.node.split(":")[0];
  const kind = key.fascia ? "fascia" : layer === "nerve" && !head.curve ? "brain" : layer;
  if (!nodes.has(key.node)) nodes.set(key.node, { kind, parts: [] });
  nodes.get(key.node).parts.push({ positions, indices });
}

/** Simplified to the budget, with the vertices it no longer uses dropped. */
function simplify({ positions, indices }, kind) {
  const budget = BUDGET[kind];
  const count = positions.length / 3;
  const wanted = Math.min(budget.max, Math.max(budget.min, Math.round(count * budget.share)));
  let kept = indices;
  if (wanted < count) {
    // Index count scales with vertices: about two triangles per vertex on a closed surface.
    const target = Math.max(12, Math.floor((indices.length * wanted) / count / 3) * 3);
    [kept] = MeshoptSimplifier.simplify(indices, positions, 3, target, 0.02, ["LockBorder"]);
  }
  const remap = new Int32Array(count).fill(-1);
  const used = [];
  const outIndices = new Uint32Array(kept.length);
  for (let i = 0; i < kept.length; i++) {
    const v = kept[i];
    if (remap[v] < 0) { remap[v] = used.length; used.push(v); }
    outIndices[i] = remap[v];
  }
  const outPositions = new Float32Array(used.length * 3);
  used.forEach((v, i) => outPositions.set(positions.subarray(v * 3, v * 3 + 3), i * 3));
  return { positions: outPositions, indices: outIndices };
}

function merge(parts) {
  const total = parts.reduce((n, p) => n + p.positions.length, 0);
  const positions = new Float32Array(total);
  const indices = new Uint32Array(parts.reduce((n, p) => n + p.indices.length, 0));
  let pv = 0, pi = 0;
  for (const p of parts) {
    positions.set(p.positions, pv);
    for (let i = 0; i < p.indices.length; i++) indices[pi + i] = p.indices[i] + pv / 3;
    pv += p.positions.length; pi += p.indices.length;
  }
  return { positions, indices };
}

// --- The skin zones of the previous body (KBD1: see export-native-body.mjs) ---
const old = readFileSync(oldBodyPath);
const skin = [];
for (let o = 8, n = old.readUInt32LE(4), k = 0; k < n; k++) {
  const nameLength = old.readUInt16LE(o); o += 2;
  const name = old.subarray(o, o + nameLength).toString("utf8"); o += nameLength;
  const t = [old.readFloatLE(o), old.readFloatLE(o + 4), old.readFloatLE(o + 8)]; o += 12;
  const scale = old.readFloatLE(o); o += 4;
  const vertices = old.readUInt32LE(o), indexCount = old.readUInt32LE(o + 4); o += 8;
  const positions = new Float32Array(vertices * 3);
  for (let i = 0; i < vertices * 3; i++) positions[i] = Math.max(-1, old.readInt16LE(o + i * 2) / 32767) * scale + t[i % 3];
  o += vertices * 6;
  const indices = new Uint32Array(indexCount);
  for (let i = 0; i < indexCount; i++) indices[i] = old.readUInt16LE(o + i * 2);
  o += indexCount * 2;
  if (name.startsWith("skin:")) skin.push([name, { positions, indices }]);
}

// --- Write the GLB ---
const pad4 = (n) => (n + 3) & ~3;
const chunks = [];
let binLength = 0;
const json = {
  asset: {
    version: "2.0", generator: "Kinesia build-full-body.mjs",
    copyright: "Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D © The Database Center for Life Science (CC BY 4.0); skin zones from BodyParts3D. Aligned, simplified and divided by Kinesia; shared under CC BY-SA 4.0.",
  },
  extensionsUsed: ["EXT_meshopt_compression", "KHR_mesh_quantization"],
  extensionsRequired: ["EXT_meshopt_compression", "KHR_mesh_quantization"],
  buffers: [{ byteLength: 0 }, { byteLength: 0, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  bufferViews: [], accessors: [], meshes: [], nodes: [], scenes: [{ nodes: [] }], scene: 0,
};
let fallbackLength = 0;
function appendView(encoded, byteLength, stride, count, mode, target) {
  const compressedOffset = pad4(binLength);
  chunks.push(Buffer.alloc(compressedOffset - binLength), Buffer.from(encoded));
  binLength = compressedOffset + encoded.length;
  const byteOffset = pad4(fallbackLength);
  fallbackLength = byteOffset + pad4(byteLength);
  json.bufferViews.push({
    buffer: 1, byteOffset, byteLength, target,
    ...(mode === "ATTRIBUTES" ? { byteStride: stride } : {}),
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: compressedOffset, byteLength: encoded.length, mode, byteStride: stride, count } },
  });
  return json.bufferViews.length - 1;
}

function addNode(name, { positions, indices }) {
  const count = positions.length / 3;
  if (count > 65535) throw new Error(`${name}: ${count} vertices, more than u16 indices hold`);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) {
    lo[a] = Math.min(lo[a], positions[i * 3 + a]); hi[a] = Math.max(hi[a], positions[i * 3 + a]);
  }
  const t = lo.map((l, a) => (l + hi[a]) / 2);
  const scale = Math.max(...hi.map((h, a) => (h - lo[a]) / 2)) || 1;
  const quantized = new Int16Array(count * 4);
  const qmin = [32767, 32767, 32767], qmax = [-32767, -32767, -32767];
  for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) {
    const q = Math.max(-32767, Math.min(32767, Math.round(((positions[i * 3 + a] - t[a]) / scale) * 32767)));
    quantized[i * 4 + a] = q;
    qmin[a] = Math.min(qmin[a], q); qmax[a] = Math.max(qmax[a], q);
  }
  const positionView = appendView(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(quantized.buffer), count, 8, "ATTRIBUTES"), count * 8, 8, count, "ATTRIBUTES", 34962);
  const index16 = Uint16Array.from(indices);
  const indexView = appendView(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index16.buffer), index16.length, 2, "TRIANGLES"), index16.length * 2, 2, index16.length, "TRIANGLES", 34963);
  json.accessors.push({ bufferView: positionView, componentType: 5122, normalized: true, count, type: "VEC3", min: qmin, max: qmax });
  json.accessors.push({ bufferView: indexView, componentType: 5123, count: index16.length, type: "SCALAR" });
  json.meshes.push({ name, primitives: [{ attributes: { POSITION: json.accessors.length - 2 }, indices: json.accessors.length - 1, mode: 4 }] });
  json.nodes.push({ name, translation: t, scale: [scale, scale, scale], mesh: json.meshes.length - 1 });
  json.scenes[0].nodes.push(json.nodes.length - 1);
  return count;
}

const totals = {};
for (const [name, mesh] of skin) totals.skin = (totals.skin ?? 0) + addNode(name, mesh);
for (const [name, { kind, parts }] of [...nodes].sort(([a], [b]) => a.localeCompare(b))) {
  totals[kind] = (totals[kind] ?? 0) + addNode(name, merge(parts.map((p) => simplify(p, kind))));
}
json.buffers[0].byteLength = binLength;
json.buffers[1].byteLength = fallbackLength;

const bin = Buffer.concat(chunks);
const jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
const jsonChunk = Buffer.concat([jsonBytes, Buffer.alloc(pad4(jsonBytes.length) - jsonBytes.length, 0x20)]);
const binChunk = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length)]);
const header = Buffer.alloc(12);
header.write("glTF", 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.write(type, 4); return Buffer.concat([h, body]); };
writeFileSync(out, Buffer.concat([header, chunk("JSON", jsonChunk), chunk("BIN\0", binChunk)]));
console.log(`${json.nodes.length} pieces`, totals, `${((12 + 16 + jsonChunk.length + binChunk.length) / 1024 / 1024).toFixed(2)} MB → ${out}`);
